/* Toddle Enhancement Extension — the Attendance dashboard's Students tab, page-world half (MAIN world, document_start).
 *
 * Under each student's name Toddle lists their classes ("Biology 1+3 more").
 * With the Attendance dashboard switch on (a licensed feature), the
 * extension shows instead:
 *
 *   Grade 12 · Class of 2027                  the student's year group
 *   Now: Chemistry 1 · Ian Page               the block happening right now,
 *                                             and its primary teacher
 *
 * and a border round the current block's column. All of that is drawn by
 * the extension's own world (app/features/attendance-now), in closed
 * shadow roots. This half draws nothing and decides nothing: it holds only
 * what has to read Toddle's page itself.
 *
 *  - Toddle's own request. Toddle loads the tab with
 *    getStudentTabsAllAttendanceDetails; on its way out two names it leaves
 *    out are asked for (the year group's grade name, a period's label), on
 *    the way back the year groups and the classes per block are read, and
 *    those two fields are taken out again, so Toddle's cache sees exactly
 *    the shape it asked for. No extra request.
 *  - Which student each row is: the id React holds above the avatar.
 *  - What each row's lines say, when the extension's world asks (on a port
 *    it sends: the answer goes back on that port only): per row, the
 *    student's year group and the class in the block happening now. Only
 *    what the dashboard shows, and nothing while the feature is off.
 *  - For the sidebar (student-sidebar.js): TEE_BLOCKS and
 *    TEE_ATTENDANCE_NOW, as before.
 *
 * Block times are read from the column headers ("Block 1", "8:30 - 9:50 am").
 */
(function () {
  "use strict";
  if (window.__TEE_ATTENDANCE_PAGE__ === true) return;
  window.__TEE_ATTENDANCE_PAGE__ = true;

  var OP = "getStudentTabsAllAttendanceDetails";
  var DASH =
    '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
  var TRIGGER = '[aria-label^="Show profile details for"]';
  /* The extension's world asks (TEE_ATTENDANCE_ROWS, with a port); this
     half says when something changed (TEE_ATTENDANCE_CHANGED, carrying
     nothing). app/toddle/attendance/page-channel.ts is the other end. */
  var SOURCE = "TEE_ATTENDANCE";
  var ASK = "TEE_ATTENDANCE_ROWS";
  var CHANGED = "TEE_ATTENDANCE_CHANGED";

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
    var students = {},
      labels = {},
      days = [];
    var edges =
      result &&
      result.data &&
      result.data.node &&
      result.data.node.students &&
      result.data.node.students.edges;
    if (!Array.isArray(edges))
      return { students: students, labels: labels, day: day };
    edges.forEach(function (e) {
      var s = e && e.node;
      if (!s || s.id == null) return;
      var yg = s.yearGroup;
      var grade = (yg && yg.grade && yg.grade.name) || "";
      if (added && added.grade && yg && yg.grade) delete yg.grade.name;
      var periods = {},
        marks = {};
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
    return { students: students, labels: labels, day: day };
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

  /** What one row's lines say, from what the tab loaded: the student's
      year group, and the class in `block` (the block happening now, or
      null). Only what the dashboard shows. */
  function rowOf(name, student, block) {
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
    };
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

  /* ================= state ================= */

  var STUDENTS = {}; // studentId -> { grade, yearGroup, periods: periodId -> { id, title }, marks }
  var LABELS = {}; // period label -> period id
  var DAY = null; // the day the tab shows, "YYYY-MM-DD", when it is one day

  /* page-settings.js's switches and licence, as they were when this file
     loaded (a frozen, non-writable property). */
  var FEATURES = window.TEE_FEATURES || null;

  /* The block happening now in `table`'s columns, or null (not today, or
     between blocks). */
  function blockNow(table, now) {
    if (!table || !DAY || DAY !== localDay(now)) return null;
    return currentBlock(
      blocksOf(table),
      now.getHours() * 60 + now.getMinutes(),
    );
  }

  /* The sidebar's "Now" on this page, from what the tab already loaded:
     undefined when this page knows nothing of the student; null outside a
     block (or not today); else the block, its class and the mark. */
  function nowFor(studentId) {
    var student = STUDENTS[String(studentId)];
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
  try {
    Object.defineProperty(window, "TEE_ATTENDANCE_NOW", {
      value: function (studentId) {
        var n = nowFor(studentId);
        return n ? JSON.parse(JSON.stringify(n)) : n;
      },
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

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = requestUrl(input);
    if (
      !wanted() ||
      !(GATE && GATE.isToddleGraphql(url)) ||
      !init ||
      typeof init.body !== "string" ||
      init.body.indexOf(OP) === -1
    )
      return origFetch.apply(this, arguments);

    var body,
      targets = [];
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
            Object.assign(STUDENTS, out.students);
            Object.assign(LABELS, out.labels);
            DAY = out.day;
          });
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

  function rowStudentId(container) {
    var t = container.querySelector(TRIGGER);
    if (!t) return null;
    var key = Object.keys(t).filter(function (k) {
      return k.indexOf("__reactFiber$") === 0;
    })[0];
    return key ? studentIdFromFiber(t[key]) : null;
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

  /* Every row of the Students tab, in the page's order, each with the
     avatar's label it was read for (so the asker can tell a row that moved
     since), and the clock this was worked out by. */
  function dashboard() {
    var now = new Date();
    var tables = [],
      blocks = [];
    var rows = Array.prototype.map.call(
      document.querySelectorAll(DASH),
      function (c) {
        var t = c.querySelector(TRIGGER);
        var name = t ? String(t.getAttribute("aria-label") || "") : "";
        var id = rowStudentId(c);
        var table = c.closest("table");
        var at = tables.indexOf(table);
        if (at === -1) {
          at = tables.push(table) - 1;
          blocks.push(blockNow(table, now));
        }
        return rowOf(name.slice(0, 300), id && STUDENTS[id], blocks[at]);
      },
    );
    return {
      today: !!DAY && DAY === localDay(now),
      minutes: now.getHours() * 60 + now.getMinutes(),
      rows: rows,
    };
  }

  /* The extension's world asks for the rows, with a port of its own: the
     answer goes back on that port only. Nothing while the feature is off
     (FEATURES.on: its switch, the master switch and the licence). Any
     script on the page can ask, as it can ask the query channel; what it
     gets is what the dashboard shows, which TEE_ATTENDANCE_NOW and
     Toddle's own page already give it (SECURITY.md, "The honest limit"). */
  window.addEventListener("message", function (ev) {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    var d = ev.data;
    if (!d || d.source !== SOURCE || d.type !== ASK) return;
    var port = ev.ports && ev.ports[0];
    if (!port) return;
    var reply = {
      id: typeof d.id === "string" ? d.id.slice(0, 40) : "",
      today: false,
      minutes: 0,
      rows: [],
    };
    try {
      if (FEATURES && FEATURES.on("attendance"))
        Object.assign(reply, dashboard());
    } catch {}
    try {
      port.postMessage(reply);
      port.close();
    } catch {}
  });

  /* Something the rows depend on changed: the tab's answer, the switches,
     or the clock. The message carries nothing; the extension's world asks
     again. Only on the dashboard. */
  function changed() {
    if (!document.querySelector(DASH)) return;
    try {
      window.postMessage(
        { source: SOURCE, type: CHANGED },
        window.location.origin,
      );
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
