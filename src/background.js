/* Toddle Enhancement Extension — the background worker.
 *
 * Its one job: when the extension is first installed, open the welcome page.
 * Not on an update, not on a browser update, not when a developer reloads it.
 *
 * Chrome only lets a background worker see the install, which is why this
 * file exists at all. It does nothing else — no network, no messages, no
 * storage, no timers, no other listeners — and test/closed-loop.test.mjs
 * holds it to that.
 */
chrome.runtime.onInstalled.addListener(function (details) {
  if (details && details.reason === "install")
    chrome.tabs.create({ url: chrome.runtime.getURL("src/welcome.html") });
});
