/* Toddle Enhancement Extension — is a feature on? (MAIN world, document_start).
 *
 * The page-world half of settings-bridge.js. A feature is on when its switch
 * in the toolbar menu is on AND the licence allows it:
 *
 *   window.TEE_FEATURES.on("sidebar")         → true / false
 *   window.TEE_FEATURES.onChange(function () { ...re-check... })
 *
 * At start-up it reads the last state the bridge mirrored into localStorage,
 * so a page load does not wait for the extension; the bridge's message then
 * brings it up to date. Until any licence state is known, licensed features
 * are off — never on by default.
 */
(function () {
  "use strict";
  if (window.TEE_FEATURES) return;

  var MIRROR = "tee-settings"; // settings.js MIRROR
  var state = { settings: {}, features: null };
  var listeners = [];

  /** Pure: is `name` on in this state? (tested in test/page-settings.test.mjs) */
  function isOn(st, name) {
    var settings = (st && st.settings) || {};
    var features = st && st.features;
    if (settings[name] === false) return false; // switched off
    return !!(features && features[name] === true); // and licensed
  }

  if (window.__TEE_TEST_HOOK__) {
    window.__TEE_TEST_HOOK__({ isOn: isOn });
    return;
  }

  try {
    var saved = JSON.parse(window.localStorage.getItem(MIRROR) || "null");
    if (saved && typeof saved === "object") state = saved;
  } catch (e) {}

  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (ev.source !== window || !d || d.source !== "TEE_SETTINGS" || !d.state)
      return;
    state = d.state;
    listeners.forEach(function (fn) {
      try {
        fn();
      } catch (e) {}
    });
  });

  Object.defineProperty(window, "TEE_FEATURES", {
    value: Object.freeze({
      on: function (name) {
        return isOn(state, name);
      },
      onChange: function (fn) {
        listeners.push(fn);
      },
    }),
  });
})();
