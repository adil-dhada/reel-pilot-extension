const DEFAULTS = {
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

const el = {
  toggle: document.getElementById("toggle"),
  status: document.getElementById("status"),
  speed: document.getElementById("speed"),
  skipSponsored: document.getElementById("skipSponsored"),
  autoUnmute: document.getElementById("autoUnmute"),
  skipLong: document.getElementById("skipLong"),
  maxSeconds: document.getElementById("maxSeconds"),
  watchCap: document.getElementById("watchCap"),
  capSeconds: document.getElementById("capSeconds"),
  arrowNav: document.getElementById("arrowNav"),
  screenshotBtn: document.getElementById("screenshotBtn"),
  downloadBtn: document.getElementById("downloadBtn"),
  captureStatus: document.getElementById("captureStatus"),
  loadProfile: document.getElementById("loadProfile"),
  profile: document.getElementById("profile"),
};

// --- render + persistence ---
function renderStatus(enabled) {
  el.status.textContent = enabled ? "On" : "Off";
  el.status.classList.toggle("on", enabled);
}

function renderSpeed(speed) {
  el.speed.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", parseFloat(b.dataset.speed) === speed);
  });
}

function save(patch) {
  chrome.storage.local.set(patch);
}

// Load current settings into the UI.
chrome.storage.local.get(DEFAULTS, (s) => {
  el.toggle.checked = s.enabled;
  renderStatus(s.enabled);
  renderSpeed(s.speed);
  el.skipSponsored.checked = s.skipSponsored;
  el.autoUnmute.checked = s.autoUnmute;
  el.skipLong.checked = s.skipLong;
  el.maxSeconds.value = s.maxSeconds;
  el.watchCap.checked = s.watchCap;
  el.capSeconds.value = s.capSeconds;
  el.arrowNav.checked = s.arrowNav;
});

// Keep UI in sync if the hotkey toggles auto-scroll while the popup is open.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.enabled) {
    el.toggle.checked = !!changes.enabled.newValue;
    renderStatus(!!changes.enabled.newValue);
  }
});

// --- wire controls ---
el.toggle.addEventListener("change", () => {
  save({ enabled: el.toggle.checked });
  renderStatus(el.toggle.checked);
});

el.speed.addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  const speed = parseFloat(btn.dataset.speed);
  save({ speed });
  renderSpeed(speed);
});

el.skipSponsored.addEventListener("change", () => save({ skipSponsored: el.skipSponsored.checked }));
el.autoUnmute.addEventListener("change", () => save({ autoUnmute: el.autoUnmute.checked }));
el.skipLong.addEventListener("change", () => save({ skipLong: el.skipLong.checked }));
el.watchCap.addEventListener("change", () => save({ watchCap: el.watchCap.checked }));
el.arrowNav.addEventListener("change", () => save({ arrowNav: el.arrowNav.checked }));
el.maxSeconds.addEventListener("change", () => {
  let n = parseInt(el.maxSeconds.value, 10);
  if (isNaN(n) || n < 5) n = 5;
  if (n > 600) n = 600;
  el.maxSeconds.value = n;
  save({ maxSeconds: n });
});
el.capSeconds.addEventListener("change", () => {
  let n = parseInt(el.capSeconds.value, 10);
  if (isNaN(n) || n < 3) n = 3;
  if (n > 600) n = 600;
  el.capSeconds.value = n;
  save({ capSeconds: n });
});

// --- capture / download the current reel ---
function setCaptureStatus(text, cls) {
  el.captureStatus.textContent = text;
  el.captureStatus.className = "sub-status" + (cls ? " " + cls : "");
}

function requestCapture(type, pendingText) {
  setCaptureStatus(pendingText);
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (!tab || !/^https:\/\/www\.instagram\.com\//.test(tab.url || "")) {
      setCaptureStatus("Open instagram.com/reels in this tab first.", "err");
      return;
    }
    chrome.tabs.sendMessage(tab.id, { type }, (resp) => {
      if (chrome.runtime.lastError || !resp) {
        setCaptureStatus("Couldn't reach the page. Reload the reel and try again.", "err");
        return;
      }
      if (!resp.ok) {
        setCaptureStatus(resp.error || "Failed.", "err");
        return;
      }
      setCaptureStatus("Saved to Downloads/InstagramReels ✓", "ok");
    });
  });
}

el.screenshotBtn.addEventListener("click", () => requestCapture("screenshotReel", "Capturing frame…"));
el.downloadBtn.addEventListener("click", () => requestCapture("downloadReel", "Fetching video…"));

// --- profile quick view ---
function fmt(n) {
  if (n == null) return "-";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return String(n);
}

function stat(value, label) {
  return `<div class="stat"><b>${fmt(value)}</b><span>${label}</span></div>`;
}

function renderProfile(p) {
  const verified = p.verified ? '<span class="badge">✔</span>' : "";
  const lock = p.private ? " 🔒" : "";
  el.profile.innerHTML = `
    <div class="pcard">
      <img id="ppic" alt="" />
      <div>
        <div class="pname">@${p.username}${verified}${lock}</div>
        <div class="pfull">${p.fullName || ""}</div>
      </div>
    </div>
    <div class="pstats">
      ${stat(p.posts, "Posts")}
      ${stat(p.followers, "Followers")}
      ${stat(p.following, "Following")}
    </div>
    ${p.bio ? `<div class="pbio">${p.bio.replace(/</g, "&lt;")}</div>` : ""}
  `;
  const img = document.getElementById("ppic");
  if (p.pic) {
    img.src = p.pic;
    img.onerror = () => (img.style.display = "none");
  } else {
    img.style.display = "none";
  }
}

el.loadProfile.addEventListener("click", () => {
  el.profile.innerHTML = '<p class="hint">Loading…</p>';
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (!tab || !/^https:\/\/www\.instagram\.com\//.test(tab.url || "")) {
      el.profile.innerHTML = '<p class="err">Open instagram.com/reels in this tab first.</p>';
      return;
    }
    chrome.tabs.sendMessage(tab.id, { type: "getCreatorProfile" }, (resp) => {
      if (chrome.runtime.lastError || !resp) {
        el.profile.innerHTML =
          '<p class="err">Couldn\'t reach the page. Reload the reel and try again.</p>';
        return;
      }
      if (!resp.ok) {
        el.profile.innerHTML = `<p class="err">${resp.error || "Failed to load profile."}</p>`;
        return;
      }
      renderProfile(resp.profile);
    });
  });
});
