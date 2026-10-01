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
  if (window.__TEE_SETTINGS_BRIDGE__) return;
  window.__TEE_SETTINGS_BRIDGE__ = true;

  var S = window.TEESettings;
  var L = window.TEELicence;
  var current = { settings: S.normalise(null), features: null };

  function publish() {
    try {
      window.localStorage.setItem(S.MIRROR, JSON.stringify(current));
    } catch (e) {}
    window.postMessage(
      { source: "TEE_SETTINGS", state: current },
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
  } catch (e) {}

  if (L)
    L.onChange(function (state) {
      if (!state.ready) return;
      current.features = Object.assign({}, state.features);
      publish();
    });
})();
