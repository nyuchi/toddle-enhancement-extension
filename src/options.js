/* Licence page behaviour. The form itself is licence-form.js, shared with the
   welcome page. */
(function () {
  "use strict";
  /* Never inside a frame: nothing may overlay this page or click on it. */
  if (window.top !== window.self) {
    document.documentElement.hidden = true;
    return;
  }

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
    if (
      !window.confirm(
        "Remove the licence from this browser? The licensed features stop until a key is entered again.",
      )
    )
      return;
    window.TEELicence.clear();
    say("Licence removed from this machine.", true);
  });

  window.TEELicence.onChange(function (state) {
    F.renderStatus(statusEl, state, removeEl);
  });
})();
