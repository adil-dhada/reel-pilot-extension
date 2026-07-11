# Reel Pilot

A Manifest V3 Chrome extension that auto-scrolls Instagram Reels and adds a set of
viewing power-tools — so you're in command of the Reels feed instead of the other way
around.

<p align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="Reel Pilot icon" />
</p>

## Features

- **Auto-scroll** — advances to the next reel after it finishes one full play; pauses for
  comments/share dialogs and manual interaction, then auto-resumes.
- **Playback speed** — 1x / 1.25x / 1.5x / 2x, reapplied as reels change.
- **Auto-skip sponsored** — advances past ads automatically.
- **Auto-unmute** — unmute reels without reaching for the speaker icon.
- **Skip long reels** — move on once a reel passes your max watch time.
- **Arrow-key navigation** — `↑` / `↓` jump between reels.
- **Screenshot** — grab the current frame of a reel as a PNG.
- **Download** — save the active reel's video (see the note below).
- **Keyboard toggle** — `Alt+Shift+A` toggles auto-scroll (rebindable).
- **Quick creator profile** — view the current creator's stats without leaving the feed.

See [`FEATURES.md`](FEATURES.md) for the full feature log and backlog.

## Install (unpacked)

1. Clone or download this repo.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Open [instagram.com/reels](https://www.instagram.com/reels/) and click the Reel Pilot
   toolbar icon to configure.

After changing `manifest.json`, reload the extension at `chrome://extensions` **and**
refresh the Instagram tab. Content-script-only changes just need a tab refresh.

## Settings

All settings live in `chrome.storage.local` and are shared by the popup, content script,
and background worker. The full table is in [`FEATURES.md`](FEATURES.md).

## Note on downloading

The download feature saves content from Instagram, whose Terms of Service restrict saving
others' content without permission. Only save content you have the right to save. This
tool is provided for personal use; you are responsible for how you use it.

## License

Released under the [MIT License](LICENSE).

## Tech

No build step, no dependencies — plain JavaScript editing the source files directly.

| File | Role |
|------|------|
| `manifest.json` | MV3 manifest: permissions, content script, popup, background worker, hotkey. |
| `content.js` | The engine injected on Instagram: auto-advance, speed, ad-skip, unmute, long-skip, arrow nav, screenshot, download, profile lookup. |
| `background.js` | Service worker: keyboard command + download relay. |
| `popup.html` / `popup.css` / `popup.js` | The toolbar UI. |
