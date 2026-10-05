/* The toolbar menu: version, licence, the feature switches, and a feedback
 * form.
 *
 * Switches are saved to chrome.storage.local. Content scripts listen for
 * changes (flags.js for flags, settings-bridge.js for the rest), so a switch
 * takes effect on open Toddle tabs at once — no reload.
 *
 * Feedback is the extension's one connection outside Toddle. It goes to the
 * same Formspree form as learning.nyuchi.com/feedback, only when the person
 * presses Send, and carries only what they typed plus the extension's
 * version. test/closed-loop.test.mjs holds it to that.
 */
(function () {
  "use strict";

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

  var FLAGS_KEY = "gbxHideFlags"; // flags.js
  var S = window.TEESettings;
  var L = window.TEELicence;
  var VERSION = chrome.runtime.getManifest().version;

  var saved = S.normalise(null); // the stored switches, once read
  var licensed = false;
  var LICENSED_SWITCHES = ["sidebar", "teacherNames"];
  /* Free features with their own switch. Flags are not in here: they keep
     their own long-standing key (FLAGS_KEY), not teeSettings. */
  var FREE_SWITCHES = ["myClasses"];

  /* The product page: where a licence is bought when the licence code
     is not loaded. */
  var PRODUCT = "https://learning.nyuchi.com/toddle-enhancement-extension";
  /* Help: the "How to use" collection in Nyuchi's help centre. */
  var HELP =
    "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension";
  /* This version's release on GitHub, whose notes are its changelog: what
     changed in the version the teacher is running, not in the latest one.
     A staging patch's notes are written when it is tagged, a release to
     main's from its changelog section. */
  var CHANGELOG =
    "https://github.com/nyuchi/toddle-enhancement-extension/releases/tag/v" +
    VERSION;

  /* The website's form (learning.nyuchi.com/feedback), field for field. */
  var FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
  var FEEDBACK_SUBJECT = "Nyuchi Learning feedback";
  var MESSAGE_MIN = 3;
  var MESSAGE_MAX = 5000;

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

  $("version").textContent = "Version " + VERSION;
  $("version").addEventListener("click", function () {
    openTab(CHANGELOG);
  });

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
    /* a licence for another account, or revoked, says so in words */
    $("licence-text").textContent = state.valid
      ? (state.plan === "org" ? "Organisation licence" : "Individual licence") +
        (state.expires ? " · until " + formatDate(state.expires) : "")
      : (state.revoked || state.binding === "mismatch") && state.reason
        ? state.reason
        : "Not licensed";
    $("licence-link").textContent = state.valid
      ? "Licence details"
      : "Enter a licence key";

    licensed = !!state.valid;
    paintLicensed();
    $("needs").hidden = licensed;
  }

  /* Without a licence the licensed switches show as off and cannot be
     changed, and say so in words; the teacher's own choice is kept and shown
     again once licensed. */
  function paintLicensed() {
    var on = saved.enabled !== false;
    LICENSED_SWITCHES.forEach(function (id) {
      $(id).disabled = !licensed || !on;
      $(id).checked = licensed && saved[id];
      $(id + "-row").classList.toggle("locked", !licensed);
      $(id + "-lock").textContent = licensed ? "" : "Locked: needs a licence";
    });
    FREE_SWITCHES.forEach(function (id) {
      $(id).disabled = !on;
      $(id).checked = saved[id] !== false;
    });
    /* Switched off, every other switch is inert: it is the master switch that
       decides, and a menu that let you flip a switch with no effect would be
       lying about what it does. The flags switch goes with them, because off
       means off here (settings.js). */
    $("enabled").checked = on;
    $("flags").disabled = !on;
    ["free-heading", "licensed"].forEach(function (id) {
      var el = $(id);
      if (el) el.classList.toggle("off-dimmed", !on);
    });
  }

  /* ---------- switches ---------- */

  chrome.storage.local.get([FLAGS_KEY, S.KEY], function (got) {
    /* The switch shows flags; storage holds "hidden". Shown unless a teacher
       chose to hide them, as in flags.js — so anything that is not an
       explicit `true` means the switch is on. */
    $("flags").checked = got[FLAGS_KEY] !== true;
    saved = S.normalise(got[S.KEY]);
    paintLicensed();
  });

  $("flags").addEventListener("change", function (e) {
    var o = {};
    o[FLAGS_KEY] = !e.target.checked;
    chrome.storage.local.set(o);
  });

  LICENSED_SWITCHES.concat(FREE_SWITCHES, ["enabled"]).forEach(function (id) {
    $(id).addEventListener("change", function () {
      chrome.storage.local.get([S.KEY], function (got) {
        var settings = S.normalise(got[S.KEY]);
        settings[id] = $(id).checked;
        saved = settings;
        var o = {};
        o[S.KEY] = settings;
        chrome.storage.local.set(o);
        /* The master switch changes what every other row may do. */
        if (id === "enabled") paintLicensed();
      });
    });
  });

  /* ---------- links ---------- */

  $("licence-link").addEventListener("click", openOptions);
  $("enter").addEventListener("click", openOptions);
  $("buy").addEventListener("click", function () {
    openTab(L ? L.PURCHASE_URL : PRODUCT);
  });
  $("help").addEventListener("click", function () {
    openTab(HELP);
  });

  /* ---------- feedback ---------- */

  var sending = false;

  function showFeedback() {
    $("menu-view").hidden = true;
    $("feedback-view").hidden = false;
    $("fb-form").hidden = false;
    $("fb-thanks").hidden = true;
    $("fb-title").focus();
  }
  function showMenu() {
    $("feedback-view").hidden = true;
    $("menu-view").hidden = false;
    setStatus("", "");
    $("feedback").focus();
  }

  function setStatus(text, kind) {
    var el = $("fb-status");
    el.textContent = text;
    el.className = "status" + (kind ? " " + kind : "");
  }

  function fieldError(id, text) {
    var input = $("fb-" + id);
    var err = $("fb-" + id + "-error");
    err.textContent = text;
    err.hidden = !text;
    if (text) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }

  /* A plain check, the same one type="email" makes: something@something. */
  function looksLikeEmail(s) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  }

  /* What the person typed, checked. Returns null (and says why, beside the
     field) when it cannot be sent. */
  function readForm() {
    var topic = $("fb-topic").value;
    var message = $("fb-message").value.trim();
    var email = $("fb-email").value.trim();
    var first = null;

    if (message.length < MESSAGE_MIN) {
      fieldError(
        "message",
        message
          ? "Please write a little more: at least " +
              MESSAGE_MIN +
              " characters."
          : "Please write your feedback before sending.",
      );
      first = first || "message";
    } else if (message.length > MESSAGE_MAX) {
      fieldError(
        "message",
        "Please keep it under " + MESSAGE_MAX + " characters.",
      );
      first = first || "message";
    } else fieldError("message", "");

    if (email && !looksLikeEmail(email)) {
      fieldError(
        "email",
        "That email does not look right. Check it, or leave it empty.",
      );
      first = first || "email";
    } else fieldError("email", "");

    if (first) {
      $("fb-" + first).focus();
      return null;
    }
    return { topic: topic, message: message, email: email };
  }

  /* Exactly the website's fields, plus the version. The email only if one was
     typed. Nothing else: no Toddle data, no tab, no licence. */
  function feedbackBody(f) {
    var body = new FormData();
    body.append("_subject", FEEDBACK_SUBJECT);
    body.append("topic", f.topic);
    body.append("message", f.message);
    if (f.email) body.append("email", f.email);
    body.append("version", VERSION);
    return body;
  }

  function send(f) {
    return fetch(FEEDBACK_URL, {
      method: "POST",
      body: feedbackBody(f),
      headers: { Accept: "application/json" },
    });
  }

  function onSubmit(e) {
    e.preventDefault();
    if (sending) return;
    var f = readForm();
    if (!f) {
      setStatus("Please fix the highlighted field.", "bad");
      return;
    }
    sending = true;
    $("fb-send").disabled = true;
    $("fb-send").textContent = "Sending…";
    setStatus("Sending your feedback…", "");

    function done() {
      sending = false;
      $("fb-send").disabled = false;
      $("fb-send").textContent = "Send feedback";
    }

    return send(f)
      .then(function (res) {
        if (res.ok) {
          done();
          $("fb-form").reset();
          $("fb-form").hidden = true;
          $("fb-thanks").hidden = false;
          setStatus("Thank you. Your feedback was sent.", "ok");
          $("fb-thanks-title").focus();
          return;
        }
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (body) {
            var detail = Array.isArray(body && body.errors)
              ? body.errors
                  .map(function (x) {
                    return x && x.message;
                  })
                  .filter(Boolean)
                  .join(" ")
              : "";
            done();
            setStatus(
              detail || "That did not send. Please try again in a moment.",
              "bad",
            );
          });
      })
      .catch(function () {
        done();
        setStatus(
          "That did not send. You may be offline. Please try again.",
          "bad",
        );
      });
  }

  $("feedback").addEventListener("click", showFeedback);
  $("back").addEventListener("click", showMenu);
  $("fb-done").addEventListener("click", showMenu);
  $("fb-form").addEventListener("submit", onSubmit);
  /* An error clears as soon as the field is being fixed. */
  ["message", "email"].forEach(function (id) {
    $("fb-" + id).addEventListener("input", function () {
      if ($("fb-" + id + "-error").hidden) return;
      fieldError(id, "");
      setStatus("", "");
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("feedback-view").hidden) {
      e.preventDefault();
      showMenu();
    }
  });

  if (L) L.onChange(renderLicence);
})();
