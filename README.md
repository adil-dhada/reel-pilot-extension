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
- **Skip long reels** — skip reels whose total length exceeds your limit, from the start.
- **Watch-time cap** — move on after watching a set number of seconds of any reel.
- **Arrow-key controls** — `↑` / `↓` jump between reels; `→` / `←` open / close comments.
- **Screenshot** — grab the current frame of a reel as a PNG.
- **Download** — save the active reel's video (see the note below).
- **Keyboard toggle** — `Alt+Shift+A` toggles auto-scroll (rebindable).
- **Quick creator profile** — view the current creator's stats without leaving the feed.

See [`FEATURES.md`](FEATURES.md) for the full feature log and backlog.

## Install from GitHub (Developer Mode)

Reel Pilot isn't on the Chrome Web Store — you load it as an unpacked extension.

### Step 1 — Get the code

**Option A — Download ZIP (no tools needed):**

1. Go to the [repository page](https://github.com/adil-dhada/reel-pilot-extension).
2. Click the green **Code** button → **Download ZIP**.
3. Unzip it somewhere permanent (e.g. `Documents\reel-pilot-extension`).
   Don't delete this folder later — Chrome loads the extension from it every time.

**Option B — Clone with git:**

```bash
git clone https://github.com/adil-dhada/reel-pilot-extension.git
```

### Step 2 — Load it into Chrome

1. Open Chrome and go to `chrome://extensions` (paste it into the address bar).
2. Toggle **Developer mode** on (top-right corner).
3. Click **Load unpacked** (top-left).
4. Select the extension folder — the one that contains `manifest.json`
   (if you downloaded the ZIP, this is the unzipped folder, not the ZIP file).
5. **Reel Pilot** now appears in your list and its icon in the toolbar. Click the puzzle-
   piece icon and pin it for quick access.

### Step 3 — Use it

1. Open [instagram.com/reels](https://www.instagram.com/reels/).
2. Click the Reel Pilot toolbar icon and turn on the features you want.

### Updating

- **ZIP users:** download the latest ZIP, replace your folder's contents, then click the
  **↻ reload** icon on the Reel Pilot card at `chrome://extensions`.
- **Git users:** run `git pull` in the folder, then click the same **↻ reload** icon.

> After a `manifest.json` change, reload the extension at `chrome://extensions` **and**
> refresh the Instagram tab. Content-script-only changes just need a tab refresh.

> **Note:** Chrome may show a "Disable developer-mode extensions" warning on startup —
> this is normal for any unpacked extension. Just click **Keep** / dismiss it.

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
