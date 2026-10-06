/* Toddle Enhancement Extension — switches and licence into the page (ISOLATED world, document_start).
 *
 * Page-world scripts (courses-page.js, student-sidebar.js) can read neither
 * chrome.storage nor the licence. This copies both into a localStorage mirror
 * they read at start-up —
 *
 *   { settings: { sidebar, teacherNames }, features: { sidebar, ... } }
 *
 * — and announces every change, so a switch flipped in the toolbar menu, or
 * a licence activated, takes effect at once without a reload. A feature runs
 * when its switch is on AND the licence allows it.
 */
(function () {
  "use strict";
  if (window.__TEE_SETTINGS_BRIDGE__ === true) return;
  window.__TEE_SETTINGS_BRIDGE__ = true;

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
  /* The home page half's (courses-page.js), for app/features/home. */
  try {
    Object.defineProperty(window, "__TEE_HOME_NONCE__", {
      value: take("data-tee-hn"),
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
    chrome.storage.local.get([S.KEY], function (got) {
      current.settings = S.normalise(got && got[S.KEY]);
      publish();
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
