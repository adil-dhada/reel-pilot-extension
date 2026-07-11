# CLAUDE.md — Reel Pilot extension

A Manifest V3 Chrome extension that auto-scrolls Instagram Reels and adds viewing
power-tools (playback speed, ad-skip, auto-unmute, long-reel skip, arrow-key navigation,
frame screenshot, reel download, a hotkey, and a quick creator profile view).

## Feature tracking — IMPORTANT

`FEATURES.md` is the running log of what this extension does and a backlog of ideas.

- **When adding a new feature, update `FEATURES.md`** — add it under "Shipped features"
  with a short description and bump the version note, and remove it from the backlog if
  it was listed there. Add new ideas to the backlog as they come up.
- **Do NOT log bug fixes or minor tweaks** in `FEATURES.md` — it tracks features only.

## Project notes

- No build step and no dependencies — edit the source files directly.
- Settings live in `chrome.storage.local` and are the single source of truth shared by
  the popup, content script, and background worker. See the settings table in
  `FEATURES.md`.
- Manifest changes require reloading the extension at `chrome://extensions` **and**
  refreshing the Instagram tab; content-script-only changes just need the tab refreshed.
- The Instagram-specific DOM logic in `content.js` is fragile to IG layout changes;
  verify behavior live (browser tools) after such changes.
