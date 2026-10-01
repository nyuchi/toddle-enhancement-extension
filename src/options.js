/* Licence page behaviour. */
(function () {
  "use strict";

  var statusEl = document.getElementById("status");
  var keyEl = document.getElementById("key");
  var activateEl = document.getElementById("activate");
  var removeEl = document.getElementById("remove");
  var messageEl = document.getElementById("message");
  var buyEl = document.getElementById("buy");

  buyEl.href = window.TEELicence.PURCHASE_URL;

  function formatDate(date) {
    if (!date) return "";
    return date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  function render(state) {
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

    if (state.valid) {
      detail.textContent =
        (state.plan === "org" ? "Organisation licence" : "Individual licence") +
        " for " +
        state.email +
        (state.expires ? ", until " + formatDate(state.expires) : "") +
        ".";
      removeEl.hidden = false;
    } else if (state.reason && state.reason !== "no key") {
      detail.textContent = state.reason;
      removeEl.hidden = false;
    } else {
      detail.textContent =
        "Hiding student flags and My classes work without a licence. The " +
        "gradebook columns, CSV export, student sidebar and primary teacher " +
        "names need one.";
      removeEl.hidden = true;
    }
    statusEl.appendChild(detail);
  }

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
        say("Activated. Reload any open Toddle tab to pick it up.", true);
      } else {
        say(state.reason, false);
      }
    });
  });

  removeEl.addEventListener("click", function () {
    window.TEELicence.clear();
    say("Licence removed from this machine.", true);
  });

  window.TEELicence.onChange(render);
})();
