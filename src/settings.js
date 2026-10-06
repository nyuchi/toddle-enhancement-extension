/* Toddle Enhancement Extension — the feature switches, defined once.
 *
 * Shared by the extension's own pages (app/pages: the menu and the welcome
 * page load it before their module) and the content-script bridge
 * (settings-bridge.js). Stored in chrome.storage.local under KEY. Student
 * flags keep their own long-standing key (gbxHideFlags, app/features/flags) and are not
 * part of this object.
 */
(function (root) {
  "use strict";

  var KEY = "teeSettings";
  /* Student flags' own key (app/features/flags), kept from when it meant
     "hide" (and then "blur"): it now means "conceal", true only once a
     teacher conceals flags; absent means shown. A teacher who had hidden or
     blurred flags keeps the choice, now as "conceal". */
  var FLAGS_KEY = "gbxHideFlags";
  var MIRROR = "tee-settings"; // the page-origin copy page-world scripts read

  /* Everything is on unless switched off.
   *
   * `enabled` is the master switch, and off means off: no columns, no CSV, no
   * sidebar, no teacher names, no My classes, and no flag concealing either. A
   * switch labelled "off" that still rewrites the page is a switch nobody
   * trusts, so this one does what it says. The toolbar menu warns about the flags
   * before turning it off, because that part is visible to a room. */
  var DEFAULTS = {
    enabled: true, // the master switch
    myClasses: true, // the My classes filter on the home page
    sidebar: true, // student name click opens the docked sidebar
    teacherNames: true, // primary teacher beside each class
    gradebook: true, // the gradebook toolbar: columns, table view, CSV
    attendance: true, // the Attendance dashboard's details under each name
  };

  /** A complete, known-good settings object from whatever was stored. */
  function normalise(stored) {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) {
      out[k] =
        stored && typeof stored[k] === "boolean" ? stored[k] : DEFAULTS[k];
    });
    /* Until 0.8.4 the Attendance dashboard's details answered to the
       teacher-names switch. A teacher who switched that off had switched
       them off too, and keeps them off until they choose otherwise. */
    if (
      stored &&
      typeof stored.attendance !== "boolean" &&
      stored.teacherNames === false
    )
      out.attendance = false;
    return out;
  }

  /** Is `name` switched on? The master switch beats every other answer, so
      this is the one place that has to be asked. (Tested in
      test/page-settings.test.mjs.) */
  function switchedOn(settings, name) {
    var s = settings || {};
    if (s.enabled === false) return false;
    if (name === "enabled") return s.enabled !== false;
    return s[name] !== false;
  }

  root.TEESettings = {
    KEY: KEY,
    FLAGS_KEY: FLAGS_KEY,
    MIRROR: MIRROR,
    DEFAULTS: DEFAULTS,
    normalise: normalise,
    switchedOn: switchedOn,
  };
})(typeof window !== "undefined" ? window : globalThis);
