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

  /* The mirror can only turn things off: a licensed feature is never on
     until the extension itself (settings-bridge.js) says so on this page
     load. A page script can write localStorage; it cannot know the secret. */
  try {
    var saved = JSON.parse(window.localStorage.getItem(MIRROR) || "null");
    if (saved && typeof saved === "object")
      state = { settings: saved.settings || {}, features: null };
  } catch (e) {}

  var NONCE = "";
  try {
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    for (var b = 0; b < bytes.length; b++)
      NONCE += (bytes[b] < 16 ? "0" : "") + bytes[b].toString(16);
    document.documentElement.setAttribute("data-tee-sn", NONCE);
  } catch (e) {
    NONCE = "";
  }

  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (ev.source !== window || !d || d.source !== "TEE_SETTINGS" || !d.state)
      return;
    if (!NONCE || d.nonce !== NONCE) return; // only the extension's bridge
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
