/* Toddle Enhancement Extension — the Attendance dashboard's Students tab (MAIN world, document_start).
 *
 * Under each student's name Toddle lists their classes ("Biology 1+3 more").
 * For someone chasing absences that is the wrong thing to show. With teacher
 * names on (a licensed feature), it becomes:
 *
 *   Grade 12 · Class of 2027                  the student's year group
 *   Now: Chemistry 1 · Ian Page               the block happening right now,
 *                                             and its primary teacher
 *
 * Toddle's own line stays on hover (title). And the block happening right
 * now has a teal border round its column, header to last row. "Now" and the
 * border appear only when the dashboard shows today and the time is inside a
 * block; they move on by themselves every minute.
 *
 * No extra request for any of it but the primary teachers. Toddle loads the
 * tab with getStudentTabsAllAttendanceDetails; on its way out we ask for two
 * names it leaves out (the year group's grade name, a period's label), on the
 * way back we read the year groups, the classes per block, and take those two
 * fields out again, so Toddle's cache sees exactly the shape it asked for.
 * The primary teachers come from the shared roster (roster.js).
 *
 * Block times are read from the column headers ("Block 1", "8:30 - 9:50 am").
 */
(function () {
  "use strict";
  if (window.__TEE_ATTENDANCE_PAGE__) return;
  window.__TEE_ATTENDANCE_PAGE__ = true;

  var OP = "getStudentTabsAllAttendanceDetails";
  var DASH =
    '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
  var TRIGGER = '[aria-label^="Show profile details for"]';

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

  function safeColor(c) {
    return typeof c === "string" &&
      (/^#[0-9a-f]{3,8}$/i.test(c.trim()) ||
        /^rgba?\([\d\s.,%]+\)$/i.test(c.trim()))
      ? c.trim()
      : "";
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
      starts in the morning). */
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

  /** "Grade 12 · Class of 2027", "Now: Chemistry 1 · Ian Page". */
  function lines(student, now, teacher) {
    var out = [];
    var who = [student && student.grade, student && student.yearGroup]
      .filter(Boolean)
      .join(" · ");
    if (who) out.push(who);
    if (now)
      out.push("Now: " + [now.title, teacher].filter(Boolean).join(" · "));
    return out;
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
    lines: lines,
    markOf: markOf,
  };
  if (window.__TEE_TEST_HOOK__) {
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
  } catch (e) {}

  /* The sidebar's "Now" on this page, from what the tab already loaded:
     undefined when this page knows nothing of the student; null outside a
     block (or not today); else the block, its class and the mark. */
  function nowFor(studentId) {
    var student = STUDENTS[String(studentId)];
    if (!student) return undefined;
    var now = new Date();
    if (!DAY || DAY !== localDay(now)) return null;
    var c = document.querySelector(DASH);
    var table = c && c.closest("table");
    var block =
      table &&
      currentBlock(blocksOf(table), now.getHours() * 60 + now.getMinutes());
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
  } catch (e) {}

  /* ================= state ================= */

  var STUDENTS = {}; // studentId -> { grade, yearGroup, periods: periodId -> { id, title } }
  var LABELS = {}; // period label -> period id
  var DAY = null; // the day the tab shows, "YYYY-MM-DD", when it is one day
  var TEACHERS = {}; // class id -> "Ian Page" ("" when none set)
  var TITLES = {}; // class id -> "Ian Page — Head of Science", for hover
  var ASKED = {};

  /* The dashboard's details (year group, class now, block) have their own
     switch, "Attendance dashboard" in the toolbar menu. */
  function on() {
    return !!(window.TEE_FEATURES && window.TEE_FEATURES.on("attendance"));
  }
  function sidebarOn() {
    return !!(window.TEE_FEATURES && window.TEE_FEATURES.on("sidebar"));
  }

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
    } catch (e) {
      return "";
    }
  }

  /* Toddle's request is only touched while a feature that uses the answer
     is switched on: off (or the whole extension off) leaves it exactly as
     Toddle sent it. The switches, not the licence: the dashboard's first
     request goes out before licence state reaches the page, and must not
     be missed for a licensed teacher. */
  function wanted() {
    var f = window.TEE_FEATURES;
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
    } catch (e) {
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
          schedule();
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

  /* The table's blocks: each header cell with a time range, its column
     and its period. */
  function blocksOf(table) {
    var head = table.tHead || table;
    var rows = head.querySelectorAll("tr");
    var row = rows[rows.length - 1];
    if (!row) return [];
    var out = [],
      col = 0;
    Array.prototype.forEach.call(row.cells, function (cell) {
      var span = cell.colSpan || 1;
      var text = textOf(cell);
      var b = blockIn(text);
      if (b) {
        var label = labelIn(text, LABELS);
        out.push({
          key: col,
          start: b.start,
          end: b.end,
          cell: cell,
          label: label || b.label,
          time: b.time,
          period: label ? LABELS[label] : null,
        });
      }
      col += span;
    });
    return out;
  }

  function cellAt(tr, col) {
    var at = 0;
    for (var i = 0; i < tr.cells.length; i++) {
      if (at === col) return tr.cells[i];
      at += tr.cells[i].colSpan || 1;
      if (at > col) return null;
    }
    return null;
  }

  function askForTeachers(ids) {
    var roster = window.TEE_ROSTER;
    var fresh = ids.filter(function (id) {
      return !ASKED[id];
    });
    if (!roster || !fresh.length) return;
    fresh.forEach(function (id) {
      ASKED[id] = true;
    });
    roster.classTeachers(fresh).then(
      function (byId) {
        Object.keys(byId).forEach(function (id) {
          TEACHERS[id] = roster.names(byId[id].primaryTeachers);
          TITLES[id] = byId[id].primaryTeachers
            .map(function (p) {
              return p.name + (p.title ? " — " + p.title : "");
            })
            .join(", ");
        });
        schedule();
      },
      function () {},
    );
  }

  function clear() {
    var els = document.querySelectorAll(".tee-dash-sub");
    for (var i = 0; i < els.length; i++) els[i].remove();
    els = document.querySelectorAll("[data-tee-sub]");
    for (i = 0; i < els.length; i++) {
      els[i].removeAttribute("data-tee-sub");
      if (els[i].getAttribute("title") === els[i].__teeTitle)
        els[i].removeAttribute("title");
    }
    els = document.querySelectorAll(".tee-now-col");
    for (i = 0; i < els.length; i++)
      els[i].classList.remove("tee-now-col", "tee-now-top", "tee-now-bottom");
  }

  function mark(cell, top, bottom) {
    if (!cell) return;
    cell.classList.add("tee-now-col");
    cell.classList.toggle("tee-now-top", !!top);
    cell.classList.toggle("tee-now-bottom", !!bottom);
  }

  function decorate() {
    var containers = document.querySelectorAll(DASH);
    if (!containers.length) return;
    if (!on()) return clear();

    var now = new Date();
    var today = DAY && DAY === localDay(now);
    var minutes = now.getHours() * 60 + now.getMinutes();
    var tables = [],
      missing = [];

    Array.prototype.forEach.call(containers, function (c) {
      var table = c.closest("table");
      if (table && tables.indexOf(table) === -1) tables.push(table);
    });
    var nowByTable = tables.map(function (table) {
      return today ? currentBlock(blocksOf(table), minutes) : null;
    });

    Array.prototype.forEach.call(containers, function (c) {
      var id = rowStudentId(c);
      var student = id && STUDENTS[id];
      var nameBox = c.children[1];
      var theirs = nameBox && nameBox.children.length > 1 ? null : undefined;
      if (nameBox) {
        var kids = Array.prototype.filter.call(nameBox.children, function (k) {
          return !k.classList.contains("tee-dash-sub");
        });
        if (kids.length > 1) theirs = kids[kids.length - 1];
      }
      if (!student || !theirs) return;
      var block = nowByTable[tables.indexOf(c.closest("table"))];
      var cls = block && block.period ? student.periods[block.period] : null;
      if (cls && !(cls.id in TEACHERS)) missing.push(cls.id);
      var text = lines(student, cls, cls ? TEACHERS[cls.id] : "");

      var ours = nameBox.querySelector(":scope > .tee-dash-sub");
      if (!text.length) {
        if (ours) ours.remove();
        if (theirs.hasAttribute("data-tee-sub"))
          theirs.removeAttribute("data-tee-sub");
        return;
      }
      /* Toddle's line hidden, never removed, and still there on hover. */
      if (theirs.getAttribute("data-tee-sub") !== "hidden")
        theirs.setAttribute("data-tee-sub", "hidden");
      var original = theirs.textContent.trim();
      if (!ours) {
        ours = document.createElement("div");
        ours.className = "tee-dash-sub";
        nameBox.appendChild(ours);
      }
      var linked = sidebarOn();
      var key =
        text.join("\n") +
        (linked ? "\nlinked" : "") +
        (cls ? "\n" + (TITLES[cls.id] || "") : "");
      if (ours.getAttribute("data-key") !== key) {
        ours.setAttribute("data-key", key);
        ours.textContent = "";
        text.forEach(function (t, i) {
          var now = cls && i === text.length - 1;
          var line = document.createElement("div");
          line.className = now ? "tee-dash-now" : "tee-dash-grade";
          if (!now) line.textContent = t;
          else {
            /* The sidebar's class view opens from here
               (student-sidebar.js): which class, and its block. */
            line.setAttribute("data-tee-class", cls.id);
            line.setAttribute("data-tee-title", cls.title);
            line.setAttribute("data-tee-block", block.label || "");
            line.setAttribute("data-tee-time", block.time || "");
            line.setAttribute("data-tee-start", String(block.start));
            line.setAttribute("data-tee-end", String(block.end));
            var inner = document.createElement(linked ? "button" : "span");
            inner.textContent = t;
            if (linked) {
              inner.type = "button";
              inner.className = "tee-dash-now-btn";
            }
            /* the teacher's Display Title: on hover only, it is tight here */
            inner.title = TITLES[cls.id] || "";
            line.appendChild(inner);
          }
          ours.appendChild(line);
        });
      }
      if (ours.title !== original) ours.title = original;
    });

    /* The border: only the current block's column, in every table. */
    var keep = [];
    tables.forEach(function (table, n) {
      var block = nowByTable[n];
      if (!block) return;
      var body = Array.prototype.filter.call(table.rows, function (tr) {
        return !(table.tHead && table.tHead.contains(tr));
      });
      mark(block.cell, true, !body.length);
      keep.push(block.cell);
      body.forEach(function (tr, i) {
        var cell = cellAt(tr, block.key);
        mark(cell, false, i === body.length - 1);
        if (cell) keep.push(cell);
      });
    });
    var marked = document.querySelectorAll(".tee-now-col");
    for (var i = 0; i < marked.length; i++)
      if (keep.indexOf(marked[i]) === -1)
        marked[i].classList.remove(
          "tee-now-col",
          "tee-now-top",
          "tee-now-bottom",
        );

    if (missing.length) askForTeachers(missing);
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      decorate();
    });
  }

  function style() {
    var teal = "#007c8c";
    var css = [
      "[data-tee-sub=hidden]{display:none!important}",
      ".tee-dash-sub{font-size:12px;line-height:1.35;color:#6b7280}",
      ".tee-dash-now{color:#374151}",
      ".tee-dash-now-btn{border:0;background:transparent;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer}",
      ".tee-dash-now-btn:hover{color:#007c8c;text-decoration:underline}",
      ".tee-dash-now-btn:focus-visible{outline:2px solid #007c8c;outline-offset:2px}",
      /* A border, not a fill: Toddle's attendance colours stay as they are. */
      ".tee-now-col{position:relative}",
      ".tee-now-col::after{content:'';position:absolute;inset:0;pointer-events:none;z-index:1;" +
        "border-left:2px solid " +
        teal +
        ";border-right:2px solid " +
        teal +
        "}",
      ".tee-now-col.tee-now-top::after{border-top:2px solid " + teal + "}",
      ".tee-now-col.tee-now-bottom::after{border-bottom:2px solid " +
        teal +
        "}",
    ].join("\n");
    var el = document.createElement("style");
    el.id = "tee-attendance-style";
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
  }

  function start() {
    style();
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    /* The block changes with the clock, not with the page. */
    setInterval(schedule, 60 * 1000);
    if (window.TEE_FEATURES) window.TEE_FEATURES.onChange(schedule);
    schedule();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();
