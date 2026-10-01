/* The toolbar menu: version, licence, and the feature switches.
 *
 * Switches are saved to chrome.storage.local. Content scripts listen for
 * changes (flags.js for flags, settings-bridge.js for the rest), so a switch
 * takes effect on open Toddle tabs at once — no reload.
 */
(function () {
  "use strict";

  var FLAGS_KEY = "gbxHideFlags"; // flags.js
  var S = window.TEESettings;
  var L = window.TEELicence;

  var saved = S.normalise(null); // the stored switches, once read
  var licensed = false;

  var LINKS = {
    feedback: "https://learning.nyuchi.com/feedback",
    help: "https://learning.nyuchi.com/toddle-enhancement-extension",
  };

  function $(id) {
    return document.getElementById(id);
  }

  function openTab(url) {
    chrome.tabs.create({ url: url });
    window.close();
  }
  function openOptions() {
    chrome.runtime.openOptionsPage();
    window.close();
  }

  $("version").textContent = "Version " + chrome.runtime.getManifest().version;

  /* ---------- licence ---------- */

  function formatDate(d) {
    return d
      ? d.toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : "";
  }

  function renderLicence(state) {
    if (!state.ready) return;
    $("licence-dot").className = "dot " + (state.valid ? "on" : "off");
    $("licence-text").textContent = state.valid
      ? (state.plan === "org" ? "Organisation licence" : "Individual licence") +
        (state.expires ? " · until " + formatDate(state.expires) : "")
      : "Not licensed";
    $("licence-link").textContent = state.valid ? "Details" : "Enter a key";

    licensed = !!state.valid;
    paintLicensed();
    $("needs").hidden = licensed;
  }

  /* Without a licence the licensed switches show as off and cannot be
     changed; the teacher's own choice is kept and shown again once licensed. */
  function paintLicensed() {
    ["sidebar", "teacherNames"].forEach(function (id) {
      $(id).disabled = !licensed;
      $(id).checked = licensed && saved[id];
      $(id).closest(".switch").classList.toggle("locked", !licensed);
    });
  }

  /* ---------- switches ---------- */

  chrome.storage.local.get([FLAGS_KEY, S.KEY], function (got) {
    /* The switch shows flags; storage holds "hidden". Hidden unless a teacher
       chose to show them, as in flags.js. */
    $("flags").checked = got[FLAGS_KEY] === false;
    saved = S.normalise(got[S.KEY]);
    paintLicensed();
  });

  $("flags").addEventListener("change", function (e) {
    var o = {};
    o[FLAGS_KEY] = !e.target.checked;
    chrome.storage.local.set(o);
  });

  ["sidebar", "teacherNames"].forEach(function (id) {
    $(id).addEventListener("change", function () {
      chrome.storage.local.get([S.KEY], function (got) {
        var settings = S.normalise(got[S.KEY]);
        settings[id] = $(id).checked;
        saved = settings;
        var o = {};
        o[S.KEY] = settings;
        chrome.storage.local.set(o);
      });
    });
  });

  /* ---------- links ---------- */

  $("licence-link").addEventListener("click", function (e) {
    e.preventDefault();
    openOptions();
  });
  $("enter").addEventListener("click", function (e) {
    e.preventDefault();
    openOptions();
  });
  $("buy").addEventListener("click", function (e) {
    e.preventDefault();
    openTab(L ? L.PURCHASE_URL : LINKS.help);
  });
  $("feedback").addEventListener("click", function (e) {
    e.preventDefault();
    openTab(LINKS.feedback);
  });
  $("help").addEventListener("click", function (e) {
    e.preventDefault();
    openTab(LINKS.help);
  });

  if (L) L.onChange(renderLicence);
})();
