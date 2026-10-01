/* Licence page behaviour. The form itself is licence-form.js, shared with the
   welcome page. */
(function () {
  "use strict";

  var F = window.TEELicenceForm;
  var statusEl = document.getElementById("status");
  var removeEl = document.getElementById("remove");

  document.getElementById("buy").href = window.TEELicence.PURCHASE_URL;

  var say = F.bind({
    key: document.getElementById("key"),
    activate: document.getElementById("activate"),
    message: document.getElementById("message"),
    activated: "Activated. Reload any open Toddle tab to pick it up.",
  });

  removeEl.addEventListener("click", function () {
    window.TEELicence.clear();
    say("Licence removed from this machine.", true);
  });

  window.TEELicence.onChange(function (state) {
    F.renderStatus(statusEl, state, removeEl);
  });
})();
