/* Toddle Enhancement Extension — the student sidebar (MAIN world, document_start).
 *
 * One panel, the extension's own, on every page: a click on a student (any
 * avatar Toddle labels "Show profile details for…", a link to a student's
 * profile, the gradebook's student column, a photo in the class portfolio's
 * list) opens it at once, docked to the right, full height, until closed
 * (×, Esc, or the same student again). Another student switches it.
 *
 *  - Toddle's own small popover never opens while the sidebar is on: the
 *    real hover and click events never reach Toddle's trigger. A Cmd, Ctrl,
 *    Shift or middle click is Toddle's, unchanged.
 *  - Who it is comes from the props React keeps above the avatar (an `id`
 *    with `userType` "student" or "staff").
 *  - The top bar: Back (in the class view) on the left; the full profile, a
 *    message button and × on the right. Then the photo beside the name,
 *    grade and age, and today's code; the Now card; then the homeroom
 *    advisor, the school's fields, contacts, flags (behind the eye while
 *    flags are hidden) and the classes (Today and All) — from the shared
 *    roster (roster.js), each thing once.
 *  - Its look is Toddle's: its design tokens (CSS variables), each with a
 *    fallback in one place (style()).
 *
 * With the sidebar off, Toddle's popover behaves as Toddle made it; only the
 * free flags eye is added to it.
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
  if (window.__TEE_STUDENT_SIDEBAR__ === true) return;
  window.__TEE_STUDENT_SIDEBAR__ = true;

  var TRIGGER = '[aria-label^="Show profile details for"]';
  var POPUP = '[class*="BasicAccessPoint__popupContainer"]';
  var ROOT = '[class*="BasicAccessPoint__accessPopoverRoot"]';
  var ALERTS = '[class*="StudentAlertsSection__studentAlertsSection"]';
  /* The Attendance dashboard's Students tab: avatar and name side by side. */
  var DASH =
    '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
  /* attendance-page.js's "Now: <class> · <teacher>" line under a name. */
  var NOW_LINE = ".tee-dash-now[data-tee-class]";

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

  /** Where "Open full profile" should go.
   *
   * profileUrl() can only synthesise an address on /platform/<n> pages. The
   * admin portal is not one of those, so there it returns null — and the
   * button it feeds simply was not rendered, which is why the profile icon
   * went missing and a teacher could not reach the real profile from the
   * sidebar at all.
   *
   * A click that came from a profile link already carries the right address
   * for whatever part of Toddle it was in. Prefer the synthesised one (it
   * keeps the teacher in the programme they are looking at), fall back to the
   * link we were given, and only then give up. */
  function profileHrefFor(pathname, studentId, knownHref) {
    var made = profileUrl(pathname, studentId);
    if (made) return made;
    /* The fallback goes straight into an href, so it has to be a path on this
       site and nothing else: one leading slash (two would be another origin),
       and a student-profile path. An absolute address is refused however much
       it looks right: studentFromHref matches the path anywhere in the
       string, so one naming another host and ending in a plausible
       student-profile path would otherwise pass straight into the href. */
    var href = String(knownHref || "");
    if (href.charAt(0) !== "/" || href.charAt(1) === "/") return null;
    if (
      !/^\/[\w\-./]*\/student-profile\//.test(href) &&
      href.indexOf("/student-profile/") !== 0
    )
      return null;
    return studentFromHref(href) ? href : null;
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

  /** The one teacher marked Primary on a class, or null. Never more than
      one: the class's primary teacher when roster.js's primaryOf finds
      exactly one; else the timetabled teacher, when there is exactly one
      (and, if Toddle named several primaries, they are one of them); else
      nobody. Toddle can link several staff to a class (ELA showed both its
      teachers as Primary), and a guess is worse than no pill. */
  function primaryOne(entry, timetabled) {
    var primary = (entry && entry.primaryTeachers) || [];
    if (primary.length === 1) return primary[0];
    var slot = (timetabled || []).filter(function (t, i, all) {
      return (
        t &&
        t.id != null &&
        all.findIndex(function (o) {
          return o && String(o.id) === String(t.id);
        }) === i
      );
    });
    if (primary.length)
      slot = slot.filter(function (t) {
        return primary.some(function (p) {
          return String(p.id) === String(t.id);
        });
      });
    return slot.length === 1 ? slot[0] : null;
  }

  /** Every teacher on a class, once each; the primary teacher (primaryOne)
      first and the only one marked. */
  function teacherList(entry, timetabled) {
    var all = (entry && entry.teachers) || [];
    var one = primaryOne(entry, timetabled);
    var oneId = one ? String(one.id) : null;
    var out = [];
    if (one) {
      var also = all.filter(function (a) {
        return String(a.id) === oneId;
      })[0];
      out.push({
        id: oneId,
        name: one.name || (also && also.name) || "",
        email: one.email || (also && also.email) || "",
        title: one.title || (also && also.title) || "",
        primary: true,
      });
    }
    /* Everyone else, and any other teacher Toddle linked as primary who is
       not on the class list: listed, never marked. */
    var seen = {};
    if (oneId) seen[oneId] = true;
    all.concat((entry && entry.primaryTeachers) || []).forEach(function (t) {
      if (!t || t.id == null || seen[String(t.id)]) return;
      seen[String(t.id)] = true;
      out.push({
        id: String(t.id),
        name: t.name || "",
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
        } catch {}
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
        } catch {}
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

  /** One mailto: for several people: every valid address, in order, joined
      the way mail clients read a To line. "" when none is valid. Each one
      goes through mailtoHref, so no address can carry a header or a query
      of its own into the link. */
  function groupMailto(emails) {
    var parts = (emails || [])
      .map(function (e) {
        return mailtoHref(e).slice("mailto:".length);
      })
      .filter(Boolean);
    return parts.length ? "mailto:" + parts.join(",") : "";
  }

  /** What a class's ticked teachers allow: email and copy take every
      ticked teacher who has a valid address. */
  function groupActions(picked) {
    var list = picked || [];
    var emails = list
      .map(function (t) {
        return t && typeof t.email === "string" ? t.email.trim() : "";
      })
      .filter(function (e) {
        return !!mailtoHref(e);
      });
    return {
      count: list.length,
      emails: emails,
      mailto: groupMailto(emails),
      missing: list.length - emails.length,
    };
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

  /* ================= Toddle's own icons ================= */

  /* Teachers look for the icons they know from Toddle, so the sidebar uses
     Toddle's: drawn live, on Toddle's page, from Toddle's own icon module,
     which Toddle loads on every page. The extension ships none of Toddle's
     artwork. Where the module cannot be found (Toddle changed how it is
     built, or a page without it), the sidebar keeps its own glyphs below.

     Safety: nothing from the page is parsed as markup. An icon component is
     called to get its element tree (Toddle's icons: a class wrapper whose
     render reads only its props, around memo(forwardRef(props => an <svg>
     and its <path>s))), and iconShape() keeps only SVG
     drawing elements and drawing attributes, with literal values; colours
     become currentColor. buildIcon() then creates those elements itself. */
  var TODDLE_ICONS = {
    close: ["CloseOutlined"],
    // the icon of the profile button in Toddle's own student popover
    profile: ["ProfileOutlined", "UserProfileOutlined"],
    message: ["ChatTextOutlined", "ChatOutlined"],
    mail: ["EnvelopePlainOutlined", "EmailOutlined"],
    copy: ["CopyOutlined"],
    people: ["MultipleUsersOutlined"],
    eye: ["EyeOutlined"],
    eyeOff: ["EyeSlashOutlined", "EyeHiddenOutlined"],
  };
  var SVG_TAGS = {
    svg: 1,
    g: 1,
    path: 1,
    circle: 1,
    ellipse: 1,
    rect: 1,
    line: 1,
    polyline: 1,
    polygon: 1,
  };
  /* React prop name -> SVG attribute */
  var SVG_ATTRS = {
    viewBox: "viewBox",
    d: "d",
    fill: "fill",
    fillRule: "fill-rule",
    clipRule: "clip-rule",
    stroke: "stroke",
    strokeWidth: "stroke-width",
    strokeLinecap: "stroke-linecap",
    strokeLinejoin: "stroke-linejoin",
    cx: "cx",
    cy: "cy",
    r: "r",
    rx: "rx",
    ry: "ry",
    x: "x",
    y: "y",
    x1: "x1",
    y1: "y1",
    x2: "x2",
    y2: "y2",
    width: "width",
    height: "height",
    points: "points",
    transform: "transform",
    opacity: "opacity",
  };

  /** One attribute value, or null: literal numbers and plain drawing values
      only, never a reference (url(), a script). A colour becomes
      currentColor, so the icon takes the sidebar's colour. */
  function svgValue(attr, v) {
    if (typeof v === "number") return isFinite(v) ? String(v) : null;
    if (typeof v !== "string" || v.length > 4000) return null;
    if (/url\(|script:|[<>"]/i.test(v)) return null;
    if (attr === "fill" || attr === "stroke")
      return v === "none" ? "none" : "currentColor";
    return v;
  }

  /** The drawable shape of a React element tree: { tag, attrs, children },
      or null. Components (plain functions, forwardRef, memo) are called for
      their output; anything else is dropped. Pure: no document needed. */
  function iconShape(node, depth) {
    depth = depth || 0;
    if (depth > 16 || !node || typeof node !== "object") return null;
    if (Array.isArray(node)) return null;
    var type = node.type,
      props = node.props || {};
    try {
      if (typeof type === "function") {
        /* A class component: Toddle wraps every icon in one
           (WithSystemIcon), whose render() reads only this.props. Its
           render is called with the props alone, no constructor. */
        if (type.prototype && type.prototype.isReactComponent) {
          if (typeof type.prototype.render !== "function") return null;
          return iconShape(
            type.prototype.render.call({ props: props, state: null }),
            depth + 1,
          );
        }
        return iconShape(type(props), depth + 1);
      }
      if (type && typeof type === "object") {
        if (typeof type.render === "function")
          return iconShape(type.render(props, null), depth + 1);
        if (type.type)
          return iconShape({ type: type.type, props: props }, depth + 1);
        return null;
      }
    } catch {
      return null; // an icon that needs more than its props: not ours to draw
    }
    if (typeof type !== "string" || !SVG_TAGS[type]) return null;
    var attrs = {};
    Object.keys(props).forEach(function (k) {
      if (!SVG_ATTRS.hasOwnProperty(k)) return;
      var v = svgValue(SVG_ATTRS[k], props[k]);
      if (v !== null) attrs[SVG_ATTRS[k]] = v;
    });
    var kids = [].concat(props.children === undefined ? [] : props.children);
    var children = [];
    kids.forEach(function (c) {
      var shape = iconShape(c, depth + 1);
      if (shape) children.push(shape);
    });
    return { tag: type, attrs: attrs, children: children };
  }

  /** Toddle's icon exports, from its webpack module factories, or null.
      The factories' source is read to find the module that exports the
      icons (no other module is run); that one is then required. */
  function findIconExports(req) {
    if (typeof req !== "function" || !req.m || typeof req.m !== "object")
      return null;
    var ids = Object.keys(req.m);
    for (var i = 0; i < ids.length; i++) {
      var src;
      try {
        src = Function.prototype.toString.call(req.m[ids[i]]);
      } catch {
        continue;
      }
      if (
        src.indexOf("CloseOutlined:") === -1 ||
        src.indexOf("CopyOutlined:") === -1 ||
        src.indexOf("MultipleUsersOutlined:") === -1
      )
        continue;
      try {
        var ex = req(ids[i]);
        if (ex && typeof ex === "object" && ex.CloseOutlined) return ex;
      } catch {}
    }
    return null;
  }

  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__({
      profileUrl: profileUrl,
      profileHrefFor: profileHrefFor,
      groupMailto: groupMailto,
      groupActions: groupActions,
      personFromFiber: personFromFiber,
      studentIdFromFiber: studentIdFromFiber,
      classFromFiber: classFromFiber,
      nameFromLabel: nameFromLabel,
      studentFromHref: studentFromHref,
      navigatesFromFiber: navigatesFromFiber,
      teacherList: teacherList,
      primaryOne: primaryOne,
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
      iconShape: iconShape,
      findIconExports: findIconExports,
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

  /* One sidebar, ours, everywhere: Toddle's own student popover is never
     opened while the sidebar is on. The open student is remembered by its
     label, and the element looked up again when needed. */
  var openLabel = null;
  var studentId = null; // from React's props on the avatar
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
        if (!sidebarOn()) return;
        if (e.target && e.target.closest && e.target.closest(TRIGGER))
          e.stopImmediatePropagation();
      },
      true,
    );
  });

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
  /* The profile address the click arrived with, for parts of Toddle where one
     cannot be synthesised (openStudent, profileHrefFor). */
  var openProfileHref = "";
  var openPath = null; // the page the panel was opened on
  function keyOf(who, label) {
    return who ? who.type + ":" + who.id : "label:" + label;
  }

  /* switching: true when another student opens straight after, so focus
     goes to the new panel rather than back to the page. */
  function close(switching) {
    var t = currentTrigger();
    var panel = document.querySelector(".tee-sb-panel");
    if (panel) {
      var hadFocus = panel.contains(document.activeElement);
      panel.remove();
      var back = returnFocus && returnFocus.isConnected ? returnFocus : t;
      if (!switching && hadFocus && back && back.focus) back.focus();
    }
    openLabel = null;
    openKey = null;
    openPath = null;
    FLAGS = { id: null, state: null, revealed: false };
    studentId = null;
    view = null;
    returnFocus = null;
  }

  function focusTarget(from, fallback) {
    return (
      (from && from.closest && from.closest("a,button,[tabindex]")) || fallback
    );
  }

  /* Any student or teacher avatar: our panel, at once. Who it is comes
     from React's props on the avatar; Toddle's popover is never asked for. */
  function open(trigger, from, who) {
    if (openLabel) close(true);
    openLabel = trigger.getAttribute("aria-label");
    openKey = keyOf(who, openLabel);
    returnFocus = focusTarget(from, trigger);
    return openPanel(trigger, who);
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
    if (target.closest(".tee-sb-panel, " + POPUP)) return null;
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

  /* A student from a profile link, or the gradebook: our panel.
     `href`, when the click came from a profile link, is that link's own
     address — the one route to the real profile that works in every part of
     Toddle, including the ones we cannot build an address for. */
  function openStudent(id, name, from, href) {
    openProfileHref = href || "";
    var who = { id: String(id) };
    who.type = "student"; // (not an action: the store hears only chatActions)
    if (openKey === keyOf(who)) return close();
    if (openLabel) close(true);
    openLabel = "Show profile details for " + (name || "");
    openKey = keyOf(who);
    returnFocus = focusTarget(from, null);
    openPanel(null, who, name);
  }

  /** Is there anything to open that beats Toddle's own click?
   *
   * The test is deliberately "can the teacher still get to the real profile
   * from inside our panel", not "is our data loaded". A sidebar missing its
   * timetable card is a smaller failure than a student name that no longer
   * goes anywhere, and only the second one is worth refusing the click over.
   */
  function canOpenPanel(studentId, knownHref) {
    return !!profileHrefFor(window.location.pathname, studentId, knownHref);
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
        if (listed && canOpenPanel(listed.id, "")) {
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
        /* A link is a way out of the page. Taking it over is only justified
           while we can offer something in its place, so a click is never
           swallowed unless the panel is actually going to open. Without this
           a school whose set-up we cannot read loses the ability to reach a
           student's profile at all: we cancel the navigation, fail to render,
           and the teacher is left clicking a name that does nothing. */
        var linkHref = link.getAttribute("href");
        if (!canOpenPanel(id, linkHref)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        return openStudent(
          id,
          link.textContent.replace(/\s+/g, " ").trim(),
          link,
          linkHref,
        );
      }
      var who = personOf(trigger);
      /* Without an id from React there is nothing to show: Toddle's own
         click stands (its hover stays blocked). */
      if (!who) return;
      if (trigger.closest(DASH) && who.type !== "student") return;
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
    hideTip();
    if (view && view.back) backToStudent();
    else close();
  });

  /* ================= tooltips ================= */

  /* The sidebar's icon buttons used to rely on the browser's own tooltip:
     a `title`, shown only after a second's hover, unstyled, and never on
     keyboard focus — so a teacher saw three unlabelled glyphs and had to
     guess. Ours appear quickly on hover and at once on keyboard focus, in
     Toddle's own look.

     The text is the control's `data-tee-tip`, else its aria-label. The
     aria-label stays the control's accessible name, so the tooltip is
     aria-hidden: announcing it as well would say everything twice. One
     tooltip element, reused; it lives inside the panel so it takes the
     panel's tokens, and is position:fixed so the panel cannot clip it. */
  var TIP = null; // the tooltip element
  var tipFor = null; // the control it is showing for
  var tipTimer = null;
  var TIP_DELAY = 300; // hover only; keyboard focus shows at once
  var TIPPED = ".tee-sb-panel [data-tee-tip], .tee-sb-panel .tee-sb-iconbtn";

  function tipText(node) {
    return (
      (node &&
        (node.getAttribute("data-tee-tip") ||
          node.getAttribute("aria-label"))) ||
      ""
    );
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tipTimer = null;
    tipFor = null;
    if (TIP) TIP.classList.remove("tee-sb-tip-on");
  }

  function showTip(node) {
    clearTimeout(tipTimer);
    tipTimer = null;
    var text = tipText(node);
    var panel = node && node.closest && node.closest(".tee-sb-panel");
    if (!text || !panel || !document.contains(node)) return hideTip();
    if (!TIP || !panel.contains(TIP)) {
      TIP = el("div", "tee-sb-tip");
      TIP.setAttribute("aria-hidden", "true");
      panel.appendChild(TIP);
    }
    /* Through CSS, not as text: the tooltip never adds a word to the
       panel's text, so nothing reading it (a find on the page, a screen
       reader that ignored aria-hidden) meets a name twice. */
    TIP.setAttribute("data-tip", text);
    tipFor = node;
    /* Above the control, centred on it; below when there is no room above.
       Kept 8px inside the window either side. */
    var r = node.getBoundingClientRect();
    TIP.style.left = "0px";
    TIP.style.top = "0px";
    var w = TIP.offsetWidth,
      h = TIP.offsetHeight;
    var gap = 8;
    var top = r.top - h - gap;
    var below = top < gap;
    if (below) top = r.bottom + gap;
    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(gap, Math.min(left, window.innerWidth - w - gap));
    TIP.style.left = Math.round(left) + "px";
    TIP.style.top = Math.round(top) + "px";
    TIP.setAttribute("data-side", below ? "below" : "above");
    TIP.classList.add("tee-sb-tip-on");
  }

  function tipTarget(node) {
    return node && node.closest ? node.closest(TIPPED) : null;
  }

  document.addEventListener(
    "pointerover",
    function (e) {
      if (e.pointerType === "touch") return;
      var t = tipTarget(e.target);
      if (!t) return;
      if (t === tipFor) return;
      hideTip();
      tipFor = t;
      tipTimer = setTimeout(function () {
        if (tipFor === t) showTip(t);
      }, TIP_DELAY);
    },
    true,
  );
  document.addEventListener(
    "pointerout",
    function (e) {
      var t = tipTarget(e.target);
      if (!t || t !== tipFor) return;
      /* still inside the same control: its glyph, its label */
      if (e.relatedTarget && t.contains(e.relatedTarget)) return;
      hideTip();
    },
    true,
  );
  document.addEventListener(
    "focusin",
    function (e) {
      var t = tipTarget(e.target);
      if (!t) return;
      /* Keyboard focus only: a click also focuses, and a tooltip popping up
         under the pointer at the moment of clicking is noise. */
      var keyboard = false;
      try {
        keyboard = t.matches(":focus-visible");
      } catch {}
      if (keyboard) showTip(t);
    },
    true,
  );
  document.addEventListener(
    "focusout",
    function (e) {
      if (tipTarget(e.target) === tipFor) hideTip();
    },
    true,
  );
  /* Anything that moves the control out from under the tooltip. */
  document.addEventListener("pointerdown", hideTip, true);
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);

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
    } catch {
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
    } catch {}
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
    } catch {}
  }
  function academicYear() {
    if (YEAR) return YEAR;
    try {
      var y = window.localStorage.getItem(YEAR_KEY);
      if (y && /^\d+$/.test(y)) YEAR = y;
    } catch {}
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
    } catch {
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

    /* status | block, class, room and teacher | the block's code */
    var card = el("div", "tee-sb-nowcard tee-sb-now-" + st.kind);
    card.appendChild(
      el(
        "div",
        "tee-sb-nowhead",
        { now: "Now", next: "Next", over: "School day over" }[st.kind] ||
          "Today",
      ),
    );
    var main = el("div", "tee-sb-nowmain");
    var chip = el("div", "tee-sb-nowchip");
    card.appendChild(main);
    card.appendChild(chip);
    slot.appendChild(card);
    if (st.kind === "over") {
      main.appendChild(
        st.summary.length
          ? summaryLine(st.summary)
          : el(
              "div",
              "tee-sb-muted tee-sb-summary",
              "No attendance marked today",
            ),
      );
      return;
    }
    var words = {
      none: "No classes today",
      unknown: "Timetable not available",
      loading: "Loading today…",
    };
    if (words[st.kind]) {
      main.appendChild(el("div", "tee-sb-nowline", words[st.kind]));
      return;
    }

    if (st.kind === "now")
      chip.appendChild(
        n.mark
          ? codeChip(n.mark, "Attendance for this block")
          : noneChip("Not marked yet"),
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
    if (n.room || teacher.length)
      where.appendChild(roomLine(n.room, teacher, "tee-sb-muted tee-sb-room"));
    if (cls) {
      where.type = "button";
      where.title = "This class: its teachers, their emails, the room";
      where.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openSlot(n);
      });
    }
    main.appendChild(where);
    /* before or between blocks: today's marks so far */
    if (st.kind === "next" && st.summary.length)
      main.appendChild(summaryLine(st.summary));
  }

  /* "Room 12 · Sam Price · Biology Teacher": the room, then each teacher
     with their display title; all muted, on one line. */
  function roomLine(room, teachers, cls) {
    var line = staffLine(teachers, cls);
    if (room)
      line.insertBefore(
        document.createTextNode(
          room + (teachers && teachers.length ? " · " : ""),
        ),
        line.firstChild,
      );
    return line;
  }

  /* No code (yet): Toddle's empty circle with a dash, which teachers know
     from Toddle, with the words beside it, because the circle alone did
     not say what it meant. The circle carries the name for screen readers;
     the words are for the eye only, so nothing is announced twice. */
  function noneChip(label) {
    var wrap = el("span", "tee-sb-unmarked");
    wrap.appendChild(el("span", "tee-sb-unmarked-text", label));
    wrap.lastChild.setAttribute("aria-hidden", "true");
    var none = el("span", "tee-sb-code tee-sb-code-none", "–");
    none.setAttribute("role", "img");
    none.setAttribute("aria-label", "Attendance: " + label.toLowerCase());
    wrap.appendChild(none);
    return wrap;
  }

  /* An attendance code, as Toddle shows one: the short form on the mark's
     colour; the full name on hover and to screen readers. */
  /* As Toddle draws it (its attendance icon): a circle in the colour Toddle
     gives it (its attendance category's), the code in white; the code's
     name on hover and to screen readers. One size, 24px, everywhere. */
  function codeChip(mark, what) {
    var c = el("span", "tee-sb-code", mark.abbreviation || mark.label);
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
      one.appendChild(codeChip(s, "Attendance"));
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
      var item = el(
        b.course ? "button" : "div",
        "tee-sb-slotbtn tee-sb-rowbtn",
      );
      item.setAttribute("data-slot", String(i));
      if (b.course) item.setAttribute("data-class-id", b.course.id);
      if (b.when === "now") li.setAttribute("aria-current", "time");
      var main = el("div", "tee-sb-slot-main tee-sb-rowmain");
      var line = el("div", "tee-sb-slot-when tee-sb-muted");
      line.appendChild(el("span", "tee-sb-slot-block", b.label || "—"));
      if (b.time) {
        line.appendChild(document.createTextNode(" · "));
        line.appendChild(el("span", "tee-sb-slot-time", b.time));
      }
      main.appendChild(line);
      if (b.course)
        main.appendChild(el("div", "tee-sb-slot-class", b.course.title));
      if (b.room || (b.teachers && b.teachers.length))
        main.appendChild(
          roomLine(b.room, b.teachers, "tee-sb-muted tee-sb-slot-more"),
        );
      item.appendChild(main);
      /* the period's attendance code, far right: its mark; "–" once the
         period has begun with none; nothing for one still to come */
      if (b.mark) item.appendChild(codeChip(b.mark, "Attendance"));
      else if (b.when !== "later") item.appendChild(noneChip("Not marked"));
      if (b.course) {
        item.type = "button";
        item.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          openSlot(b);
        });
      }
      /* by slot: a double period lists one class twice, and each row gets
         its own group, id and ticks */
      if (b.course)
        withGroup(li, item, b.course.id, b.course.title, "today" + i);
      else li.appendChild(item);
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
    var a = el(href ? "a" : "span", "tee-sb-mail", address);
    if (href) {
      a.href = href;
      a.addEventListener("click", function (e) {
        watchMail(e, href);
      });
    }
    a.title = address;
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
    var x = el("button", "tee-sb-close tee-sb-iconbtn");
    x.innerHTML = CLOSE_ICON; // a fixed string, no data in it
    useToddleIcon(x, "close");
    x.type = "button";
    x.setAttribute("data-tee-tip", "Close (Esc)");
    x.setAttribute("aria-label", "Close student sidebar");
    x.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      close();
    });
    return x;
  }

  /* Toddle's icons on the page (see "Toddle's own icons" above). Toddle's
     webpack runtime runs the callback of any chunk pushed onto its chunk
     list with its module loader: one pushed here borrows it, once. */
  var iconExports; // undefined: not looked for yet
  var iconTries = 0;
  function toddleIconExports() {
    if (iconExports) return iconExports;
    if (iconTries >= 3) return null; // not on this page: our glyphs stand
    iconTries++;
    try {
      var chunks = window.webpackChunktoddle_web;
      if (!chunks || typeof chunks.push !== "function") return null;
      var req = null;
      chunks.push([
        ["tee-icons-" + iconTries],
        {},
        function (r) {
          req = r;
        },
      ]);
      iconExports = findIconExports(req);
    } catch {
      iconExports = null;
    }
    return iconExports;
  }
  var iconShapes = {}; // role -> shape (null: Toddle has none for it)
  function toddleShape(role) {
    if (iconShapes.hasOwnProperty(role)) return iconShapes[role];
    var ex = toddleIconExports();
    if (!ex) return null; // looked again next time, up to three tries
    var names = TODDLE_ICONS[role] || [];
    var shape = null;
    for (var i = 0; i < names.length && !shape; i++) {
      var Icon = null;
      try {
        Icon = ex[names[i]];
      } catch {}
      if (!Icon) continue;
      shape = iconShape({ type: Icon, props: {} });
      if (shape && shape.tag === "svg" && shape.children.length)
        shape.name = names[i];
      else shape = null;
    }
    iconShapes[role] = shape;
    return shape;
  }
  var SVG_NS = "http://www.w3.org/2000/svg";
  function buildShape(shape) {
    var el = document.createElementNS(SVG_NS, shape.tag);
    Object.keys(shape.attrs).forEach(function (a) {
      el.setAttribute(a, shape.attrs[a]);
    });
    shape.children.forEach(function (c) {
      el.appendChild(buildShape(c));
    });
    return el;
  }
  /** Swap the glyph in `host` (its first <svg>) for Toddle's icon for
      `role`, at the glyph's size. Without Toddle's icon, nothing changes. */
  function useToddleIcon(host, role) {
    var shape = toddleShape(role);
    var old = host && host.querySelector("svg");
    if (!shape || !old) return;
    var svg = buildShape(shape);
    ["width", "height"].forEach(function (a) {
      if (old.hasAttribute(a)) svg.setAttribute(a, old.getAttribute(a));
    });
    if (!svg.hasAttribute("fill")) svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("data-tee-icon", "toddle:" + shape.name);
    old.replaceWith(svg);
  }

  /* Fixed markup from this file only, never anything from the page: outline
     glyphs in Toddle's style, one size (20px) everywhere. */
  var PROFILE_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/>' +
    '<path d="M5.5 17c.6-1.8 2-2.8 3.5-2.8s2.9 1 3.5 2.8"/><path d="M15 10h3M15 13.5h3"/></svg>';
  var MESSAGE_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/></svg>';
  var CLOSE_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M6 6l12 12M18 6L6 18"/></svg>';
  var PEOPLE_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.7-3 2.9-4.8 5.5-4.8s4.8 1.8 5.5 4.8"/>' +
    '<path d="M15.5 6a3 3 0 0 1 0 5.4M17.5 14.6c1.6.6 2.6 2.2 3 4.4"/></svg>';
  var MAIL_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/></svg>';
  var COPY_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>';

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
    } catch {
      return null;
    }
  }

  function canChatInToddle(user) {
    if (!user || !/^\d+$/.test(String(user.id))) return false;
    try {
      var st = toddleStore();
      return !!st && chatReady(st.getState());
    } catch {
      return false;
    }
  }

  /** The one way into openToddleChat: a person's click. A script's
      synthetic click (isTrusted false) opens nothing, whichever button it
      targets — the check lives here, once, for every caller. */
  function chatFromClick(e, user) {
    if (!e || !e.isTrusted) return false;
    return openToddleChat(user);
  }

  /* Only ever called from chatFromClick. */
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
    var b = document.createElement(target.kind === "email" ? "a" : "button");
    b.className = "tee-sb-msg tee-sb-iconbtn";
    b.innerHTML = MESSAGE_ICON; // a fixed string, no data in it
    useToddleIcon(b, "message");
    b.setAttribute("aria-label", target.label);
    if (target.kind === "email") {
      b.href = target.href;
      b.addEventListener("click", function (e) {
        watchMail(e, target.href);
      });
    } else {
      b.type = "button";
      b.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        /* a person's click only: a script's synthetic click opens nothing */
        if (!e.isTrusted) return;
        /* Toddle's chat gone since the button was drawn: email instead. */
        var href = mailtoHref(user.email);
        if (!chatFromClick(e, user) && href) {
          window.location.href = href;
          watchMail(e, href);
        }
      });
    }
    return b;
  }

  /* ================= a class's teachers, as a group ================= */

  /* Beside every class: its teachers, to tick, then email together or copy
     their addresses. Email only: Toddle's chat opens one person at a time
     and has no group to open, so the group does not offer it.

     Which groups are open and who is unticked are kept here, per class, and
     not only in the page: the Today tab rebuilds its rows whenever a block
     starts or ends, and a teacher's choices must not be undone by the clock.
     Ticking in one tab shows in the other. Both are forgotten when the panel
     moves to another student. */
  var GROUPS = { student: null, open: {}, off: {} };
  function groupState() {
    if (GROUPS.student !== studentId)
      GROUPS = { student: studentId, open: {}, off: {} };
    return GROUPS;
  }

  function counted(n, one, many) {
    return n + " " + (n === 1 ? one : many);
  }

  /* A person's click puts text on the clipboard. The older route is kept for
     where the asynchronous one is refused; it borrows focus, so focus is put
     back where it was. */
  function copyText(text) {
    function legacy() {
      var back = document.activeElement;
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText =
        "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {}
      ta.remove();
      if (back && back.focus) back.focus();
      return ok;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText)
        return navigator.clipboard.writeText(text).then(function () {
          return true;
        }, legacy);
    } catch {}
    return Promise.resolve(legacy());
  }

  /* A mailto: link opens whatever the computer has set up for email. Where
     nothing is (a Chromebook, or Gmail in a tab that was never made Chrome's
     email handler) Chrome does nothing at all, and the link looks broken.
     So after a person clicks one of ours, the page is watched for a moment:
     an email app or a compose tab takes focus or hides the page. If neither
     happens, the addresses go on the clipboard and the panel says so, which
     is something the teacher can act on. */
  var MAIL_WAIT = 1200; // ms an email app has to show up
  var MAIL_NOTE_MS = 7000;
  function watchMail(e, href, say) {
    /* a person's click only; whether to follow the link is the caller's */
    if (!e || !e.isTrusted) return;
    /* where to say so: the caller's own place for it (the teacher group's
       status line), else just under what was clicked */
    var at = e.currentTarget;
    var tell =
      typeof say === "function"
        ? say
        : function (text) {
            mailNote(text, at);
          };
    var to;
    try {
      to = decodeURIComponent(String(href || "").replace(/^mailto:/, ""))
        .split(",")
        .filter(Boolean);
    } catch {
      return;
    }
    if (!to.length) return;
    var left = false;
    function gone() {
      left = true;
    }
    function hidden() {
      if (document.visibilityState === "hidden") left = true;
    }
    window.addEventListener("blur", gone);
    document.addEventListener("visibilitychange", hidden);
    setTimeout(function () {
      window.removeEventListener("blur", gone);
      document.removeEventListener("visibilitychange", hidden);
      if (left || !document.hasFocus()) return;
      var what = to.length === 1 ? "address" : "addresses";
      copyText(to.join(", "))
        .then(function (ok) {
          tell(
            ok
              ? "No email app opened, so the " +
                  what +
                  " " +
                  (to.length === 1 ? "is" : "are") +
                  " copied. Paste into a new email."
              : "No email app opened: this computer has none set up for email links. The " +
                  what +
                  ": " +
                  to.join(", "),
          );
        })
        .catch(function () {
          /* the status line stays as it was: nothing to copy into */
        });
    }, MAIL_WAIT);
  }

  /* One note at a time, read out once, in the flow just under the block
     that holds what was clicked (its row, its person): it moves what is
     below it down rather than covering anything, and goes after a while. */
  var mailNoteTimer = null;
  function mailNote(text, at) {
    var panel = document.querySelector(".tee-sb-panel");
    if (!panel) return;
    var old = panel.querySelector(".tee-sb-mailnote");
    if (old) old.remove();
    var block =
      (at &&
        at.closest &&
        at.closest(".tee-sb-row, .tee-sb-person, .tee-sb-card, li")) ||
      null;
    if (!block || !panel.contains(block)) return;
    var note = el("div", "tee-sb-mailnote", text);
    note.setAttribute("role", "status");
    note.setAttribute("aria-live", "polite");
    block.parentNode.insertBefore(note, block.nextSibling);
    clearTimeout(mailNoteTimer);
    mailNoteTimer = setTimeout(function () {
      note.remove();
    }, MAIL_NOTE_MS);
  }

  /* The glyph is set by the caller, as a literal constant, so that every
     innerHTML in this file is one a reviewer (and test/security.test.mjs)
     can read as fixed markup. */
  function groupAct(tag, cls) {
    var b = el(tag, "tee-sb-grpact " + cls);
    if (tag === "button") b.type = "button";
    return b;
  }
  function actLabel(b, label) {
    b.appendChild(el("span", "tee-sb-grpact-label", label));
  }

  function setUsable(b, on) {
    b.setAttribute("aria-disabled", on ? "false" : "true");
  }
  function usable(b) {
    return b.getAttribute("aria-disabled") !== "true";
  }

  /** Fill an open group once its teachers are known. Filled once: after
      that the checkboxes are the teacher's, and a refresh must not reset
      them. */
  function fillGroup(box) {
    var classId = box.getAttribute("data-tee-group");
    var info = CLASS_INFO[classId];
    var state =
      !info || info === "loading"
        ? "loading"
        : info === "error"
          ? "error"
          : "ready";
    var had = box.getAttribute("data-state");
    if (had === "ready" || had === state) return;
    box.setAttribute("data-state", state);
    box.textContent = "";
    if (state !== "ready") {
      box.appendChild(
        el(
          "div",
          "tee-sb-muted tee-sb-grpnote",
          state === "loading"
            ? "Loading the teachers…"
            : "This class's teachers could not be loaded.",
        ),
      );
      return;
    }
    var teachers = teacherList(info);
    if (!teachers.length) {
      box.appendChild(
        el(
          "div",
          "tee-sb-muted tee-sb-grpnote",
          "No teachers are listed for this class.",
        ),
      );
      return;
    }
    var g = groupState();
    var gkey = box.getAttribute("data-tee-key") || classId;
    var off = g.off[gkey] || (g.off[gkey] = {});

    var list = el("ul", "tee-sb-grplist");
    teachers.forEach(function (t) {
      var li = el("li", "tee-sb-grpitem");
      var pick = el("label", "tee-sb-grppick");
      var tick = document.createElement("input");
      tick.type = "checkbox";
      tick.className = "tee-sb-grpcheck";
      tick.checked = !off[t.id];
      tick.addEventListener("change", function () {
        if (tick.checked) delete off[t.id];
        else off[t.id] = true;
        update();
      });
      pick.appendChild(tick);
      var who = el("span", "tee-sb-grpwho");
      var line = el("span", "tee-sb-grpline");
      line.appendChild(el("span", "tee-sb-grpname", t.name || "Unnamed"));
      if (t.primary) line.appendChild(el("span", "tee-sb-badge", "Primary"));
      who.appendChild(line);
      who.appendChild(
        el(
          "span",
          "tee-sb-muted tee-sb-grpmail",
          mailtoHref(t.email) ? t.email.trim() : "No email on file",
        ),
      );
      pick.appendChild(who);
      li.appendChild(pick);
      list.appendChild(li);
    });
    box.appendChild(list);

    var bar = el("div", "tee-sb-grpbar");
    /* Email is a real link (right-click copies it, middle-click works);
       Copy is a button. */
    var mail = groupAct("a", "tee-sb-grp-mail");
    mail.innerHTML = MAIL_ICON;
    useToddleIcon(mail, "mail");
    actLabel(mail, "Email");
    var copy = groupAct("button", "tee-sb-grp-copy");
    copy.innerHTML = COPY_ICON;
    useToddleIcon(copy, "copy");
    actLabel(copy, "Copy emails");
    bar.appendChild(mail);
    bar.appendChild(copy);
    box.appendChild(bar);
    var status = el("div", "tee-sb-muted tee-sb-grpstatus");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    box.appendChild(status);

    var now = null;
    var flash = null; // "Copied …", for a moment
    function update() {
      var picked = teachers.filter(function (t) {
        return !off[t.id];
      });
      now = groupActions(picked);
      var n = now.emails.length;
      var why = picked.length
        ? "None of the ticked teachers has an email"
        : "Tick at least one teacher";

      setUsable(mail, n > 0);
      if (n) mail.href = now.mailto;
      else mail.removeAttribute("href");
      /* without an href a link drops out of the tab order; keep it reachable
         so its tooltip can say why it is off */
      mail.tabIndex = 0;
      mail.setAttribute(
        "data-tee-tip",
        n ? "Email " + counted(n, "teacher", "teachers") : why,
      );

      setUsable(copy, n > 0);
      copy.setAttribute(
        "data-tee-tip",
        n ? "Copy " + counted(n, "email address", "email addresses") : why,
      );

      if (flash) return;
      var line = counted(now.count, "teacher", "teachers") + " ticked";
      if (now.missing)
        line += " · " + counted(now.missing, "has no email", "have no email");
      status.textContent = line;
    }

    mail.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!usable(mail)) return e.preventDefault();
      /* said in the group's own status line, where the count was */
      watchMail(e, mail.getAttribute("href"), function (text) {
        flash = text;
        status.textContent = text;
        setTimeout(function () {
          flash = null;
          update();
        }, MAIL_NOTE_MS);
      });
    });
    copy.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      /* a person's click only: a script's synthetic click copies nothing */
      if (!e.isTrusted || !usable(copy)) return;
      var n = now.emails.length;
      copyText(now.emails.join(", "))
        .then(function (ok) {
          flash = ok
            ? "Copied " + counted(n, "email address", "email addresses")
            : "Could not copy: the browser refused. Use Email instead.";
          status.textContent = flash;
          setTimeout(function () {
            flash = null;
            update();
          }, 2500);
        })
        .catch(function () {
          /* the status line stays as it was: nothing to copy into */
        });
    });
    update();
  }

  /** A class row with its teachers icon beside it, and the group beneath.
      `rowBtn` is the row's own button (it opens the class); `scope` keeps
      apart the groups of the All tab and each Today slot (a class can be on
      Today twice): their ids, open-state and ticks. */
  function withGroup(li, rowBtn, classId, title, scope) {
    var key = scope + ":" + classId;
    var line = el("div", "tee-sb-classrow");
    line.appendChild(rowBtn);
    var btn = el("button", "tee-sb-grpbtn tee-sb-iconbtn");
    btn.type = "button";
    btn.innerHTML = PEOPLE_ICON;
    useToddleIcon(btn, "people");
    btn.setAttribute("aria-label", "Teachers of " + (title || "this class"));
    btn.setAttribute(
      "data-tee-tip",
      "Teachers: email them or copy their addresses",
    );
    var box = el("div", "tee-sb-grp");
    box.id =
      "tee-sb-grp-" + scope + "-" + String(classId).replace(/[^\w-]/g, "");
    box.setAttribute("data-tee-group", classId);
    box.setAttribute("data-tee-key", key);
    btn.setAttribute("aria-controls", box.id);
    function set(open) {
      box.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      if (open) {
        loadClass(classId);
        fillGroup(box);
      }
    }
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var open = box.hidden;
      groupState().open[key] = open;
      set(open);
      if (open) schedule();
    });
    set(!!groupState().open[key]);
    line.appendChild(btn);
    li.appendChild(line);
    li.appendChild(box);
  }

  /* Every open group whose teachers have arrived since: filled now. */
  function renderGroups(root) {
    Array.prototype.forEach.call(
      root.querySelectorAll(".tee-sb-grp:not([hidden])"),
      fillGroup,
    );
  }

  function renderDetails(root) {
    renderDetailsBox(root);
    if (!view) {
      renderNow(root);
      renderDaily(root);
      renderToday(root);
      renderHomeroom(root);
      renderOurFlags(root);
      renderGroups(root);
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
    useToddleIcon(eye, hidden ? "eye" : "eyeOff");
    eye.lastChild.textContent = hidden ? "Show flags" : "Hide flags";
    eye.setAttribute(
      "data-tee-tip",
      hidden
        ? "Show this student's flags here only — they stay hidden everywhere else"
        : "Hide this student's flags again",
    );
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
      value.appendChild(
        personRow("tee-sb-advisor", {
          name: t.name,
          nameCls: "tee-sb-advisor-name",
          sub: t.title,
          subCls: "tee-sb-staff-title",
          email: t.email,
          msg: messageButton(t),
        }),
      );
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
    /* A bare icon by the heading read as "message someone": it is the
       student's whole family channel, so it says so, in words. */
    if (family) {
      family.classList.remove("tee-sb-iconbtn");
      family.classList.add("tee-sb-textbtn");
      family.appendChild(el("span", "", "Message the family"));
      contacts.firstChild.appendChild(family);
    }
    if (!student.contacts.length)
      contacts.appendChild(el("div", "tee-sb-muted", "None listed."));
    student.contacts.forEach(function (c) {
      contacts.appendChild(contactRow(c));
    });
    box.appendChild(contacts);
    /* Family accounts no contact above stands for. */
    /* Flags, asked for only when shown (renderOurFlags). */
    var flags = section("Flags");
    flags.classList.add("tee-sb-flagsection");
    box.appendChild(flags);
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
    var ul = el("ul", "tee-sb-classlist");
    state.classes.forEach(function (c) {
      var li = el("li", "tee-sb-class");
      var link = el("button", "tee-sb-classlink tee-sb-rowbtn");
      link.type = "button";
      link.setAttribute("data-class-id", c.id);
      link.setAttribute(
        "data-tee-tip",
        "Open this class: its teachers, their emails, the room",
      );
      var main = el("div", "tee-sb-rowmain");
      main.appendChild(el("div", "tee-sb-class-title", c.title));
      var one = primaryOne(c);
      var primary = one ? one.name : "";
      var meta = [primary, c.course].filter(Boolean).join(" · ");
      if (meta) {
        var m = el("div", "tee-sb-muted tee-sb-class-meta", meta);
        if (primary) m.title = "Primary teacher";
        main.appendChild(m);
      }
      link.appendChild(main);
      link.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        showClass({ classId: c.id, title: c.title, block: blockFor(c.id) });
      });
      withGroup(li, link, c.id, c.title, "all");
      ul.appendChild(li);
    });
    if (state.classes.length) classes.appendChild(ul);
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
    var a = el(digits ? "a" : "div", "tee-sb-phone", number);
    if (digits) a.href = "tel:" + digits;
    a.title = String(number);
    return a;
  }

  /* A person: the name, then their title or relationship, phones and
     email, a line each; the message button at the right, centred on them. */
  function personRow(cls, p) {
    var r = el("div", "tee-sb-person " + cls);
    var main = el("div", "tee-sb-person-main");
    var name = el(
      "div",
      "tee-sb-person-name" + (p.nameCls ? " " + p.nameCls : ""),
      p.name || "—",
    );
    if (p.badge) name.appendChild(el("span", "tee-sb-badge", p.badge));
    main.appendChild(name);
    if (p.sub)
      main.appendChild(
        el("div", "tee-sb-muted" + (p.subCls ? " " + p.subCls : ""), p.sub),
      );
    (p.phones || []).forEach(function (ph) {
      main.appendChild(tel(ph));
    });
    if (p.email) main.appendChild(mailto(p.email));
    else if (p.none) main.appendChild(el("div", "tee-sb-muted", p.none));
    r.appendChild(main);
    if (p.msg) r.appendChild(p.msg);
    return r;
  }

  function contactRow(c) {
    return personRow("tee-sb-contact", {
      name: c.name,
      nameCls: "tee-sb-contact-name",
      sub: c.relationship,
      subCls: "tee-sb-relationship",
      phones: c.phones,
      email: c.email,
      none: (c.phones || []).length ? "" : "No email",
      msg:
        c.accountId &&
        messageButton({ id: c.accountId, name: c.name, email: c.email }),
    });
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
    var x = document.querySelector(".tee-sb-panel .tee-sb-close");
    (link || x || document.body).focus();
  }

  function focusView() {
    var f = document.querySelector(
      ".tee-sb-panel .tee-sb-back, .tee-sb-details .tee-sb-view-title",
    );
    if (f) f.focus();
  }

  /* As the student's own header shows it: Toddle's "Last, First". */
  function studentName() {
    return nameFromLabel(openLabel);
  }

  function teacherCard(t, cls) {
    return personRow(cls, {
      name: t.name,
      badge: t.primary && cls === "tee-sb-teacher" ? "Primary" : "",
      sub: t.title,
      subCls: "tee-sb-staff-title",
      email: t.email,
      none: "No email",
      msg: messageButton(t),
    });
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

    var list = teacherList(entry, view.block && view.block.teachers);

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

  /* ================= the panel ================= */

  /* One panel on every page. The top bar: Back on the left in the class
     view; on the right the profile, message and close buttons, the same
     32px icon buttons. Then the student's photo beside their name, grade
     and today's code, and the Now card below, full width. */
  function openPanel(trigger, who, label) {
    who = who || (trigger && personOf(trigger));
    if (!who) return close();
    openPath = window.location.pathname;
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
    bar.appendChild(el("div", "tee-sb-barleft"));
    var actions = el("div", "tee-sb-actions");
    var href =
      who.type === "student" &&
      profileHrefFor(openPath, who.id, openProfileHref);
    if (href) {
      var btn = el("a", "tee-sb-profile tee-sb-iconbtn");
      btn.innerHTML = PROFILE_ICON; // a fixed string, no data in it
      useToddleIcon(btn, "profile");
      btn.setAttribute("data-tee-tip", "Open full profile");
      btn.setAttribute("aria-label", "Open full profile");
      btn.href = href;
      actions.appendChild(btn);
    }
    var x = closeButton();
    actions.appendChild(x);
    bar.appendChild(actions);
    panel.appendChild(bar);

    var scroller = el("div", "tee-sb-scroll");
    var root = el("div", "tee-sb-root");
    if (who.type === "student") {
      var head = el("div", "tee-sb-head");
      head.appendChild(avatar("", name));
      var box = el("div", "tee-sb-who");
      var nameEl = el("div", "tee-sb-name", name);
      nameEl.title = name;
      box.appendChild(nameEl);
      box.appendChild(el("div", "tee-sb-sub", "Student"));
      box.appendChild(el("div", "tee-sb-dailyslot"));
      head.appendChild(box);
      root.appendChild(head);
      root.appendChild(el("div", "tee-sb-nowslot"));
    }
    scroller.appendChild(root);
    panel.appendChild(scroller);
    document.body.appendChild(panel);
    renderPanel(panel);
    x.focus();
  }

  /* The header's grade, photo and message button arrive with the roster.
     Written only when they change, so our own writes do not wake the
     observer again. */
  function renderPanel(panel) {
    var root = panel.querySelector(".tee-sb-root");
    setView(panel);
    renderBack(panel);
    renderDetails(root);
    var subEl = panel.querySelector(".tee-sb-head .tee-sb-sub");
    if (!subEl) return;
    var state = DETAILS[studentId];
    var student = state && typeof state === "object" ? state.student : null;
    /* The student's own message button, between the profile and close
       buttons. Its email, for the fallback, arrives with the roster. */
    var actions = panel.querySelector(".tee-sb-bar .tee-sb-actions");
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
        actions.insertBefore(mine, actions.querySelector(".tee-sb-close"));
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

  /* The left of the top bar: "← Back to <student>" in the class view opened
     from a student; otherwise what the panel is showing, so the bar is
     never an empty strip above it. */
  var BAR_TITLES = { class: "Class", staff: "Teacher" };
  function renderBack(panel) {
    var left = panel.querySelector(".tee-sb-barleft");
    var want = view && view.back ? "← Back to " + studentName() : "";
    var title = want ? "" : BAR_TITLES[view && view.kind] || "Student details";
    var b = left.querySelector(".tee-sb-back");
    var t = left.querySelector(".tee-sb-bartitle");
    if ((b ? b.textContent : "") === want && (t ? t.textContent : "") === title)
      return;
    left.textContent = "";
    if (!want) {
      left.appendChild(el("span", "tee-sb-bartitle", title));
      return;
    }
    b = el("button", "tee-sb-back", want);
    b.type = "button";
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      backToStudent();
    });
    left.appendChild(b);
  }

  /* Showing a class or a teacher: the student's own header steps aside. */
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
    useToddleIcon(toggle, shown ? "eyeOff" : "eye");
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
    /* Toddle's own popover, when the sidebar is off: the free flags eye. */
    var popup = document.querySelector(POPUP);
    var root = popup && popup.querySelector(ROOT);
    if (root) renderFlagsToggle(root);
    if (!sidebarOn()) {
      if (openLabel) close();
      return;
    }
    if (!openLabel) return;
    var panel = document.querySelector(".tee-sb-panel");
    /* The page moved on (another page; the panel removed). A row
       re-rendered or scrolled away does not close it. */
    if (!panel || window.location.pathname !== openPath) close();
    else renderPanel(panel);
  }

  function style() {
    /* Toddle's own design tokens (CSS variables on its :root), each with a
       fallback, in this one block; every rule below uses only these. On
       Toddle the panel follows Toddle exactly. */
    var TOKENS = [
      ["sp-4", "--space-4", "4px"],
      ["sp-8", "--space-8", "8px"],
      ["sp-12", "--space-12", "12px"],
      ["sp-16", "--space-16", "16px"],
      ["sp-20", "--space-20", "20px"],
      ["sp-24", "--space-24", "24px"],
      ["fs-h", "--font-size-heading-6", "16px"],
      ["lh-h", "--line-height-heading-6", "24px"],
      ["fw-h", "--font-weight-heading", "700"],
      ["fs-body", "--font-size-body-base", "14px"],
      ["lh-body", "--line-height-body-base", "20px"],
      ["fw-body", "--font-weight-body", "500"],
      ["fs-sm", "--font-size-body-small", "12px"],
      ["lh-sm", "--line-height-body-small", "16px"],
      ["fs-label", "--font-size-label-base", "14px"],
      ["lh-label", "--line-height-label-base", "20px"],
      ["fw-label", "--font-weight-label", "600"],
      ["fs-label-sm", "--font-size-label-small", "12px"],
      ["lh-label-sm", "--line-height-label-small", "16px"],
      ["text", "--text-primary", "rgb(51,51,51)"],
      ["text-2", "--text-secondary", "rgb(112,112,112)"],
      ["link", "--text-link-default", "#0b6bcb"],
      ["link-hover", "--text-link-hover", "#084f96"],
      ["success", "--text-semantic-success", "#007c5c"],
      ["icon", "--icon-secondary", "rgb(112,112,112)"],
      ["icon-hover", "--icon-hover", "rgba(0,0,0,.8)"],
      /* Toddle's icon buttons (its student popover's): outlined, small */
      ["icon-1", "--icon-primary", "#333"],
      ["btn-border", "--border-secondary", "#e6e6e6"],
      ["btn-border-hover", "--border-hover", "rgba(0,0,0,.4)"],
      ["r-4", "--radius-4", "4px"],
      ["icon-selected", "--icon-selected", "rgb(51,51,51)"],
      ["icon-disabled", "--icon-disabled", "rgb(189,189,189)"],
      ["focus", "--interactive-secondary", "#4B0082"],
      /* Toddle's keyboard focus ring (keyboard-focus-ring-offset) */
      ["focus-ring", "--border-focus", "#00b0c2"],
      ["focus-w", "--border-width-focus", "2px"],
      ["btn-border-active", "--border-active", "#333"],
      ["surface", "--surface-primary-enabled", "#fff"],
      ["surface-hover", "--surface-primary-hover", "rgb(245,245,245)"],
      ["surface-2", "--surface-secondary-enabled", "rgb(247,247,247)"],
      ["tag", "--surface-decorative-subtle-blue", "rgb(232,240,254)"],
      ["border", "--border-primary", "rgb(224,224,224)"],
      ["divider", "--border-secondary", "rgb(235,235,235)"],
      ["tab-line", "--interactive-neutral", "rgb(51,51,51)"],
      ["r-28", "--radius-height-28", "6px"],
      ["r-36", "--radius-height-36", "6px"],
      ["r-20", "--radius-height-20", "4px"],
      ["r-card", "--radius-container-small", "8px"],
      ["shadow", "--elevation-1-left", "-4px 0 16px rgba(0,0,0,.12)"],
    ]
      .map(function (k) {
        return "--tee-" + k[0] + ":var(" + k[1] + "," + k[2] + ")";
      })
      .join(";");
    var P = ".tee-sb-panel";
    var css = [
      P + ",.tee-sb-flags{" + TOKENS + "}",
      /* the panel: right edge, below Toddle's top bar, full height */
      P +
        "{position:fixed;top:48px;right:0;bottom:0;width:400px;min-width:360px;max-width:100vw;z-index:1000;box-sizing:border-box;" +
        "display:flex;flex-direction:column;background:var(--tee-surface);color:var(--tee-text);box-shadow:var(--tee-shadow);" +
        "border-left:1px solid var(--tee-divider);font-family:ToddleSans,AvenirNextWorld,Arial,sans-serif;" +
        "font-size:var(--tee-fs-body);line-height:var(--tee-lh-body);font-weight:var(--tee-fw-body);text-align:left}",
      P + " *{box-sizing:border-box}",
      /* resets, weaker than every rule after them */
      P +
        " :where(button){margin:0;padding:0;border:0;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer}",
      P + " :where(ul,ol){margin:0;padding:0;list-style:none}",
      P + " :where(a){color:var(--tee-link);text-decoration:none}",
      P +
        " :where(a):hover{color:var(--tee-link-hover);text-decoration:underline}",
      P +
        " :focus-visible{outline:var(--tee-focus-w) solid var(--tee-focus-ring);outline-offset:2px}",
      /* the top bar: Back on the left; profile, message and close on the right */
      ".tee-sb-bar{flex:0 0 48px;height:48px;display:flex;align-items:center;justify-content:space-between;gap:var(--tee-sp-8);" +
        "padding:0 var(--tee-sp-20);border-bottom:1px solid var(--tee-divider)}",
      ".tee-sb-barleft{flex:1 1 auto;min-width:0;display:flex;align-items:center}",
      ".tee-sb-bartitle{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--tee-text-2);" +
        "font-size:var(--tee-fs-label);line-height:var(--tee-lh-label);font-weight:var(--tee-fw-label)}",
      /* a labelled button in Toddle's outlined style: the icon, then its words */
      ".tee-sb-textbtn{box-sizing:border-box;display:inline-flex;align-items:center;gap:var(--tee-sp-4);height:28px;padding:0 var(--tee-sp-8);margin:0;" +
        "border:1px solid var(--tee-btn-border);border-radius:var(--tee-r-4);background:var(--tee-surface);color:var(--tee-text);cursor:pointer;" +
        "font-size:var(--tee-fs-label-sm);line-height:var(--tee-lh-label-sm);font-weight:var(--tee-fw-label);white-space:nowrap;text-decoration:none}",
      ".tee-sb-textbtn:hover{background:var(--tee-surface-hover);border-color:var(--tee-btn-border-hover);text-decoration:none}",
      ".tee-sb-textbtn svg{display:block;width:16px;height:16px;flex:0 0 16px;color:var(--tee-icon-1)}",
      ".tee-sb-actions{flex:0 0 auto;display:flex;align-items:center;gap:var(--tee-sp-8)}",
      /* Toddle's own icon button, as its student popover draws the profile
         button (IconButton v2: small, neutral, outlined): a 28px square, a
         1px border, 4px corners, a 16px icon; on hover the surface and the
         border darken. The icon is centred rather than padded (Toddle pads
         5px), so every space stays on Toddle's spacing scale. */
      ".tee-sb-iconbtn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;flex:0 0 28px;width:28px;height:28px;padding:0;margin:0;" +
        "border:1px solid var(--tee-btn-border);border-radius:var(--tee-r-4);background:var(--tee-surface);color:var(--tee-icon-1);cursor:pointer;text-decoration:none}",
      ".tee-sb-iconbtn:hover{background:var(--tee-surface-hover);border-color:var(--tee-btn-border-hover);color:var(--tee-icon-hover);text-decoration:none}",
      ".tee-sb-iconbtn[aria-pressed=true],.tee-sb-iconbtn[aria-expanded=true]{color:var(--tee-icon-selected);background:var(--tee-surface-hover);border-color:var(--tee-btn-border-active)}",
      ".tee-sb-iconbtn:disabled{color:var(--tee-icon-disabled);cursor:default}",
      ".tee-sb-iconbtn svg{display:block;width:16px;height:16px;flex:0 0 16px}",
      ".tee-sb-flags svg{display:block;width:20px;height:20px;flex:0 0 20px}",
      ".tee-sb-back{display:block;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--tee-text);" +
        "font-size:var(--tee-fs-label);line-height:var(--tee-lh-label);font-weight:var(--tee-fw-label)}",
      ".tee-sb-back:hover{color:var(--tee-link-hover);text-decoration:underline}",
      ".tee-sb-scroll{flex:1 1 auto;min-height:0;overflow-x:hidden;overflow-y:auto}",
      ".tee-sb-root{padding:var(--tee-sp-16) var(--tee-sp-20) var(--tee-sp-24)}",
      /* the student: photo | name, grade and age, today's code */
      ".tee-sb-head{display:grid;grid-template-columns:64px minmax(0,1fr);align-items:center;column-gap:var(--tee-sp-16)}",
      ".tee-sb-avatar{display:flex;align-items:center;justify-content:center;width:64px;height:64px;border-radius:50%;object-fit:cover;" +
        "background:rgb(224,231,255);color:rgb(55,48,163);font-size:var(--tee-fs-h);line-height:var(--tee-lh-h);font-weight:var(--tee-fw-h)}",
      ".tee-sb-who{min-width:0;display:flex;flex-direction:column;gap:var(--tee-sp-4)}",
      ".tee-sb-name{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}",
      ".tee-sb-name,.tee-sb-view-title{font-size:var(--tee-fs-h);line-height:var(--tee-lh-h);font-weight:var(--tee-fw-h)}",
      ".tee-sb-view-title{overflow-wrap:anywhere}",
      ".tee-sb-view-title:focus{outline:none}",
      ".tee-sb-sub,.tee-sb-muted{color:var(--tee-text-2);font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm);font-weight:var(--tee-fw-body)}",
      ".tee-sb-dailyslot{display:flex;align-items:center;gap:var(--tee-sp-8)}",
      ".tee-sb-dailyslot:empty,.tee-sb-nowslot:empty{display:none}",
      /* the Now card, full width: status | block, class, room | code */
      ".tee-sb-nowslot{margin-top:var(--tee-sp-16)}",
      ".tee-sb-nowcard{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;column-gap:var(--tee-sp-12);" +
        "padding:var(--tee-sp-12);border:1px solid var(--tee-border);border-radius:var(--tee-r-card);background:var(--tee-surface)}",
      ".tee-sb-nowhead{white-space:nowrap;text-transform:uppercase;letter-spacing:.04em;color:var(--tee-success);" +
        "font-size:var(--tee-fs-label-sm);line-height:var(--tee-lh-label-sm);font-weight:var(--tee-fw-label)}",
      ".tee-sb-nowmain{min-width:0;display:flex;flex-direction:column;gap:var(--tee-sp-4)}",
      ".tee-sb-nowchip{display:flex;align-items:center}",
      ".tee-sb-nowline{font-size:var(--tee-fs-body);line-height:var(--tee-lh-body)}",
      ".tee-sb-where{display:flex;flex-direction:column;gap:var(--tee-sp-4);width:100%;min-width:0}",
      ".tee-sb-where-block,.tee-sb-slot-when{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--tee-text-2);" +
        "font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm)}",
      ".tee-sb-where-class,.tee-sb-slot-class,.tee-sb-class-title{font-size:var(--tee-fs-body);line-height:var(--tee-lh-body);font-weight:var(--tee-fw-label)}",
      "button.tee-sb-where:hover .tee-sb-where-class,button.tee-sb-rowbtn:hover .tee-sb-slot-class,button.tee-sb-rowbtn:hover .tee-sb-class-title" +
        "{color:var(--tee-link-hover);text-decoration:underline}",
      ".tee-sb-summary{display:flex;flex-wrap:wrap;align-items:center;gap:var(--tee-sp-8)}",
      ".tee-sb-count{display:inline-flex;align-items:center;gap:var(--tee-sp-4);font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm)}",
      /* Toddle's attendance icon: a 24px circle in the code's colour, white text */
      ".tee-sb-code{display:inline-flex;align-items:center;justify-content:center;flex:0 0 24px;width:24px;height:24px;border-radius:50%;" +
        "background:rgb(107,114,128);color:#fff;font-size:var(--tee-fs-label-sm);line-height:var(--tee-lh-label-sm);font-weight:var(--tee-fw-label)}",
      ".tee-sb-code-none{background:transparent;color:var(--tee-text-2);box-shadow:inset 0 0 0 1px var(--tee-border)}",
      /* not marked: the words, then Toddle's circle */
      ".tee-sb-unmarked{display:inline-flex;align-items:center;gap:var(--tee-sp-8);flex:0 0 auto}",
      ".tee-sb-unmarked-text{color:var(--tee-text-2);font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm);white-space:nowrap}",
      /* sections: a divider, 24px, the heading, 16px, rows 12px apart */
      ".tee-sb-section{display:grid;grid-template-columns:minmax(0,1fr);row-gap:var(--tee-sp-12);margin-top:var(--tee-sp-24);" +
        "padding-top:var(--tee-sp-24);border-top:1px solid var(--tee-divider)}",
      ".tee-sb-heading{display:flex;align-items:center;justify-content:space-between;gap:var(--tee-sp-8);margin-bottom:var(--tee-sp-4);" +
        "font-size:var(--tee-fs-label);line-height:var(--tee-lh-label);font-weight:var(--tee-fw-label)}",
      ".tee-sb-homeroomslot{display:contents}",
      /* label | value */
      ".tee-sb-row{display:grid;grid-template-columns:120px minmax(0,1fr);column-gap:var(--tee-sp-12);align-items:baseline}",
      ".tee-sb-label{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--tee-text-2);" +
        "font-size:var(--tee-fs-label-sm);line-height:var(--tee-lh-label-sm);font-weight:var(--tee-fw-label)}",
      ".tee-sb-value{min-width:0;overflow-wrap:anywhere;font-size:var(--tee-fs-body);line-height:var(--tee-lh-body)}",
      ".tee-sb-advisors{display:flex;flex-direction:column;gap:var(--tee-sp-12)}",
      /* people: name, title, phones, email | the message button */
      /* the message button sits on the person's name line, not floating in
         the middle of a name, a title and an address */
      ".tee-sb-person{display:grid;grid-template-columns:minmax(0,1fr) 32px;column-gap:var(--tee-sp-12);align-items:start}",
      ".tee-sb-person > .tee-sb-msg{margin-top:calc(-1 * var(--tee-sp-4))}",
      ".tee-sb-person-main{min-width:0;display:flex;flex-direction:column;gap:var(--tee-sp-4)}",
      ".tee-sb-person-name{font-size:var(--tee-fs-body);line-height:var(--tee-lh-body);font-weight:var(--tee-fw-label);overflow-wrap:anywhere}",
      /* an address never breaks mid-word: one line, cut with an ellipsis, the
         whole of it in the title */
      ".tee-sb-mail,.tee-sb-phone{display:block;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:var(--tee-fs-body);line-height:var(--tee-lh-body)}",
      ".tee-sb-card{padding:var(--tee-sp-12);border:1px solid var(--tee-border);border-radius:var(--tee-r-card)}",
      ".tee-sb-badge{display:inline-block;vertical-align:middle;margin-left:var(--tee-sp-8);padding:2px 6px;border-radius:var(--tee-r-20);" +
        "background:var(--tee-tag);color:var(--tee-text);font-size:var(--tee-fs-label-sm);line-height:var(--tee-lh-label-sm);font-weight:var(--tee-fw-label)}",
      /* Today | All, as Toddle draws its tabs */
      ".tee-sb-tabs{display:flex;gap:var(--tee-sp-16);border-bottom:1px solid var(--tee-divider)}",
      ".tee-sb-tab{padding:var(--tee-sp-4) var(--tee-sp-8);border-radius:var(--tee-r-card) var(--tee-r-card) 0 0;border-bottom:4px solid transparent;" +
        "color:var(--tee-text-2);font-size:var(--tee-fs-label);line-height:var(--tee-lh-label);font-weight:var(--tee-fw-body)}",
      ".tee-sb-tab:hover{color:var(--tee-text)}",
      ".tee-sb-tab[aria-selected=true]{color:var(--tee-text);font-weight:var(--tee-fw-label);border-bottom-color:var(--tee-tab-line)}",
      /* class rows: block · time, class, room · teachers | the code */
      ".tee-sb-slot + .tee-sb-slot,.tee-sb-class + .tee-sb-class{border-top:1px solid var(--tee-divider)}",
      ".tee-sb-rowbtn{display:grid;grid-template-columns:minmax(0,1fr) 24px;column-gap:var(--tee-sp-12);align-items:center;width:100%;" +
        "padding:var(--tee-sp-12) 0}",
      "button.tee-sb-rowbtn{cursor:pointer}",
      ".tee-sb-rowmain{min-width:0;display:flex;flex-direction:column;gap:var(--tee-sp-4)}",
      /* the current one, highlighted across the panel's full width */
      ".tee-sb-slot-now .tee-sb-rowbtn{background:var(--tee-surface-2);" +
        "box-shadow:-17px 0 0 var(--tee-surface-2),-20px 0 0 var(--tee-success),20px 0 0 var(--tee-surface-2)}",
      ".tee-sb-slot-past .tee-sb-slot-class,.tee-sb-slot-past .tee-sb-muted{color:var(--tee-text-2)}",
      ".tee-sb-slot-past .tee-sb-slot-class{font-weight:var(--tee-fw-body)}",
      /* a class row with its teachers icon beside it */
      ".tee-sb-classrow{display:flex;align-items:center;gap:var(--tee-sp-4)}",
      ".tee-sb-classrow > .tee-sb-rowbtn{flex:1 1 auto;min-width:0}",
      /* the current block's highlight, across the row and its icon alike */
      ".tee-sb-slot-now .tee-sb-classrow{background:var(--tee-surface-2);" +
        "box-shadow:-17px 0 0 var(--tee-surface-2),-20px 0 0 var(--tee-success),20px 0 0 var(--tee-surface-2)}",
      ".tee-sb-slot-now .tee-sb-classrow > .tee-sb-rowbtn{background:transparent;box-shadow:none}",
      /* the group: the class's teachers, to tick and act on */
      ".tee-sb-grp{margin:0 0 var(--tee-sp-12);padding:var(--tee-sp-12);border:1px solid var(--tee-divider);" +
        "border-radius:var(--tee-r-card);background:var(--tee-surface-2)}",
      ".tee-sb-grp[hidden]{display:none}",
      ".tee-sb-grplist{display:flex;flex-direction:column;gap:var(--tee-sp-8)}",
      ".tee-sb-grppick{display:flex;align-items:flex-start;gap:var(--tee-sp-8);cursor:pointer}",
      /* first-line aligned: 16px box on a 20px line, nudged with `top`
         rather than a margin off the spacing scale */
      ".tee-sb-grpcheck{flex:0 0 16px;width:16px;height:16px;margin:0;position:relative;top:2px;accent-color:var(--tee-focus);cursor:pointer}",
      ".tee-sb-grpwho{min-width:0;display:flex;flex-direction:column}",
      ".tee-sb-grpline{display:flex;align-items:center;gap:var(--tee-sp-8);min-width:0}",
      ".tee-sb-grpline .tee-sb-badge{margin-left:0}",
      ".tee-sb-grpname{font-weight:var(--tee-fw-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tee-sb-grpmail{font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tee-sb-grpbar{display:flex;flex-wrap:wrap;gap:var(--tee-sp-8);margin-top:var(--tee-sp-12)}",
      ".tee-sb-grpact{display:inline-flex;align-items:center;gap:var(--tee-sp-4);height:32px;padding:0 var(--tee-sp-12) 0 var(--tee-sp-8);" +
        "border:1px solid var(--tee-border);border-radius:var(--tee-r-28);background:var(--tee-surface);color:var(--tee-text);" +
        "font-size:var(--tee-fs-label-sm);line-height:var(--tee-lh-label-sm);font-weight:var(--tee-fw-label);white-space:nowrap;cursor:pointer}",
      ".tee-sb-grpact:hover{background:var(--tee-surface-hover);color:var(--tee-text);text-decoration:none}",
      ".tee-sb-grpact svg{display:block;width:16px;height:16px;flex:0 0 16px}",
      ".tee-sb-grpact[aria-disabled=true],.tee-sb-grpact[aria-disabled=true]:hover{color:var(--tee-icon-disabled);background:var(--tee-surface);cursor:default}",
      /* in the flow, under the row or person it is about: never over anything */
      ".tee-sb-mailnote{margin:var(--tee-sp-4) 0 var(--tee-sp-8);padding:var(--tee-sp-8) var(--tee-sp-12);" +
        "border-radius:var(--tee-r-card);background:var(--tee-surface-2);color:var(--tee-text);font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm);" +
        "overflow-wrap:anywhere}",
      ".tee-sb-grpstatus{margin-top:var(--tee-sp-8);font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm)}",
      /* tooltips: Toddle's dark bubble, quick, never in the way of a click */
      ".tee-sb-tip{position:fixed;z-index:1001;left:0;top:0;max-width:240px;margin:0;padding:var(--tee-sp-4) var(--tee-sp-8);" +
        "border-radius:var(--tee-r-20);background:var(--tee-text);color:var(--tee-surface);" +
        "font-size:var(--tee-fs-sm);line-height:var(--tee-lh-sm);font-weight:var(--tee-fw-body);white-space:normal;" +
        "box-shadow:0 2px 8px rgba(0,0,0,.16);pointer-events:none;opacity:0;visibility:hidden;transition:opacity .12s ease}",
      ".tee-sb-tip::after{content:attr(data-tip)}",
      ".tee-sb-tip.tee-sb-tip-on{opacity:1;visibility:visible}",
      "@media (prefers-reduced-motion:reduce){.tee-sb-tip{transition:none}}",
      /* the class view: the class, then its block on one line */
      ".tee-sb-view .tee-sb-now{margin-top:var(--tee-sp-4);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--tee-success)}",
      P +
        "[data-tee-view] .tee-sb-head," +
        P +
        "[data-tee-view] .tee-sb-nowslot{display:none}",
      P + "[data-tee-view] .tee-sb-actions > :not(.tee-sb-close){display:none}",
      /* flags */
      ".tee-sb-flaglist{display:flex;flex-direction:column;gap:var(--tee-sp-12)}",
      ".tee-sb-flag{display:flex;flex-direction:column;gap:var(--tee-sp-4)}",
      ".tee-sb-flag-title{display:flex;align-items:center;gap:var(--tee-sp-8)}",
      ".tee-sb-flag-title .tee-sb-badge{margin-left:0}",
      /* the eye button only matters while flags are hidden: Toddle's
         outline button */
      ".tee-sb-flags{display:none}",
      "html.gbx-hide-flags .tee-sb-flags{display:inline-flex;align-items:center;gap:var(--tee-sp-8);justify-self:start;height:36px;" +
        "padding:0 var(--tee-sp-12);border:1px solid var(--tee-border);border-radius:var(--tee-r-36);background:var(--tee-surface);" +
        "color:var(--tee-text);font-size:var(--tee-fs-body);line-height:var(--tee-lh-body);font-weight:var(--tee-fw-body);cursor:pointer}",
      "html.gbx-hide-flags .tee-sb-flags:hover{background:var(--tee-surface-hover)}",
      /* in Toddle's own popover (the sidebar off) */
      ROOT + " .tee-sb-flags{margin:var(--tee-sp-4) 0 var(--tee-sp-8)}",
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
