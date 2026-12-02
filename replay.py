"""Re:play | Offline player simulator. Run with Python 3.9+."""
import argparse
import hashlib
import json
import mimetypes
import os
import random
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
PROFILE = Path.home() / ".replay-te200" / "profile.json"
THEMES = ["Aero", "Classic", "Neon", "Pixel", "Techno Neko"]
AUDIO = {".mp3", ".wav", ".m4a", ".ogg", ".flac"}
VIDEO = {".mp4", ".webm", ".m4v"}
DEMO = json.loads((ASSETS / "demo.json").read_text(encoding="utf8"))


class Device:
    def __init__(self, profile, card=None):
        self.profile = profile
        self.settings = {"theme": "Aero", "repeat": "Off", "shuffle": False, "volume": 65}
        self.stats = {}
        self.card_copy = None
        self.retired_copies = []
        try:
            saved = json.loads(profile.read_text(encoding="utf8"))
            self.stats = saved["stats"]
            self.settings.update(saved["settings"])
        except (OSError, ValueError, KeyError, TypeError):
            pass
        self.mount(card if card else "demo")

    def save(self):
        self.profile.parent.mkdir(exist_ok=True, parents=True)
        with tempfile.NamedTemporaryFile(mode="w", dir=self.profile.parent, delete=False, encoding="utf8") as file:
            json.dump({"stats": self.stats, "settings": self.settings}, file)
        os.replace(file.name, self.profile)

    def mount(self, card):
        entries = []
        if card == "demo":
            entries = [(a,b,c,ASSETS/f,n,c) for a,b,c,f,n in DEMO]
        elif card is not None:
            card = Path(card).resolve()
            if not card.is_dir():
                raise ValueError("This folder is unavailable. Choose the card again.")
            for path in sorted(card.rglob("*")):
                if path.suffix.lower() not in AUDIO | VIDEO or not path.is_file():
                    continue
                relative = path.relative_to(card)
                if any(part.startswith(".") for part in relative.parts) or not path.resolve().is_relative_to(card):
                    continue
                album = relative.parts[-2] if len(relative.parts) >= 2 else "Loose tracks"
                artist = relative.parts[-3] if len(relative.parts) >= 3 else "Unknown artist"
                entries.append((path.stem, artist, album, path, len(entries) % 3,
                                relative.parent.as_posix()))
        card_copy = tempfile.TemporaryDirectory(prefix="replay-card-") if isinstance(card, Path) else None
        tracks, files = [], {}
        try:
            for title, artist, album, path, cover, folder in entries:
                key = hashlib.sha256(str(path if card != "demo" else path.name).encode()).hexdigest()[:24]
                local_path = path
                if card_copy is not None:
                    local_path = Path(card_copy.name) / (key + path.suffix.lower())
                    shutil.copyfile(path, local_path)
                files[key] = local_path
                tracks.append(dict(id=key, title=title, artist=artist, album=album, cover=cover, folder=folder,
                                   kind="video" if path.suffix.lower() in VIDEO else "audio"))
        except OSError:
            if card_copy is not None:
                card_copy.cleanup()
            raise
        if self.card_copy is not None:
            self.retired_copies.append(self.card_copy)
        self.card_copy = card_copy
        self.card, self.tracks, self.files = card, tracks, files
        self.queue, self.current = [], None
        self.clean_retired_copies()

    def clean_retired_copies(self):
        for copy in self.retired_copies[:]:
            try:
                copy.cleanup()
            except PermissionError:
                # Windows can keep a copy locked until its playback response closes.
                continue
            self.retired_copies.remove(copy)

    def start(self, ids, selected):
        if selected not in ids or any(key not in self.files for key in ids):
            raise ValueError("That selection is no longer on the card.")
        self.queue = list(dict.fromkeys(ids))
        if self.settings["shuffle"]:
            self.queue.remove(selected)
            random.shuffle(self.queue)
            self.queue.insert(0, selected)
        self.current = selected

    def step(self, direction, natural=False):
        if self.current is None:
            return
        if natural and self.settings["repeat"] == "One":
            return
        pos = self.queue.index(self.current) + direction
        if natural and pos >= len(self.queue) and self.settings["repeat"] != "All":
            self.current = None
        else:
            self.current = self.queue[pos % len(self.queue)]

    def snapshot(self):
        name = ("Demo card" if self.card == "demo" else self.card.name) if self.card else "No card"
        return dict(card=name, mounted=self.card is not None, demo=self.card == "demo", tracks=self.tracks, current=self.current,
                    queue=self.queue, settings=self.settings, stats=self.stats, themes=THEMES)

    def command(self, req):
        op = req["op"]
        if op == "start":
            self.start(req["ids"], req["id"])
        elif op in ("next", "previous", "ended"):
            self.step(-1 if op == "previous" else 1, op == "ended")
        elif op == "mount":
            choice = req["choice"]
            if choice == "folder":
                # Use a native picker in a separate process so Tk owns its main thread.
                script = ("import tkinter as t; from tkinter import filedialog; "
                          "r=t.Tk(); r.withdraw(); r.attributes('-topmost', True); "
                          "print(filedialog.askdirectory(parent=r, title='Load media folder', mustexist=True)); r.destroy()")
                picked = subprocess.run([sys.executable, "-X", "utf8", "-c", script],
                                        capture_output=True, encoding="utf8")
                if picked.returncode:
                    raise ValueError("Folder picker unavailable. Launch with --card and the folder path.")
                folder = picked.stdout.rstrip("\r\n")
                if not folder:
                    return dict(self.snapshot(), cancelled=True)
                self.mount(Path(folder))
            elif choice in ("demo", "eject", "rescan"):
                self.mount({"demo":"demo", "eject":None, "rescan":self.card}[choice])
            else:
                raise ValueError("Unknown card action.")
        elif op == "palette":
            colors = req["colors"]
            keys = {"ink", "accent", "pale", "surface", "deep", "case"}
            if not isinstance(colors, dict) or set(colors) != keys or not all(
                isinstance(color, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", color)
                for color in colors.values()
            ):
                raise ValueError("Choose a Re:play palette with six hex colors.")
            self.settings.update(theme="Custom", colors=colors)
            self.save()
        elif op == "setting":
            key, val = req["key"], req["value"]
            valid = {"theme":THEMES + (["Custom"] if "colors" in self.settings else []), "repeat":["Off","One","All"], "shuffle":[True,False], "volume":range(101)}
            if key not in valid or val not in valid[key]:
                raise ValueError("Unknown setting.")
            self.settings[key] = val
            if key == "shuffle" and self.current:
                self.start(self.queue if val else [t["id"] for t in self.tracks if t["id"] in self.queue], self.current)
            self.save()
        elif op == "listen":
            track = next((t for t in self.tracks if t["id"] == req["id"] and t["kind"] == "audio"),None)
            if track:
                row = self.stats.setdefault(track["id"], dict(title=track["title"],artist=track["artist"],seconds=0,plays=0))
                row["seconds"] += max(0, min(60, float(req["seconds"])))
                row["plays"] += int(bool(req.get("started")))
                self.save()
        elif op != "state":
            raise ValueError("Unknown action.")
        return self.snapshot()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def route(self):
        path = urlsplit(self.path).path
        return path[len(self.server.prefix):] if path.startswith(self.server.prefix) else None

    def do_POST(self):
        if self.route() != "api" or self.headers.get("Origin") != self.server.origin:
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 2_000_000:
                return self.send_error(413)
            req = json.loads(self.rfile.read(size))
            with self.server.lock:
                answer = self.server.device.command(req)
        except (OSError, ValueError, KeyError, TypeError) as exc:
            answer = dict(error=str(exc))
        data = json.dumps(answer).encode()
        self.send_response(200)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        route = self.route()
        if route == "demo.html":
            data = (ROOT / "demo.html").read_bytes().replace(
                b'<body>', b'<body data-backend="desktop">', 1)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        pages = {"":"index.html","index.html":"index.html","tour.md":"tour.md",
                 "explore.css":"explore.css","explore.js":"explore.js","hardware-model.js":"hardware-model.js",
                 "ui.css":"ui.css","ui.js":"ui.js","browser-player.js":"browser-player.js"}
        if route in pages:
            path = ROOT / pages[route]
        elif route == "demo-film.webm" and self.server.device.card == "demo":
            path = ASSETS / "tide.webm"
        elif route == "assets/replay-logo.svg" or route in {f"assets/cover{i}.jpg" for i in range(3)}:
            path = ROOT / route
        elif route and route.startswith("media/"):
            path = self.server.device.files.get(route[6:])
        else:
            path = None
        if not path:
            return self.send_error(404)
        try:
            stream = path.open("rb")
        except FileNotFoundError:
            return self.send_error(404)
        try:
            with stream as file:
                size = os.fstat(file.fileno()).st_size
                start, end = 0, size-1
                ranged = self.headers.get("Range")
                if ranged:
                    match = re.fullmatch(r"bytes=(\d*)-(\d*)",ranged)
                    if not match or not any(match.groups()):
                        return self.send_error(416)
                    left,right=match.groups()
                    start=int(left) if left else max(0,size-int(right))
                    end=min(size-1,int(right)) if left and right else size-1
                    if start>end:
                        return self.send_error(416)
                self.send_response(206 if ranged else 200)
                self.send_header("Content-Type",mimetypes.guess_type(path.name)[0] or "application/octet-stream")
                self.send_header("Accept-Ranges","bytes")
                self.send_header("Referrer-Policy","no-referrer")
                if route.startswith("media/") or route == "demo-film.webm":
                    self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length",str(end-start+1))
                if ranged:
                    self.send_header("Content-Range",f"bytes {start}-{end}/{size}")
                self.end_headers()
                file.seek(start)
                remaining=end-start+1
                while remaining:
                    block=file.read(min(65536,remaining))
                    if not block: break
                    self.wfile.write(block)
                    remaining-=len(block)
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            if route.startswith("media/"):
                with self.server.lock:
                    self.server.device.clean_retired_copies()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--card",type=Path,help="Start with a mounted card or music folder")
    parser.add_argument("--no-browser",action="store_true",help="Print the local URL only")
    args=parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1",0),Handler) as server:
        server.device=Device(PROFILE,args.card)
        server.lock=threading.Lock()
        server.prefix="/"+secrets.token_urlsafe(18)+"/"
        server.origin=f"http://127.0.0.1:{server.server_port}"
        url=server.origin+server.prefix
        print(f"Re:play is running. Open {url}\nPress Ctrl+C here to close the simulator.",flush=True)
        if not args.no_browser: webbrowser.open(url)
        try: server.serve_forever()
        except KeyboardInterrupt: pass

if __name__ == "__main__":
    main()
