# Re:play (TE 200 project demo)

An offline TE 200 prototype of a customizable SD-card music and video player. The bundled demo card contains four original synth instrumentals and a six-second animated glass seascape.

## Hardware tour

The home page opens with a WebGL concept model that includes an ESP32-style board. Scroll to separate the six modules, drag the model to rotate it, use the part buttons to jump to a callout, or select **Launch demo** to open the working player. Edit [tour.md](tour.md) to change the callout titles and paragraphs. Keep the module IDs before each `|` so the copy stays attached to the right parts.

## GitHub Pages

After pushing these files, open the repository’s **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then select **main** and **/(root)** and save. GitHub shows the site link once deployment finishes. No build command or Python server is required.

The hosted player reads selected media directly in the browser and keeps themes and listening stats in browser storage. Eject releases the selected files and clears the queue. Rescan opens the folder picker again so you can select the latest contents. Reloading starts with the demo card.

## Run

Extract the entire ZIP and open the folder containing `replay.py`. Use Python 3.9 or newer and a desktop browser. The simulator uses the Python standard library and bundled assets.

- Windows — open a terminal in the folder and run `py replay.py`.
- macOS, Linux, or Raspberry Pi OS Desktop — run `python3 replay.py`.
- Leave the terminal open during the demo. The hardware tour opens in your default browser. Choose **Launch demo** to open the player. If needed, paste the address printed in the terminal into a browser on the same computer. Press Ctrl+C in the terminal to shut it down.

## A one-minute Idea Fair demo

1. Open Music → Tidal Forms. Play **Glass Harbor**. Open **All Songs** from Music to see the entire card.
2. Press Esc to browse the album while the music continues. Open Now Playing and show the live progress bar and next song.
3. Open Stats. The listening time and track starts come from this computer's playback.
4. Switch from Aero to **Techno Neko** in Settings while the song plays. Show the side menu and the cat display, then pause to see its meter stop.
5. Open Videos and play **Tide Study**. Open the card name at the top to eject it, then insert the demo card again.

## System logic

| Event | Navigation | Playback and storage |
|---|---|---|
| Select a card | Show its name and indexed file counts | Index supported files. Replace the queue and stop the previous media. |
| Select a folder playlist or All Songs | List the songs in that folder or across the card | Continue current playback. |
| Select a track | Open Now Playing | Build a queue from the current list. Load the selected file. |
| Back or long-press the center key | Restore the previous screen | Keep the current track and playback position. |
| Pause, resume, seek | Keep the current screen | Operate on the same media element. |
| File ends | Refresh Now Playing | Advance once, replay one item, or wrap the queue according to repeat mode. Stop after the final item with repeat off. |
| Rescan or eject | Refresh card status | Stop playback and clear the queue. Rescan refreshes the temporary copies from the source folder. Eject removes the temporary copies and clears the player library. Use the operating system to physically eject a drive. |
| Music plays | Refresh local recap | Accumulate elapsed playback and count each track start once. Pause/resume is a single start. Video is excluded. |

The Python `Device` class in `replay.py` owns the library, queue, settings and listening records. The browser in `ui.js` owns the menu stack, focused item and a single audio/video element. It sends events to the Python controller on this computer. That separation lets you browse, edit settings, or check stats while a song plays. On a future hardware version, GPIO inputs can produce the same selection and transport events.

## Controls and themes

Click any menu or use Up/Down and Enter. Esc goes back. Space plays or pauses. Left/Right skip between tracks. Drag the progress bar to seek. The center hardware-style button toggles play on a tap and goes back on a hold.

Aero, Classic, Neon, Pixel, and Techno Neko are built in. Techno Neko adds a desktop side menu and a cat display that animates during playback. In Settings, export a palette, edit its six hex colors, then import it to create a Custom theme. A palette JSON can be shared offline. Theme, volume, repeat, shuffle, and listening totals persist in `.replay-te200/profile.json` under your user home folder.

## Use your own music or video

Choose the card name at the top, then **Load folder…**. Select a mounted SD card or media folder. Re:play makes temporary local copies for playback and removes them when you eject the card. Your original files stay in place. In **Music**, each folder containing songs appears as a playlist, including the card folder itself if it contains songs. Nested folders are shown with their paths. **All Songs** includes every audio file on the card. Titles come from filenames. The player scans MP3, WAV, M4A, OGG, FLAC, MP4, M4V, and WebM. Playback of a particular codec depends on the browser. The sample film includes an alternate WebM encoding.

The folder chooser uses Tk when available. You can also open a card directly:

```sh
python3 replay.py --card "/path/to/music"
```

All player assets, media access, settings, and stats stay on the computer. The application uses a local loopback connection and works with Wi-Fi turned off. The prototype simulates card insertion, screen and buttons. It runs as a desktop application and does not need a connected Pi or Arduino.
