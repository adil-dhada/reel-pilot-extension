/* Background service worker — handles the keyboard command.
 * The hotkey (default Alt+Shift+A, rebindable at chrome://extensions/shortcuts)
 * flips the auto-scroll toggle. The content script and popup both react to the
 * chrome.storage change, so this is the single source of truth. */

chrome.commands.onCommand.addListener((command) => {
  if (command !== "toggle-autoscroll") return;
  chrome.storage.local.get({ enabled: false }, (data) => {
    chrome.storage.local.set({ enabled: !data.enabled });
  });
});

/* The content script can't call chrome.downloads directly, so it asks the
 * worker to save a resolved URL (a data: URL for screenshots, a CDN .mp4 URL
 * for reel downloads). */
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "download" && msg.url) {
    chrome.downloads.download({ url: msg.url, filename: msg.filename, saveAs: false });
  }
});
