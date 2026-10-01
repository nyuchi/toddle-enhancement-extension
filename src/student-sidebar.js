/* Toddle Enhancement Extension — the student snippet as a sidebar (MAIN world, document_start).
 *
 * Toddle shows a student's basics in a popover (its BasicAccessPoint) when you
 * hover a student's name. This turns that into a sidebar:
 *
 *  - Hover no longer opens it. A click does — and the click no longer jumps
 *    to the full profile page; the sidebar has a link for that.
 *  - It is docked to the right edge, full height, and stays until closed
 *    (×, Esc, or clicking the same student again). Clicking another student
 *    switches it.
 *  - Below Toddle's own content: the student's photo, grade, email and
 *    student ID; their family contacts with clickable emails; and their
 *    classes, each with its primary teacher — all from the shared roster
 *    (roster.js).
 *  - With student flags hidden, the alerts section stays hidden here too
 *    (flags.css), with an eye button to show them in this section only.
 *
 * It is still Toddle's own popover, with Toddle's content and actions. We only
 * decide when it opens and closes: Toddle opens it on the name's mouseover
 * and closes it on mouseout, so we keep the real hover events from reaching
 * Toddle and send it those two events ourselves.
 */
(function () {
  "use strict";
  if (window.__TEE_STUDENT_SIDEBAR__) return;
  window.__TEE_STUDENT_SIDEBAR__ = true;

  var TRIGGER = '[aria-label^="Show profile details for"]';
  var POPUP = '[class*="BasicAccessPoint__popupContainer"]';
  var ROOT = '[class*="BasicAccessPoint__accessPopoverRoot"]';
  var ALERTS = '[class*="StudentAlertsSection__studentAlertsSection"]';
  var OPEN_CLASS = "tee-sb-open";

  /* ================= pure helpers (tested in test/student-sidebar.test.mjs) ================= */

  /** The full profile, in the same programme as the page we are on. */
  function profileUrl(pathname, studentId) {
    var m = String(pathname || "").match(/^\/platform\/(\d+)/);
    if (!m || !studentId) return null;
    var id = encodeURIComponent(studentId);
    return (
      "/platform/" +
      m[1] +
      "/student-profile/" +
      id +
      "/overview?studentId=" +
      id
    );
  }

  if (window.__TEE_TEST_HOOK__) {
    window.__TEE_TEST_HOOK__({ profileUrl: profileUrl });
    return;
  }

  /* ================= open on click, not on hover ================= */

  /* The sidebar is a licensed feature with its own switch (page-settings.js).
     Off, Toddle's popover behaves exactly as Toddle made it. The flags eye
     button is free, and works in the plain popover too. */
  function sidebarOn() {
    return !!(window.TEE_FEATURES && window.TEE_FEATURES.on("sidebar"));
  }

  var letThrough = false; // true only while we dispatch our own events
  /* Toddle re-renders the row when its popover opens, replacing the name
     element, so the open student is remembered by its label, and the
     element looked up again when needed. */
  var openLabel = null;
  var studentId = null; // from the popover's own request, below

  [
    "mouseover",
    "mouseout",
    "pointerover",
    "pointerout",
    "focusin",
    "focusout",
  ].forEach(function (type) {
    window.addEventListener(
      type,
      function (e) {
        if (letThrough || !sidebarOn()) return;
        if (e.target && e.target.closest && e.target.closest(TRIGGER))
          e.stopImmediatePropagation();
      },
      true,
    );
  });

  /* While the sidebar is open, the pointer leaving it must not close it:
     a hover popover closes when the pointer leaves it, a sidebar does not.
     (Capture listeners see mouseleave too, though it does not bubble.) */
  ["mouseout", "mouseleave", "pointerout", "pointerleave"].forEach(
    function (type) {
      window.addEventListener(
        type,
        function (e) {
          if (letThrough || !openLabel || !sidebarOn()) return;
          if (e.target && e.target.closest && e.target.closest(POPUP))
            e.stopImmediatePropagation();
        },
        true,
      );
    },
  );

  function fire(el, type) {
    letThrough = true;
    try {
      el.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window,
          relatedTarget: document.body,
        }),
      );
    } finally {
      letThrough = false;
    }
  }

  function currentTrigger() {
    if (!openLabel) return null;
    var all = document.querySelectorAll(TRIGGER);
    for (var i = 0; i < all.length; i++)
      if (all[i].getAttribute("aria-label") === openLabel) return all[i];
    return null;
  }

  function close() {
    var t = currentTrigger();
    if (t) fire(t, "mouseout");
    openLabel = null;
    studentId = null;
    document.documentElement.classList.remove(OPEN_CLASS);
  }

  function open(trigger) {
    if (openLabel) close();
    openLabel = trigger.getAttribute("aria-label");
    document.documentElement.classList.add(OPEN_CLASS);
    fire(trigger, "mouseover");
  }

  window.addEventListener(
    "click",
    function (e) {
      var trigger = e.target && e.target.closest && e.target.closest(TRIGGER);
      if (!trigger || !sidebarOn()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (trigger.getAttribute("aria-label") === openLabel) close();
      else open(trigger);
    },
    true,
  );

  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && openLabel) close();
  });

  /* The popover's own request says which student it is showing, and for
     which academic year. */
  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      if (
        openLabel &&
        window.TEEQueries &&
        window.TEEQueries.isToddleGraphql(url) &&
        init &&
        typeof init.body === "string" &&
        init.body.indexOf("getUserAccessPointDetails") !== -1
      ) {
        var body = JSON.parse(init.body);
        (Array.isArray(body) ? body : [body]).forEach(function (op) {
          var v =
            op &&
            op.operationName === "getUserAccessPointDetails" &&
            op.variables;
          if (v && v.userType === "STUDENT" && v.id) {
            studentId = String(v.id);
            schedule();
          }
        });
      }
    } catch (e) {}
    return origFetch.apply(this, arguments);
  };

  /* ================= the student's details ================= */

  /* All of it comes from the shared roster (roster.js), which every feature
     uses for "this student's classes and teachers". */
  var DETAILS = {}; // studentId -> roster | "loading" | "error"

  function load(id) {
    if (DETAILS[id]) return;
    var roster = window.TEE_ROSTER;
    if (!roster) {
      DETAILS[id] = "error";
      return;
    }
    DETAILS[id] = "loading";
    roster
      .studentRoster(id)
      .then(
        function (r) {
          DETAILS[id] = r;
        },
        function () {
          DETAILS[id] = "error";
        },
      )
      .then(schedule);
  }

  /* ================= building the sidebar's additions ================= */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function mailto(address) {
    var a = el("a", "tee-sb-mail", address);
    a.href = "mailto:" + address;
    return a;
  }

  function section(title) {
    var s = el("div", "tee-sb-section");
    s.appendChild(el("div", "tee-sb-heading", title));
    return s;
  }

  function row(label, value) {
    var r = el("div", "tee-sb-row");
    r.appendChild(el("span", "tee-sb-label", label));
    var v = el("span", "tee-sb-value");
    if (value instanceof Node) v.appendChild(value);
    else v.textContent = value;
    r.appendChild(v);
    return r;
  }

  function renderBar(popup) {
    var bar = popup.querySelector(".tee-sb-bar");
    var href = profileUrl(window.location.pathname, studentId);
    if (!bar) {
      bar = el("div", "tee-sb-bar");
      var x = el("button", "tee-sb-close", "×");
      x.type = "button";
      x.title = "Close (Esc)";
      x.setAttribute("aria-label", "Close student sidebar");
      x.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        close();
      });
      bar.appendChild(x);
      /* popup > div > card > scroller > root: the bar goes at the top of the
         card, above the part that scrolls, so it is always in view. */
      var root = popup.querySelector(ROOT);
      var scroller = root && root.parentElement;
      var card = scroller && scroller.parentElement;
      if (card) card.insertBefore(bar, scroller);
      else popup.insertBefore(bar, popup.firstChild);
    }
    renderProfileButton(popup, href);
  }

  /* "Open full profile" sits where Toddle puts a student's actions, beside
     the name, when Toddle has not put its own there: an icon button to the
     left of Toddle's messaging button,
     wearing that button's own classes so it looks and behaves like Toddle's.
     Toddle re-renders the header, so this is re-applied on every render. */
  var PROFILE_ICON =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/>' +
    '<path d="M5.5 17c.6-1.8 2-2.8 3.5-2.8s2.9 1 3.5 2.8"/><path d="M15 10h3M15 13.5h3"/></svg>';
  function renderProfileButton(popup, href) {
    var actions = popup.querySelector(
      '[class*="BasicAccessPoint__accessPopoverActions"]',
    );
    var btn = popup.querySelector(".tee-sb-profile");
    /* Toddle shows its own "Open user profile" button for some students; then
       that is the way to the profile, and a second one would be a duplicate. */
    var toddles =
      actions &&
      actions.querySelector(
        '[aria-label="Open user profile"]:not(.tee-sb-profile)',
      );
    if (!actions || !href || toddles) {
      if (btn) btn.remove();
      return;
    }
    if (!btn || btn.parentElement !== actions) {
      if (btn) btn.remove();
      btn = document.createElement("a");
      var theirs = actions.querySelector("button");
      btn.className =
        "tee-sb-profile " + (theirs ? String(theirs.className) : "");
      btn.classList.remove("ant-dropdown-trigger");
      btn.innerHTML = PROFILE_ICON; // a fixed string, no data in it
      btn.title = "Open full profile";
      btn.setAttribute("aria-label", "Open full profile");
      actions.insertBefore(btn, actions.firstChild);
    }
    btn.href = href;
  }

  function renderDetails(root) {
    var box = root.querySelector(":scope > .tee-sb-details");
    var state = studentId ? DETAILS[studentId] : null;
    var key = studentId + ":" + (typeof state === "string" ? state : "ready");
    if (box && box.getAttribute("data-key") === key) return;
    if (box) box.remove();
    if (!studentId) return;
    if (!state) {
      load(studentId);
      state = DETAILS[studentId];
      key = studentId + ":" + (typeof state === "string" ? state : "ready");
    }
    box = el("div", "tee-sb-details");
    box.setAttribute("data-key", key);

    if (state === "loading" || state === "error") {
      box.appendChild(
        el(
          "div",
          "tee-sb-muted",
          state === "loading"
            ? "Loading details…"
            : "Could not load this student's details.",
        ),
      );
      root.appendChild(box);
      return;
    }

    var student = state.student;
    var names = window.TEE_ROSTER.names;

    /* About */
    var about = section("Student");
    if (student.photo) {
      var img = el("img", "tee-sb-photo");
      img.src = student.photo;
      img.alt = student.name ? "Photo of " + student.name : "Student photo";
      img.referrerPolicy = "no-referrer";
      about.appendChild(img);
    }
    /* One grade: the student's year group's. Shown with the year group
       ("Grade 12 · Class of 2027"); nothing when the school has none set. */
    if (student.grade || student.yearGroup)
      about.appendChild(
        row(
          "Grade",
          [student.grade, student.yearGroup].filter(Boolean).join(" · "),
        ),
      );
    if (student.email) about.appendChild(row("Email", mailto(student.email)));
    if (student.studentId)
      about.appendChild(row("Student ID", student.studentId));
    if (student.enrolled) about.appendChild(row("Enrolled", student.enrolled));
    box.appendChild(about);

    /* Contacts */
    var contacts = section("Contacts (" + student.contacts.length + ")");
    if (!student.contacts.length)
      contacts.appendChild(el("div", "tee-sb-muted", "None listed."));
    student.contacts.forEach(function (c) {
      var r = el("div", "tee-sb-contact");
      r.appendChild(el("div", "tee-sb-contact-name", c.name || "—"));
      if (c.email) r.appendChild(mailto(c.email));
      else r.appendChild(el("div", "tee-sb-muted", "No email"));
      contacts.appendChild(r);
    });
    box.appendChild(contacts);

    /* Classes */
    var classes = section("Classes (" + state.classes.length + ")");
    if (!state.classes.length)
      classes.appendChild(el("div", "tee-sb-muted", "No active classes."));
    state.classes.forEach(function (c) {
      var r = el("div", "tee-sb-class");
      var line = el("div", "tee-sb-class-title", c.title);
      var primary = names(c.primaryTeachers);
      if (primary) {
        var t = el("span", "tee-primary-teacher", primary);
        t.title = "Primary teacher";
        line.appendChild(t);
      }
      r.appendChild(line);
      if (c.course) r.appendChild(el("div", "tee-sb-muted", c.course));
      classes.appendChild(r);
    });
    box.appendChild(classes);

    root.appendChild(box);
  }

  /* Flags hidden: the alerts section stays hidden (flags.css) and gets an eye
     button that shows it here only. Toddle re-renders the section per
     student, so a reveal never carries over to the next one. */
  function renderFlagsToggle(root) {
    var alerts = root.querySelector(ALERTS);
    var toggle = root.querySelector(".tee-sb-flags");
    if (!alerts) {
      if (toggle) toggle.remove();
      return;
    }
    if (!toggle) {
      toggle = el("button", "tee-sb-flags");
      toggle.type = "button";
      toggle.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        var s = root.querySelector(ALERTS);
        if (!s) return;
        s.classList.toggle("tee-flags-revealed");
        paintToggle(toggle, s);
      });
      alerts.parentElement.insertBefore(toggle, alerts);
    }
    paintToggle(toggle, alerts);
  }

  /* Fixed markup from this file only — never anything from the page. */
  var EYE =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  var EYE_OFF =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a18 18 0 0 1-3.2 4M6.6 6.6C3.4 8.6 1 12 1 12s4 7 11 7a10.8 10.8 0 0 0 5.4-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

  function paintToggle(toggle, alerts) {
    var shown = alerts.classList.contains("tee-flags-revealed");
    if (toggle.getAttribute("data-shown") === String(shown)) return;
    toggle.setAttribute("data-shown", String(shown));
    toggle.innerHTML = (shown ? EYE_OFF : EYE) + "<span></span>";
    toggle.lastChild.textContent = shown ? "Hide flags" : "Show flags";
    toggle.title = shown
      ? "Hide this student's flags again"
      : "Show this student's flags here only — they stay hidden everywhere else";
  }

  /* ================= keep it all in step with Toddle's re-renders ================= */

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      sync();
    });
  }

  function sync() {
    var popup = document.querySelector(POPUP);
    var root = popup && popup.querySelector(ROOT);
    if (root) renderFlagsToggle(root); // free: sidebar or plain popover
    if (!sidebarOn()) {
      if (openLabel) close();
      return;
    }
    /* The page moved on: neither the student's name nor the popover is
       there any more. */
    if (openLabel && !popup && !currentTrigger()) close();
    if (!openLabel || !popup || !root) return;
    renderBar(popup);
    renderDetails(root);
  }

  function style() {
    var css = [
      /* docked: right edge, below Toddle's top bar, full height */
      "html." +
        OPEN_CLASS +
        " " +
        POPUP +
        "{position:fixed!important;top:48px!important;right:0!important;bottom:0!important;left:auto!important;" +
        "transform:none!important;width:400px!important;max-width:100vw!important;z-index:1000!important;" +
        "display:flex!important;flex-direction:column!important}",
      "html." +
        OPEN_CLASS +
        " " +
        POPUP +
        " > div{flex:1 1 auto!important;min-height:0!important;height:auto!important}",
      "html." +
        OPEN_CLASS +
        " " +
        POPUP +
        " > div > div{height:100%!important;max-height:none!important;max-width:none!important;" +
        "border-radius:0!important;box-shadow:-8px 0 24px rgba(0,0,0,.12)!important}",
      ".tee-sb-bar{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:8px 12px 8px 16px;" +
        "background:#fff;border-bottom:1px solid #e5e7eb;font-size:13px}",
      "[class*=BasicAccessPoint__accessPopoverActions]{display:flex;align-items:center;gap:8px}",
      ".tee-sb-profile{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}",
      ".tee-sb-close{border:0;background:transparent;font-size:20px;line-height:1;cursor:pointer;color:#6b7280;padding:2px 6px;border-radius:6px}",
      ".tee-sb-close:hover{background:#f3f4f6;color:#111827}",
      ".tee-sb-details{margin-top:8px}",
      ".tee-sb-section{margin-top:12px;padding-top:12px;border-top:1px solid #e5e7eb}",
      ".tee-sb-heading{font-weight:600;font-size:14px;margin-bottom:8px}",
      ".tee-sb-photo{display:block;width:96px;height:96px;border-radius:12px;object-fit:cover;margin-bottom:8px}",
      ".tee-sb-row{display:flex;gap:12px;font-size:13px;padding:3px 0}",
      ".tee-sb-label{flex:0 0 88px;color:#6b7280}",
      ".tee-sb-value{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}",
      ".tee-sb-mail{color:#4B0082;font-size:13px;overflow-wrap:anywhere}",
      ".tee-sb-contact{padding:5px 0}",
      ".tee-sb-contact-name{font-size:13px}",
      ".tee-sb-class{padding:5px 0}",
      ".tee-sb-class-title{font-size:13px}",
      ".tee-sb-muted{color:#6b7280;font-size:12px}",
      ".tee-primary-teacher{margin-left:8px;color:#6b7280;font-size:12px;white-space:nowrap}",
      /* the eye button only matters while flags are hidden */
      ".tee-sb-flags{display:none}",
      "html.gbx-hide-flags .tee-sb-flags{display:inline-flex;align-items:center;gap:6px;margin:4px 0 8px;padding:4px 8px;" +
        "border:1px solid #e5e7eb;border-radius:999px;background:#fff;color:#374151;font-size:12px;cursor:pointer}",
      "html.gbx-hide-flags .tee-sb-flags:hover{background:#f9fafb}",
    ].join("\n");
    var s = document.createElement("style");
    s.id = "tee-student-sidebar-style";
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  function start() {
    style();
    /* Any popover, sidebar or not, may need the flags button. */
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    if (window.TEE_FEATURES) window.TEE_FEATURES.onChange(schedule);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();
