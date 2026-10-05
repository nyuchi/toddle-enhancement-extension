/* The welcome page, opened once on install (background.js).
 *
 * The switches write to exactly the storage the extension already reads, the
 * same way the toolbar menu does (popup.js): student flags to
 * TEESettings.FLAGS_KEY, stored as "hidden"; the rest to TEESettings.KEY.
 * Content scripts listen for changes, so open Toddle tabs follow at once.
 *
 * The licence form is licence-form.js, shared with the licence page.
 */
(function () {
  "use strict";
  /* Never inside a frame: nothing may overlay this page or click on it. */
  if (window.top !== window.self) {
    document.documentElement.hidden = true;
    return;
  }

  /* Switch animations start with the first thing the person does (see the
     .interacted rules in the CSS). */
  ["pointerdown", "keydown"].forEach(function (type) {
    document.addEventListener(
      type,
      function () {
        document.documentElement.classList.add("interacted");
      },
      { once: true, capture: true },
    );
  });

  var S = window.TEESettings;
  var L = window.TEELicence;
  var F = window.TEELicenceForm;
  var LICENSED = ["sidebar", "teacherNames"];
  var NAMES = {
    flags: "Student flags",
    sidebar: "Student sidebar",
    teacherNames: "Primary teacher names",
  };

  var saved = S.normalise(null); // the stored switches, once read
  var licensed = false;

  function $(id) {
    return document.getElementById(id);
  }

  function confirmSaved(id, on) {
    var what =
      id === "flags"
        ? on
          ? "shown"
          : "hidden"
        : on
          ? "switched on"
          : "switched off";
    $("saved").textContent = "Saved. " + NAMES[id] + " " + what + ".";
  }

  /* Without a licence the licensed switches show as off and cannot be
     changed, with the reason in words; the teacher's own choice is kept and
     shown again once licensed. As in the toolbar menu. */
  function paintLicensed() {
    LICENSED.forEach(function (id) {
      $(id).disabled = !licensed;
      $(id).checked = licensed && saved[id];
      $(id + "-lock").hidden = licensed;
      $(id).closest(".pref").classList.toggle("locked", !licensed);
    });
  }

  chrome.storage.local.get([S.FLAGS_KEY, S.KEY], function (got) {
    /* The switch shows flags; storage holds "hidden". Shown unless a teacher
       chose to hide them, as in flags.js. */
    $("flags").checked = got[S.FLAGS_KEY] !== true;
    saved = S.normalise(got[S.KEY]);
    paintLicensed();
  });

  $("flags").addEventListener("change", function () {
    var show = $("flags").checked;
    var o = {};
    o[S.FLAGS_KEY] = !show;
    chrome.storage.local.set(o, function () {
      confirmSaved("flags", show);
    });
  });

  LICENSED.forEach(function (id) {
    $(id).addEventListener("change", function () {
      var on = $(id).checked;
      chrome.storage.local.get([S.KEY], function (got) {
        var settings = S.normalise(got[S.KEY]);
        settings[id] = on;
        saved = settings;
        var o = {};
        o[S.KEY] = settings;
        chrome.storage.local.set(o, function () {
          confirmSaved(id, on);
        });
      });
    });
  });

  /* ---------- licence ---------- */

  $("buy").href = L.PURCHASE_URL;

  F.bind({
    key: $("key"),
    activate: $("activate"),
    message: $("message"),
    activated:
      "Activated. The student sidebar and teacher names above are unlocked. " +
      "Reload any open Toddle tab to pick it up.",
    /* This page IS the onboarding page, so activating here must not open
       another copy of it. */
    isWelcome: true,
  });

  L.onChange(function (state) {
    F.renderStatus($("status"), state, null);
    licensed = !!state.valid;
    paintLicensed();
  });
})();
