/* Reel Pilot — content script.
 *
 * Features:
 *  - Auto-advance after a reel finishes one full play (pauses for comments/share
 *    dialogs and manual interaction, auto-resumes once settled).
 *  - Playback speed control (applied to the active reel, reapplied as reels change).
 *  - Auto-skip sponsored reels.
 *  - Auto-unmute reels.
 *  - Skip reels that run longer than a max duration.
 *  - Arrow-key controls (Up/Down change reels, Right/Left open/close comments).
 *  - Answers the popup's requests: creator profile stats, frame screenshot,
 *    and reel video download. */

(() => {
  "use strict";

  const SETTLE_MS = 1500; // pause window after user interaction
  const TICK_MS = 400; // main loop cadence
  const SCROLL_COOLDOWN_MS = 1200; // ignore our own scroll for this long
  const MIN_ADVANCE_GAP_MS = 900; // never advance twice in quick succession
  const END_THRESHOLD_S = 1.0; // "near the end" window before a loop restart
  const BACK_JUMP_S = 0.4; // backward time jump that signals a loop restart
  const IG_APP_ID = "936619743392459"; // web app id required by IG's profile API

  // --- settings (mirror of chrome.storage.local) ---
  const settings = {
    enabled: false,
    speed: 1,
    autoUnmute: false,
    skipSponsored: true,
    skipLong: false,
    maxSeconds: 30,
    watchCap: false,
    capSeconds: 20,
    arrowNav: true,
  };

  let advancePending = false;
  let lastInteractionAt = 0;
  let lastAdvanceAt = 0;
  let programmaticScroll = false;
  const tracked = new WeakSet();
  const handledReels = new Set(); // reels we've already sponsor-skipped

  const log = (...args) => console.log("[ReelsAutoScroll]", ...args);

  chrome.storage.local.get(settings, (data) => {
    Object.assign(settings, data);
    log("settings loaded", settings);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const key of Object.keys(changes)) {
      if (key in settings) settings[key] = changes[key].newValue;
    }
    log("settings updated", settings);
  });

  // --- helpers ---
  const isReelsPage = () => location.pathname.startsWith("/reels");
  const dialogOpen = () => !!document.querySelector('div[role="dialog"]');
  const reelId = () => location.pathname; // IG updates the URL per active reel

  function getActiveVideo() {
    const vids = Array.from(document.querySelectorAll("video"));
    if (!vids.length) return null;
    const mid = window.innerHeight / 2;
    let best = null;
    let bestDist = Infinity;
    for (const v of vids) {
      const r = v.getBoundingClientRect();
      if (r.height < 100) continue;
      const dist = Math.abs(r.top + r.height / 2 - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = v;
      }
    }
    return best;
  }

  // Climb from the video to the reel's presentation block (a tall container).
  function activeBlock(v) {
    let node = v;
    for (let i = 0; i < 8 && node; i++) {
      node = node.parentElement;
      if (node && node.getBoundingClientRect().height > window.innerHeight * 0.7) return node;
    }
    return v ? v.parentElement : null;
  }

  function scrollContainerOf(el) {
    let node = el ? el.parentElement : null;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      const oy = style.overflowY;
      if ((oy === "auto" || oy === "scroll") && node.scrollHeight > node.clientHeight + 10) return node;
      node = node.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  const RESERVED = ["explore", "reels", "reel", "p", "stories", "direct", "accounts"];

  // The creator username of the active reel. IG positions the caption/username
  // column offset from the <video> box, so we don't rely on horizontal overlap.
  // Creator links carry a "/reels/" suffix (the left-nav own-profile link doesn't),
  // and the active reel's username is the one vertically nearest the active video.
  function currentCreatorUsername() {
    const v = getActiveVideo();
    if (!v) return null;
    const vr = v.getBoundingClientRect();
    const vCenter = vr.top + vr.height / 2;
    const cands = [];
    for (const a of document.querySelectorAll("a[href]")) {
      const m = (a.getAttribute("href") || "").match(/^\/([A-Za-z0-9._]+)\/(reels\/)?$/);
      if (!m || RESERVED.includes(m[1])) continue;
      if (a.textContent.trim() === "Profile") continue; // left-nav own-profile link
      const r = a.getBoundingClientRect();
      if (r.height === 0) continue;
      cands.push({ user: m[1], hasReels: !!m[2], dist: Math.abs(r.top + r.height / 2 - vCenter) });
    }
    if (!cands.length) return null;
    // Prefer creator links (with the /reels/ suffix), then the nearest to the reel.
    cands.sort((a, b) => b.hasReels - a.hasReels || a.dist - b.dist);
    return cands[0].user;
  }

  function isSponsored(block) {
    if (!block) return false;
    // IG labels ads with a standalone "Sponsored" element in the reel overlay.
    const els = block.querySelectorAll("span, a, div");
    for (const el of els) {
      if (el.children.length === 0 && el.textContent.trim() === "Sponsored") return true;
    }
    return false;
  }

  // IG renders reel action buttons as SVGs with an aria-label. Find the one whose
  // label matches, nearest the active reel, and return the clickable wrapper.
  function nearestActionButton(labels) {
    const v = getActiveVideo();
    if (!v) return null;
    const vr = v.getBoundingClientRect();
    const vy = vr.top + vr.height / 2;
    const sel = labels.map((l) => `svg[aria-label="${l}"]`).join(",");
    let best = null;
    let bestDist = Infinity;
    for (const svg of document.querySelectorAll(sel)) {
      const r = svg.getBoundingClientRect();
      if (!r.height) continue;
      const dist = Math.abs(r.top + r.height / 2 - vy);
      if (dist < bestDist) {
        bestDist = dist;
        best = svg;
      }
    }
    if (!best) return null;
    return best.closest('div[role="button"], button, a') || best.parentElement;
  }

  function openComments() {
    if (dialogOpen()) return; // already open
    const btn = nearestActionButton(["Comment", "Comments"]);
    if (btn) btn.click();
  }

  function closeComments() {
    const dlg = document.querySelector('div[role="dialog"]');
    if (!dlg) return;
    const close = dlg.querySelector('svg[aria-label="Close"]');
    const btn = close && (close.closest('div[role="button"], button, a') || close.parentElement);
    if (btn) btn.click();
    else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  }

  // --- finish detection: currentTime jumps back to ~start after being near the end ---
  function trackVideo(v) {
    if (tracked.has(v)) return;
    tracked.add(v);
    let lastTime = 0;
    v.addEventListener("timeupdate", () => {
      if (v !== getActiveVideo()) {
        lastTime = v.currentTime;
        return;
      }
      const dur = v.duration || 0;
      if (v.currentTime + BACK_JUMP_S < lastTime && dur > 0 && lastTime >= dur - END_THRESHOLD_S) {
        advancePending = true;
        log("reel finished one play -> advance pending");
      }
      lastTime = v.currentTime;
    });
  }

  // Scroll one reel in a direction (+1 = next/down, -1 = previous/up). Marks the
  // scroll as programmatic so the interaction guard doesn't pause on our own move.
  function scrollReels(dir) {
    const v = getActiveVideo();
    const container = scrollContainerOf(v);
    const step = (container.clientHeight || window.innerHeight) * dir;
    programmaticScroll = true;
    container.scrollBy({ top: step, behavior: "smooth" });
    setTimeout(() => {
      programmaticScroll = false;
    }, SCROLL_COOLDOWN_MS);
  }

  function advance(reason) {
    if (Date.now() - lastAdvanceAt < MIN_ADVANCE_GAP_MS) return;
    lastAdvanceAt = Date.now();
    scrollReels(1);
    log("advancing to next reel:", reason);
  }

  // --- interaction tracking (ignores our own programmatic scroll) ---
  const markInteraction = () => {
    if (!programmaticScroll) lastInteractionAt = Date.now();
  };
  ["wheel", "touchmove", "keydown", "mousedown"].forEach((ev) =>
    window.addEventListener(ev, markInteraction, { capture: true, passive: true })
  );

  // Arrow-key controls (governed by the arrowNav setting):
  //   Up/Down    -> previous/next reel
  //   Right/Left -> open/close the comments panel
  // Skipped while typing (comment box) so it never steals those keys.
  window.addEventListener(
    "keydown",
    (e) => {
      if (!settings.arrowNav || !isReelsPage()) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        openComments();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        closeComments();
        return;
      }

      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (dialogOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() - lastAdvanceAt < MIN_ADVANCE_GAP_MS) return;
      lastAdvanceAt = Date.now();
      scrollReels(e.key === "ArrowDown" ? 1 : -1);
    },
    { capture: true }
  );

  // --- per-frame feature application + advance decisions ---
  setInterval(() => {
    if (!isReelsPage()) return;
    const v = getActiveVideo();
    if (!v) return;
    trackVideo(v);

    // Always-on adjustments (independent of the auto-scroll master toggle).
    if (settings.speed && v.playbackRate !== settings.speed) v.playbackRate = settings.speed;
    if (settings.autoUnmute && v.muted) {
      v.muted = false;
      if (v.volume === 0) v.volume = 1;
    }

    const paused = dialogOpen() || Date.now() - lastInteractionAt < SETTLE_MS;

    // Ad-skip works even with auto-scroll off; still respects pause guards.
    if (settings.skipSponsored && !paused && !handledReels.has(reelId()) && isSponsored(activeBlock(v))) {
      handledReels.add(reelId());
      advance("sponsored");
      return;
    }

    if (!settings.enabled || paused) return;

    if (advancePending) {
      advancePending = false;
      advance("finished");
      return;
    }
    // Skip based on the reel's total length, not elapsed time — so an over-length
    // reel is skipped from the start rather than after watching maxSeconds of it.
    if (
      settings.skipLong &&
      settings.maxSeconds > 0 &&
      isFinite(v.duration) &&
      v.duration > settings.maxSeconds
    ) {
      advance("too long");
      return;
    }

    // Watch-time cap: move on after watching capSeconds of the current reel,
    // regardless of its total length.
    if (settings.watchCap && settings.capSeconds > 0 && v.currentTime >= settings.capSeconds) {
      advance("watch cap");
    }
  }, TICK_MS);

  // The active reel's shortcode: usually in the URL on the Reels viewer; falls
  // back to the reel/post permalink nearest the active video.
  function activeShortcode() {
    const m = location.pathname.match(/\/reels?\/([A-Za-z0-9_-]+)/);
    if (m && m[1] !== "") return m[1];
    const v = getActiveVideo();
    if (!v) return null;
    const vr = v.getBoundingClientRect();
    const vy = vr.top + vr.height / 2;
    let best = null;
    let bestDist = Infinity;
    for (const a of document.querySelectorAll('a[href*="/reel/"], a[href*="/p/"]')) {
      const mm = (a.getAttribute("href") || "").match(/\/(?:reel|p)\/([A-Za-z0-9_-]+)/);
      if (!mm) continue;
      const r = a.getBoundingClientRect();
      if (!r.height) continue;
      const dist = Math.abs(r.top + r.height / 2 - vy);
      if (dist < bestDist) {
        bestDist = dist;
        best = mm[1];
      }
    }
    return best;
  }

  // Instagram shortcodes are a base64 (custom alphabet) encoding of the numeric
  // media id, which the media-info API needs.
  function shortcodeToMediaId(sc) {
    const AB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let id = 0n;
    for (const ch of sc) {
      const idx = AB.indexOf(ch);
      if (idx < 0) return null;
      id = id * 64n + BigInt(idx);
    }
    return id.toString();
  }

  // Capture the current frame of the active reel to a PNG and hand it to the
  // worker to save. Returns synchronously.
  function screenshotReel() {
    const v = getActiveVideo();
    if (!v) return { ok: false, error: "No active reel found." };
    if (!v.videoWidth) return { ok: false, error: "Reel not ready yet — try again." };
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    try {
      canvas.getContext("2d").drawImage(v, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/png");
      const name = "InstagramReels/reel_" + (activeShortcode() || "frame") + "_" + Date.now() + ".png";
      chrome.runtime.sendMessage({ type: "download", url: dataUrl, filename: name });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: "Couldn't capture this frame (protected content)." };
    }
  }

  // Resolve the active reel's direct video URL via IG's own media-info endpoint,
  // then hand it to the worker to download.
  function downloadReel(sendResponse) {
    const sc = activeShortcode();
    if (!sc) return sendResponse({ ok: false, error: "Couldn't identify the active reel." });
    const mediaId = shortcodeToMediaId(sc);
    if (!mediaId) return sendResponse({ ok: false, error: "Couldn't resolve the reel id." });
    fetch(`/api/v1/media/${mediaId}/info/`, {
      headers: { "x-ig-app-id": IG_APP_ID },
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject("HTTP " + res.status)))
      .then((j) => {
        const item = j && j.items && j.items[0];
        const versions = item && item.video_versions;
        if (!versions || !versions.length) {
          return sendResponse({ ok: false, error: "No downloadable video (image post or restricted)." });
        }
        chrome.runtime.sendMessage({
          type: "download",
          url: versions[0].url, // highest quality first
          filename: "InstagramReels/reel_" + sc + ".mp4",
        });
        sendResponse({ ok: true });
      })
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
  }

  // --- popup asks for the current creator's profile / capture / download ---
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === "screenshotReel") {
      sendResponse(screenshotReel());
      return true;
    }
    if (msg && msg.type === "downloadReel") {
      downloadReel(sendResponse);
      return true;
    }
    if (msg && msg.type === "getCreatorProfile") {
      const username = currentCreatorUsername();
      if (!username) {
        sendResponse({ ok: false, error: "No reel creator detected. Open a reel first." });
        return true;
      }
      fetch(`/api/v1/users/web_profile_info/?username=${username}`, {
        headers: { "x-ig-app-id": IG_APP_ID },
        credentials: "include",
      })
        .then((res) => (res.ok ? res.json() : Promise.reject("HTTP " + res.status)))
        .then((j) => {
          const u = j && j.data && j.data.user;
          if (!u) return sendResponse({ ok: false, error: "No profile data returned." });
          sendResponse({
            ok: true,
            profile: {
              username: u.username,
              fullName: u.full_name,
              verified: u.is_verified,
              private: u.is_private,
              followers: u.edge_followed_by ? u.edge_followed_by.count : null,
              following: u.edge_follow ? u.edge_follow.count : null,
              posts: u.edge_owner_to_timeline_media ? u.edge_owner_to_timeline_media.count : null,
              bio: u.biography || "",
              pic: u.profile_pic_url_hd || u.profile_pic_url || "",
              link: "https://www.instagram.com/" + u.username + "/",
            },
          });
        })
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true; // keep the message channel open for the async response
    }
  });

  log("content script loaded");
})();
