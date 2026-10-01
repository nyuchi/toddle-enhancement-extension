/* Toddle Enhancement Extension — the feature switches, defined once.
 *
 * Shared by the toolbar menu (popup.js) and the content-script bridge
 * (settings-bridge.js). Stored in chrome.storage.local under KEY. Student
 * flags keep their own long-standing key (gbxHideFlags, flags.js) and are not
 * part of this object.
 */
(function (root) {
  "use strict";

  var KEY = "teeSettings";
  /* Student flags' own key (flags.js). It holds "hidden", so showing flags is
     stored as false. Absent means hidden. */
  var FLAGS_KEY = "gbxHideFlags";
  var MIRROR = "tee-settings"; // the page-origin copy page-world scripts read

  /* Everything is on unless switched off. */
  var DEFAULTS = {
    sidebar: true, // student name click opens the docked sidebar
    teacherNames: true, // primary teacher beside each class
  };

  /** A complete, known-good settings object from whatever was stored. */
  function normalise(stored) {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) {
      out[k] =
        stored && typeof stored[k] === "boolean" ? stored[k] : DEFAULTS[k];
    });
    return out;
  }

  root.TEESettings = {
    KEY: KEY,
    FLAGS_KEY: FLAGS_KEY,
    MIRROR: MIRROR,
    DEFAULTS: DEFAULTS,
    normalise: normalise,
  };
})(typeof window !== "undefined" ? window : globalThis);
