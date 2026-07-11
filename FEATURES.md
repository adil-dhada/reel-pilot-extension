# Reel Pilot — Feature Log

A Chrome (Manifest V3) extension that auto-scrolls Instagram Reels and adds a set of
viewing power-tools. This file tracks **shipped features** and a **backlog** of ideas.
Update it whenever a new feature is added (not for bug fixes or minor tweaks).

---

## Overview

- **Scope:** Instagram Reels viewer (`https://www.instagram.com/reels/...`).
- **Platform:** Manifest V3, no build step, no external dependencies.
- **Persistence:** All settings live in `chrome.storage.local` and are the single
  source of truth shared between the popup, content script, and background worker.

## File structure

| File | Role |
|------|------|
| `manifest.json` | MV3 manifest — permissions, content script, popup, background worker, hotkey command. |
| `content.js` | The engine injected on Instagram: auto-advance, speed, ad-skip, unmute, long-skip, profile lookup. |
| `background.js` | Service worker — handles the keyboard command and flips the auto-scroll toggle in storage. |
| `popup.html` / `popup.css` / `popup.js` | The toolbar UI — master toggle, all settings, and the creator profile card. |

## Settings (keys in `chrome.storage.local`)

| Key | Type | Default | Meaning |
|-----|------|---------|---------|
| `enabled` | bool | `false` | Master auto-scroll on/off. |
| `speed` | number | `1` | Playback rate applied to the active reel. |
| `autoUnmute` | bool | `false` | Unmute reels automatically. |
| `skipSponsored` | bool | `true` | Auto-advance past sponsored reels. |
| `skipLong` | bool | `false` | Skip reels that exceed `maxSeconds`. |
| `maxSeconds` | number | `30` | Max reel length; longer reels are skipped when `skipLong` is on. |
| `watchCap` | bool | `false` | Move on after watching `capSeconds` of any reel. |
| `capSeconds` | number | `20` | Watch-time cap per reel when `watchCap` is on. |
| `arrowNav` | bool | `true` | Up/Down arrow keys jump between reels. |

---

## Shipped features

### 1. Auto-scroll (v1.0)
Advances to the next reel after it finishes **one full play**. Reels loop, so completion
is detected via the playback restart (currentTime jumps back to ~0 while near the end).
- **Pauses** while a comments/share dialog (`div[role="dialog"]`) is open, or right after
  manual interaction (wheel/touch/key/mouse).
- **Auto-resumes** ~1.5s after the user settles, if no dialog is open.
- Ignores its own programmatic scroll so it never pauses itself.

### 2. Playback speed (v2.0)
Popup segmented control: 1x / 1.25x / 1.5x / 2x. Reapplied on each tick so it survives
reel changes. Applies independently of the master toggle.

### 3. Auto-skip sponsored (v2.0)
Detects the standalone "Sponsored" label in the active reel's overlay and advances past
it. Works even with auto-scroll off; still respects the pause guards. Each reel is only
evaluated once (tracked by URL path).

### 4. Auto-unmute (v2.0)
Sets the active reel's `muted = false` (and restores volume) each tick. Independent of
the master toggle.

### 5. Skip long reels (v2.0)
When enabled, advances past any reel whose total length exceeds `maxSeconds`
(default 30s), skipping it from the start — judged by `video.duration`, not elapsed
watch time. Prevents long reels from stalling the auto-scroll.

### 6. Keyboard toggle (v2.0)
Default hotkey **Alt+Shift+A** toggles auto-scroll, handled by the background worker via
the `commands` API. Rebindable at `chrome://extensions/shortcuts`.

### 7. Quick creator profile view (v2.0)
Popup "View" button shows the current reel creator's stats **without navigating away**:
avatar, name, verified/private status, posts / followers / following, and bio.
- Content script detects the creator username (creator links carry a `/reels/` suffix;
  picks the one vertically nearest the active video), then fetches Instagram's own
  logged-in `/api/v1/users/web_profile_info/` endpoint (same-origin, same data the user
  would see by visiting the profile).
- Popup requests it via `chrome.tabs.sendMessage`; content script responds async.

### 8. Arrow-key controls (v2.1, comments added v2.2)
Up/Down arrow keys jump to the previous/next reel by scrolling the reel container one
step; Right/Left open/close the comments panel. Reel nav is skipped while a dialog is
open, and all four are skipped while typing (input/textarea/contenteditable) so they
never steal those keys. Reel nav is debounced by `MIN_ADVANCE_GAP_MS`. Comments open by
clicking the active reel's "Comment" action button (matched by `aria-label`, nearest the
active video); close clicks the dialog's "Close" button, falling back to an Escape key
event. Toggle all of it via `arrowNav` (default on). Shares the programmatic-scroll guard
so reel nav doesn't pause auto-scroll.

### 9. Frame screenshot (v2.1)
Popup "Screenshot" button captures the active reel's current frame to a PNG (via a
`<canvas>` draw of the `<video>`) and saves it to `Downloads/InstagramReels`. The content
script produces a data URL; the background worker saves it with `chrome.downloads`.

### 10. Reel download (v2.1)
Popup "Download" button saves the active reel's video. The content script resolves the
active shortcode (from the URL or the nearest reel/post permalink), converts it to a media
id, and reads IG's own `/api/v1/media/{id}/info/` endpoint to get the direct
`video_versions[0].url`, which the background worker downloads as an MP4. Shows a clear
ToS/rights reminder in the popup — save only content you have the right to.

### 11. Watch-time cap (v2.3)
When enabled, advances after watching `capSeconds` (default 20s) of the current reel,
regardless of its total length — a per-reel dwell limit. Complements *Skip long reels*
(#5): skip-long drops over-length reels from the start by `video.duration`, while the
watch cap limits time spent on any reel by elapsed `currentTime`. Both can run together;
skip-long is evaluated first. Only active while auto-scroll is on; respects the pause
guards.

---

## Backlog / ideas (not yet built)

- **Mute creators / keywords** — auto-skip reels from chosen accounts or captions.
- **Session stats + break reminder** — reels watched / time spent, with a mindful nudge.
- **On-screen status badge** — subtle "Auto-scroll ON" + speed indicator on the reel.
- **Watch-count before advancing** — let a reel loop N times before moving on.
- **Dwell delay** — pause X seconds on each reel before scrolling.
- **Feed/Explore reels support** — extend beyond the dedicated Reels viewer.

---

## Verification notes

The risky, Instagram-DOM-dependent pieces are verified live with the browser tools:
active-video detection, scroll-container detection, loop-completion detection, the
`scrollBy` advance, dialog (pause) detection, creator-username extraction, the profile
API, active-shortcode resolution, the media-info API (`video_versions` URL), and the
`<canvas>` frame capture. Re-verify these if Instagram changes its layout or APIs.
