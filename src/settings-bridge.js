/* Toddle Enhancement Extension — switches and licence into the page (ISOLATED world, document_start).
 *
 * Page-world scripts (courses-page.js, attendance-page.js) can read neither
 * chrome.storage nor the licence. This copies both into a localStorage mirror
 * they read at start-up —
 *
 *   { settings: { sidebar, teacherNames }, features: { sidebar, ... } }
 *
 * — and announces every change, so a switch flipped in the toolbar menu, or
 * a licence activated, takes effect at once without a reload. A feature runs
 * when its switch is on AND the licence allows it.
 *
 * It also sets up the home page's private channel (below), between
 * courses-page.js and app/features/home.
 */
(function () {
  "use strict";
  if (window.__TEE_SETTINGS_BRIDGE__ === true) return;
  window.__TEE_SETTINGS_BRIDGE__ = true;

  /* The home page's private channel. Its page half (courses-page.js, listed
     before this file in the manifest, both at document_start) is already
     listening; Toddle's own scripts have not run yet. Its end of the
     channel goes to it in an event dispatched synchronously, so only the
     listeners already there hear it, and nothing is posted on the window:
     a script that arrives later cannot overhear it, answer first or take
     the port. One that was in this window first can (a same-origin opener
     can set up a popup's window before it loads: SECURITY.md, "The honest
     limit"), so app/toddle/home/page-half.ts checks everything it hears
     again. This world's end is kept, as an own read-only property, for
     build/content/toddle.js, which starts at document_idle: messages wait
     on the port until it listens. */
  try {
    var channel = new MessageChannel();
    Object.defineProperty(window, "__TEE_HOME_PORT__", {
      value: channel.port1,
    });
    window.dispatchEvent(
      new MessageEvent("tee-home-port", { ports: [channel.port2] }),
    );
  } catch {}

  var S = window.TEESettings;
  var L = window.TEELicence;

  /* The page-world halves (page-settings.js, flags-page.js) each left a
     secret on <html> at document_start. Taken now, before any page script
     runs, and removed: our messages carry it, a page script's cannot. The
     flags one is kept here, in the extension's own world, for app/features/flags. */
  function take(attr) {
    var el = document.documentElement;
    var v = (el && el.getAttribute(attr)) || "";
    if (el) el.removeAttribute(attr);
    return v;
  }
  var NONCE = take("data-tee-sn");
  try {
    Object.defineProperty(window, "__TEE_FLAGS_NONCE__", {
      value: take("data-tee-fn"),
    });
  } catch {}
  var current = { settings: S.normalise(null), features: null };

  function publish() {
    try {
      window.localStorage.setItem(S.MIRROR, JSON.stringify(current));
    } catch {}
    if (!NONCE) return; // the page half is not listening for us
    window.postMessage(
      { source: "TEE_SETTINGS", state: current, nonce: NONCE },
      window.location.origin,
    );
  }

  try {
    chrome.storage.local.get([S.KEY, S.FLAGS_KEY], function (got) {
      current.settings = S.normalise(got && got[S.KEY]);
      publish();
      /* Student flags concealed, as stored: conceal them now, long before
         Toddle draws any, even where the page's own copy of the choice
         (tee-blur-flags) is out of date because it was changed with no
         Toddle tab open. Only ever conceals; app/features/flags decides
         the rest at document_idle. */
      if (
        got &&
        got[S.FLAGS_KEY] === true &&
        current.settings.enabled !== false &&
        document.documentElement
      )
        document.documentElement.classList.add("tee-conceal-flags");
    });
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === "local" && changes[S.KEY]) {
        current.settings = S.normalise(changes[S.KEY].newValue);
        publish();
      }
    });
  } catch {}

  /* The Toddle account in use, from the page half (with the secret), for
     the licence's "who it is for" check. licence.js keeps only a plain
     address. */
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (ev.source !== window || !d || d.source !== "TEE_VIEWER") return;
    if (!NONCE || d.nonce !== NONCE || typeof d.email !== "string") return;
    if (L && L.setViewer) L.setViewer(d.email);
  });

  if (L)
    L.onChange(function (state) {
      if (!state.ready) return;
      current.features = Object.assign({}, state.features);
      publish();
    });
})();
