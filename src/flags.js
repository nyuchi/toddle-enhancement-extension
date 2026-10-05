/* Toddle Standards Expander — student flags switch (ISOLATED world, document_idle).
 *
 *  - Mounts an icon toggle in Toddle's global header, just left of the
 *    "Learn and inspire" lightbulb, styled by borrowing that button's classes.
 *  - Persists the choice in chrome.storage.local (falls back to localStorage).
 *  - DOM-rendered flags (Toddle's StudentAlerts component, used on attendance,
 *    portfolio, assignment submissions, student profile, ...) are hidden by a
 *    class on <html> plus the rules in flags.css (re-declared here too).
 *  - Canvas grids are handled in the page world (flags-page.js); we tell it the
 *    state via window.postMessage({source:'GBX_FLAGS', ...}).
 */
(function () {
  "use strict";
  if (window.__GBX_FLAGS__) return;
  window.__GBX_FLAGS__ = true;

  var KEY = "gbxHideFlags"; // chrome.storage.local key
  var LS_KEY = "gbx-hide-flags"; // page-origin mirror, read by flags-page.js at document_start
  var HTML_CLASS = "gbx-hide-flags";
  var BTN_ID = "gbx-flags-toggle";
  var HEADER = '[data-test-id="globalHeaderWrapper-globalHeader-container"]';

  // Toddle's student-flag component. CSS-module hashes change per release, so
  // match on the stable "Component__part" prefix. (StudentAlertsWrapper__* also
  // wraps the student NAME, so it is deliberately not matched.)
  var FLAG_SELECTORS = [
    '[class*="StudentAlerts__container"]',
    '[class*="StudentAlerts__iconContainer"]',
    // Standards gradebook student headers use a different component, followed by a "•".
    '[class*="StudentAlertIcons__alertIconsWrapper"]',
    '[class*="StudentAlertIcons__alertIconsWrapper"] + [class*="__subLabelDot"]',
    // The alerts section in the student popover/sidebar — unless its eye
    // button (student-sidebar.js) revealed it for that one student.
    '[class*="StudentAlertsSection__studentAlertsSection"]:not(.tee-flags-revealed)',
  ];

  /* Flags are SHOWN unless a teacher has chosen to hide them.
   *
   * This was the other way round until 0.8.4, and the reason for the change is
   * worth keeping: a teacher who installs the extension and finds information
   * missing from their gradebook does not think "it is protecting my
   * students", they think the extension broke Toddle. Silently removing data
   * from a page the moment you are installed costs more trust than it buys,
   * and a teacher who has not yet been told the switch exists cannot make an
   * informed choice about it.
   *
   * So hiding is the deliberate act, the welcome page explains the switch
   * before the first lesson, and only an explicit "hidden" (true) hides. */
  var hidden = false;
  /* The master switch (settings.js `enabled`). Off means the extension
     touches nothing at all, so flag hiding stops and the toolbar button goes
     away — a switch labelled "off" that still rewrote the page would be a
     switch nobody could trust. Separate from `hidden` so the teacher's own
     flag choice survives being switched off and comes back with it. */
  var extensionOn = true;
  var seenGrids = [];

  /** Are flags being hidden right now? Both have to agree. */
  function hidingNow() {
    return extensionOn && hidden;
  }

  /* ---------- storage ---------- */
  function hasChromeStorage() {
    try {
      return !!(
        typeof chrome !== "undefined" &&
        chrome.storage &&
        chrome.storage.local &&
        chrome.runtime &&
        chrome.runtime.id
      );
    } catch (e) {
      return false;
    }
  }
  function mirror(v) {
    try {
      window.localStorage.setItem(LS_KEY, v ? "1" : "0");
    } catch (e) {}
  }
  /* Absent means shown, everywhere: the stored value only ever turns hiding
     ON. Written as an explicit test for the "hide" value rather than a
     negation, so the default cannot drift if the storage shape changes. */
  function load(cb) {
    var fallback = function () {
      var v = false;
      try {
        v = window.localStorage.getItem(LS_KEY) === "1";
      } catch (e) {}
      cb(v);
    };
    if (!hasChromeStorage()) return fallback();
    try {
      chrome.storage.local.get(KEY, function (r) {
        if (chrome.runtime.lastError) return fallback();
        cb(!!(r && r[KEY] === true));
      });
    } catch (e) {
      fallback();
    }
  }
  function save(v) {
    mirror(v);
    if (!hasChromeStorage()) return;
    try {
      var o = {};
      o[KEY] = !!v;
      chrome.storage.local.set(o);
    } catch (e) {}
  }

  /* ---------- hiding ---------- */
  function ensureHideStyle() {
    if (document.getElementById("gbx-flags-hide-style")) return;
    var s = document.createElement("style");
    s.id = "gbx-flags-hide-style";
    s.textContent =
      FLAG_SELECTORS.map(function (sel) {
        return "html." + HTML_CLASS + " " + sel;
      }).join(",\n") + "{display:none!important}";
    (document.head || document.documentElement).appendChild(s);
  }

  function tellPage(reason) {
    try {
      window.postMessage(
        {
          source: "GBX_FLAGS",
          type: "GBX_FLAGS_STATE",
          hidden: hidingNow(),
          /* the page half's secret (settings-bridge.js): only we can say */
          nonce: window.__TEE_FLAGS_NONCE__ || "",
          reason: reason || "state",
        },
        window.location.origin,
      );
    } catch (e) {}
  }

  function apply(reason) {
    var el = document.documentElement;
    if (hidingNow()) el.classList.add(HTML_CLASS);
    else el.classList.remove(HTML_CLASS);
    updateButton();
    tellPage(reason);
  }

  function setHidden(v, persist) {
    v = !!v;
    var changed = v !== hidden;
    hidden = v;
    if (persist) save(v);
    else mirror(v);
    if (changed || !persist) apply("state");
  }

  /* ---------- switch UI ---------- */
  var SVG_NS = "http://www.w3.org/2000/svg";
  // Flag glyph (100x100 grid, like Toddle's own icons) + a slash for the hidden state.
  var FLAG_PATH =
    "M21 8.5a3.5 3.5 0 0 1 3.5 3.5v2.2c5.9-3 12.3-3.4 19.4-.7 6.3 2.4 11.9 2.4 18.6-.6l6.9-3.1A3.5 3.5 0 0 1 74.3 13v40.5a3.5 3.5 0 0 1-2.1 3.2l-7.3 3.3c-8.4 3.8-16 3.8-23.9.8-6.3-2.4-11.6-2.2-16.5.9V88a3.5 3.5 0 1 1-7 0V12A3.5 3.5 0 0 1 21 8.5m3.5 14.1v30.6c6.3-2.8 12.9-2.8 19.6-.2 6.2 2.4 11.9 2.4 18.2-.4l5-2.3V18.4l-2 .9c-8.4 3.8-16 3.8-23.9.8-6.3-2.4-11.6-2.2-16.9.5";
  var SLASH_PATH =
    "M12.3 16.7a3.5 3.5 0 0 1 4.9-.4l69 58a3.5 3.5 0 1 1-4.5 5.4l-69-58a3.5 3.5 0 0 1-.4-5";

  function findLightbulb(header) {
    var sels = [
      'button[data-test-id$="-help-goToSelectedUtilityMenu"]',
      'button[aria-label="Learn and inspire"]',
      'button[title="Learn and inspire"]',
      'button[data-test-id*="utilityMenu"][data-test-id*="-help-"]',
    ];
    for (var i = 0; i < sels.length; i++) {
      var b = header.querySelector(sels[i]);
      if (b) return b;
    }
    return null;
  }
  function findIconGroup(header) {
    return (
      header.querySelector('[data-test-id$="validUtilityMenuItemsList"]') ||
      header.querySelector('[class*="UserUtilityMenu__infoIconsContainer"]') ||
      header.querySelector('[class*="UserMenuButton__menuContainer"]')
    );
  }

  function buildButton(template) {
    var b = document.createElement("button");
    b.id = BTN_ID;
    b.type = "button";
    b.setAttribute("data-gbx", "flags-toggle");
    b.setAttribute("aria-label", "Hide student flags");
    var tSvg = template && template.querySelector("svg");
    var svgClass =
      (tSvg && tSvg.getAttribute("class")) ||
      "fill-current w-5 h-5 icon-primary";
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("class", svgClass + " gbx-flag-icon");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var p1 = document.createElementNS(SVG_NS, "path");
    p1.setAttribute("fill-rule", "evenodd");
    p1.setAttribute("d", FLAG_PATH);
    p1.setAttribute("class", "gbx-flag-shape");
    var p2 = document.createElementNS(SVG_NS, "path");
    p2.setAttribute("d", SLASH_PATH);
    p2.setAttribute("class", "gbx-flag-slash");
    svg.appendChild(p1);
    svg.appendChild(p2);
    b.appendChild(svg);
    b.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      setHidden(!hidden, true);
    });
    return b;
  }

  function updateButton() {
    var b = document.getElementById(BTN_ID);
    if (!b) return;
    var label = hidden ? "Show student flags" : "Hide student flags";
    b.setAttribute("aria-pressed", hidden ? "true" : "false");
    b.setAttribute("title", label);
    b.setAttribute("aria-label", "Hide student flags");
    if (hidden) b.classList.add("gbx-flags-off");
    else b.classList.remove("gbx-flags-off");
  }

  function ensureButton() {
    /* Switched off: no button in Toddle's header. Removed rather than hidden,
       so "off" leaves no trace of us in the DOM. */
    if (!extensionOn) {
      var gone = document.getElementById(BTN_ID);
      if (gone && gone.parentNode) gone.parentNode.removeChild(gone);
      return;
    }
    var header = document.querySelector(HEADER);
    if (!header) return;
    var bulb = findLightbulb(header);
    var group = bulb ? bulb.parentNode : findIconGroup(header);
    if (!group) return;
    var b = document.getElementById(BTN_ID);
    if (b && bulb && b.nextElementSibling === bulb) return;
    if (b && !bulb && b.parentNode === group && group.firstElementChild === b)
      return;
    if (!b) b = buildButton(bulb);
    // Borrow the lightbulb's own classes so hover/focus/size match the header.
    var base = (bulb && bulb.getAttribute("class")) || "";
    b.setAttribute(
      "class",
      (base ? base + " " : "") +
        "gbx-flags-toggle" +
        (hidden ? " gbx-flags-off" : ""),
    );
    if (bulb) group.insertBefore(b, bulb);
    else group.insertBefore(b, group.firstChild);
    updateButton();
  }

  /* ---------- canvas grids appearing later ---------- */
  function checkGrids() {
    var hosts = document.querySelectorAll(".dvn-scroller");
    var alive = [],
      fresh = false;
    for (var i = 0; i < hosts.length; i++) {
      alive.push(hosts[i]);
      if (seenGrids.indexOf(hosts[i]) === -1) fresh = true;
    }
    seenGrids = alive;
    if (fresh && hidingNow()) tellPage("grid");
  }

  /* ---------- observe SPA re-renders (debounced) ---------- */
  var timer = null;
  function tick() {
    timer = null;
    try {
      ensureButton();
    } catch (e) {}
    try {
      checkGrids();
    } catch (e) {}
    if (hidingNow() && !document.documentElement.classList.contains(HTML_CLASS))
      document.documentElement.classList.add(HTML_CLASS);
  }
  function schedule() {
    if (!timer) timer = setTimeout(tick, 150);
  }

  window.addEventListener("message", function (ev) {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    var d = ev.data;
    if (d && d.source === "GBX_FLAGS_PAGE" && d.type === "GBX_FLAGS_HELLO")
      tellPage("grid");
  });

  /* ---------- the master switch ---------- */

  /* settings.js owns the key and the default; read here rather than imported,
     because flags.js also runs where TEESettings is not loaded. The default
     is on, so a storage failure leaves the extension working. */
  var SETTINGS_KEY = "teeSettings";

  function setExtensionOn(on) {
    var next = on !== false;
    if (next === extensionOn) return;
    extensionOn = next;
    apply("master");
    schedule();
  }

  if (hasChromeStorage()) {
    try {
      chrome.storage.local.get(SETTINGS_KEY, function (r) {
        if (chrome.runtime.lastError) return;
        var st = r && r[SETTINGS_KEY];
        setExtensionOn(!st || st.enabled !== false);
      });
    } catch (e) {}
  }

  if (hasChromeStorage() && chrome.storage.onChanged) {
    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== "local") return;
        if (changes[KEY]) setHidden(!!changes[KEY].newValue, false);
        if (changes[SETTINGS_KEY]) {
          var st = changes[SETTINGS_KEY].newValue;
          setExtensionOn(!st || st.enabled !== false);
        }
      });
    } catch (e) {}
  }

  ensureHideStyle();
  load(function (v) {
    hidden = !!v;
    mirror(hidden);
    apply("state");
    tick();
  });
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
