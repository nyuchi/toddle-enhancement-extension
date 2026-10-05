/* The licence form: paste a key, check it, store it. Shared by the licence
 * page (options.js) and the welcome page (welcome.js), so a key activates the
 * same way wherever it is entered. The checking itself is licence.js.
 */
(function () {
  "use strict";

  function formatDate(date) {
    if (!date) return "";
    return date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  /** Paint the licence state into `statusEl`; show `removeEl` when there is a
      key to remove. */
  function renderStatus(statusEl, state, removeEl) {
    statusEl.textContent = "";
    var line = document.createElement("p");
    line.className = "status-line";

    var dot = document.createElement("span");
    dot.className = "dot " + (state.valid ? "on" : "off");
    line.appendChild(dot);

    var label = document.createElement("span");
    label.textContent = state.valid ? "Licensed" : "Not licensed";
    line.appendChild(label);
    statusEl.appendChild(line);

    var detail = document.createElement("p");
    detail.className = "muted";
    detail.style.margin = "0.5rem 0 0";

    var removable = false;
    if (state.valid) {
      detail.textContent =
        (state.plan === "org" ? "Organisation licence" : "Individual licence") +
        " for " +
        state.email +
        (state.expires ? ", until " + formatDate(state.expires) : "") +
        "." +
        (state.binding === "unconfirmed"
          ? " Not yet checked against your Toddle account: it will be the next time you open Toddle."
          : "");
      removable = true;
    } else if (state.reason && state.reason !== "no key") {
      detail.textContent = state.reason;
      /* revoked: a way to ask why */
      if (state.revoked && state.support) {
        detail.appendChild(document.createTextNode(" "));
        var mail = document.createElement("a");
        mail.href = "mailto:" + state.support + "?subject=Revoked%20licence";
        mail.textContent = "Contact support";
        detail.appendChild(mail);
      }
      removable = true;
    } else {
      detail.textContent =
        "Hiding student flags and My classes work without a licence. The " +
        "gradebook columns, CSV export, student sidebar and primary teacher " +
        "names need one.";
    }
    if (removeEl) removeEl.hidden = !removable;
    statusEl.appendChild(detail);
  }

  /** Wire a key box, an Activate button and a message line.
      opts: {key, activate, message, activated: text shown on success}.
      Returns say(text, ok) for the page's own messages. */
  function bind(opts) {
    var keyEl = opts.key;
    var activateEl = opts.activate;
    var messageEl = opts.message;

    function say(text, ok) {
      messageEl.textContent = text;
      messageEl.className = "message " + (ok ? "ok" : "bad");
    }

    activateEl.addEventListener("click", function () {
      var key = keyEl.value.trim();
      if (!key) {
        say("Paste your licence key first.", false);
        return;
      }
      activateEl.disabled = true;
      say("Checking…", true);
      window.TEELicence.activate(key).then(function (state) {
        activateEl.disabled = false;
        if (state.valid) {
          keyEl.value = "";
          say(opts.activated, true);
          /* Straight to the onboarding page, unless this form IS that page —
             the caller says which (opts.isWelcome), because only it knows. */
          if (!opts.isWelcome) {
            try {
              chrome.runtime.sendMessage({ type: "TEE_OPEN_WELCOME" });
            } catch (e) {}
          }
        } else {
          say(state.reason, false);
        }
      });
    });

    return say;
  }

  window.TEELicenceForm = { bind: bind, renderStatus: renderStatus };
})();
