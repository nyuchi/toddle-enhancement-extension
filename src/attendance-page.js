/* Toddle Enhancement Extension — the Attendance dashboard, page-world half (MAIN world, document_start).
 *
 * Under each student's name on the dashboard's Students tab Toddle lists
 * their classes ("Biology 1+3 more"). With the Attendance dashboard switch
 * on (a licensed feature), the extension shows instead:
 *
 *   Grade 12 · Class of 2027                  the student's year group
 *   Now: Chemistry 1 · Ian Page               the block happening right now,
 *                                             and its primary teacher
 *
 * and a border round the current block's column. The Excusals tab's
 * details (its name line, type line and Time out column) come from the
 * answers read below. All of that is drawn by the extension's own world
 * (app/features/attendance-now, app/features/attendance-excusals), in
 * closed shadow roots. This half draws nothing and decides nothing: it holds only what
 * has to read Toddle's page itself.
 *
 *  - Toddle's own request. Toddle loads the Students tab with
 *    getStudentTabsAllAttendanceDetails; on its way out two names it leaves
 *    out are asked for (the year group's grade name, a period's label), on
 *    the way back the year groups and the classes per block are read, and
 *    those two fields are taken out again, so Toddle's cache sees exactly
 *    the shape it asked for. No extra request. Toddle's other answers on the
 *    dashboard (the Excusals tab's among them) are only read, never
 *    changed: a student's year group, wherever an answer has one.
 *  - Which student each row is: the id React holds above the avatar.
 *  - What each row's lines say, when the extension's world asks: per row,
 *    the student's year group and the class in the block happening now.
 *    Only what the dashboard shows, and nothing while the feature is off.
 *    The question and the answer go on a private MessageChannel that
 *    app/content/channels.ts hands this file at document_start, before
 *    Toddle's own scripts run: nothing is posted on the window.
 *  - For the sidebar's page half (student-sidebar.js): TEE_BLOCKS (pure
 *    functions over text), and the student's "Now" from what the dashboard
 *    loaded, handed over privately (removed from window before any page
 *    script runs).
 *
 * Block times are read from the column headers ("Block 1", "8:30 - 9:50 am").
 */
(function () {
  "use strict";
  if (window.__TEE_ATTENDANCE_PAGE__ === true) return;
  window.__TEE_ATTENDANCE_PAGE__ = true;

  var OP = "getStudentTabsAllAttendanceDetails";
  /* The Excusals tab's answers and the day's bell schedule: read only. */
  var EXCUSALS_OP = "getOrganizationAttendanceExcusal";
  var PERIOD_SET_OP = "getCurriculumProgramPeriodSet";
  var ROTATION_OP = "getRoutineRotationDays";
  /* At most this many excusals kept per list (Marked can run to thousands,
     page after page). */
  var MAX_EXCUSALS = 5000;
  /* Own properties only, by the check as it was at document_start: a value
     a page script put on Object.prototype is never read as Toddle's. */
  /* oxlint-disable-next-line typescript/unbound-method */
  var hasOwn = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
  function own(o, k) {
    return o && typeof o === "object" && hasOwn(o, k) ? o[k] : undefined;
  }
  /* The Students tab: a row's avatar and name, side by side. */
  var DASH =
    '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
  var TRIGGER = '[aria-label^="Show profile details for"]';
  /* A table's cell and row, as an HTML table or as ARIA roles. */
  var CELL = 'td, th, [role="cell"], [role="gridcell"]';
  var ROW = 'tr, [role="row"]';
  /* The private channel's event (app/content/channels.ts). The extension's
     world asks ({ t: "rows?", id }); this half answers ({ t: "rows", ... })
     and says when something changed ({ t: "changed" }).
     app/toddle/attendance/page-channel.ts is the other end. */
  var PORT_EVENT = "tee-attendance-port";

  /* ================= pure helpers (tested in test/attendance-page.test.mjs) ================= */

  /**
   * Add `field` inside `child { … }` wherever it sits directly in
   * `parent(args) { … }`, unless it is there already. Returns
   * { query, injected } — injected says whether anything was added, so the
   * answer is only stripped of what we asked for — or null when the
   * selection is not there at all (then the request is left alone).
   */
  function addField(query, parent, child, field) {
    if (typeof query !== "string") return null;
    var re = new RegExp(
      "(\\b" +
        parent +
        "\\b\\s*(?:\\([^()]*\\))?\\s*\\{[^{}]*?\\b" +
        child +
        "\\s*\\{)([^{}]*)\\}",
      "g",
    );
    var found = false,
      injected = false;
    var out = query.replace(re, function (all, head, inner) {
      found = true;
      if (new RegExp("\\b" + field + "\\b").test(inner)) return all;
      injected = true;
      return head + " " + field + inner + "}";
    });
    return found ? { query: out, injected: injected } : null;
  }

  /** The chip's colour as Toddle draws it: the attendance category's colour
      (a CSS variable of Toddle's, e.g. var(--teal-600), or a hex colour);
      anything else, Toddle's neutral. */
  function toddleColor(c) {
    var s = typeof c === "string" ? c.trim() : "";
    return /^var\(--[a-z]+-\d{3}\)$/.test(s) || /^#[0-9a-f]{3,8}$/i.test(s)
      ? s
      : "var(--neutral-600)";
  }

  /** An attendance mark: its words, short form and colour (roster.js reads
      marks the same way). */
  function markOf(value) {
    if (!value || typeof value !== "object") return null;
    var cat = value.attendanceCategory;
    var label = value.label || value.abbreviation || "";
    if (!label) return null;
    return {
      label: String(label),
      abbreviation: value.abbreviation ? String(value.abbreviation) : "",
      color: toddleColor(cat && cat.color),
    };
  }

  /** Toddle's query with the grade's name and each period's label asked
      for. null when neither selection is there. */
  function withNames(query) {
    var a = addField(query, "yearGroup", "grade", "name");
    var b = addField(
      a ? a.query : query,
      "enrolledPeriodsV2",
      "period",
      "label",
    );
    if (!a && !b) return null;
    return {
      query: b ? b.query : a.query,
      grade: !!(a && a.injected),
      label: !!(b && b.injected),
    };
  }

  function dayOf(s) {
    var m = typeof s === "string" && s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }

  /** The one day a request asks for: every date-like variable under a key
      with "date" in it, when they all name the same day. null for a range,
      or when there are none. */
  function requestedDay(variables) {
    var days = [];
    (function walk(v, key, depth) {
      if (depth > 6 || v == null) return;
      if (typeof v === "string") {
        var d = /date/i.test(key || "") && dayOf(v);
        if (d) days.push(d);
        return;
      }
      if (typeof v !== "object") return;
      Object.keys(v).forEach(function (k) {
        walk(v[k], Array.isArray(v) ? key : k, depth + 1);
      });
    })(variables, "", 0);
    if (!days.length) return null;
    return days.every(function (d) {
      return d === days[0];
    })
      ? days[0]
      : null;
  }

  /**
   * Read one answer: per student, their year group and the class in each
   * block on `day`; the label of every period seen. Takes out the fields we
   * added (`added`: { grade, label }). Mutates `result`.
   */
  function readStudents(result, day, added) {
    /* no prototype: a setter a page script put on Object.prototype for a
       student's id is never handed that student, and a value it put there
       is never read as one */
    var students = Object.create(null),
      labels = Object.create(null),
      grades = Object.create(null),
      days = [];
    var edges =
      result &&
      result.data &&
      result.data.node &&
      result.data.node.students &&
      result.data.node.students.edges;
    if (!Array.isArray(edges))
      return { students: students, labels: labels, grades: grades, day: day };
    edges.forEach(function (e) {
      var s = e && e.node;
      if (!s || s.id == null) return;
      var yg = s.yearGroup;
      var grade = (yg && yg.grade && yg.grade.name) || "";
      /* the grade's name by its id and by the year group's, for the
         Excusals tab's answer (which names neither) */
      if (grade && yg.grade.id != null) grades["g" + yg.grade.id] = grade;
      if (grade && yg.id != null) grades["y" + yg.id] = grade;
      if (added && added.grade && yg && yg.grade) delete yg.grade.name;
      var periods = Object.create(null),
        marks = Object.create(null);
      /* The day's own attendance first: it says which class each block
         was on that date. */
      var att =
        s.attendanceV2 && Array.isArray(s.attendanceV2.edges)
          ? s.attendanceV2.edges
          : [];
      att.forEach(function (a) {
        var n = a && a.node;
        if (!n || !n.period || n.period.id == null) return;
        if (n.period.label) labels[n.period.label.trim()] = String(n.period.id);
        var d = dayOf(n.date);
        if (d) days.push(d);
        if (n.course && n.course.id != null && (!day || !d || d === day))
          periods[String(n.period.id)] = {
            id: String(n.course.id),
            title: n.course.title || "",
          };
        /* The mark, for the sidebar's "Now" (a homeroom mark gives way to
           the block's own). */
        var m = markOf(n.value);
        var pid = String(n.period.id);
        if (
          m &&
          (!day || !d || d === day) &&
          (!marks[pid] || !n.isHomeroomAttendance)
        )
          marks[pid] = m;
      });
      /* Then the timetable: the blocks Toddle marks selected for the day. */
      (Array.isArray(s.enrolledPeriodsV2) ? s.enrolledPeriodsV2 : []).forEach(
        function (p) {
          if (!p || !p.period || p.period.id == null) return;
          var pid = String(p.period.id);
          if (p.period.label) labels[p.period.label.trim()] = pid;
          if (added && added.label) delete p.period.label;
          if (p.isSelected && p.course && p.course.id != null && !periods[pid])
            periods[pid] = {
              id: String(p.course.id),
              title: p.course.title || "",
            };
        },
      );
      students[String(s.id)] = {
        grade: grade,
        yearGroup: (yg && yg.name) || "",
        periods: periods,
        marks: marks,
      };
    });
    /* No date in the request: the attendance dates, if they agree. */
    if (!day && days.length)
      day = days.every(function (d) {
        return d === days[0];
      })
        ? days[0]
        : null;
    return { students: students, labels: labels, grades: grades, day: day };
  }

  function clock(h, m, mer) {
    h = Number(h);
    m = Number(m || 0);
    if (h > 23 || m > 59) return null;
    if (mer) {
      if (h < 1 || h > 12) return null;
      h = (h % 12) + (mer === "pm" ? 12 : 0);
    }
    return h * 60 + m;
  }

  /** "8:30 - 9:50 am", "12:10 - 1:30 pm", "11:30 am – 12:50 pm",
      "13:00-14:20" → { start, end } in minutes after midnight; null when
      there is no time range in the text. One am/pm at the end covers both
      ends unless that would put the start after the end (11:30 - 12:50 pm
      starts in the morning). app/toddle/attendance/blocks.ts reads them
      the same way (a test holds the two together). */
  function parseTimeRange(text) {
    var m = String(text || "")
      .toLowerCase()
      .replace(/\./g, "")
      .match(
        /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/,
      );
    if (!m || (!m[2] && !m[5] && !m[3] && !m[6])) return null;
    var endMer = m[6] || m[3] || null;
    var end = clock(m[4], m[5], endMer);
    var start;
    if (m[3]) start = clock(m[1], m[2], m[3]);
    else if (endMer) {
      start = clock(m[1], m[2], endMer);
      if (start != null && end != null && start > end)
        start = clock(m[1], m[2], endMer === "pm" ? "am" : "pm");
    } else start = clock(m[1], m[2], null);
    if (start == null || end == null || start >= end) return null;
    return { start: start, end: end };
  }

  /** A header's block: { label, time, start, end }, the label being the
      words before the time ("Block 1"), or null with no time range. */
  function blockIn(text) {
    var t = String(text || "")
      .replace(/\s+/g, " ")
      .trim();
    var range = parseTimeRange(t);
    if (!range) return null;
    var at = t.search(
      /\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\s*(?:-|–|—|to)\s*\d/i,
    );
    return {
      label: at > 0 ? t.slice(0, at).trim() : "",
      time: at >= 0 ? t.slice(at).trim() : "",
      start: range.start,
      end: range.end,
    };
  }

  /** The block whose time holds `minutes` (start inclusive, end exclusive),
      from [{ key, start, end }]; null between blocks and out of hours. */
  function currentBlock(blocks, minutes) {
    for (var i = 0; i < (blocks || []).length; i++) {
      var b = blocks[i];
      if (b && minutes >= b.start && minutes < b.end) return b;
    }
    return null;
  }

  /** Which known period label a header's text starts with (the longest,
      so "Block 10" is not taken for "Block 1"). */
  function labelIn(text, labels) {
    var t = String(text || "").trim();
    var best = null;
    Object.keys(labels || {}).forEach(function (l) {
      if (l && t.indexOf(l) === 0 && (!best || l.length > best.length))
        best = l;
    });
    return best;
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

  /** The student id React holds above a student's avatar. */
  function studentIdFromFiber(fiber) {
    for (var f = fiber, depth = 0; f && depth < 15; f = f.return, depth++) {
      var props = f.memoizedProps || f.pendingProps;
      if (
        props &&
        typeof props === "object" &&
        String(props.userType).toLowerCase() === "student" &&
        /^\d+$/.test(String(props.id))
      )
        return String(props.id);
    }
    return null;
  }

  /** What one row's lines say, from what the dashboard loaded: the
      student's year group, and the class in `block` (the block happening
      now, or null). Only what the dashboard shows. */
  function rowOf(name, student, block, blocks) {
    if (!student) return { name: name, known: false };
    var cls = block && block.period ? student.periods[block.period] : null;
    return {
      name: name,
      known: true,
      grade: student.grade || "",
      yearGroup: student.yearGroup || "",
      now: cls
        ? {
            classId: cls.id,
            title: cls.title || "",
            label: block.label || "",
            time: block.time || "",
            start: block.start,
            end: block.end,
          }
        : null,
      /* today's blocks, and the class in each: the line under the name
         outside a class (null when the dashboard shows another day) */
      plan: blocks ? planOf(blocks, student) : null,
    };
  }

  /** The name in an avatar's label ("Show profile details for Moyo, Alex"
      → "Moyo, Alex"). */
  function labelName(label) {
    return String(label || "")
      .replace(/^Show profile details for\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /** "Moyo, Alex" → "Alex Moyo": the other way Toddle writes a name. */
  function flipName(name) {
    var at = name.indexOf(", ");
    return at > 0 ? name.slice(at + 2) + " " + name.slice(0, at) : name;
  }

  /** Is this the Attendance dashboard (any tab)? Toddle's address for it:
      /platform/<programme>/attendance-dashboard… */
  function onDashboard(pathname) {
    return /\/attendance-dashboard(?:[/?#]|$)/i.test(String(pathname || ""));
  }

  /**
   * The avatar-and-name box of a dashboard row, around `trigger` (Toddle's
   * "Show profile details for …" avatar), or null when it is not in one.
   *
   *  - The Students tab: Toddle's own container (DASH), known by its class.
   *  - Any other tab of the dashboard (the Excusals tab): in the same table
   *    cell, the nearest element (up to four levels above the avatar) that
   *    holds the avatar and, after it, an element whose text has the
   *    student's name, as the label gives it or first name first. Nothing
   *    is assumed of the tab's own classes.
   *
   * app/toddle/attendance/dashboard.ts finds rows the same way, and
   * app/toddle/attendance/rows.test.ts runs both on the same pages, so the
   * two halves agree on which row is which. `dashboard` says whether the
   * page is the dashboard (onDashboard).
   */
  function rowBox(trigger, dashboard) {
    var dash = trigger.closest(DASH);
    if (dash) return dash;
    if (!dashboard) return null;
    var cell = trigger.closest(CELL);
    if (!cell || !cell.closest(ROW)) return null;
    var name = labelName(trigger.getAttribute("aria-label"));
    if (!name) return null;
    var names = [name, flipName(name)];
    var el = trigger.parentElement;
    for (var depth = 0; el && depth < 4; depth++, el = el.parentElement) {
      var kids = el.children;
      var after = false;
      for (var i = 0; i < kids.length; i++) {
        if (!after) {
          after = kids[i].contains(trigger);
          continue;
        }
        var text = (kids[i].textContent || "").replace(/\s+/g, " ");
        if (text.indexOf(names[0]) !== -1 || text.indexOf(names[1]) !== -1)
          return el;
      }
      if (el === cell) return null;
    }
    return null;
  }

  /**
   * The year groups in any answer of Toddle's: every object, up to twelve
   * levels in, with a numeric `id` and a `yearGroup` object (only a student
   * has one). Read only: nothing in the answer changes. The Excusals tab's
   * answer is read this way, whatever its shape. Returns
   * { id: { grade, yearGroup } }, with no prototype.
   */
  function yearGroupsIn(result) {
    var out = Object.create(null);
    var seen = 0;
    (function walk(v, depth) {
      if (!v || typeof v !== "object" || depth > 12 || ++seen > 20000) return;
      if (Array.isArray(v)) {
        for (var i = 0; i < v.length; i++) walk(v[i], depth + 1);
        return;
      }
      var yg = own(v, "yearGroup");
      var id = own(v, "id");
      if (
        yg &&
        typeof yg === "object" &&
        (typeof id === "string" || typeof id === "number") &&
        /^\d{1,30}$/.test(String(id))
      ) {
        var g = own(own(yg, "grade"), "name");
        var n = own(yg, "name");
        var grade = typeof g === "string" ? g : "";
        var name = typeof n === "string" ? n : "";
        if (grade || name) out[String(id)] = { grade: grade, yearGroup: name };
      }
      var keys = Object.keys(v);
      for (var k = 0; k < keys.length; k++) walk(v[keys[k]], depth + 1);
    })(result, 0);
    return out;
  }

  /* ---------- the Excusals tab (read only) ----------
     Capture only: the fields the extension's world uses, copied out of
     Toddle's answers as plain strings and numbers. What they mean (dates,
     times, school days, what a row shows) is worked out there
     (app/toddle/attendance/excusals-data.ts, app/features/
     attendance-excusals/). */

  /** The operations in a request's body, in order: [{ name, variables }].
      [] when it is not GraphQL JSON. */
  function opsIn(body) {
    var parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      return [];
    }
    return (Array.isArray(parsed) ? parsed : [parsed]).map(function (op) {
      var name = own(op, "operationName");
      var vars = own(op, "variables");
      return {
        name: typeof name === "string" ? name : "",
        variables: vars && typeof vars === "object" ? vars : null,
      };
    });
  }

  function str(v, max) {
    return typeof v === "string" ? v.slice(0, max) : "";
  }
  function idOf(v) {
    return (typeof v === "string" || typeof v === "number") &&
      /^[\w-]{1,60}$/.test(String(v))
      ? String(v)
      : "";
  }

  /* A list built without Array.prototype.push or an index set (either
     would hand each item to a setter a page script put on Array.prototype
     or Object.prototype for "0", "1", …): items go into a map with no
     prototype, and come out by map (own data properties only). */
  function bag() {
    var items = Object.create(null),
      n = 0;
    return {
      add: function (x) {
        items[n++] = x;
      },
      size: function () {
        return n;
      },
      list: function () {
        return Object.keys(items).map(function (k) {
          return items[k];
        });
      },
    };
  }

  /** One excusal, as plain own properties (nothing else of Toddle's
      answer is kept). null when it has no id. */
  function excusalOf(n) {
    var id = idOf(own(n, "id"));
    if (!id) return null;
    var s = own(n, "student");
    var yg = own(s, "yearGroup");
    var periods = own(n, "periods");
    return {
      id: id,
      durationType: str(own(n, "durationType"), 20),
      startDate: str(own(n, "startDate"), 40),
      endDate: str(own(n, "endDate"), 40),
      reason: str(own(n, "reason"), 300),
      status: str(own(n, "status"), 40),
      student: {
        id: idOf(own(s, "id")),
        firstName: str(own(s, "firstName"), 100),
        middleName: str(own(s, "middleName"), 100),
        lastName: str(own(s, "lastName"), 100),
        preferredName: str(own(s, "preferredName"), 100),
        gradeId: idOf(own(own(yg, "grade"), "id")),
        gradeName: str(own(own(yg, "grade"), "name"), 100),
        yearGroupId: idOf(own(yg, "id")),
        yearGroup: str(own(yg, "name"), 100),
      },
      periods: (Array.isArray(periods) ? periods.slice(0, 40) : []).map(
        function (p) {
          return {
            id: idOf(own(p, "id")),
            label: str(own(p, "label"), 100),
            abbreviation: str(own(p, "abbreviation"), 40),
            startTime: str(own(p, "startTime"), 40),
            endTime: str(own(p, "endTime"), 40),
          };
        },
      ),
    };
  }

  /** getOrganizationAttendanceExcusal's answer: { all, active }, each the
      list's excusals in Toddle's order, or null when the answer does not
      have that list. */
  function readExcusals(result) {
    var node = own(own(result, "data"), "node");
    function listOf(key) {
      var edges = own(own(node, key), "edges");
      if (!Array.isArray(edges)) return null;
      return edges
        .slice(0, MAX_EXCUSALS)
        .map(function (edge) {
          return excusalOf(own(edge, "node"));
        })
        .filter(Boolean);
    }
    return { all: listOf("allExcusals"), active: listOf("activeExcusals") };
  }

  /** A walk over an answer, up to twelve levels in and 20000 values, own
      properties only: `fn` sees every object. */
  function walkObjects(v, fn) {
    var seen = 0;
    (function walk(x, depth) {
      if (!x || typeof x !== "object" || depth > 12 || ++seen > 20000) return;
      if (Array.isArray(x)) {
        for (var i = 0; i < x.length; i++) walk(x[i], depth + 1);
        return;
      }
      fn(x);
      var keys = Object.keys(x);
      for (var k = 0; k < keys.length; k++) walk(x[keys[k]], depth + 1);
    })(v, 0);
  }

  /** The bell schedule's periods in getCurriculumProgramPeriodSet's
      answer: every object with a start and an end time, and the period's
      id (its own, a periodId, or its period's) and label. Its exact shape
      is not known, so it is read this loosely. */
  function readBell(result) {
    var out = bag();
    walkObjects(own(result, "data"), function (o) {
      if (out.size() >= 500) return;
      var start = str(own(o, "startTime"), 40);
      var end = str(own(o, "endTime"), 40);
      if (!start || !end) return;
      var p = own(o, "period");
      var id =
        idOf(own(o, "periodId")) || idOf(own(p, "id")) || idOf(own(o, "id"));
      var label = str(own(o, "label"), 100) || str(own(p, "label"), 100);
      if (!id && !label) return;
      out.add({
        id: id,
        label: label,
        abbreviation:
          str(own(o, "abbreviation"), 40) || str(own(p, "abbreviation"), 40),
        startTime: start,
        endTime: end,
      });
    });
    return out.list();
  }

  /** getRoutineRotationDays's answer: the dates the request asked about,
      and each dated object in the answer with whether Toddle marks it off
      (a holiday, no rotation day). Its exact shape is not known, so it is
      read this loosely. null when it has no dates. */
  function readRotation(result, variables) {
    var days = bag();
    walkObjects(own(result, "data"), function (o) {
      var d = dayOf(own(o, "date"));
      if (!d || days.size() >= 2000) return;
      days.add({
        date: d,
        off:
          own(o, "isHoliday") === true ||
          own(o, "holiday") === true ||
          own(o, "isOff") === true ||
          own(o, "isWorkingDay") === false ||
          own(o, "isSchoolDay") === false ||
          (hasOwn(o, "rotationDay") && o.rotationDay == null) ||
          (hasOwn(o, "rotationDayId") && o.rotationDayId == null),
      });
    });
    if (!days.size()) return null;
    var asked = bag();
    (function walk(v, key, depth) {
      if (depth > 6 || v == null) return;
      if (typeof v === "string") {
        var d = /date/i.test(key || "") && dayOf(v);
        if (d) asked.add(d);
        return;
      }
      if (typeof v !== "object") return;
      Object.keys(v).forEach(function (k) {
        walk(v[k], Array.isArray(v) ? key : k, depth + 1);
      });
    })(variables, "", 0);
    return { asked: asked.list().slice(0, 10), days: days.list() };
  }

  /** Today's blocks with the student's class in each (Students tab), as
      rowOf reads the class now. */
  function planOf(blocks, student) {
    return (blocks || []).map(function (b) {
      var cls = b.period && student ? student.periods[b.period] : null;
      return {
        label: b.label || "",
        time: b.time || "",
        start: b.start,
        end: b.end,
        classId: cls ? cls.id : "",
        title: cls ? cls.title || "" : "",
      };
    });
  }

  var api = {
    addField: addField,
    withNames: withNames,
    requestedDay: requestedDay,
    readStudents: readStudents,
    parseTimeRange: parseTimeRange,
    blockIn: blockIn,
    currentBlock: currentBlock,
    labelIn: labelIn,
    localDay: localDay,
    markOf: markOf,
    rowOf: rowOf,
    labelName: labelName,
    flipName: flipName,
    onDashboard: onDashboard,
    rowBox: rowBox,
    yearGroupsIn: yearGroupsIn,
    opsIn: opsIn,
    readExcusals: readExcusals,
    readBell: readBell,
    readRotation: readRotation,
    planOf: planOf,
  };
  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__(api);
    return;
  }

  /* A header's words, spaced: "Block 1" and "8:30 - 9:50 am" sit in
     separate elements, and textContent would run them into "18:30". */
  function textOf(cell) {
    var parts = [];
    var walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) parts.push(walker.currentNode.nodeValue);
    return parts.join(" ").replace(/\s+/g, " ").trim();
  }

  /* Reading block times, for the sidebar (student-sidebar.js) too: pure
     functions over text, no data in them. */
  try {
    Object.defineProperty(window, "TEE_BLOCKS", {
      value: Object.freeze({ blockIn: blockIn, textOf: textOf }),
    });
  } catch {}

  /* ================= the private channel: what it uses ================= */

  /* What this file uses to talk on its port, taken now, before any page
     script runs: a page script that later replaces MessagePort's or
     MessageEvent's methods does not see or change what is said there. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var portPost = uncurry(MessagePort.prototype.postMessage);
  var dataOf = uncurry(
    Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data").get,
  );
  /* oxlint-enable typescript/unbound-method */

  /* ================= state ================= */

  /* No prototype (see readStudents). */
  var STUDENTS = Object.create(null); // studentId -> { grade, yearGroup, periods: periodId -> { id, title }, marks }
  var LABELS = Object.create(null); // period label -> period id
  var DAY = null; // the day the Students tab shows, "YYYY-MM-DD", when it is one day
  /* The Students tab's blocks, as its header last showed them: a tab
     without block columns (the Excusals tab) is told the class now by
     these, while they are today's. */
  var LAST_BLOCKS = [];
  /* The Excusals tab (all read from Toddle's own answers): each list's
     excusals in Toddle's order; the grade's name by grade id ("g…") and
     year group id ("y…"), from the Students tab; the bell schedule's
     periods; the rotation days; the Students tab's header blocks and their
     day. VERSION moves on whenever any of it changes, so the extension's
     world is sent it again only then. */
  var EXCUSALS = { all: [], active: [] };
  var GRADES = Object.create(null);
  var BELL = [];
  var ROTATION = []; // the last answers read: [{ asked, days }]
  var HEADERS = { day: null, blocks: [], key: "" };
  var VERSION = 0;

  /* page-settings.js's switches and licence, as they were when this file
     loaded (a frozen, non-writable property). */
  var FEATURES = window.TEE_FEATURES || null;

  /* The block happening now for a row in `table`, or null (not today, or
     between blocks): by the table's own block columns, else by the ones
     the Students tab last showed. */
  function blockNow(table, now) {
    var blocks = dayBlocks(table, now);
    return blocks
      ? currentBlock(blocks, now.getHours() * 60 + now.getMinutes())
      : null;
  }

  /* Today's blocks for a row in `table`, or null when the dashboard does
     not show today: the table's own block columns, else the ones the
     Students tab last showed. The Students tab's are kept for the
     Excusals tab's period times too (noteHeaders). */
  function dayBlocks(table, now) {
    var blocks = table ? blocksOf(table) : [];
    if (blocks.length && table.querySelector(DASH)) noteHeaders(blocks);
    if (!DAY || DAY !== localDay(now)) return null;
    if (blocks.length && table.querySelector(DASH)) LAST_BLOCKS = blocks;
    if (!blocks.length) blocks = LAST_BLOCKS;
    return blocks;
  }

  function noteHeaders(blocks) {
    var list = blocks
      .filter(function (b) {
        return b.period || b.label;
      })
      .map(function (b) {
        return {
          id: b.period || "",
          label: b.label || "",
          start: b.start,
          end: b.end,
        };
      });
    var key = (DAY || "") + JSON.stringify(list);
    if (key === HEADERS.key) return;
    HEADERS = { day: DAY, blocks: list, key: key };
    VERSION++;
  }

  /* The sidebar's "Now" on this page, from what the dashboard already
     loaded: undefined when this page knows nothing of the student; null
     outside a block (or not today); else the block, its class and the
     mark. */
  function nowFor(studentId) {
    var id = String(studentId);
    if (!/^\d{1,30}$/.test(id)) return undefined;
    var student = STUDENTS[id];
    if (!student) return undefined;
    var c = document.querySelector(DASH);
    var block = blockNow(c && c.closest("table"), new Date());
    if (!block) return null;
    return {
      label: block.label || "",
      time: block.time || "",
      start: block.start,
      end: block.end,
      course: (block.period && student.periods[block.period]) || null,
      mark: (block.period && student.marks[block.period]) || null,
    };
  }
  /* For the sidebar's page half only (student-sidebar.js, injected next,
     also before any page script runs): it takes this and removes it from
     window, so no page script can ask it about a student. With the
     student's "Now", the reading of a dashboard row (rowBox), so the
     sidebar takes the same clicks on every tab that the lines are drawn
     for. */
  try {
    Object.defineProperty(window, "__TEE_ATTENDANCE_PRIVATE__", {
      configurable: true,
      value: Object.freeze({
        now: function (studentId) {
          var n = nowFor(studentId);
          return n ? JSON.parse(JSON.stringify(n)) : n;
        },
        rowBox: rowBox,
        onDashboard: onDashboard,
      }),
    });
  } catch {}

  /* ================= network ================= */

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

  /* Toddle's request is only touched while a feature that uses the answer
     is switched on: off (or the whole extension off) leaves it exactly as
     Toddle sent it. The switches, not the licence: the dashboard's first
     request goes out before licence state reaches the page, and must not
     be missed for a licensed teacher. */
  function wanted() {
    var f = FEATURES;
    if (!f || !f.switchedOn) return true;
    return f.switchedOn("attendance") || f.switchedOn("sidebar");
  }

  /* A student's year group from another of the dashboard's answers fills
     in what is not known yet; it never replaces what the Students tab
     read, and brings no classes (its date is not known). */
  function rememberYearGroups(found) {
    Object.keys(found).forEach(function (id) {
      var f = found[id];
      var s = STUDENTS[id];
      if (!s)
        STUDENTS[id] = {
          grade: f.grade,
          yearGroup: f.yearGroup,
          periods: Object.create(null),
          marks: Object.create(null),
        };
      else {
        if (!s.grade) s.grade = f.grade;
        if (!s.yearGroup) s.yearGroup = f.yearGroup;
      }
    });
  }

  /* One list's answer: a first page replaces the list, a later one (an
     `after` cursor) adds to it. */
  function keepList(key, found, paging) {
    if (!found) return false;
    /* by id, in order: a later page's copy of an excusal replaces the
       earlier one in its place (bag: no setter is handed any of it) */
    var byId = Object.create(null),
      order = bag();
    (paging ? EXCUSALS[key] : []).concat(found).forEach(function (e) {
      if (!byId[e.id]) {
        if (order.size() >= MAX_EXCUSALS) return;
        order.add(e.id);
      }
      byId[e.id] = e;
    });
    EXCUSALS[key] = order.list().map(function (id) {
      return byId[id];
    });
    return true;
  }

  /* The answers the Excusals tab uses, in a batch's results (`ops`: the
     batch's operations, opsIn): read only. Returns whether anything was
     kept. */
  function takeOthers(results, ops) {
    var kept = false;
    ops.forEach(function (op, i) {
      var r = results[i];
      if (!r || typeof r !== "object") return;
      if (op.name === EXCUSALS_OP) {
        var found = readExcusals(r);
        var paging = !!(op.variables && own(op.variables, "after"));
        if (keepList("all", found.all, paging)) kept = true;
        if (keepList("active", found.active, paging)) kept = true;
      } else if (op.name === PERIOD_SET_OP) {
        var bell = readBell(r);
        if (bell.length) {
          BELL = bell;
          kept = true;
        }
      } else if (op.name === ROTATION_OP) {
        var rot = readRotation(r, op.variables);
        if (rot) {
          ROTATION = ROTATION.concat([rot]).slice(-20);
          kept = true;
        }
      }
    });
    if (kept) VERSION++;
    return kept;
  }

  /* Toddle's other requests on the dashboard (the Excusals tab's, the
     bell schedule's): read only. The request goes as Toddle sent it, and
     the answer Toddle gets is the very one that came back; a copy is
     read. */
  function readOnly(promise, body) {
    var ops = opsIn(body);
    return promise.then(function (res) {
      if (res && res.ok)
        res
          .clone()
          .json()
          .then(function (json) {
            var touched = false;
            var found = yearGroupsIn(json);
            if (Object.keys(found).length) {
              rememberYearGroups(found);
              touched = true;
            }
            if (takeOthers(Array.isArray(json) ? json : [json], ops))
              touched = true;
            if (touched) changed();
          })
          .catch(function () {});
      return res;
    });
  }

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = requestUrl(input);
    if (
      !wanted() ||
      !(GATE && GATE.isToddleGraphql(url)) ||
      !init ||
      typeof init.body !== "string"
    )
      return origFetch.apply(this, arguments);
    if (init.body.indexOf(OP) === -1) {
      if (!onDashboard(window.location.pathname))
        return origFetch.apply(this, arguments);
      return readOnly(origFetch.apply(this, arguments), init.body);
    }

    var body,
      targets = [],
      others = opsIn(init.body);
    try {
      body = JSON.parse(init.body);
      (Array.isArray(body) ? body : [body]).forEach(function (op, i) {
        if (!op || op.operationName !== OP) return;
        var w = withNames(op.query);
        if (w) op.query = w.query;
        targets.push({
          i: i,
          day: requestedDay(op.variables),
          added: w || {},
        });
      });
    } catch {
      return origFetch.apply(this, arguments);
    }
    if (!targets.length) return origFetch.apply(this, arguments);

    var nextInit = Object.assign({}, init, { body: JSON.stringify(body) });
    return origFetch.call(this, input, nextInit).then(function (res) {
      if (!res.ok) return res;
      return res
        .clone()
        .json()
        .then(function (json) {
          var results = Array.isArray(json) ? json : [json];
          targets.forEach(function (t) {
            if (!results[t.i]) return;
            var out = readStudents(results[t.i], t.day, t.added);
            Object.keys(out.students).forEach(function (id) {
              STUDENTS[id] = out.students[id];
            });
            Object.keys(out.labels).forEach(function (l) {
              LABELS[l] = out.labels[l];
            });
            Object.keys(out.grades).forEach(function (g) {
              GRADES[g] = out.grades[g];
            });
            DAY = out.day;
          });
          VERSION++;
          /* the batch's other answers (the bell schedule's), read only;
             never in the way of Toddle getting the shape it asked for */
          try {
            takeOthers(results, others);
          } catch {}
          changed();
          return new Response(JSON.stringify(json), {
            status: res.status,
            statusText: res.statusText,
            headers: res.headers,
          });
        })
        .catch(function () {
          return res;
        });
    });
  };

  /* ================= the page ================= */

  function rowStudentId(trigger) {
    var key = Object.keys(trigger).filter(function (k) {
      return k.indexOf("__reactFiber$") === 0;
    })[0];
    return key ? studentIdFromFiber(trigger[key]) : null;
  }

  /* The table's blocks: each header cell with a time range, and its
     period. */
  function blocksOf(table) {
    var head = table.tHead || table;
    var rows = head.querySelectorAll("tr");
    var row = rows[rows.length - 1];
    if (!row) return [];
    var out = [];
    Array.prototype.forEach.call(row.cells, function (cell) {
      var text = textOf(cell);
      var b = blockIn(text);
      if (!b) return;
      var label = labelIn(text, LABELS);
      out.push({
        start: b.start,
        end: b.end,
        label: label || b.label,
        time: b.time,
        period: label ? LABELS[label] : null,
      });
    });
    return out;
  }

  /* Every row of the dashboard's tabs, in the page's order: each avatar in
     a row's avatar-and-name box (rowBox), with the label it was read for
     (so the asker can tell a row that moved since). The extension's world
     lists the rows the same way. */
  function dashboardTriggers() {
    var dashboard = onDashboard(window.location.pathname);
    return Array.prototype.filter.call(
      document.querySelectorAll(TRIGGER),
      function (t) {
        return !!rowBox(t, dashboard);
      },
    );
  }

  /* Every row, what it says, and the clock this was worked out by. */
  function dashboard() {
    var now = new Date();
    var minutes = now.getHours() * 60 + now.getMinutes();
    var tables = [],
      blocks = [],
      days = [];
    var rows = dashboardTriggers().map(function (t) {
      var name = String(t.getAttribute("aria-label") || "");
      var id = rowStudentId(t);
      var table = t.closest("table");
      var at = tables.indexOf(table);
      if (at === -1) {
        at = tables.push(table) - 1;
        var day = dayBlocks(table, now);
        days.push(day);
        blocks.push(day ? currentBlock(day, minutes) : null);
      }
      return rowOf(
        name.slice(0, 300),
        id && STUDENTS[id],
        blocks[at],
        days[at],
      );
    });
    return {
      today: !!DAY && DAY === localDay(now),
      date: localDay(now),
      minutes: minutes,
      rows: rows,
      rotation: rotationData(),
    };
  }

  /* The Students tab's header blocks, if its table is on the page now. */
  function noteDashboardHeaders() {
    var c = document.querySelector(DASH);
    if (c && c.closest("table")) dayBlocks(c.closest("table"), new Date());
  }

  /* The rotation days read, as plain object literals. */
  function rotationData() {
    return ROTATION.map(function (r) {
      return {
        asked: r.asked.slice(),
        days: r.days.map(function (d) {
          return { date: d.date, off: d.off };
        }),
      };
    });
  }

  /* The Excusals tab's data, as plain object literals: each list's
     excusals as read; the grades the Students tab named (by grade id "g…"
     and year group id "y…") and, for each student in the lists, their year
     group as it read it; the bell schedule; the Students tab's header
     blocks and their day; the rotation days. */
  function excusalData() {
    function copy(e) {
      var s = e.student;
      return {
        id: e.id,
        durationType: e.durationType,
        startDate: e.startDate,
        endDate: e.endDate,
        reason: e.reason,
        status: e.status,
        student: {
          id: s.id,
          firstName: s.firstName,
          middleName: s.middleName,
          lastName: s.lastName,
          preferredName: s.preferredName,
          gradeId: s.gradeId,
          gradeName: s.gradeName,
          yearGroupId: s.yearGroupId,
          yearGroup: s.yearGroup,
        },
        periods: e.periods.map(function (p) {
          return {
            id: p.id,
            label: p.label,
            abbreviation: p.abbreviation,
            startTime: p.startTime,
            endTime: p.endTime,
          };
        }),
      };
    }
    /* built by map (own properties only: a setter a page script put on
       Object.prototype is never handed any of it) */
    var grades = Object.keys(GRADES).map(function (k) {
      return { key: k, name: GRADES[k] };
    });
    var students = EXCUSALS.all
      .concat(EXCUSALS.active)
      .map(function (e) {
        var known = e.student.id ? STUDENTS[e.student.id] : null;
        return known
          ? {
              id: e.student.id,
              grade: known.grade || "",
              yearGroup: known.yearGroup || "",
            }
          : null;
      })
      .filter(Boolean);
    return {
      all: EXCUSALS.all.map(copy),
      active: EXCUSALS.active.map(copy),
      grades: grades,
      students: students,
      bell: BELL.map(function (b) {
        return {
          id: b.id,
          label: b.label,
          abbreviation: b.abbreviation,
          startTime: b.startTime,
          endTime: b.endTime,
        };
      }),
      headers: {
        day: HEADERS.day,
        blocks: HEADERS.blocks.map(function (b) {
          return { id: b.id, label: b.label, start: b.start, end: b.end };
        }),
      },
      rotation: rotationData(),
    };
  }

  /* ================= the extension's world ================= */

  var PORT = null;

  /* The extension's world asks for the rows on the private port; the
     answer goes back on it. Nothing while the feature is off (FEATURES.on:
     its switch, the master switch and the licence). What it says is built
     as object literals (own properties: a setter a page script put on
     Object.prototype is never handed any of it) and posted with the
     postMessage taken at document_start. */
  function hear(ev) {
    var d = null;
    try {
      d = dataOf(ev);
    } catch {}
    if (!d || typeof d !== "object") return;
    if (d.t === "excusals?") return hearExcusals(d);
    if (d.t !== "rows?") return;
    var reply = {
      t: "rows",
      id: typeof d.id === "string" ? d.id.slice(0, 40) : "",
      today: false,
      date: "",
      minutes: 0,
      rotation: [],
      rows: [],
    };
    try {
      if (FEATURES && FEATURES.on("attendance")) {
        var got = dashboard();
        reply.today = got.today;
        reply.date = got.date;
        reply.minutes = got.minutes;
        reply.rows = got.rows;
        reply.rotation = got.rotation;
      }
    } catch {}
    try {
      portPost(PORT, reply);
    } catch {}
  }

  /* The Excusals tab's data, asked for with the version the asker has
     ({ t: "excusals?", id, have }): sent again only when it changed.
     Nothing while the feature is off. */
  function hearExcusals(d) {
    var id = typeof d.id === "string" ? d.id.slice(0, 40) : "";
    /* every key declared here: assigning one a literal does not have
       would hand it to a setter a page script put on Object.prototype */
    var reply = { t: "excusals", id: id, version: -1, same: false, data: null };
    try {
      if (FEATURES && FEATURES.on("attendance")) {
        noteDashboardHeaders(); // may move VERSION on
        reply.version = VERSION;
        /* the whole copy only when the asker does not have this version */
        if (d.have === VERSION) reply.same = true;
        else reply.data = excusalData();
      }
    } catch {}
    try {
      portPost(PORT, reply);
    } catch {}
  }

  /* app/content/channels.ts (the extension's isolated world, listed after
     this file in the manifest) dispatches this event once, synchronously,
     at document_start, before Toddle's own scripts run. The first port is
     the only one taken, and the listener goes after the first task either
     way, so a port offered later is never taken, and nothing is ever
     posted on the window for a script to overhear or answer. This keeps
     out a script that arrives later, not one that was in this window first
     (a same-origin opener can be: SECURITY.md, "The honest limit"), so the
     extension's world checks everything it hears again
     (app/toddle/attendance/page-channel.ts). */
  function takePort(ev) {
    window.removeEventListener(PORT_EVENT, takePort, true);
    var p = ev && ev.ports && ev.ports[0];
    if (PORT || !p) return;
    PORT = p;
    PORT.onmessage = hear;
  }
  window.addEventListener(PORT_EVENT, takePort, true);
  setTimeout(function () {
    window.removeEventListener(PORT_EVENT, takePort, true);
  }, 0);

  /* Something the rows depend on changed: an answer, the switches, or the
     clock. The message carries nothing; the extension's world asks again.
     Only on the dashboard. */
  function changed() {
    if (!PORT) return;
    if (!document.querySelector(DASH) && !onDashboard(window.location.pathname))
      return;
    try {
      portPost(PORT, { t: "changed" });
    } catch {}
  }

  function start() {
    /* The block changes with the clock, not with the page. */
    setInterval(changed, 60 * 1000);
    if (FEATURES) FEATURES.onChange(changed);
    changed();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();
