"use strict";

class BrowserPlayer {
  constructor() {
    this.profileKey = "replay-te200:" + new URL(".", location.href).pathname;
    this.settings = {theme:"Aero",repeat:"Off",shuffle:false,volume:65};
    this.stats = {};
    try {
      const saved = JSON.parse(localStorage.getItem(this.profileKey));
      if (saved) {
        Object.assign(this.settings, saved.settings);
        Object.assign(this.stats, saved.stats);
      }
    } catch {
      // Playback still works when browser storage is unavailable.
    }
    this.themes = ["Aero","Classic","Neon","Pixel","Techno Neko"];
    this.demo = false;
    this.card = null;
    this.tracks = [];
    this.files = new Map();
    this.queue = [];
    this.current = null;
    this.objectUrl = null;
    this.objectId = null;
  }

  save() {
    try {
      localStorage.setItem(this.profileKey, JSON.stringify({settings:this.settings,stats:this.stats}));
    } catch {
      // Keep the current session usable if storage is blocked or full.
    }
  }

  releaseMedia() {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.objectId = null;
  }

  async command(op, args) {
    switch (op) {
      case "state":
        if (!this.initialized) {
          await this.mount("demo");
          this.initialized = true;
        }
        break;
      case "mount":
        await this.mount(args.choice, args.files);
        break;
      case "start":
        this.start(args.ids, args.id);
        break;
      case "next":
      case "previous":
      case "ended":
        this.step(op);
        break;
      case "setting":
        this.settings[args.key] = args.value;
        if (args.key === "shuffle" && this.current) {
          const ids = args.value ? this.queue : this.tracks.map(track => track.id).filter(id => this.queue.includes(id));
          this.start(ids, this.current);
        }
        this.save();
        break;
      case "palette": {
        const keys = ["ink","accent","pale","surface","deep","case"];
        const colors = args.colors;
        if (!colors || Object.keys(colors).length !== keys.length ||
            !keys.every(key => typeof colors[key] === "string" && /^#[a-f0-9]{6}$/i.test(colors[key]))) {
          throw Error("Choose a Re:play palette with six hex colors.");
        }
        Object.assign(this.settings, {theme:"Custom",colors});
        this.save();
        break;
      }
      case "listen": {
        const track = this.tracks.find(track => track.id === args.id && track.kind === "audio");
        if (track) {
          const row = this.stats[track.id] ??= {title:track.title,artist:track.artist,seconds:0,plays:0};
          row.seconds += Math.max(0, Math.min(60, args.seconds));
          row.plays += Number(Boolean(args.started));
          this.save();
        }
        break;
      }
    }
    return {card:this.card ?? "No card",mounted:this.card !== null,demo:this.demo,
      tracks:this.tracks,current:this.current,queue:this.queue,settings:this.settings,stats:this.stats,themes:this.themes};
  }

  async mount(choice, selectedFiles) {
    const files = new Map();
    let tracks = [], card = null;
    if (choice === "demo" || (choice === "rescan" && this.demo)) {
      const response = await fetch("assets/demo.json");
      if (!response.ok) throw Error("The demo card could not be loaded.");
      tracks = (await response.json()).map(([title,artist,album,file,cover]) => {
        const id = "demo:" + file;
        files.set(id, "assets/" + file);
        return {id,title,artist,album,cover,folder:album,kind:file.endsWith(".mp4") ? "video" : "audio"};
      });
      card = "Demo card";
    } else if (choice === "folder") {
      const sorted = [...selectedFiles].sort((a,b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath));
      card = sorted[0].webkitRelativePath.split("/")[0];
      for (const file of sorted) {
        const parts = file.webkitRelativePath.split("/").slice(1);
        const audio = /\.(mp3|wav|m4a|ogg|flac)$/i.test(file.name);
        const video = /\.(mp4|webm|m4v)$/i.test(file.name);
        if ((!audio && !video) || parts.some(part => part.startsWith("."))) continue;
        const id = "local:" + file.webkitRelativePath;
        files.set(id, file);
        tracks.push({id,title:file.name.replace(/\.[^.]+$/, ""),artist:parts.at(-3) ?? "Unknown artist",
          album:parts.at(-2) ?? "Loose tracks",folder:parts.slice(0,-1).join("/") || ".",
          cover:tracks.length % 3,kind:video ? "video" : "audio"});
      }
    }
    this.releaseMedia();
    this.files = files;
    this.tracks = tracks;
    this.card = card;
    this.demo = card === "Demo card" && choice !== "folder";
    this.queue = [];
    this.current = null;
  }

  start(ids, id) {
    if (!ids.includes(id) || ids.some(item => !this.files.has(item))) {
      throw Error("That selection is no longer on the card.");
    }
    this.queue = [...new Set(ids)];
    if (this.settings.shuffle) {
      const others = this.queue.filter(item => item !== id);
      for (let i = others.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [others[i], others[j]] = [others[j], others[i]];
      }
      this.queue = [id, ...others];
    }
    this.current = id;
  }

  step(op) {
    if (!this.current || (op === "ended" && this.settings.repeat === "One")) return;
    const count = this.queue.length;
    const next = this.queue.indexOf(this.current) + (op === "previous" ? -1 : 1);
    this.current = op === "ended" && next === count && this.settings.repeat !== "All"
      ? null : this.queue[(next + count) % count];
  }

  mediaSource(useWebm) {
    if (useWebm) return "assets/tide.webm";
    const file = this.files.get(this.current);
    if (typeof file === "string") return file;
    if (this.objectId !== this.current) {
      this.releaseMedia();
      this.objectUrl = URL.createObjectURL(file);
      this.objectId = this.current;
    }
    return this.objectUrl;
  }
}
