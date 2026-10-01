/* Toddle Enhancement Extension — the background worker.
 *
 * Two jobs, nothing else:
 *  1. When the extension is first installed, open the welcome page. Not on
 *     an update, not on a browser update, not when a developer reloads it.
 *  2. When the extension's own gradebook toolbar asks (a message from this
 *     extension, nobody else's), open the licence page. The licence page is
 *     not reachable from any web page, so it cannot be framed or probed.
 *
 * No network, no storage, no timers, no other listeners — and
 * test/closed-loop.test.mjs holds it to that.
 */
chrome.runtime.onInstalled.addListener(function (details) {
  if (details && details.reason === "install")
    chrome.tabs.create({ url: chrome.runtime.getURL("src/welcome.html") });
});

chrome.runtime.onMessage.addListener(function (message, sender) {
  if (!sender || sender.id !== chrome.runtime.id) return;
  if (message && message.type === "GBX_OPEN_OPTIONS")
    chrome.runtime.openOptionsPage();
});
