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
 *
 * Some pages have no popover: on the Attendance dashboard (every tab) the
 * avatar opens nothing and, on the Students tab, the name goes straight to
 * the profile. There the sidebar is the extension's own panel, in the same
 * place and with the same details: the student's name (from the avatar's
 * label), their grade, the "Open full profile" button, and the roster block
 * below. It shows no flags: it asks Toddle for none. Who it is comes from the
 * props React keeps above the avatar (an `id` with `userType` "student" or
 * "staff"). The same panel stands in on any other page where a click brings
 * no popover.
 *
 * A class in the sidebar (or the "Now:" line under a name on the dashboard,
 * attendance-page.js) opens the class view: the block it is in now, the
 * primary teacher, the parent course, the room, and every teacher on the
 * class, each with their email and a message button. On the dashboard a
 * teacher's avatar (the Periods tab's "Teacher responsible") opens the same
 * view for that row's class, or a card for the teacher when there is no
 * class to show.
 */
(function () {
  "use strict";
  if (window.__TEE_STUDENT_SIDEBAR__) return;
  window.__TEE_STUDENT_SIDEBAR__ = true;

  var TRIGGER = '[aria-label^="Show profile details for"]';
  var POPUP = '[class*="BasicAccessPoint__popupContainer"]';
  var ROOT = '[class*="BasicAccessPoint__accessPopoverRoot"]';
  var ACTIONS = '[class*="BasicAccessPoint__accessPopoverActions"]';
  var ALERTS = '[class*="StudentAlertsSection__studentAlertsSection"]';
  /* The Attendance dashboard's Students tab: avatar and name side by side. */
  var DASH =
    '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
  /* attendance-page.js's "Now: <class> · <teacher>" line under a name. */
  var NOW_LINE = ".tee-dash-now[data-tee-class]";
  var OPEN_CLASS = "tee-sb-open";
  var PANEL_WAIT_MS = 800; // no popover by then: show our own panel
  var MSG_CLASS_KEY = "tee-msg-button-class"; // Toddle's messaging button look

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

  function propsOf(f) {
    var p = f && (f.memoizedProps || f.pendingProps);
    return p && typeof p === "object" ? p : null;
  }

  /** Who an avatar is, from the props React keeps above it: the nearest
      component with `userType` "student" or "staff" and a numeric `id`. */
  function personFromFiber(fiber) {
    for (var f = fiber, depth = 0; f && depth < 15; f = f.return, depth++) {
      var p = propsOf(f);
      var type = p && String(p.userType).toLowerCase();
      if (
        (type === "student" || type === "staff") &&
        /^\d+$/.test(String(p.id))
      )
        return { id: String(p.id), type: type };
    }
    return null;
  }

  function studentIdFromFiber(fiber) {
    var who = personFromFiber(fiber);
    return who && who.type === "student" ? who.id : null;
  }

  /** The class a row is about, from the props of a component above the
      avatar: a `course` or `class` object with a numeric id (Toddle calls
      classes courses), or a `courseId` / `classId`. null when none. */
  function classFromFiber(fiber) {
    for (var f = fiber, depth = 0; f && depth < 40; f = f.return, depth++) {
      var p = propsOf(f);
      if (!p) continue;
      var c = p.course || p.class || p.courseDetails;
      if (c && typeof c === "object" && /^\d+$/.test(String(c.id)))
        return { id: String(c.id), title: c.title || c.name || "" };
      var id = p.courseId != null ? p.courseId : p.classId;
      if (id != null && /^\d+$/.test(String(id)))
        return { id: String(id), title: "" };
    }
    return null;
  }

  /** "Show profile details for Moyo, Alex" -> "Moyo, Alex". */
  function nameFromLabel(label) {
    return String(label || "")
      .replace(/^Show profile details for\s*/, "")
      .trim();
  }

  /** Every teacher on a class, primary first, each marked. */
  function teacherList(entry) {
    var primary = (entry && entry.primaryTeachers) || [];
    var all = (entry && entry.teachers) || [];
    var isPrimary = {};
    primary.forEach(function (t) {
      isPrimary[t.id] = true;
    });
    var out = primary.map(function (t) {
      var also = all.filter(function (a) {
        return a.id === t.id;
      })[0];
      return {
        id: t.id,
        name: t.name || (also && also.name) || "",
        email: t.email || (also && also.email) || "",
        primary: true,
      };
    });
    all.forEach(function (t) {
      if (!isPrimary[t.id])
        out.push({
          id: t.id,
          name: t.name,
          email: t.email || "",
          primary: false,
        });
    });
    return out;
  }

  function clockText(minutes) {
    var h = Math.floor(minutes / 60),
      m = minutes % 60;
    return (
      ((h + 11) % 12) +
      1 +
      ":" +
      (m < 10 ? "0" : "") +
      m +
      (h < 12 ? " am" : " pm")
    );
  }

  /** The block the student is in at `minutes` (after midnight), from their
      day ({ periods, marks }, roster.js parseNow): the block, its times,
      its class and the mark; null outside every block. */
  function pickNow(day, minutes) {
    var list = (day && day.slots) || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (
        p.start != null &&
        p.end != null &&
        p.start < p.end &&
        minutes >= p.start &&
        minutes < p.end
      )
        return blockOf(p, day.marks);
    }
    return null;
  }

  /** A timetable slot as the sidebar shows it. */
  function blockOf(p, marks) {
    return {
      label: p.label || "",
      time:
        p.start != null && p.end != null
          ? clockText(p.start) + " – " + clockText(p.end)
          : "",
      start: p.start,
      end: p.end,
      course: p.course || null,
      room: p.room || "",
      teachers: p.teachers || [],
      mark: (marks && marks[p.periodId]) || null,
    };
  }

  /** Today's slots for the Today tab, each with "past", "now" or "later". */
  function todayList(day, minutes) {
    return ((day && day.slots) || []).map(function (p) {
      var b = blockOf(p, day.marks);
      b.when =
        p.end != null && minutes >= p.end
          ? "past"
          : p.start != null && minutes >= p.start
            ? "now"
            : "later";
      return b;
    });
  }

  /** Age in whole years on `today` (a Date, local), from a date of birth:
      "YYYY-MM-DD", "YYYY-MM-DDT…", or "DD/MM/YYYY". null if unreadable. */
  function ageOn(dob, today) {
    var s = String(dob || "").trim();
    var y, m, d, hit;
    if ((hit = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/))) {
      y = +hit[1];
      m = +hit[2];
      d = +hit[3];
    } else if ((hit = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
      d = +hit[1];
      m = +hit[2];
      y = +hit[3];
    } else return null;
    var check = new Date(y, m - 1, d);
    if (
      check.getFullYear() !== y ||
      check.getMonth() !== m - 1 ||
      check.getDate() !== d
    )
      return null;
    var age = today.getFullYear() - y;
    var tm = today.getMonth() + 1,
      td = today.getDate();
    /* a 29 February birthday counts from 1 March in other years */
    if (tm < m || (tm === m && td < d)) age--;
    return age >= 0 && age < 120 ? age : null;
  }

  /** A school setting's value from Toddle's Apollo cache (entries whose key
      ends with the setting's name), JSON quotes taken off; null if absent. */
  function settingIn(entries, name) {
    if (!entries || typeof entries !== "object") return null;
    var keys = Object.keys(entries);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.slice(-name.length) !== name) continue;
      var e = entries[k];
      if (!e || typeof e.value !== "string") continue;
      var v = e.value.trim();
      if (/^".*"$/.test(v)) {
        try {
          v = String(JSON.parse(v));
        } catch (x) {}
      }
      return v.trim();
    }
    return null;
  }

  function localDay(date) {
    var p = function (n) {
      return (n < 10 ? "0" : "") + n;
    };
    return (
      date.getFullYear() +
      "-" +
      p(date.getMonth() + 1) +
      "-" +
      p(date.getDate())
    );
  }

  /** The academic year in a Toddle request body, as Toddle sends it:
      academicYearIds: ["1"] / "1", or academicYearId: "1". */
  function yearInBody(body) {
    var m = String(body || "").match(
      /"academicYearIds?"\s*:\s*\[?\s*"?(\d{1,30})"?/,
    );
    return m ? m[1] : null;
  }

  /* ---------- messaging a teacher: the one place to change ---------- */

  /* Toddle's own chat with one person, started the way Toddle's popover
     starts it: its message menu tells Toddle's store whose chat to open and
     to bring the messaging tray out, and Toddle's messaging widget opens
     (or creates) that personal chat itself. These two actions, nothing
     else, and only when someone clicks a message button: never on their
     own. Never a family channel (isFamilyChannel: false). */
  /* A person's chat (a teacher, the student, one family member) by their
     id; a student's family channel by the student's id, with
     isFamilyChannel. Every button is offered: Toddle's chat applies the
     school's own messaging rules when it opens. */
  function chatActions(userId, familyChannel) {
    return [
      {
        type: "SET_MESSAGING_USER_ID login",
        payload: { id: String(userId), isFamilyChannel: !!familyChannel },
      },
      { type: "SET_GLOBAL_TRAY_RETRACTED_STATE login", payload: false },
    ];
  }

  /** Toddle's store, from the React tree under its root: the first
      component (react-redux's Provider) with a `store` that can getState
      and dispatch. Breadth-first, a bounded walk. */
  function storeFromFiber(rootFiber, limit) {
    return findInTree(rootFiber, limit, function (p) {
      var st = p.store;
      return st &&
        typeof st.getState === "function" &&
        typeof st.dispatch === "function"
        ? st
        : null;
    });
  }

  /** Breadth-first through React's tree: the first thing `pick` finds in a
      component's props. Bounded. */
  function findInTree(rootFiber, limit, pick) {
    var queue = rootFiber ? [rootFiber] : [];
    for (var seen = 0; queue.length && seen < (limit || 3000); seen++) {
      var f = queue.shift();
      var p = propsOf(f);
      var hit = p && pick(p);
      if (hit) return hit;
      if (f.child) queue.push(f.child);
      if (f.sibling) queue.push(f.sibling);
    }
    return null;
  }

  /** Toddle's Apollo client (ApolloProvider's), for the school's settings
      it already loaded. */
  function clientFromFiber(rootFiber, limit) {
    return findInTree(rootFiber, limit, function (p) {
      var c = p.client;
      return c && c.cache && typeof c.cache.extract === "function" ? c : null;
    });
  }

  /* ---------- the school's additional profile fields ---------- */

  var ORDINALS = [
    "First",
    "Second",
    "Third",
    "Fourth",
    "Fifth",
    "Sixth",
    "Seventh",
    "Eighth",
  ];

  /** The labels of the 8 additional profile fields, from the school's
      settings in Toddle's Apollo cache (entries ending
      "::StudentProfileThirdAdditionalFieldLabel", their `value`, sometimes
      JSON-quoted): i18n keys like "studentProfileFields:student_group". */
  function fieldLabels(entries) {
    var out = ["", "", "", "", "", "", "", ""];
    if (!entries || typeof entries !== "object") return out;
    Object.keys(entries).forEach(function (k) {
      var e = entries[k];
      var m = k.match(
        /StudentProfile(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth)AdditionalFieldLabel$/,
      );
      if (!m || !e || typeof e.value !== "string") return;
      var v = e.value.trim();
      if (/^".*"$/.test(v)) {
        try {
          v = String(JSON.parse(v));
        } catch (x) {}
      }
      out[ORDINALS.indexOf(m[1])] = v.trim();
    });
    return out;
  }

  /** "studentProfileFields:room_number" -> "Room number". */
  function labelText(key) {
    var name = String(key || "")
      .split(":")
      .pop();
    if (name === "student_group") return "Student Group";
    var words = name.replace(/_/g, " ").trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
  }

  /* Only these are shown: the others may hold phone numbers or ids. The
     profile's room number is the student's home room (elementary classes
     stay in one); the room for a block comes from the timetable. */
  var SHOWN_FIELDS = ["student_group", "room_number"];

  /** The fields to show: [{ label, value }], found by their label (schools
      put them in different slots), in SHOWN_FIELDS order. */
  function shownFields(labels, values) {
    var out = [];
    SHOWN_FIELDS.forEach(function (want) {
      for (var i = 0; i < 8; i++) {
        var key = (labels && labels[i]) || "";
        var v = values && values[i];
        if (key.split(":").pop() === want && v) {
          out.push({ label: labelText(key), value: String(v) });
          return;
        }
      }
    });
    return out;
  }

  /** Is this Toddle's store, with messaging in it? */
  function chatReady(state) {
    var login = state && state.login;
    return !!(
      login &&
      typeof login === "object" &&
      ("messagingChatId" in login || "isGlobalTrayEnabled" in login)
    );
  }

  /** What a message button does: Toddle's chat, else an email (only when
      Toddle's store is not found), else nothing (no button). */
  function messageTarget(user, inToddle) {
    if (!user) return null;
    var label = user.family
      ? "Message the family of " + user.name
      : "Message " + user.name;
    if (inToddle) return { kind: "toddle", label: label };
    if (user.email && !user.family)
      return {
        kind: "email",
        label: "Email " + user.name,
        href: "mailto:" + user.email,
      };
    return null;
  }

  if (window.__TEE_TEST_HOOK__) {
    window.__TEE_TEST_HOOK__({
      profileUrl: profileUrl,
      personFromFiber: personFromFiber,
      studentIdFromFiber: studentIdFromFiber,
      classFromFiber: classFromFiber,
      nameFromLabel: nameFromLabel,
      teacherList: teacherList,
      clockText: clockText,
      pickNow: pickNow,
      todayList: todayList,
      settingIn: settingIn,
      ageOn: ageOn,
      yearInBody: yearInBody,
      messageTarget: messageTarget,
      chatActions: chatActions,
      storeFromFiber: storeFromFiber,
      chatReady: chatReady,
      clientFromFiber: clientFromFiber,
      fieldLabels: fieldLabels,
      labelText: labelText,
      shownFields: shownFields,
    });
    return;
  }

  /* ================= open on click, not on hover ================= */

  /* The sidebar is a licensed feature with its own switch (page-settings.js).
     Off, Toddle's popover behaves exactly as Toddle made it. The flags eye
     button is free, and works in the plain popover too. */
  function sidebarOn() {
    return !!(window.TEE_FEATURES && window.TEE_FEATURES.on("sidebar"));
  }

  function onDashboard() {
    return /\/attendance-dashboard(\/|$)/.test(window.location.pathname);
  }

  var letThrough = false; // true only while we dispatch our own events
  /* Toddle re-renders the row when its popover opens, replacing the name
     element, so the open student is remembered by its label, and the
     element looked up again when needed. */
  var openLabel = null;
  var studentId = null; // from the popover's own request, below, or React
  var mode = null; // "popover": Toddle's, docked; "panel": our own
  var panelTimer = null;
  var returnFocus = null; // where focus goes back to when the panel closes
  /* null: the student. Or { kind: "class", classId, title, block, back }
     or { kind: "staff", user }. */
  var view = null;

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

  function fiberOf(node) {
    var key = Object.keys(node).filter(function (k) {
      return k.indexOf("__reactFiber$") === 0;
    })[0];
    return key ? node[key] : null;
  }

  /* Who this avatar is, as React holds it: { id, type } or null. */
  function personOf(trigger) {
    var f = fiberOf(trigger);
    return f ? personFromFiber(f) : null;
  }

  /* switching: true when another student opens straight after, so focus
     goes to the new panel rather than back to the page. */
  function close(switching) {
    clearTimeout(panelTimer);
    var t = currentTrigger();
    if (mode === "popover" && t) fire(t, "mouseout");
    var panel = document.querySelector(".tee-sb-panel");
    if (panel) {
      var hadFocus = panel.contains(document.activeElement);
      panel.remove();
      var back = returnFocus && returnFocus.isConnected ? returnFocus : t;
      if (!switching && hadFocus && back && back.focus) back.focus();
    }
    var popup = document.querySelector(POPUP);
    if (popup) popup.removeAttribute("data-tee-view");
    openLabel = null;
    studentId = null;
    mode = null;
    view = null;
    returnFocus = null;
    document.documentElement.classList.remove(OPEN_CLASS);
  }

  function open(trigger, from, who) {
    if (openLabel) close(true);
    openLabel = trigger.getAttribute("aria-label");
    returnFocus =
      (from && from.closest && from.closest("a,button,[tabindex]")) || trigger;
    /* The dashboard has no popover: our panel at once. */
    if (who && (onDashboard() || trigger.closest(DASH)))
      return openPanel(trigger, who);
    mode = "popover";
    document.documentElement.classList.add(OPEN_CLASS);
    fire(trigger, "mouseover");
    /* Elsewhere, Toddle's popover asks for its student at once (studentId,
       below). Nothing asked and nothing shown after a moment: this page
       has no popover, so show ours. */
    var label = openLabel;
    panelTimer = setTimeout(function () {
      if (openLabel !== label || mode !== "popover" || studentId) return;
      if (document.querySelector(POPUP)) return;
      var t = currentTrigger();
      var w = t && personOf(t);
      if (w) openPanel(t, w);
    }, PANEL_WAIT_MS);
  }

  window.addEventListener(
    "click",
    function (e) {
      var target = e.target && e.target.closest ? e.target : null;
      if (!target || !sidebarOn()) return;
      var trigger = target.closest(TRIGGER);
      /* On the dashboard's Students tab the name beside the avatar opens it
         too, instead of going to the profile: only inside that one
         avatar-and-name container, nothing else in the row. */
      if (!trigger) {
        var dash = target.closest(DASH);
        trigger = dash && dash.querySelector(TRIGGER);
      }
      if (!trigger) return;
      var who = personOf(trigger);
      /* There, without a student id there is nothing to show: Toddle's
         own click stands. */
      if (trigger.closest(DASH) && !(who && who.type === "student")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      /* "Now: <class>" under a name: that student, in the class view. */
      var now = target.closest(NOW_LINE);
      if (now) {
        if (trigger.getAttribute("aria-label") !== openLabel)
          open(trigger, target, who);
        return showClass(lineClass(now));
      }
      if (trigger.getAttribute("aria-label") === openLabel) close();
      else open(trigger, target, who);
    },
    true,
  );

  window.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !openLabel) return;
    if (view && view.back) backToStudent();
    else close();
  });

  /* The popover's own request says which student it is showing, and for
     which academic year. */
  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      /* Which academic year Toddle is showing, from its own requests: the
         sidebar's "Now" asks for that year's timetable. */
      if (
        init &&
        typeof init.body === "string" &&
        window.TEEQueries &&
        window.TEEQueries.isToddleGraphql(url)
      ) {
        var year = yearInBody(init.body);
        if (year) rememberYear(year);
      }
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
          if (mode === "popover" && v && v.userType === "STUDENT" && v.id) {
            studentId = String(v.id);
            schedule();
          }
        });
      }
    } catch (e) {}
    return origFetch.apply(this, arguments);
  };

  /* ================= where the student is now ================= */

  var YEAR_KEY = "tee-academic-year";
  var YEAR = null;
  function rememberYear(y) {
    if (YEAR === y) return;
    YEAR = y;
    try {
      window.localStorage.setItem(YEAR_KEY, y);
    } catch (e) {}
  }
  function academicYear() {
    if (YEAR) return YEAR;
    try {
      var y = window.localStorage.getItem(YEAR_KEY);
      if (y && /^\d+$/.test(y)) YEAR = y;
    } catch (e) {}
    return YEAR;
  }
  function programmeId() {
    var m = window.location.pathname.match(/^\/platform\/(\d+)/);
    return m ? m[1] : null;
  }

  var DAYS = {}; // studentId:day:bucket -> day | "loading" | "error"
  var LAST_DAY = {}; // studentId:day -> the latest day loaded, or "none"

  /* Which timetable the school uses: its Toddle2.0Timetable setting, in
     Toddle's Apollo cache. Not found: the older one (enrolledPeriodsV2). */
  function timetableV3() {
    try {
      var client = clientFromFiber(reactRoot(), 3000);
      return (
        !!client &&
        settingIn(client.cache.extract(), "Toddle2.0Timetable") === "true"
      );
    } catch (e) {
      return false;
    }
  }

  /* The student's day (today's slots and marks), from the roster's day
     query, which needs the academic year Toddle is showing: unknown, null
     (no guess). One request per student, kept two minutes. */
  function dayFor(id) {
    var roster = window.TEE_ROSTER;
    var ay = academicYear(),
      cp = programmeId();
    if (!roster || !roster.studentDay || !ay || !cp) return null;
    var day = localDay(new Date());
    var key = id + ":" + day + ":" + Math.floor(Date.now() / 120000);
    if (!DAYS[key]) {
      DAYS[key] = "loading";
      roster
        .studentDay(id, day, ay, cp, timetableV3())
        .then(
          function (r) {
            DAYS[key] = r;
            LAST_DAY[id + ":" + day] = r;
          },
          function () {
            DAYS[key] = "error";
            if (!LAST_DAY[id + ":" + day]) LAST_DAY[id + ":" + day] = "none";
          },
        )
        .then(schedule);
    }
    var d = LAST_DAY[id + ":" + day];
    return d === "none" ? "error" : d || "loading";
  }

  function minutesNow() {
    var now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  /* The block the student is in now: from today's timetable; without it
     (the academic year not known yet), on the dashboard, from what its
     Students tab already loaded (attendance-page.js). */
  function nowFor(id) {
    var d = dayFor(id);
    if (d && typeof d === "object") return pickNow(d, minutesNow());
    if (d === null && typeof window.TEE_ATTENDANCE_NOW === "function") {
      var n = window.TEE_ATTENDANCE_NOW(id);
      if (n) {
        n.room = "";
        n.teachers = [];
        n.fromDashboard = true;
      }
      return n || null;
    }
    return null;
  }

  /* The timetabled teacher(s); from the dashboard's data, which has none,
     the class's primary teacher. */
  function slotTeachers(n) {
    if (n.teachers && n.teachers.length)
      return window.TEE_ROSTER.names(n.teachers);
    if (!n.fromDashboard || !n.course) return "";
    var info = CLASS_INFO[n.course.id];
    if (!info) loadClass(n.course.id);
    return info && typeof info === "object"
      ? window.TEE_ROSTER.names(info.primaryTeachers)
      : "";
  }

  function openSlot(n) {
    showClass({
      classId: n.course.id,
      title: n.course.title,
      block: {
        label: n.label,
        time: n.time,
        start: n.start,
        room: n.room,
        teachers: n.teachers,
      },
    });
  }

  /* The "Now" card beside the student's photo: the mark for the block
     they are in, and where that is (block, class, the timetable's room,
     the timetabled teacher). Nothing outside school hours. */
  function renderNow(root) {
    var slot = root.querySelector(".tee-sb-nowslot");
    if (!slot) return;
    var n = studentId ? nowFor(studentId) : null;
    var cls = n && n.course;
    var teacher = n ? slotTeachers(n) : "";
    var key = JSON.stringify([n, teacher]);
    if (slot.getAttribute("data-key") === key) return;
    slot.setAttribute("data-key", key);
    slot.textContent = "";
    if (!n) return;

    var card = el("div", "tee-sb-nowcard");
    card.appendChild(el("div", "tee-sb-nowhead", "Now"));
    if (n.mark) {
      var chip = el("span", "tee-sb-chip", n.mark.label);
      if (n.mark.color) chip.style.borderLeftColor = n.mark.color;
      chip.title = "Attendance for this block";
      card.appendChild(chip);
    } else
      card.appendChild(
        el("div", "tee-sb-muted tee-sb-unmarked", "Not marked yet"),
      );

    var where = el(cls ? "button" : "div", "tee-sb-where");
    where.appendChild(
      el(
        "div",
        "tee-sb-where-block",
        [n.label, n.time].filter(Boolean).join(" · "),
      ),
    );
    if (cls) where.appendChild(el("div", "tee-sb-where-class", cls.title));
    if (n.room) {
      /* the timetable slot's room, as the school names it */
      var r = el("div", "tee-sb-muted tee-sb-room", n.room);
      r.title = "Room";
      where.appendChild(r);
    }
    if (teacher) where.appendChild(el("div", "tee-sb-muted", teacher));
    if (cls) {
      where.type = "button";
      where.title = "This class now: its teachers, their emails, the room";
      where.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openSlot(n);
      });
    }
    card.appendChild(where);
    slot.appendChild(card);
  }

  /* ---------- Classes: Today and All, as tabs ---------- */

  var CLASS_TAB = "today"; // remembered while the page is open

  function setTab(section, which, focus) {
    CLASS_TAB = which;
    var tabs = section.querySelectorAll("[role=tab]");
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute("data-tab") === which;
      tabs[i].setAttribute("aria-selected", String(on));
      tabs[i].tabIndex = on ? 0 : -1;
      if (on && focus) tabs[i].focus();
    }
    var panels = section.querySelectorAll("[role=tabpanel]");
    for (var j = 0; j < panels.length; j++)
      panels[j].hidden = panels[j].getAttribute("data-tab") !== which;
  }

  var tabSeq = 0;
  function classTabs(allPanel) {
    var section = el("div", "tee-sb-section tee-sb-classes");
    var heading = el("div", "tee-sb-heading", "Classes");
    section.appendChild(heading);
    var list = el("div", "tee-sb-tabs");
    list.setAttribute("role", "tablist");
    list.setAttribute("aria-label", "Classes");
    var n = ++tabSeq;
    [
      ["today", "Today"],
      ["all", "All"],
    ].forEach(function (t) {
      var b = el("button", "tee-sb-tab", t[1]);
      b.type = "button";
      b.id = "tee-sb-tab-" + t[0] + "-" + n;
      b.setAttribute("role", "tab");
      b.setAttribute("data-tab", t[0]);
      b.setAttribute("aria-controls", "tee-sb-panel-" + t[0] + "-" + n);
      b.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        setTab(section, t[0], false);
      });
      b.addEventListener("keydown", function (e) {
        if (
          e.key !== "ArrowLeft" &&
          e.key !== "ArrowRight" &&
          e.key !== "Home" &&
          e.key !== "End"
        )
          return;
        e.preventDefault();
        var next =
          e.key === "Home"
            ? "today"
            : e.key === "End"
              ? "all"
              : t[0] === "today"
                ? "all"
                : "today";
        setTab(section, next, true);
      });
      list.appendChild(b);
    });
    section.appendChild(list);
    var today = el("div", "tee-sb-tabpanel tee-sb-todayslot");
    var all = allPanel;
    [
      ["today", today],
      ["all", all],
    ].forEach(function (p) {
      p[1].setAttribute("role", "tabpanel");
      p[1].setAttribute("data-tab", p[0]);
      p[1].id = "tee-sb-panel-" + p[0] + "-" + n;
      p[1].setAttribute("aria-labelledby", "tee-sb-tab-" + p[0] + "-" + n);
      p[1].classList.add("tee-sb-tabpanel");
      section.appendChild(p[1]);
    });
    setTab(section, CLASS_TAB, false);
    return section;
  }

  /* The Today tab: today's slots in time order, the current one marked,
     past ones muted. Each opens its class, labelled with its block. */
  function renderToday(root) {
    var panel = root.querySelector(
      ":scope > .tee-sb-details .tee-sb-todayslot",
    );
    if (!panel || !studentId) return;
    var d = dayFor(studentId);
    var list = d && typeof d === "object" ? todayList(d, minutesNow()) : null;
    var key = JSON.stringify([
      d === null ? "unknown" : typeof d === "string" ? d : "ready",
      list,
    ]);
    if (panel.getAttribute("data-key") === key) return;
    var focused = panel.contains(document.activeElement)
      ? document.activeElement.getAttribute("data-slot")
      : null;
    panel.setAttribute("data-key", key);
    panel.textContent = "";
    if (!list) {
      panel.appendChild(
        el(
          "div",
          "tee-sb-muted",
          d === "loading"
            ? "Loading today…"
            : "Today's timetable is not available here yet.",
        ),
      );
      return;
    }
    if (!list.length) {
      panel.appendChild(el("div", "tee-sb-muted", "No classes today"));
      return;
    }
    var ol = el("ol", "tee-sb-today");
    list.forEach(function (b, i) {
      var li = el("li", "tee-sb-slot tee-sb-slot-" + b.when);
      var item = el(b.course ? "button" : "div", "tee-sb-slotbtn");
      item.setAttribute("data-slot", String(i));
      if (b.course) item.setAttribute("data-class-id", b.course.id);
      if (b.when === "now") li.setAttribute("aria-current", "time");
      var line = el("div", "tee-sb-slot-when");
      line.appendChild(el("span", "tee-sb-slot-block", b.label || "—"));
      if (b.time) line.appendChild(el("span", "tee-sb-slot-time", b.time));
      if (b.when === "now") line.appendChild(el("span", "tee-sb-badge", "Now"));
      item.appendChild(line);
      if (b.course)
        item.appendChild(el("div", "tee-sb-slot-class", b.course.title));
      var more = [b.room, window.TEE_ROSTER.names(b.teachers)]
        .filter(Boolean)
        .join(" · ");
      if (more)
        item.appendChild(el("div", "tee-sb-muted tee-sb-slot-more", more));
      if (b.course) {
        item.type = "button";
        item.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          openSlot(b);
        });
      }
      li.appendChild(item);
      ol.appendChild(li);
    });
    panel.appendChild(ol);
    if (focused != null) {
      var again = panel.querySelector('[data-slot="' + focused + '"]');
      if (again) again.focus();
    }
  }

  /* ================= the student's details ================= */

  /* All of it comes from the shared roster (roster.js), which every feature
     uses for "this student's classes and teachers". */
  var DETAILS = {}; // studentId -> roster | "loading" | "error"
  var CLASS_INFO = {}; // classId -> class entry | "loading" | "error"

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

  /* A class's teachers, emails and slots. A class the student's roster
     already brought is not asked for again (roster.js keeps it). */
  function loadClass(id) {
    if (CLASS_INFO[id]) return;
    var roster = window.TEE_ROSTER;
    if (!roster) {
      CLASS_INFO[id] = "error";
      return;
    }
    CLASS_INFO[id] = "loading";
    roster
      .classTeachers([id])
      .then(
        function (byId) {
          CLASS_INFO[id] = byId[id] || "error";
        },
        function () {
          CLASS_INFO[id] = "error";
        },
      )
      .then(schedule);
  }

  /* A teacher's email, from any class already loaded. */
  function knownStaff(id) {
    var found = null;
    function look(entry) {
      if (found || !entry || typeof entry !== "object") return;
      teacherList(entry).forEach(function (t) {
        if (!found && t.id === id && t.email) found = t;
      });
    }
    Object.keys(CLASS_INFO).forEach(function (k) {
      look(CLASS_INFO[k]);
    });
    Object.keys(DETAILS).forEach(function (k) {
      var d = DETAILS[k];
      if (d && typeof d === "object") d.classes.forEach(look);
    });
    return found;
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

  function closeButton() {
    var x = el("button", "tee-sb-close", "×");
    x.type = "button";
    x.title = "Close (Esc)";
    x.setAttribute("aria-label", "Close student sidebar");
    x.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      close();
    });
    return x;
  }

  function renderBar(popup) {
    var bar = popup.querySelector(".tee-sb-bar");
    var href = profileUrl(window.location.pathname, studentId);
    if (!bar) {
      bar = el("div", "tee-sb-bar");
      bar.appendChild(closeButton());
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
  var MESSAGE_ICON =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/></svg>';

  function renderProfileButton(popup, href) {
    var actions = popup.querySelector(ACTIONS);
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

  /* Toddle's messaging button, beside a name in its popover: its classes
     are remembered so a teacher's message button looks the same, also on
     pages with no popover. */
  function learnMessageButton(popup) {
    var b = popup.querySelector(ACTIONS + " [aria-haspopup=menu]");
    if (!b) return;
    try {
      var cls = String(b.className);
      if (window.localStorage.getItem(MSG_CLASS_KEY) !== cls)
        window.localStorage.setItem(MSG_CLASS_KEY, cls);
    } catch (e) {}
  }

  function reactRoot() {
    var rootEl = document.getElementById("root");
    if (!rootEl) return null;
    var key = Object.keys(rootEl).filter(function (k) {
      return k.indexOf("__reactContainer$") === 0;
    })[0];
    return key ? rootEl[key] : null;
  }

  var STORE = null;
  function toddleStore() {
    if (STORE) return STORE;
    STORE = storeFromFiber(reactRoot(), 3000);
    return STORE;
  }

  /* The additional fields' labels: read from Toddle's Apollo cache (no
     request), once found. None found: no fields shown. */
  var LABELS = null;
  function profileFieldLabels() {
    if (LABELS) return LABELS;
    try {
      var client = clientFromFiber(reactRoot(), 3000);
      var labels = client ? fieldLabels(client.cache.extract()) : null;
      if (labels && labels.some(Boolean)) LABELS = labels;
      return labels;
    } catch (e) {
      return null;
    }
  }

  function canChatInToddle(user) {
    if (!user || !/^\d+$/.test(String(user.id))) return false;
    try {
      var st = toddleStore();
      return !!st && chatReady(st.getState());
    } catch (e) {
      return false;
    }
  }

  /* Only ever called from a click on a message button. */
  function openToddleChat(user) {
    if (!canChatInToddle(user)) return false;
    var st = toddleStore();
    chatActions(user.id, user.family).forEach(function (action) {
      st.dispatch(action);
    });
    return true;
  }

  function messageButton(user) {
    var target = messageTarget(user, canChatInToddle(user));
    if (!target) return null;
    var learned = "";
    try {
      learned = window.localStorage.getItem(MSG_CLASS_KEY) || "";
    } catch (e) {}
    var b = document.createElement(target.kind === "email" ? "a" : "button");
    b.className = "tee-sb-msg " + (learned || "tee-sb-iconbtn");
    b.classList.remove("ant-dropdown-trigger");
    b.innerHTML = MESSAGE_ICON; // a fixed string, no data in it
    b.title = target.label;
    b.setAttribute("aria-label", target.label);
    if (target.kind === "email") b.href = target.href;
    else {
      b.type = "button";
      b.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        /* Toddle's chat gone since the button was drawn: email instead. */
        if (!openToddleChat(user) && user.email)
          window.location.href = "mailto:" + user.email;
      });
    }
    return b;
  }

  function renderDetails(root) {
    renderDetailsBox(root);
    if (!view) {
      renderNow(root);
      renderToday(root);
      renderHomeroom(root);
    }
  }

  var HOMEROOM = {}; // studentId:year -> [advisor] | "loading" | "error"

  /* "Homeroom advisor": name, email and message button for each; nothing
     when there is none, or the academic year is not known yet. */
  function renderHomeroom(root) {
    var slot = root.querySelector(
      ":scope > .tee-sb-details .tee-sb-homeroomslot",
    );
    var roster = window.TEE_ROSTER;
    var ay = academicYear();
    if (!slot || !studentId || !roster || !roster.studentHomeroom || !ay)
      return;
    var key = studentId + ":" + ay;
    if (!HOMEROOM[key]) {
      HOMEROOM[key] = "loading";
      roster
        .studentHomeroom(studentId, ay)
        .then(
          function (list) {
            HOMEROOM[key] = list;
          },
          function () {
            HOMEROOM[key] = "error";
          },
        )
        .then(schedule);
    }
    var list = Array.isArray(HOMEROOM[key]) ? HOMEROOM[key] : [];
    var sig = JSON.stringify(list);
    if (slot.getAttribute("data-key") === sig) return;
    slot.setAttribute("data-key", sig);
    slot.textContent = "";
    if (!list.length) return;
    var value = el("div", "tee-sb-advisors");
    list.forEach(function (t) {
      var one = el("div", "tee-sb-advisor");
      var top = el("div", "tee-sb-person");
      top.appendChild(el("span", "tee-sb-advisor-name", t.name || "—"));
      var msg = messageButton(t);
      if (msg) top.appendChild(msg);
      one.appendChild(top);
      if (t.email) one.appendChild(mailto(t.email));
      value.appendChild(one);
    });
    slot.appendChild(
      row(list.length > 1 ? "Homeroom advisors" : "Homeroom advisor", value),
    );
  }

  function renderDetailsBox(root) {
    if (view) return renderView(root);
    var box = root.querySelector(":scope > .tee-sb-details");
    var state = studentId ? DETAILS[studentId] : null;
    var key =
      "s:" + studentId + ":" + (typeof state === "string" ? state : "ready");
    if (box && box.getAttribute("data-key") === key) return;
    if (box) box.remove();
    if (!studentId) return;
    if (!state) {
      load(studentId);
      state = DETAILS[studentId];
      key =
        "s:" + studentId + ":" + (typeof state === "string" ? state : "ready");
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

    /* In Toddle's docked popover, its own avatar and grade line step aside
       (they show the division's grades, not the student's): one photo,
       larger, the year group's grade, and where the student is now. In our
       panel these sit in its header (openPanel). Each thing once. */
    if (mode === "popover") {
      var hero = el("div", "tee-sb-hero");
      hero.appendChild(avatar(student.photo, nameFromLabel(openLabel)));
      var col = el("div", "tee-sb-who");
      var g = gradeLine(student);
      if (g) col.appendChild(el("div", "tee-sb-sub tee-sb-grade", g));
      col.appendChild(el("div", "tee-sb-nowslot"));
      hero.appendChild(col);
      box.appendChild(hero);
    }
    var about = section("Student");
    /* The homeroom advisor (renderHomeroom: it needs the academic year). */
    about.appendChild(el("div", "tee-sb-homeroomslot"));
    /* The school's Student Group and Room number, when it has them. */
    shownFields(profileFieldLabels(), student.additional).forEach(function (f) {
      about.appendChild(row(f.label, f.value));
    });
    if (student.email) about.appendChild(row("Email", mailto(student.email)));
    if (student.studentId)
      about.appendChild(row("Student ID", student.studentId));
    if (student.enrolled) about.appendChild(row("Enrolled", student.enrolled));
    box.appendChild(about);

    /* Contacts (the profile's contact information): relationship, phones,
       email. The family channel's message button by the heading; a
       contact's own beside their name, when they have a family account. */
    var contacts = section("Contacts (" + student.contacts.length + ")");
    var family = messageButton({
      id: studentId,
      name: nameFromLabel(openLabel) || student.name,
      family: true,
    });
    if (family) contacts.firstChild.appendChild(family);
    if (!student.contacts.length)
      contacts.appendChild(el("div", "tee-sb-muted", "None listed."));
    student.contacts.forEach(function (c) {
      contacts.appendChild(contactRow(c));
    });
    box.appendChild(contacts);
    /* Family accounts no contact above stands for. */
    var accounts = student.familyAccounts || [];
    if (accounts.length) {
      var fam = section("Family accounts (" + accounts.length + ")");
      accounts.forEach(function (c) {
        fam.appendChild(contactRow(c));
      });
      box.appendChild(fam);
    }

    /* Classes, in two tabs: Today (the timetable, renderToday) and All.
       Each class opens the class view. */
    var classes = el("div", "tee-sb-allclasses");
    if (!state.classes.length)
      classes.appendChild(el("div", "tee-sb-muted", "No active classes."));
    state.classes.forEach(function (c) {
      var r = el("div", "tee-sb-class");
      var line = el("div", "tee-sb-class-title");
      var link = el("button", "tee-sb-classlink", c.title);
      link.type = "button";
      link.setAttribute("data-class-id", c.id);
      link.title = "This class: its teachers, their emails, the room";
      var primary = names(c.primaryTeachers);
      if (primary) {
        var t = el("span", "tee-primary-teacher", primary);
        t.title = "Primary teacher";
        link.appendChild(t);
      }
      link.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        showClass({ classId: c.id, title: c.title, block: blockFor(c.id) });
      });
      line.appendChild(link);
      r.appendChild(line);
      if (c.course) r.appendChild(el("div", "tee-sb-muted", c.course));
      classes.appendChild(r);
    });
    box.appendChild(classTabs(classes));

    root.appendChild(box);
  }

  /* "Grade 12 · Class of 2027": the year group's; nothing when unset. */
  function gradeLine(student) {
    if (!student) return "";
    var age = ageOn(student.dob, new Date());
    return [student.grade, age != null ? "Age " + age : "", student.yearGroup]
      .filter(Boolean)
      .join(" · ");
  }

  /** "Moyo, Alex" -> "AM", as Toddle's avatars show it. */
  function initials(label) {
    var parts = String(label || "").split(",");
    var last = (parts[0] || "").trim(),
      first = (parts[1] || "").trim();
    if (!first) {
      var words = last.split(/\s+/);
      first = words[0] || "";
      last = words.length > 1 ? words[words.length - 1] : "";
    }
    return ((first.charAt(0) || "") + (last.charAt(0) || "")).toUpperCase();
  }

  /* The one photo: the student's, large; their initials when there is none. */
  function avatar(photo, name) {
    var a;
    if (photo) {
      a = el("img", "tee-sb-avatar");
      a.src = photo;
      a.alt = name ? "Photo of " + name : "Student photo";
      a.referrerPolicy = "no-referrer";
    } else {
      a = el("div", "tee-sb-avatar tee-sb-initials", initials(name));
      a.setAttribute("aria-hidden", "true");
    }
    a.setAttribute("data-photo", photo || "");
    return a;
  }

  function tel(number) {
    var digits = String(number).replace(/[^\d+]/g, "");
    if (!digits) return el("div", "tee-sb-phone", number);
    var a = el("a", "tee-sb-phone", number);
    a.href = "tel:" + digits;
    return a;
  }

  function contactRow(c) {
    var r = el("div", "tee-sb-contact");
    var top = el("div", "tee-sb-person");
    var who = el("div", "tee-sb-contact-who");
    who.appendChild(el("span", "tee-sb-contact-name", c.name || "—"));
    if (c.relationship)
      who.appendChild(el("span", "tee-sb-relationship", c.relationship));
    top.appendChild(who);
    var msg =
      c.accountId &&
      messageButton({ id: c.accountId, name: c.name, email: c.email });
    if (msg) top.appendChild(msg);
    r.appendChild(top);
    (c.phones || []).forEach(function (p) {
      r.appendChild(tel(p));
    });
    if (c.email) r.appendChild(mailto(c.email));
    else if (!(c.phones || []).length)
      r.appendChild(el("div", "tee-sb-muted", "No email"));
    return r;
  }

  /* ================= the class view, and a teacher's card ================= */

  /* The block a class is in now, when the dashboard's row for this student
     says so (attendance-page.js marks its "Now:" line). */
  function blockFor(classId) {
    var n = studentId ? nowFor(studentId) : null;
    if (n && n.course && n.course.id === classId)
      return {
        label: n.label,
        time: n.time,
        start: n.start,
        room: n.room,
        teachers: n.teachers,
      };
    var t = currentTrigger();
    var dash = t && t.closest(DASH);
    var line = dash && dash.querySelector(NOW_LINE);
    if (!line || line.getAttribute("data-tee-class") !== classId) return null;
    return lineClass(line).block;
  }

  function lineClass(line) {
    var start = Number(line.getAttribute("data-tee-start"));
    return {
      classId: line.getAttribute("data-tee-class"),
      title: line.getAttribute("data-tee-title") || "",
      block: {
        label: line.getAttribute("data-tee-block") || "",
        time: line.getAttribute("data-tee-time") || "",
        start: isNaN(start) ? null : start,
      },
    };
  }

  /* The block a dashboard row (the Periods tab) is about: the first cell
     with a time range ("Block 1 8:30 - 9:50 am"). attendance-page.js reads
     the times. */
  function blockOfRow(trigger) {
    var tr = trigger.closest("tr");
    var blocks = window.TEE_BLOCKS;
    if (!tr || !blocks) return null;
    for (var i = 0; i < tr.cells.length; i++) {
      var b = blocks.blockIn(blocks.textOf(tr.cells[i]));
      if (b) return { label: b.label, time: b.time, start: b.start };
    }
    return null;
  }

  function showClass(cv) {
    if (!openLabel) return;
    var block = cv.block ? Object.assign({}, cv.block) : null;
    view = {
      kind: "class",
      classId: cv.classId,
      title: cv.title || "",
      block: block,
      back: !!studentId,
    };
    loadClass(cv.classId);
    sync();
    focusView();
  }

  /* A block from the dashboard's line has no room or timetabled teacher:
     today's timetable has them, for the slot starting then (once it is
     loaded). */
  function fillBlock(v) {
    var block = v && v.block;
    if (!block || block.room || block.filled || !studentId) return;
    var d = dayFor(studentId);
    if (!d || typeof d !== "object") return;
    block.filled = true;
    var hit = d.slots.filter(function (s) {
      return s.course && s.course.id === v.classId && s.start === block.start;
    })[0];
    if (hit) {
      block.room = hit.room;
      block.teachers = hit.teachers;
    }
  }

  function backToStudent() {
    var id = view && view.classId;
    view = null;
    sync();
    /* focus goes back to that class: in the tab that is showing (Today's
       slot, else All's entry, switching to All) */
    var sel = id ? '[data-class-id="' + CSS.escape(id) + '"]' : null;
    var link = null;
    if (sel) {
      var shown = document.querySelector(
        ".tee-sb-tabpanel:not([hidden]) " + sel,
      );
      link = shown;
      if (!link) {
        var all = document.querySelector(".tee-sb-classlink" + sel);
        var section = all && all.closest(".tee-sb-classes");
        if (section) {
          setTab(section, "all", false);
          link = all;
        }
      }
    }
    var x = document.querySelector(
      ".tee-sb-panel .tee-sb-close, .tee-sb-bar .tee-sb-close",
    );
    (link || x || document.body).focus();
  }

  function focusView() {
    var f = document.querySelector(
      ".tee-sb-details .tee-sb-back, .tee-sb-details .tee-sb-view-title",
    );
    if (f) f.focus();
  }

  /* As the student's own header shows it: Toddle's "Last, First". */
  function studentName() {
    return nameFromLabel(openLabel);
  }

  function teacherCard(t, cls) {
    var card = el("div", cls);
    var top = el("div", "tee-sb-person");
    var name = el("div", "tee-sb-person-name", t.name || "—");
    if (t.primary && cls === "tee-sb-teacher")
      name.appendChild(el("span", "tee-sb-badge", "Primary"));
    top.appendChild(name);
    var msg = messageButton(t);
    if (msg) top.appendChild(msg);
    card.appendChild(top);
    if (t.email) card.appendChild(mailto(t.email));
    else card.appendChild(el("div", "tee-sb-muted", "No email"));
    return card;
  }

  function renderView(root) {
    var box = root.querySelector(":scope > .tee-sb-details");
    var info = view.kind === "class" ? CLASS_INFO[view.classId] : null;
    if (view.kind === "class" && !info) {
      loadClass(view.classId);
      info = CLASS_INFO[view.classId];
    }
    var staff = view.kind === "staff" ? knownStaff(view.user.id) : null;
    if (view.kind === "class") fillBlock(view);
    var key = [
      "v",
      view.kind,
      view.classId || view.user.id,
      typeof info === "string" ? info : "ready",
      view.block ? view.block.label + "|" + (view.block.room || "") : "",
      staff ? staff.email : "",
    ].join(":");
    if (box && box.getAttribute("data-key") === key) return;
    var hadFocus = box && box.contains(document.activeElement);
    if (box) box.remove();
    box = el("div", "tee-sb-details tee-sb-view");
    box.setAttribute("data-key", key);

    if (view.back) {
      var back = el("button", "tee-sb-back", "← Back to " + studentName());
      back.type = "button";
      back.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        backToStudent();
      });
      box.appendChild(back);
    }

    if (view.kind === "staff") {
      var title = el("div", "tee-sb-view-title", view.user.name);
      title.tabIndex = -1;
      box.appendChild(title);
      box.appendChild(el("div", "tee-sb-sub", "Staff"));
      var card = section("Contact");
      var person = staff || {
        id: view.user.id,
        name: view.user.name,
        email: "",
      };
      card.appendChild(teacherCard(person, "tee-sb-card"));
      box.appendChild(card);
      root.appendChild(box);
      if (hadFocus) focusView();
      return;
    }

    var entry = info && typeof info === "object" ? info : null;
    var heading = el(
      "div",
      "tee-sb-view-title",
      (entry && entry.title) || view.title || "Class",
    );
    heading.tabIndex = -1;
    box.appendChild(heading);
    if (view.block && (view.block.label || view.block.time))
      box.appendChild(
        el(
          "div",
          "tee-sb-sub tee-sb-now",
          "Now · " +
            [view.block.label, view.block.time].filter(Boolean).join(" · "),
        ),
      );

    if (!entry) {
      box.appendChild(
        el(
          "div",
          "tee-sb-muted",
          info === "error"
            ? "Could not load this class."
            : "Loading the class…",
        ),
      );
      root.appendChild(box);
      if (hadFocus) focusView();
      return;
    }

    var list = teacherList(entry);
    var primaries = list.filter(function (t) {
      return t.primary;
    });

    /* The primary teacher, first and largest. */
    var p = section(
      primaries.length > 1 ? "Primary teachers" : "Primary teacher",
    );
    if (!primaries.length)
      p.appendChild(el("div", "tee-sb-muted", "No primary teacher set."));
    primaries.forEach(function (t) {
      p.appendChild(teacherCard(t, "tee-sb-card"));
    });
    box.appendChild(p);

    /* The class. */
    var about = section("Class");
    about.appendChild(row("Class", entry.title || view.title));
    if (entry.course) about.appendChild(row("Course", entry.course));
    if (view.block && (view.block.label || view.block.time))
      about.appendChild(
        row(
          "Block",
          [view.block.label, view.block.time].filter(Boolean).join(" · "),
        ),
      );
    /* the room, and who teaches it in this block: from the timetable */
    if (view.block && view.block.room)
      about.appendChild(row("Room", view.block.room));
    var timetabled =
      view.block && view.block.teachers && view.block.teachers.length
        ? window.TEE_ROSTER.names(view.block.teachers)
        : "";
    if (timetabled) about.appendChild(row("Teaching", timetabled));
    box.appendChild(about);

    /* Everyone on the class, primary first. */
    var all = section("Teachers (" + list.length + ")");
    if (!list.length)
      all.appendChild(el("div", "tee-sb-muted", "No teachers listed."));
    list.forEach(function (t) {
      all.appendChild(teacherCard(t, "tee-sb-teacher"));
    });
    box.appendChild(all);

    root.appendChild(box);
    if (hadFocus) focusView();
  }

  /* ================= our own panel, where Toddle has no popover ================= */

  function openPanel(trigger, who) {
    clearTimeout(panelTimer);
    who = who || personOf(trigger);
    if (!who) return close();
    mode = "panel";
    document.documentElement.classList.remove(OPEN_CLASS);
    var name = nameFromLabel(trigger.getAttribute("aria-label"));
    if (who.type === "student") {
      studentId = who.id;
      view = null;
    } else {
      /* A teacher: their row's class, in its block; or just the teacher. */
      studentId = null;
      var f = fiberOf(trigger);
      var cls = f && classFromFiber(f);
      if (cls) {
        view = {
          kind: "class",
          classId: cls.id,
          title: cls.title,
          block: blockOfRow(trigger),
          back: false,
        };
        loadClass(cls.id);
      } else view = { kind: "staff", user: { id: who.id, name: name } };
    }

    var panel = el("div", "tee-sb-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute(
      "aria-label",
      who.type === "student" ? "Student details" : "Class details",
    );

    var bar = el("div", "tee-sb-bar");
    var x = closeButton();
    bar.appendChild(x);
    panel.appendChild(bar);

    var scroller = el("div", "tee-sb-scroll");
    var root = el("div", "tee-sb-root");
    if (who.type === "student") {
      var head = el("div", "tee-sb-head");
      head.appendChild(avatar("", name));
      var box = el("div", "tee-sb-who");
      box.appendChild(el("div", "tee-sb-name", name));
      box.appendChild(el("div", "tee-sb-sub", "Student"));
      box.appendChild(el("div", "tee-sb-nowslot"));
      head.appendChild(box);
      var actions = el("div", "tee-sb-actions");
      var href = profileUrl(window.location.pathname, who.id);
      if (href) {
        var btn = document.createElement("a");
        btn.className = "tee-sb-profile tee-sb-iconbtn";
        btn.innerHTML = PROFILE_ICON; // a fixed string, no data in it
        btn.title = "Open full profile";
        btn.setAttribute("aria-label", "Open full profile");
        btn.href = href;
        actions.appendChild(btn);
      }
      head.appendChild(actions);
      root.appendChild(head);
    }
    scroller.appendChild(root);
    panel.appendChild(scroller);
    document.body.appendChild(panel);
    renderPanel(panel);
    x.focus();
  }

  /* The header's grade arrives with the roster. Written only when it
     changes, so our own writes do not wake the observer again. */
  function renderPanel(panel) {
    var root = panel.querySelector(".tee-sb-root");
    setView(panel);
    renderDetails(root);
    var subEl = panel.querySelector(".tee-sb-head .tee-sb-sub");
    if (!subEl) return;
    var state = DETAILS[studentId];
    var student = state && typeof state === "object" ? state.student : null;
    /* The student's own message button, beside the profile icon: only in
       our panel (Toddle's popover has its own). Its email, for the
       fallback, arrives with the roster. */
    var actions = panel.querySelector(".tee-sb-head .tee-sb-actions");
    var mine = actions.querySelector(".tee-sb-msg");
    var want = (student && student.email) || "";
    if (!mine || mine.getAttribute("data-email") !== want) {
      if (mine) mine.remove();
      mine = messageButton({
        id: studentId,
        name: nameFromLabel(openLabel),
        email: want,
      });
      if (mine) {
        mine.setAttribute("data-email", want);
        actions.insertBefore(mine, actions.firstChild);
      }
    }
    var sub = ["Student", gradeLine(student)].filter(Boolean).join(" · ");
    if (subEl.textContent !== sub) subEl.textContent = sub;
    /* the photo arrives with the roster */
    var photo = (student && student.photo) || "";
    var av = panel.querySelector(".tee-sb-head .tee-sb-avatar");
    if (av && av.getAttribute("data-photo") !== photo)
      av.replaceWith(avatar(photo, nameFromLabel(openLabel)));
  }

  /* Showing a class or a teacher: the student's own header and Toddle's
     content step aside (an attribute, which React leaves alone). */
  function setView(node) {
    var want = view ? view.kind : null;
    if (node.getAttribute("data-tee-view") === want) return;
    if (want) node.setAttribute("data-tee-view", want);
    else node.removeAttribute("data-tee-view");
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
    if (popup) learnMessageButton(popup);
    if (!sidebarOn()) {
      if (openLabel) close();
      return;
    }
    if (mode === "panel") {
      var panel = document.querySelector(".tee-sb-panel");
      /* The page moved on: the avatar is gone. */
      if (!panel || !currentTrigger()) close();
      else renderPanel(panel);
      return;
    }
    /* The page moved on: neither the student's name nor the popover is
       there any more. */
    if (openLabel && !popup && !currentTrigger()) close();
    if (!openLabel || !popup || !root) return;
    setView(popup);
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
      /* a class or teacher shown: the student's header and Toddle's own
         content step aside until Back */
      POPUP +
        "[data-tee-view] " +
        ROOT +
        " > :not(.tee-sb-details){display:none!important}",
      ".tee-sb-panel[data-tee-view] .tee-sb-head{display:none}",
      ".tee-sb-bar{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:8px 12px 8px 16px;" +
        "background:#fff;border-bottom:1px solid #e5e7eb;font-size:13px}",
      "[class*=BasicAccessPoint__accessPopoverActions]{display:flex;align-items:center;gap:8px}",
      ".tee-sb-profile,.tee-sb-msg{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;flex:0 0 auto}",
      ".tee-sb-close{border:0;background:transparent;font-size:20px;line-height:1;cursor:pointer;color:#6b7280;padding:2px 6px;border-radius:6px}",
      ".tee-sb-close:hover{background:#f3f4f6;color:#111827}",
      /* our own panel: where and how Toddle's popover sits when docked */
      ".tee-sb-panel{position:fixed;top:48px;right:0;bottom:0;width:400px;max-width:100vw;z-index:1000;" +
        "display:flex;flex-direction:column;background:#fff;color:#1f2933;box-shadow:-8px 0 24px rgba(0,0,0,.12);" +
        "border-left:1px solid #e5e7eb;font-size:14px;text-align:left}",
      ".tee-sb-scroll{flex:1 1 auto;min-height:0;overflow-y:auto}",
      ".tee-sb-root{padding:12px 16px 24px}",
      ".tee-sb-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
      ".tee-sb-name,.tee-sb-view-title{font-weight:600;font-size:16px;overflow-wrap:anywhere}",
      ".tee-sb-view-title:focus{outline:none}",
      ".tee-sb-sub{color:#6b7280;font-size:13px;margin-top:2px}",
      ".tee-sb-now{color:#007c8c;font-weight:500}",
      ".tee-sb-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}",
      ".tee-sb-iconbtn{width:28px;height:28px;border-radius:6px;border:1px solid #e5e7eb;color:#374151;background:#fff;cursor:pointer}",
      ".tee-sb-iconbtn:hover{background:#f3f4f6;color:#111827}",
      ".tee-sb-panel :focus-visible,.tee-sb-details :focus-visible{outline:2px solid #4B0082;outline-offset:2px}",
      ".tee-sb-details{margin-top:8px}",
      ".tee-sb-view{margin-top:0}",
      ".tee-sb-back{border:0;background:transparent;color:#4B0082;font-size:13px;padding:2px 0;margin-bottom:8px;cursor:pointer}",
      ".tee-sb-back:hover{text-decoration:underline}",
      ".tee-sb-section{margin-top:12px;padding-top:12px;border-top:1px solid #e5e7eb}",
      ".tee-sb-heading{font-weight:600;font-size:14px;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:8px}",
      ".tee-sb-avatar{display:flex;align-items:center;justify-content:center;width:76px;height:76px;border-radius:50%;object-fit:cover;flex:0 0 auto;" +
        "background:#e0e7ff;color:#3730a3;font-weight:600;font-size:24px}",
      ".tee-sb-head .tee-sb-who,.tee-sb-hero .tee-sb-who{flex:1 1 auto;min-width:0}",
      ".tee-sb-hero{display:flex;gap:12px;align-items:flex-start;margin-bottom:4px}",
      ".tee-sb-nowslot{margin-top:8px}",
      ".tee-sb-nowslot:empty{display:none}",
      /* docked: Toddle's small avatar, its grade line and its family list
         step aside: ours show each of these once */
      "html." +
        OPEN_CLASS +
        " " +
        POPUP +
        " [class*=BasicAccessPoint__accessPopoverHeader] > :not([class*=BasicAccessPoint__name]){display:none!important}",
      "html." +
        OPEN_CLASS +
        " " +
        POPUP +
        " [class*=BasicAccessPoint__accessPopoverFooter] > :not([class*=StudentAlertsSection]):not(.tee-sb-flags){display:none!important}",
      ".tee-sb-tabs{display:flex;gap:4px;border-bottom:1px solid #e5e7eb;margin-bottom:8px}",
      ".tee-sb-tab{border:0;background:transparent;padding:6px 10px;font:inherit;font-size:13px;color:#6b7280;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}",
      ".tee-sb-tab[aria-selected=true]{color:#111827;font-weight:600;border-bottom-color:#4B0082}",
      ".tee-sb-tab:focus-visible{outline:2px solid #4B0082;outline-offset:2px}",
      ".tee-sb-today{list-style:none;margin:0;padding:0}",
      ".tee-sb-slot{padding:2px 0}",
      ".tee-sb-slotbtn{display:block;width:100%;text-align:left;border:0;background:transparent;font:inherit;color:inherit;padding:6px 8px;border-radius:6px}",
      "button.tee-sb-slotbtn{cursor:pointer}",
      "button.tee-sb-slotbtn:hover{background:#f9fafb}",
      ".tee-sb-slot-now .tee-sb-slotbtn{background:#e6f4f5;box-shadow:inset 3px 0 0 #007c8c}",
      ".tee-sb-slot-past .tee-sb-slotbtn{color:#9ca3af}",
      ".tee-sb-slot-past .tee-sb-muted{color:#9ca3af}",
      ".tee-sb-slot-when{display:flex;gap:8px;align-items:center;font-size:12px}",
      ".tee-sb-slot-block{font-weight:600}",
      ".tee-sb-slot-class{font-size:13px}",
      ".tee-sb-nowcard{border:1px solid #e5e7eb;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:13px}",
      ".tee-sb-nowhead{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#007c8c;margin-bottom:4px}",
      ".tee-sb-chip{display:inline-block;padding:2px 8px;border-radius:4px;background:#f3f4f6;border-left:6px solid #9ca3af;font-weight:600;font-size:12px;margin-bottom:6px}",
      ".tee-sb-unmarked{margin-bottom:6px}",
      ".tee-sb-where{display:block;width:100%;border:0;background:transparent;padding:0;font:inherit;color:inherit;text-align:left}",
      "button.tee-sb-where{cursor:pointer}",
      "button.tee-sb-where:hover .tee-sb-where-class{color:#4B0082;text-decoration:underline}",
      ".tee-sb-where-block{font-weight:500}",
      ".tee-sb-row{display:flex;gap:12px;font-size:13px;padding:3px 0}",
      ".tee-sb-label{flex:0 0 88px;color:#6b7280}",
      ".tee-sb-value{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}",
      ".tee-sb-mail{color:#4B0082;font-size:13px;overflow-wrap:anywhere}",
      ".tee-sb-contact{padding:5px 0}",
      ".tee-sb-contact-name{font-size:13px}",
      ".tee-sb-advisor + .tee-sb-advisor{margin-top:4px}",
      ".tee-sb-relationship{margin-left:8px;color:#6b7280;font-size:12px}",
      ".tee-sb-phone{display:block;color:#4B0082;font-size:13px}",
      ".tee-sb-class{padding:5px 0}",
      ".tee-sb-class-title{font-size:13px}",
      ".tee-sb-classlink{border:0;background:transparent;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer}",
      ".tee-sb-classlink:hover{color:#4B0082;text-decoration:underline}",
      ".tee-sb-card{padding:10px 12px;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:8px}",
      ".tee-sb-teacher{padding:6px 0}",
      ".tee-sb-person{display:flex;align-items:center;justify-content:space-between;gap:8px}",
      ".tee-sb-person-name{font-size:13px;font-weight:500}",
      ".tee-sb-card .tee-sb-person-name{font-size:14px;font-weight:600}",
      ".tee-sb-badge{margin-left:8px;padding:1px 6px;border-radius:999px;background:#e6f4f5;color:#00606d;font-size:11px;font-weight:500}",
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
    /* "Now" moves on with the clock. */
    setInterval(function () {
      if (openLabel) schedule();
    }, 30 * 1000);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();
