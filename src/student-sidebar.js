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
  /* Toddle's popover is waited for however long it takes (a "Loading…"
     shell meanwhile). Only if nothing at all happened by then (no popover,
     and Toddle never even asked for the student) is this a page without
     one; and if Toddle's popover still comes after that, it is adopted and
     ours closes: never two. */
  var PANEL_WAIT_MS = 6000;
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

  /** The student a profile link goes to: "/platform/1/student-profile/8001/…"
      -> "8001". null for anything else. */
  function studentFromHref(href) {
    var m = String(href || "").match(
      /\/student-profile\/(\d{1,30})(?:[/?#]|$)/,
    );
    return m ? m[1] : null;
  }

  /** Is this access point set up to go to the profile rather than open
      Toddle's popover? A profile link around it, or its props saying the
      popover is off. Then there is nothing to wait for. */
  function navigatesFromFiber(fiber) {
    for (var f = fiber, depth = 0; f && depth < 15; f = f.return, depth++) {
      var p = propsOf(f);
      if (!p) continue;
      if (
        p.showPopover === false ||
        p.disablePopover === true ||
        p.isPopoverDisabled === true ||
        p.popoverDisabled === true ||
        p.showAccessPoint === false
      )
        return true;
    }
    return false;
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
        title: t.title || (also && also.title) || "",
        primary: true,
      };
    });
    all.forEach(function (t) {
      if (!isPrimary[t.id])
        out.push({
          id: t.id,
          name: t.name,
          email: t.email || "",
          title: t.title || "",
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
        return blockOf(p, day.marks, day.byCourse);
    }
    return null;
  }

  /** A timetable slot as the sidebar shows it. */
  function blockOf(p, marks, byCourse) {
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
      mark:
        (marks && marks[p.periodId]) ||
        (byCourse && p.course && byCourse[p.course.id]) ||
        null,
    };
  }

  /** Today's marks, counted by code (attendance is by code, not by
      category): [{ abbreviation, label, color, count }], in the day's order
      (each code where it first appears); [] when none. */
  function markSummary(day) {
    var marks = (day && day.marks) || {};
    var order = [];
    ((day && day.slots) || []).forEach(function (s) {
      if (s.periodId && order.indexOf(s.periodId) === -1)
        order.push(s.periodId);
    });
    Object.keys(marks).forEach(function (k) {
      if (order.indexOf(k) === -1) order.push(k);
    });
    var out = [],
      byCode = {};
    order.forEach(function (k) {
      var m = marks[k];
      if (!m || !m.label) return;
      var code = m.abbreviation || m.label;
      if (!byCode[code]) {
        byCode[code] = {
          abbreviation: m.abbreviation || "",
          label: m.label,
          color: m.color || "",
          count: 0,
        };
        out.push(byCode[code]);
      }
      byCode[code].count++;
    });
    return out;
  }

  /** What the Now card says, from the student's day at `minutes`:
      "now" (in a block), "next" (before or between blocks), "over" (after
      the last), "none" (no classes today). */
  function dayState(day, minutes) {
    var slots = ((day && day.slots) || []).filter(function (p) {
      return p.start != null && p.end != null && p.start < p.end;
    });
    if (!slots.length) return { kind: "none" };
    var now = pickNow(day, minutes);
    if (now) return { kind: "now", block: now };
    var next = slots.filter(function (p) {
      return p.start > minutes;
    })[0];
    if (next)
      return {
        kind: "next",
        block: blockOf(next, day.marks, day.byCourse),
        summary: markSummary(day),
      };
    return { kind: "over", summary: markSummary(day) };
  }

  /** The class view's block line: "Now", "Next" or "Today" before it,
      by the clock, only for a block on today's timetable; else just the
      block and its time. */
  function blockHeading(block, minutes) {
    if (!block) return "";
    var what = [block.label, block.time].filter(Boolean).join(" · ");
    if (!what) return "";
    if (!block.today || block.start == null) return what;
    var prefix =
      minutes < block.start
        ? "Next"
        : block.end != null && minutes < block.end
          ? "Now"
          : "Today";
    return prefix + " · " + what;
  }

  /** Today's slots for the Today tab, each with "past", "now" or "later":
      the one now first, then those to come, then those over. */
  function todayList(day, minutes) {
    var rank = { now: 0, later: 1, past: 2 };
    return (
      ((day && day.slots) || [])
        .map(function (p, i) {
          var b = blockOf(p, day.marks, day.byCourse);
          b.when =
            p.end != null && minutes >= p.end
              ? "past"
              : p.start != null && minutes >= p.start
                ? "now"
                : "later";
          b.order = i; // the slots come in time order
          return b;
        })
        /* the class now on top, then what is still to come, then what is
         over, each in time order */
        .sort(function (a, b) {
          return rank[a.when] - rank[b.when] || a.order - b.order;
        })
        .map(function (b) {
          delete b.order;
          return b;
        })
    );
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
  /** A mailto: link for one plain address, its local part encoded: never
      one that could carry ?bcc= or other headers. "" for anything else. */
  function mailtoHref(email) {
    var s = typeof email === "string" ? email.trim() : "";
    if (!/^[^@\s<>"?&%=,;:/\\]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s))
      return "";
    var at = s.lastIndexOf("@");
    return (
      "mailto:" + encodeURIComponent(s.slice(0, at)) + "@" + s.slice(at + 1)
    );
  }

  function messageTarget(user, inToddle) {
    if (!user) return null;
    var label = user.family
      ? "Message the family of " + user.name
      : "Message " + user.name;
    if (inToddle) return { kind: "toddle", label: label };
    var href = !user.family && mailtoHref(user.email);
    if (href)
      return {
        kind: "email",
        label: "Email " + user.name,
        href: href,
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
      studentFromHref: studentFromHref,
      navigatesFromFiber: navigatesFromFiber,
      teacherList: teacherList,
      clockText: clockText,
      pickNow: pickNow,
      todayList: todayList,
      blockHeading: blockHeading,
      dayState: dayState,
      markSummary: markSummary,
      settingIn: settingIn,
      ageOn: ageOn,
      yearInBody: yearInBody,
      messageTarget: messageTarget,
      mailtoHref: mailtoHref,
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

  /* Who is open: "student:<id>" (or "staff:<id>"), else the label. One
     click on the same one closes; on another switches. */
  var openKey = null;
  var firedFor = null; // the openKey we asked Toddle's popover to open for
  var openPath = null; // the page the panel was opened on
  function keyOf(who, label) {
    return who ? who.type + ":" + who.id : "label:" + label;
  }

  /* switching: true when another student opens straight after, so focus
     goes to the new panel rather than back to the page. */
  function close(switching) {
    clearTimeout(panelTimer);
    var t = currentTrigger();
    /* Toddle's popover, open or still coming: tell Toddle to close it */
    if ((mode === "popover" || firedFor) && t) fire(t, "mouseout");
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
    openKey = null;
    openPath = null;
    firedFor = null;
    removeShell();
    FLAGS = { id: null, state: null, revealed: false };
    studentId = null;
    mode = null;
    view = null;
    returnFocus = null;
    document.documentElement.classList.remove(OPEN_CLASS);
  }

  function focusTarget(from, fallback) {
    return (
      (from && from.closest && from.closest("a,button,[tabindex]")) || fallback
    );
  }

  function open(trigger, from, who) {
    if (openLabel) close(true);
    openLabel = trigger.getAttribute("aria-label");
    openKey = keyOf(who, openLabel);
    returnFocus = focusTarget(from, trigger);
    /* No popover to wait for: on the dashboard, around a profile link, or
       when the access point says it has none. Our panel at once. */
    var f = fiberOf(trigger);
    if (
      who &&
      (onDashboard() ||
        trigger.closest(DASH) ||
        trigger.closest('a[href*="/student-profile/"]') ||
        (f && navigatesFromFiber(f)))
    )
      return openPanel(trigger, who);
    mode = "popover";
    firedFor = openKey;
    document.documentElement.classList.add(OPEN_CLASS);
    showShell();
    fire(trigger, "mouseover");
    var key = openKey;
    panelTimer = setTimeout(function () {
      if (openKey !== key || mode !== "popover" || studentId) return;
      if (document.querySelector(POPUP)) return;
      var t = currentTrigger();
      var w = t && personOf(t);
      if (!w) return;
      openPanel(t, w);
    }, PANEL_WAIT_MS);
  }

  /* Where Toddle's popover is coming: the sidebar's place, at once, with
     "Loading…", until Toddle's arrives and docks there. */
  function showShell() {
    removeShell();
    var sh = el("div", "tee-sb-shell");
    sh.setAttribute("role", "dialog");
    sh.setAttribute("aria-label", "Student details");
    sh.setAttribute("aria-busy", "true");
    var bar = el("div", "tee-sb-bar");
    bar.appendChild(closeButton());
    sh.appendChild(bar);
    sh.appendChild(el("div", "tee-sb-muted tee-sb-shell-text", "Loading…"));
    document.body.appendChild(sh);
  }
  function removeShell() {
    var sh = document.querySelector(".tee-sb-shell");
    if (sh) sh.remove();
  }

  /* An avatar in a list of students whose props carry the list
     (studentList, as the class portfolio's): which student it is, by the
     props of its own row if they say, else by the row's name. */
  /* A click on a student's photo or initials in a list whose component
     carries `studentList` (the class portfolio's): the student is the one
     the row names. The photo is the row's first small square or round
     picture (an img, or an element 30px or less with rounded corners), or
     the small wrapper around it. Anything else in the row is Toddle's. */
  function listStudent(target) {
    if (target.closest(".tee-sb-panel, .tee-sb-shell, " + POPUP)) return null;
    var f = null;
    for (var n = target; n && n !== document.body && !f; n = n.parentElement)
      f = fiberOf(n);
    for (var depth = 0; f && depth < 40; f = f.return, depth++) {
      var p = propsOf(f);
      if (!p) continue;
      /* a row's own student: `student`, or an item that says it is one */
      var direct =
        studentIn(p.student) ||
        (p.item && String(p.item.userType).toLowerCase() === "student"
          ? studentIn(p.item)
          : null);
      if (Array.isArray(p.studentList) && p.studentList.length) {
        var hit = byRow(target, p.studentList);
        if (!hit || !onPhoto(target, hit.row)) return null;
        /* named as Toddle names students: "Last, First" */
        return {
          id: hit.student.id,
          name: hit.student.flipped || hit.student.name,
        };
      }
      if (direct) return null; // a row with its own student but no list: not this case
    }
    return null;
  }

  function small(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.width <= 30 && r.height > 0 && r.height <= 30;
  }
  function isPhoto(el) {
    if (!small(el)) return false;
    if (el.tagName === "IMG") return true;
    var cs = getComputedStyle(el);
    return parseFloat(cs.borderTopLeftRadius) > 0;
  }
  /* Is the click on the row's first photo (or its small wrapper)? */
  function onPhoto(target, row) {
    var all = row.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      if (!isPhoto(all[i])) continue;
      var media = all[i];
      var wrap =
        media.parentElement &&
        media.parentElement !== row &&
        media.parentElement.getBoundingClientRect().width <= 34
          ? media.parentElement
          : media;
      return wrap.contains(target);
    }
    return false;
  }
  function studentIn(o) {
    if (!o || typeof o !== "object" || !/^\d{1,30}$/.test(String(o.id)))
      return null;
    if (o.userType && String(o.userType).toLowerCase() !== "student")
      return null;
    var first = String(o.firstName || "").trim(),
      last = String(o.lastName || "").trim();
    var name = String(o.name || o.fullName || first + " " + last).trim();
    return {
      id: String(o.id),
      name: name,
      flipped: last && first ? last + ", " + first : "",
    };
  }
  /* The row is the smallest element around the click that names one
     student of the list, and only one. */
  function byRow(el, list) {
    var students = list.map(studentIn).filter(Boolean);
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      var text = n.textContent.replace(/\s+/g, " ");
      var hits = students.filter(function (s) {
        return (
          (s.name && text.indexOf(s.name) !== -1) ||
          (s.flipped && text.indexOf(s.flipped) !== -1)
        );
      });
      if (hits.length === 1) return { student: hits[0], row: n };
      if (hits.length > 1) return null;
    }
    return null;
  }

  /* A student from a profile link, or the gradebook: our panel. */
  function openStudent(id, name, from) {
    var who = { id: String(id) };
    who.type = "student"; // (not an action: the store hears only chatActions)
    if (openKey === keyOf(who)) return close();
    if (openLabel) close(true);
    openLabel = "Show profile details for " + (name || "");
    openKey = keyOf(who);
    returnFocus = focusTarget(from, null);
    openPanel(null, who, name);
  }

  /* Never ours: a row's own controls. */
  var CONTROLS =
    'input,select,textarea,[role=checkbox],[role=menu],[role=menuitem],[role=switch],[contenteditable="true"]';

  window.addEventListener(
    "click",
    function (e) {
      var target = e.target && e.target.closest ? e.target : null;
      if (!target || !sidebarOn()) return;
      /* A modified or middle click keeps Toddle's own behaviour (the
         profile, a new tab); so does anything inside the sidebar itself or
         Toddle's popover, and any form control or menu. */
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (target.closest(".tee-sb-panel, " + POPUP)) return;
      if (target.closest(CONTROLS)) return;
      var trigger = target.closest(TRIGGER);
      /* On the dashboard's Students tab the name beside the avatar opens it
         too, instead of going to the profile: only inside that one
         avatar-and-name container, nothing else in the row. */
      if (!trigger) {
        var dash = target.closest(DASH);
        trigger = dash && dash.querySelector(TRIGGER);
      }
      /* A profile link with Toddle's avatar in it: the avatar's student. */
      var around = !trigger && target.closest('a[href*="/student-profile/"]');
      if (around && around.querySelector(TRIGGER))
        trigger = around.querySelector(TRIGGER);
      /* A student list's avatar (the class portfolio's): the student from
         the list's own props. The row itself keeps Toddle's behaviour. */
      if (!trigger) {
        var listed = listStudent(target);
        if (listed) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return openStudent(listed.id, listed.name, target);
        }
      }
      if (!trigger) {
        /* A student's name that links to their profile, anywhere. */
        var link = target.closest('a[href*="/student-profile/"]');
        var id = link && studentFromHref(link.getAttribute("href"));
        if (!id) return;
        if (
          target.closest("button") &&
          !link.contains(target.closest("button"))
        )
          return;
        e.preventDefault();
        e.stopImmediatePropagation();
        return openStudent(
          id,
          link.textContent.replace(/\s+/g, " ").trim(),
          link,
        );
      }
      var who = personOf(trigger);
      /* There, without a student id there is nothing to show: Toddle's
         own click stands. */
      if (trigger.closest(DASH) && !(who && who.type === "student")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      /* "Now: <class>" under a name: that student, in the class view. */
      var now = target.closest(NOW_LINE);
      if (now) {
        if (openKey !== keyOf(who, trigger.getAttribute("aria-label")))
          open(trigger, target, who);
        return showClass(lineClass(now));
      }
      if (openKey === keyOf(who, trigger.getAttribute("aria-label"))) close();
      else open(trigger, target, who);
    },
    true,
  );

  /* The gradebook's student column is drawn on a canvas: hook.js says
     which student a click there was on. Only this window's own messages,
     only a numeric id. */
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (
      ev.source !== window ||
      !d ||
      d.source !== "GBX_PAGE" ||
      d.type !== "TEE_OPEN_STUDENT" ||
      !d.payload ||
      !/^\d{1,30}$/.test(String(d.payload.id)) ||
      !sidebarOn()
    )
      return;
    openStudent(
      String(d.payload.id),
      typeof d.payload.name === "string" ? d.payload.name.slice(0, 200) : "",
      null,
    );
  });

  window.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !openLabel) return;
    if (view && view.back) backToStudent();
    else close();
  });

  /* The popover's own request says which student it is showing, and for
     which academic year. */
  /* queries.js's check, as it was when this file loaded; a request's
     address as one plain string (a string, or a real Request's url). */
  var GATE = Object.getOwnPropertyDescriptor(
    window,
    "__TEE_QUERIES_UNTRUSTED__",
  )
    ? null
    : window.TEEQueries || null;
  var ReqCtor = typeof Request === "function" ? Request : null;
  function requestUrl(input) {
    var raw =
      typeof input === "string"
        ? input
        : ReqCtor && input instanceof ReqCtor
          ? input.url
          : "";
    try {
      return raw ? new URL(raw, window.location.href).href : "";
    } catch (e) {
      return "";
    }
  }

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url = requestUrl(input);
      /* Which academic year Toddle is showing, from its own requests: the
         sidebar's "Now" asks for that year's timetable. */
      if (
        init &&
        typeof init.body === "string" &&
        GATE &&
        GATE.isToddleGraphql(url)
      ) {
        var year = yearInBody(init.body);
        if (year) rememberYear(year);
      }
      if (
        openLabel &&
        GATE &&
        GATE.isToddleGraphql(url) &&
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
  /* What the Now card says: from today's timetable; without it (the
     academic year not known yet), on the dashboard, from what its Students
     tab already loaded (attendance-page.js); else "unknown". */
  function stateFor(id) {
    var d = dayFor(id);
    if (d && typeof d === "object") return dayState(d, minutesNow());
    if (d === "loading") return { kind: "loading" };
    if (typeof window.TEE_ATTENDANCE_NOW === "function") {
      var n = window.TEE_ATTENDANCE_NOW(id);
      if (n) {
        n.room = "";
        n.teachers = [];
        n.fromDashboard = true;
        return { kind: "now", block: n };
      }
    }
    return { kind: "unknown" };
  }

  /* The block the student is in now, or null. */
  function nowFor(id) {
    var st = stateFor(id);
    return st.kind === "now" ? st.block : null;
  }

  /* The timetabled teacher(s); from the dashboard's data, which has none,
     the class's primary teacher. */
  function slotTeachers(n) {
    if (n.teachers && n.teachers.length) return n.teachers;
    if (!n.fromDashboard || !n.course) return [];
    var info = CLASS_INFO[n.course.id];
    if (!info) loadClass(n.course.id);
    return info && typeof info === "object" ? info.primaryTeachers : [];
  }

  /* "Sam Price · Biology Teacher": each teacher with their Display Title,
     the title muted. */
  function staffLine(people, cls) {
    var line = el("div", cls || "tee-sb-muted");
    (people || []).forEach(function (t, i) {
      if (i) line.appendChild(document.createTextNode(", "));
      line.appendChild(el("span", "tee-sb-staff-name", t.name || "—"));
      if (t.title) {
        line.appendChild(document.createTextNode(" · "));
        line.appendChild(el("span", "tee-sb-staff-title", t.title));
      }
    });
    return line;
  }

  function openSlot(n) {
    showClass({
      classId: n.course.id,
      title: n.course.title,
      block: {
        label: n.label,
        time: n.time,
        start: n.start,
        end: n.end,
        room: n.room,
        teachers: n.teachers,
        today: true,
      },
    });
  }

  /* The "Now" card beside the student's photo: the mark for the block
     they are in, and where that is (block, class, the timetable's room,
     the timetabled teacher). Nothing outside school hours. */
  function renderNow(root) {
    var slot = root.querySelector(".tee-sb-nowslot");
    if (!slot || !studentId) return;
    var st = stateFor(studentId);
    var n = st.block || null;
    var cls = n && n.course;
    var teacher = n && st.kind === "now" ? slotTeachers(n) : [];
    var key = JSON.stringify([st, teacher]);
    if (slot.getAttribute("data-key") === key) return;
    slot.setAttribute("data-key", key);
    slot.textContent = "";

    var card = el("div", "tee-sb-nowcard tee-sb-now-" + st.kind);
    card.appendChild(
      el(
        "div",
        "tee-sb-nowhead",
        st.kind === "now" ? "Now" : st.kind === "next" ? "Next" : "Today",
      ),
    );
    var words = {
      none: "No classes today",
      unknown: "Timetable not available",
      loading: "Loading today…",
      over: "School day over",
    };
    if (words[st.kind]) {
      card.appendChild(el("div", "tee-sb-nowline", words[st.kind]));
      if (st.kind === "over")
        card.appendChild(
          st.summary.length
            ? summaryLine(st.summary)
            : el(
                "div",
                "tee-sb-muted tee-sb-summary",
                "No attendance marked today",
              ),
        );
      slot.appendChild(card);
      return;
    }

    if (st.kind === "now") {
      if (n.mark) {
        card.appendChild(codeChip(n.mark, "Attendance for this block"));
      } else
        card.appendChild(
          el("div", "tee-sb-muted tee-sb-unmarked", "Not marked yet"),
        );
    }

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
    if (teacher.length) where.appendChild(staffLine(teacher));
    if (cls) {
      where.type = "button";
      where.title = "This class: its teachers, their emails, the room";
      where.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openSlot(n);
      });
    }
    card.appendChild(where);
    /* before or between blocks: today's marks so far */
    if (st.kind === "next" && st.summary.length)
      card.appendChild(summaryLine(st.summary));
    slot.appendChild(card);
  }

  /* An attendance code, as Toddle shows one: the short form on the mark's
     colour; the full name on hover and to screen readers. */
  /* As Toddle draws it (its attendance icon): a circle in the colour Toddle
     gives it (its attendance category's), the code in white; the code's name on hover and to screen
     readers. small: 24px for compact rows, else Toddle's 32px. */
  function codeChip(mark, what, small) {
    var c = el(
      "span",
      "tee-sb-code" + (small ? " tee-sb-code-sm" : ""),
      mark.abbreviation || mark.label,
    );
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", what + ": " + mark.label);
    c.title = mark.label;
    if (mark.color) c.style.backgroundColor = mark.color;
    return c;
  }

  /* Today's codes, counted: a chip per code and its count. */
  function summaryLine(list) {
    var line = el("div", "tee-sb-summary");
    list.forEach(function (s) {
      var one = el("span", "tee-sb-count");
      one.appendChild(codeChip(s, "Attendance", true));
      one.appendChild(el("span", "tee-sb-times", "×" + s.count));
      line.appendChild(one);
    });
    return line;
  }

  /* The day's own (homeroom) code, in the header: nothing when the school
     keeps no daily attendance, or has none for today yet. */
  function renderDaily(root) {
    var slot = root.querySelector(".tee-sb-dailyslot");
    if (!slot || !studentId) return;
    var d = dayFor(studentId);
    var mark = d && typeof d === "object" ? d.daily : null;
    var key = JSON.stringify(mark);
    if (slot.getAttribute("data-key") === key) return;
    slot.setAttribute("data-key", key);
    slot.textContent = "";
    if (mark) {
      slot.appendChild(el("span", "tee-sb-muted", "Today"));
      slot.appendChild(codeChip(mark, "Daily attendance"));
    }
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
      var main = el("div", "tee-sb-slot-main");
      var line = el("div", "tee-sb-slot-when");
      line.appendChild(el("span", "tee-sb-slot-block", b.label || "—"));
      if (b.time) line.appendChild(el("span", "tee-sb-slot-time", b.time));
      if (b.when === "now") line.appendChild(el("span", "tee-sb-badge", "Now"));
      main.appendChild(line);
      if (b.course)
        main.appendChild(el("div", "tee-sb-slot-class", b.course.title));
      if (b.room || (b.teachers && b.teachers.length)) {
        var more = staffLine(b.teachers, "tee-sb-muted tee-sb-slot-more");
        if (b.room)
          more.insertBefore(
            document.createTextNode(
              b.room + (b.teachers && b.teachers.length ? " · " : ""),
            ),
            more.firstChild,
          );
        main.appendChild(more);
      }
      item.appendChild(main);
      /* the period's attendance code, far right: its mark; "–" once the
         period has begun with none; nothing for one still to come */
      if (b.mark) item.appendChild(codeChip(b.mark, "Attendance", true));
      else if (b.when !== "later") {
        var none = el(
          "span",
          "tee-sb-code tee-sb-code-sm tee-sb-code-none",
          "–",
        );
        none.setAttribute("role", "img");
        none.setAttribute("aria-label", "Attendance: not marked");
        none.title = "Not marked";
        item.appendChild(none);
      }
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
    var href = mailtoHref(address);
    if (!href) return el("span", "tee-sb-mail", address);
    var a = el("a", "tee-sb-mail", address);
    a.href = href;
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
        /* a person's click only: a script's synthetic click opens nothing */
        if (!e.isTrusted) return;
        /* Toddle's chat gone since the button was drawn: email instead. */
        var href = mailtoHref(user.email);
        if (!openToddleChat(user) && href) window.location.href = href;
      });
    }
    return b;
  }

  function renderDetails(root) {
    renderDetailsBox(root);
    if (!view) {
      renderNow(root);
      renderDaily(root);
      renderToday(root);
      renderHomeroom(root);
      renderOurFlags(root);
    }
  }

  /* The open student's flags, in our panel: asked for only when shown
     (the eye, or flags shown everywhere); kept only while it is open. */
  var FLAGS = { id: null, state: null, revealed: false };

  function flagsHiddenEverywhere() {
    return document.documentElement.classList.contains("gbx-hide-flags");
  }

  function renderOurFlags(root) {
    var sec = root.querySelector(".tee-sb-flagsection");
    if (!sec || !studentId) return;
    if (FLAGS.id !== studentId)
      FLAGS = { id: studentId, state: null, revealed: false };
    var hidden = flagsHiddenEverywhere() && !FLAGS.revealed;
    if (!hidden && FLAGS.state === null) {
      FLAGS.state = "loading";
      var id = studentId;
      window.TEE_ROSTER.studentAlerts(id).then(
        function (list) {
          if (FLAGS.id === id) FLAGS.state = list;
          schedule();
        },
        function () {
          if (FLAGS.id === id) FLAGS.state = "error";
          schedule();
        },
      );
    }
    var key = JSON.stringify([hidden, flagsHiddenEverywhere(), FLAGS.state]);
    if (sec.getAttribute("data-key") === key) return;
    var hadFocus = sec.contains(document.activeElement);
    sec.setAttribute("data-key", key);
    while (sec.childNodes.length > 1) sec.removeChild(sec.lastChild);
    /* the eye: only while flags are hidden everywhere (same as Toddle's
       popover's), revealing them here only */
    var eye = el("button", "tee-sb-flags");
    eye.type = "button";
    eye.innerHTML = (hidden ? EYE : EYE_OFF) + "<span></span>"; // fixed markup
    eye.lastChild.textContent = hidden ? "Show flags" : "Hide flags";
    eye.title = hidden
      ? "Show this student's flags here only — they stay hidden everywhere else"
      : "Hide this student's flags again";
    eye.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      FLAGS.revealed = !FLAGS.revealed;
      sync();
      var again = document.querySelector(".tee-sb-flagsection .tee-sb-flags");
      if (again) again.focus();
    });
    sec.appendChild(eye);
    if (hidden) return;
    var box = el("div", "tee-sb-flaglist");
    if (FLAGS.state === "loading" || FLAGS.state === null)
      box.appendChild(el("div", "tee-sb-muted", "Loading flags…"));
    else if (FLAGS.state === "error")
      box.appendChild(el("div", "tee-sb-muted", "Could not load the flags."));
    else if (!FLAGS.state.length)
      box.appendChild(el("div", "tee-sb-muted", "No flags"));
    else
      FLAGS.state.forEach(function (f) {
        var one = el("div", "tee-sb-flag");
        var top = el("div", "tee-sb-flag-title");
        if (f.type) top.appendChild(el("span", "tee-sb-badge", f.type));
        top.appendChild(el("span", null, f.title || "—"));
        one.appendChild(top);
        if (f.description)
          one.appendChild(el("div", "tee-sb-muted", f.description));
        box.appendChild(one);
      });
    sec.appendChild(box);
    if (hadFocus) {
      var e2 = sec.querySelector(".tee-sb-flags");
      if (e2) e2.focus();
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
      if (t.title)
        one.appendChild(el("div", "tee-sb-muted tee-sb-staff-title", t.title));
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
      col.appendChild(el("div", "tee-sb-dailyslot"));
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
    /* Flags, in our own panel (Toddle's popover has its own section). */
    if (mode === "panel") {
      var flags = section("Flags");
      flags.classList.add("tee-sb-flagsection");
      box.appendChild(flags);
    }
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
        end: n.end,
        room: n.room,
        teachers: n.teachers,
        today: true,
      };
    var t = currentTrigger();
    var dash = t && t.closest(DASH);
    var line = dash && dash.querySelector(NOW_LINE);
    if (!line || line.getAttribute("data-tee-class") !== classId) return null;
    return lineClass(line).block;
  }

  function lineClass(line) {
    var start = Number(line.getAttribute("data-tee-start"));
    var end = Number(line.getAttribute("data-tee-end"));
    return {
      classId: line.getAttribute("data-tee-class"),
      title: line.getAttribute("data-tee-title") || "",
      block: {
        label: line.getAttribute("data-tee-block") || "",
        time: line.getAttribute("data-tee-time") || "",
        start: isNaN(start) ? null : start,
        end: isNaN(end) ? null : end,
        today: true, // the line shows only when the dashboard shows today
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
      /* the dashboard's date is not known to be today: no Now/Next */
      if (b)
        return {
          label: b.label,
          time: b.time,
          start: b.start,
          end: b.end,
          today: false,
        };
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
    if (t.title)
      card.appendChild(el("div", "tee-sb-muted tee-sb-staff-title", t.title));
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
      blockHeading(view.block, minutesNow()),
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
    var when = blockHeading(view.block, minutesNow());
    if (when) box.appendChild(el("div", "tee-sb-sub tee-sb-now", when));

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

    /* What the header and the teachers do not already say: the room (from
       the timetable) and the parent course, when it has another name. */
    var about = section("Class");
    if (view.block && view.block.room)
      about.appendChild(row("Room", view.block.room));
    if (entry.course) about.appendChild(row("Parent course", entry.course));
    if (about.children.length > 1) box.appendChild(about);

    /* Everyone on the class, once each: the primary teacher first, marked
       Primary; each with their display title, email and message button. */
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

  function openPanel(trigger, who, label) {
    clearTimeout(panelTimer);
    removeShell();
    who = who || (trigger && personOf(trigger));
    if (!who) return close();
    mode = "panel";
    openPath = window.location.pathname;
    document.documentElement.classList.remove(OPEN_CLASS);
    var name = trigger
      ? nameFromLabel(trigger.getAttribute("aria-label"))
      : label || "";
    if (who.type === "student") {
      studentId = who.id;
      view = null;
    } else {
      /* A teacher: their row's class, in its block; or just the teacher. */
      studentId = null;
      var f = trigger && fiberOf(trigger);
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
      box.appendChild(el("div", "tee-sb-dailyslot"));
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
      /* The page moved on (another page; the panel removed). A row
         re-rendered or scrolled away does not close it. */
      if (!panel || window.location.pathname !== openPath) close();
      else if (popup && firedFor === openKey) {
        /* Toddle's popover, late after all: it takes the sidebar's place
           and ours goes. Exactly one. */
        var hadFocus = panel.contains(document.activeElement);
        panel.remove();
        mode = "popover";
        document.documentElement.classList.add(OPEN_CLASS);
        if (hadFocus) {
          var bx = document.querySelector(".tee-sb-bar .tee-sb-close");
          if (bx) bx.focus();
        }
      } else {
        renderPanel(panel);
        return;
      }
      if (mode === "panel") return;
    }
    if (popup && mode === "popover") removeShell();
    /* The page moved on: neither the student's name nor the popover is
       there any more. */
    if (openLabel && !popup && !currentTrigger()) close();
    if (!openLabel || !popup || !root) return;
    setView(popup);
    stepAside(popup);
    renderBar(popup);
    renderDetails(root);
  }

  /* Docked: Toddle's small avatar and its grade line (the division's
     grades) step aside, since ours show the photo and the student's own
     grade. Only the siblings along the way from the header down to the
     name, and never the name itself, anything holding it, or Toddle's
     actions (profile, message). Re-applied on every render. */
  function stepAside(popup) {
    var header = popup.querySelector(
      '[class*="BasicAccessPoint__accessPopoverHeader"]',
    );
    var name =
      header && header.querySelector('[class*="BasicAccessPoint__name"]');
    if (!header || !name) return;
    for (var node = name; node && node !== header; node = node.parentElement) {
      var sibs = node.parentElement ? node.parentElement.children : [];
      for (var i = 0; i < sibs.length; i++) {
        var s = sibs[i];
        if (s === node || s.contains(name)) continue;
        if (s.matches(ACTIONS) || s.querySelector(ACTIONS)) continue;
        if (
          s.classList.contains("tee-sb-profile") ||
          s.querySelector(".tee-sb-profile")
        )
          continue;
        if (!s.hasAttribute("data-tee-aside"))
          s.setAttribute("data-tee-aside", "");
      }
    }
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
      /* while Toddle's popover is on its way */
      ".tee-sb-shell{position:fixed;top:48px;right:0;bottom:0;width:400px;max-width:100vw;z-index:1000;background:#fff;" +
        "box-shadow:-8px 0 24px rgba(0,0,0,.12);border-left:1px solid #e5e7eb}",
      ".tee-sb-shell-text{padding:12px 16px}",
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
      /* Toddle's own avatar and grade line, marked by stepAside(): the name
         and Toddle's actions always stay */
      "html." +
        OPEN_CLASS +
        " " +
        POPUP +
        " [data-tee-aside]{display:none!important}",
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
      ".tee-sb-slotbtn{display:flex!important;align-items:flex-start;justify-content:space-between;gap:8px}",
      ".tee-sb-slot-main{min-width:0;flex:1 1 auto}",
      /* Toddle's attendance icon, copied: a 32px circle, the code's colour, white text */
      ".tee-sb-code{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;" +
        "background:#6b7280;color:#fff;font-family:ToddleSans,inherit;font-size:12px;font-weight:600;line-height:20px;flex:0 0 auto;box-sizing:border-box}",
      ".tee-sb-code-sm{width:24px;height:24px}",
      ".tee-sb-code-none{background:transparent;color:#9ca3af}",
      ".tee-sb-dailyslot{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:12px}",
      ".tee-sb-dailyslot:empty{display:none}",
      ".tee-sb-nowcard{border:1px solid #e5e7eb;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:13px}",
      ".tee-sb-nowhead{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#007c8c;margin-bottom:4px}",
      ".tee-sb-nowcard > .tee-sb-code{margin-bottom:6px}",
      ".tee-sb-unmarked{margin-bottom:6px}",
      ".tee-sb-where{display:block;width:100%;border:0;background:transparent;padding:0;font:inherit;color:inherit;text-align:left}",
      "button.tee-sb-where{cursor:pointer}",
      "button.tee-sb-where:hover .tee-sb-where-class{color:#4B0082;text-decoration:underline}",
      ".tee-sb-where-block{font-weight:500}",
      ".tee-sb-nowline{font-weight:500}",
      ".tee-sb-summary{margin-top:6px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}",
      ".tee-sb-count{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:#374151}",
      ".tee-sb-row{display:flex;gap:12px;font-size:13px;padding:3px 0}",
      ".tee-sb-label{flex:0 0 88px;color:#6b7280}",
      ".tee-sb-value{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}",
      ".tee-sb-mail{color:#4B0082;font-size:13px;overflow-wrap:anywhere}",
      ".tee-sb-contact{padding:5px 0}",
      ".tee-sb-contact-name{font-size:13px}",
      ".tee-sb-advisor + .tee-sb-advisor{margin-top:4px}",
      ".tee-sb-flag{padding:4px 0}",
      ".tee-sb-flag-title{font-size:13px;display:flex;gap:6px;align-items:center}",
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
    new MutationObserver(function () {
      /* Toddle's popover has come: the "Loading…" shell goes at once, not
         a frame later, so there is never a moment with two. */
      if (mode === "popover" && document.querySelector(".tee-sb-shell"))
        if (document.querySelector(POPUP)) removeShell();
      schedule();
    }).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    if (window.TEE_FEATURES) window.TEE_FEATURES.onChange(schedule);
    /* flags shown or hidden everywhere (flags.js, a class on <html>) */
    new MutationObserver(schedule).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    /* "Now" moves on with the clock. */
    setInterval(function () {
      if (openLabel) schedule();
    }, 30 * 1000);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();
