/* Toddle Enhancement Extension — the Attendance dashboard, page-world half (MAIN world, document_start).
 *
 * The dashboard's details (the year group and "Now:" under each name, the
 * current block's border, the Excusals tab's name line, type line and Time
 * out column, the sidebar's "Now") are worked out and drawn by the
 * extension's own world (src/features/attendance-now,
 * src/features/attendance-excusals, src/toddle/attendance), in closed
 * shadow roots. This half draws nothing and decides nothing: it only
 * captures what has to be read in Toddle's own page, as plain copies.
 *
 *  - Toddle's own request. Toddle loads the Students tab with
 *    getStudentTabsAllAttendanceDetails; on its way out two names it leaves
 *    out are asked for (the year group's grade name, a period's label), and
 *    on the way back they are taken out again, so Toddle's cache sees
 *    exactly the shape it asked for. No extra request. What the answer
 *    holds (each student's year group, the day's attendance, the
 *    timetable's blocks) is copied out, field by field.
 *  - Toddle's other answers on the dashboard (the Excusals tab's, the bell
 *    schedule's, the rotation days', and any year group in any answer) are
 *    only read, from a copy: the request goes as Toddle sent it, and Toddle
 *    gets the very answer that came back.
 *  - Which student each avatar is: the id React holds above it.
 *  - The page's clock.
 *
 * All of it goes to the extension's world on a private MessageChannel that
 * src/content/channels.ts hands this file at document_start, before
 * Toddle's own scripts run: nothing is posted on the window. The extension's
 * world says, on the same port, whether the request is to be extended
 * (until it says, it is: the dashboard's first request goes before it can)
 * and what about students may be handed over (until it says, nothing):
 * everything read while the dashboard's details run, and only one
 * student's own copy, asked for by id, while the sidebar runs.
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
     page after page), and this many students. */
  var MAX_EXCUSALS = 5000;
  var MAX_STUDENTS = 5000;
  /* Own properties only, by the check as it was at document_start: a value
     a page script put on Object.prototype is never read as Toddle's. */
  /* oxlint-disable-next-line typescript/unbound-method */
  var hasOwn = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
  function own(o, k) {
    return o && typeof o === "object" && hasOwn(o, k) ? o[k] : undefined;
  }
  var TRIGGER = '[aria-label^="Show profile details for"]';
  /* The Students tab: a row's avatar and name, side by side. */
  var DASH =
    '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
  /* The private channel's event (src/content/channels.ts). The extension's
     world says what is on ({ t: "switches", extend, answers, now }) and
     asks ({ t: "rows?", id }, { t: "data?", id, have }, { t: "student?",
     id, student }); this half answers
     ({ t: "rows", … }, { t: "data", … }) and says when something changed
     ({ t: "changed" }). src/toddle/attendance/page-channel.ts is the
     other end. */
  var PORT_EVENT = "tee-attendance-port";

  /* ================= capture helpers (tested in test/attendance-page.test.mjs) ================= */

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

  function str(v, max) {
    return typeof v === "string" ? v.slice(0, max) : "";
  }
  function idOf(v) {
    return (typeof v === "string" || typeof v === "number") &&
      /^[\w-]{1,60}$/.test(String(v))
      ? String(v)
      : "";
  }
  /** A date's day, as Toddle writes it ("2026-10-01…" → "2026-10-01"). */
  function dayOf(s) {
    var m = typeof s === "string" && s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : "";
  }
  /** true or false where Toddle has a boolean, else null. */
  function flag(o, k) {
    var v = own(o, k);
    return typeof v === "boolean" ? v : null;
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

  /** The days a request names: every date-like string under a key with
      "date" in it, as days. What they mean is the extension's world's. */
  function datesIn(variables) {
    var out = bag();
    (function walk(v, key, depth) {
      if (depth > 6 || v == null || out.size() >= 20) return;
      if (typeof v === "string") {
        var d = /date/i.test(key || "") && dayOf(v);
        if (d) out.add(d);
        return;
      }
      if (typeof v !== "object") return;
      Object.keys(v).forEach(function (k) {
        walk(own(v, k), Array.isArray(v) ? key : k, depth + 1);
      });
    })(variables, "", 0);
    return out.list();
  }

  /**
   * The Students tab's answer, copied: per student, their year group and
   * grade, the day's attendance (each block's date, class and mark) and
   * the timetable's blocks, as plain strings and booleans; and every date
   * the attendance names. Takes out the fields we added (`added`:
   * { grade, label }): the only change made to Toddle's answer.
   */
  function readStudents(result, added) {
    var records = bag(),
      dates = bag();
    var edges = own(own(own(own(result, "data"), "node"), "students"), "edges");
    if (!Array.isArray(edges)) return { records: [], dates: [] };
    edges.slice(0, MAX_STUDENTS).forEach(function (e) {
      var s = own(e, "node");
      var id = idOf(own(s, "id"));
      if (!id) return;
      var yg = own(s, "yearGroup");
      var grade = own(yg, "grade");
      var record = {
        id: id,
        gradeId: idOf(own(grade, "id")),
        gradeName: str(own(grade, "name"), 100),
        yearGroupId: idOf(own(yg, "id")),
        yearGroup: str(own(yg, "name"), 100),
        /* the days its answer asked for: set when the answer is kept (every
           key declared here, so no setter a page script put on
           Object.prototype is handed one) */
        asked: [],
        attendance: [],
        enrolled: [],
      };
      if (added && added.grade && grade && typeof grade === "object")
        delete grade.name;
      var att = own(own(s, "attendanceV2"), "edges");
      var a = bag();
      (Array.isArray(att) ? att.slice(0, 200) : []).forEach(function (edge) {
        var n = own(edge, "node");
        var period = own(n, "period");
        var periodId = idOf(own(period, "id"));
        if (!periodId) return;
        var date = dayOf(own(n, "date"));
        if (date) dates.add(date);
        var course = own(n, "course");
        var value = own(n, "value");
        var cat = own(value, "attendanceCategory");
        a.add({
          periodId: periodId,
          periodLabel: str(own(period, "label"), 100),
          date: date,
          courseId: idOf(own(course, "id")),
          courseTitle: str(own(course, "title"), 300),
          homeroom: own(n, "isHomeroomAttendance") === true,
          mark: {
            label: str(own(value, "label"), 100),
            abbreviation: str(own(value, "abbreviation"), 40),
            color: str(own(cat, "color"), 60),
          },
        });
      });
      record.attendance = a.list();
      var enrolled = own(s, "enrolledPeriodsV2");
      var p = bag();
      (Array.isArray(enrolled) ? enrolled.slice(0, 100) : []).forEach(
        function (ep) {
          var period = own(ep, "period");
          var periodId = idOf(own(period, "id"));
          if (!periodId) return;
          var course = own(ep, "course");
          p.add({
            periodId: periodId,
            periodLabel: str(own(period, "label"), 100),
            selected: own(ep, "isSelected") === true,
            courseId: idOf(own(course, "id")),
            courseTitle: str(own(course, "title"), 300),
          });
          if (added && added.label && period && typeof period === "object")
            delete period.label;
        },
      );
      record.enrolled = p.list();
      records.add(record);
    });
    return { records: records.list(), dates: dates.list().slice(0, 50) };
  }

  /**
   * The year groups in any answer of Toddle's: every object, up to twelve
   * levels in, with a numeric `id` and a `yearGroup` object (only a student
   * has one). Read only: nothing in the answer changes. Returns
   * [{ id, grade, yearGroup }].
   */
  function yearGroupsIn(result) {
    var out = bag();
    walkObjects(result, function (v) {
      if (out.size() >= MAX_STUDENTS) return;
      var yg = own(v, "yearGroup");
      var id = own(v, "id");
      if (
        yg &&
        typeof yg === "object" &&
        (typeof id === "string" || typeof id === "number") &&
        /^\d{1,30}$/.test(String(id))
      ) {
        var grade = str(own(own(yg, "grade"), "name"), 100);
        var name = str(own(yg, "name"), 100);
        if (grade || name)
          out.add({ id: String(id), grade: grade, yearGroup: name });
      }
    });
    return out.list();
  }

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
      for (var k = 0; k < keys.length; k++) walk(own(x, keys[k]), depth + 1);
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

  /** getRoutineRotationDays's answer: the days the request asked about,
      and each dated object in the answer with the fields that may say it
      is off (a holiday, no rotation day), as Toddle gave them. Its exact
      shape is not known, so it is read this loosely; what the fields mean
      is the extension's world's (src/toddle/attendance/capture.ts). null
      when it has no dates. */
  function readRotation(result, variables) {
    var days = bag();
    walkObjects(own(result, "data"), function (o) {
      var d = dayOf(own(o, "date"));
      if (!d || days.size() >= 2000) return;
      days.add({
        date: d,
        isHoliday: flag(o, "isHoliday"),
        holiday: flag(o, "holiday"),
        isOff: flag(o, "isOff"),
        isWorkingDay: flag(o, "isWorkingDay"),
        isSchoolDay: flag(o, "isSchoolDay"),
        noRotationDay: hasOwn(o, "rotationDay") && o.rotationDay == null,
        noRotationDayId: hasOwn(o, "rotationDayId") && o.rotationDayId == null,
      });
    });
    if (!days.size()) return null;
    return { asked: datesIn(variables).slice(0, 10), days: days.list() };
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
    datesIn: datesIn,
    readStudents: readStudents,
    yearGroupsIn: yearGroupsIn,
    opsIn: opsIn,
    readExcusals: readExcusals,
    readBell: readBell,
    readRotation: readRotation,
    studentIdFromFiber: studentIdFromFiber,
  };
  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__(api);
    return;
  }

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

  /* ================= what was read ================= */

  /* No prototype: a setter a page script put on Object.prototype for a
     student's id is never handed that student. */
  var STUDENTS = Object.create(null); // id -> the latest copy of the student, with the days its answer asked for
  var YEAR_GROUPS = Object.create(null); // id -> { grade, yearGroup }, from any other answer
  var LAST = { asked: [], dates: [] }; // the latest Students answer's days
  var EXCUSALS = { all: [], active: [] };
  var BELL = [];
  var ROTATION = []; // the last answers read: [{ asked, days }]
  /* moves on whenever anything above changes, so the extension's world is
     sent it again only then */
  var VERSION = 0;

  /* What the extension's world says is on. Until it says: the request is
     extended (the dashboard's first request goes before it can say), and
     nothing about a student is handed over. ANSWERS: the dashboard's
     details run, so everything read may go (the rows, every student, the
     Excusals tab). NOW: the sidebar runs, so one student's own copy may go,
     asked for by id (its "Now" on the dashboard), and nothing else. */
  var EXTEND = null;
  var ANSWERS = false;
  var NOW = false;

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

  function keepYearGroups(found) {
    found.forEach(function (y) {
      YEAR_GROUPS[y.id] = { grade: y.grade, yearGroup: y.yearGroup };
    });
    if (found.length) VERSION++;
    return found.length > 0;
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
    } catch {
      return "";
    }
  }

  /* Is this the Attendance dashboard (any tab)? Its other answers are read
     there only. */
  function onDashboard() {
    return /\/attendance-dashboard(?:[/?#]|$)/i.test(
      String(window.location.pathname || ""),
    );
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
            var touched = keepYearGroups(yearGroupsIn(json));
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
      EXTEND === false ||
      !(GATE && GATE.isToddleGraphql(url)) ||
      !init ||
      typeof init.body !== "string"
    )
      return origFetch.apply(this, arguments);
    if (init.body.indexOf(OP) === -1) {
      if (!onDashboard()) return origFetch.apply(this, arguments);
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
        targets.push({ i: i, asked: datesIn(op.variables), added: w || {} });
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
            var out = readStudents(results[t.i], t.added);
            out.records.forEach(function (r) {
              r.asked = t.asked;
              STUDENTS[r.id] = r;
            });
            LAST = { asked: t.asked, dates: out.dates };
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

  /* Every avatar on the page, in the page's order: its label, and the
     student React holds above it ("" for none). The extension's world
     finds the dashboard's rows among them, and checks each label. */
  function avatars() {
    return Array.prototype.slice
      .call(document.querySelectorAll(TRIGGER), 0, 2000)
      .map(function (t) {
        return {
          name: String(t.getAttribute("aria-label") || "").slice(0, 300),
          student: rowStudentId(t) || "",
        };
      });
  }

  /* The page's clock, as plain numbers. */
  function clockNow() {
    var now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
      minutes: now.getHours() * 60 + now.getMinutes(),
    };
  }

  /* Everything read, as plain object literals (own properties only: a
     setter a page script put on Object.prototype is never handed any of
     it). */
  function captured() {
    return {
      students: Object.keys(STUDENTS).map(function (id) {
        return copyStudent(STUDENTS[id]);
      }),
      yearGroups: Object.keys(YEAR_GROUPS).map(function (id) {
        return {
          id: id,
          grade: YEAR_GROUPS[id].grade,
          yearGroup: YEAR_GROUPS[id].yearGroup,
        };
      }),
      last: { asked: LAST.asked.slice(), dates: LAST.dates.slice() },
      excusals: {
        all: EXCUSALS.all.map(copyExcusal),
        active: EXCUSALS.active.map(copyExcusal),
      },
      bell: BELL.map(function (b) {
        return {
          id: b.id,
          label: b.label,
          abbreviation: b.abbreviation,
          startTime: b.startTime,
          endTime: b.endTime,
        };
      }),
      rotation: ROTATION.map(function (r) {
        return {
          asked: r.asked.slice(),
          days: r.days.map(function (d) {
            return {
              date: d.date,
              isHoliday: d.isHoliday,
              holiday: d.holiday,
              isOff: d.isOff,
              isWorkingDay: d.isWorkingDay,
              isSchoolDay: d.isSchoolDay,
              noRotationDay: d.noRotationDay,
              noRotationDayId: d.noRotationDayId,
            };
          }),
        };
      }),
    };
  }

  /* One student's copy, as plain object literals. */
  function copyStudent(s) {
    return {
      id: s.id,
      asked: s.asked.slice(),
      gradeId: s.gradeId,
      gradeName: s.gradeName,
      yearGroupId: s.yearGroupId,
      yearGroup: s.yearGroup,
      attendance: s.attendance.map(function (a) {
        return {
          periodId: a.periodId,
          periodLabel: a.periodLabel,
          date: a.date,
          courseId: a.courseId,
          courseTitle: a.courseTitle,
          homeroom: a.homeroom,
          mark: {
            label: a.mark.label,
            abbreviation: a.mark.abbreviation,
            color: a.mark.color,
          },
        };
      }),
      enrolled: s.enrolled.map(function (p) {
        return {
          periodId: p.periodId,
          periodLabel: p.periodLabel,
          selected: p.selected,
          courseId: p.courseId,
          courseTitle: p.courseTitle,
        };
      }),
    };
  }

  /* One student's own copy, for the sidebar's "Now": that student, and
     the days the latest answer named; nothing of anyone else. */
  function capturedFor(studentId) {
    var s =
      typeof studentId === "string" && /^\d{1,30}$/.test(studentId)
        ? STUDENTS[studentId]
        : null;
    return {
      students: s ? [copyStudent(s)] : [],
      yearGroups: [],
      last: { asked: LAST.asked.slice(), dates: LAST.dates.slice() },
      excusals: { all: [], active: [] },
      bell: [],
      rotation: [],
    };
  }

  function copyExcusal(e) {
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

  /* ================= the extension's world ================= */

  var PORT = null;

  /* What the extension's world says and asks, on the private port; every
     answer goes back on it, posted with the postMessage taken at
     document_start. Nothing about a student unless it said so. */
  function hear(ev) {
    var d = null;
    try {
      d = dataOf(ev);
    } catch {}
    if (!d || typeof d !== "object") return;
    var id = typeof d.id === "string" ? d.id.slice(0, 40) : "";
    var reply;
    if (d.t === "switches") {
      EXTEND = d.extend === false ? false : d.extend === true ? true : null;
      ANSWERS = d.answers === true;
      NOW = d.now === true;
      changed();
      return;
    }
    if (d.t === "rows?") {
      /* every key declared here: assigning one a literal does not have
         would hand it to a setter a page script put on Object.prototype */
      reply = { t: "rows", id: id, clock: clockNow(), avatars: [] };
      try {
        if (ANSWERS) reply.avatars = avatars();
      } catch {}
    } else if (d.t === "data?") {
      reply = { t: "data", id: id, version: -1, same: false, data: null };
      try {
        if (ANSWERS) {
          reply.version = VERSION;
          /* the whole copy only when the asker does not have this version */
          if (d.have === VERSION) reply.same = true;
          else reply.data = captured();
        }
      } catch {}
    } else if (d.t === "student?") {
      /* one student's own copy: for the sidebar's "Now", while the sidebar
         or the dashboard's details run */
      reply = { t: "data", id: id, version: -1, same: false, data: null };
      try {
        if (ANSWERS || NOW) {
          reply.version = VERSION;
          reply.data = capturedFor(d.student);
        }
      } catch {}
    } else return;
    try {
      portPost(PORT, reply);
    } catch {}
  }

  /* src/content/channels.ts (build/content/start.js: the extension's
     isolated world, listed after this file in the manifest) dispatches this
     event once, synchronously, at document_start, before Toddle's own
     scripts run. The first port is the only one taken, and the listener
     goes after the first task either way, so a port offered later is never
     taken, and nothing is ever posted on the window for a script to
     overhear or answer. This keeps out a script that arrives later, not one
     that was in this window first (a same-origin opener can be:
     SECURITY.md, "The honest limit"), so the extension's world checks
     everything it hears again (src/toddle/attendance/page-channel.ts). */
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
     Only on the dashboard, and only while it may be told. */
  function changed() {
    if (!PORT || !(ANSWERS || NOW)) return;
    if (!onDashboard() && !document.querySelector(DASH)) return;
    try {
      portPost(PORT, { t: "changed" });
    } catch {}
  }

  /* The block changes with the clock, not with the page. */
  setInterval(changed, 60 * 1000);
})();
