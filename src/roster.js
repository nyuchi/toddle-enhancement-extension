/* Toddle Enhancement Extension — the student / class / teacher roster (MAIN world, document_start).
 *
 * One place that knows how to answer two questions, for every feature:
 *
 *   studentRoster(studentId)  → the student, their contacts, and their
 *                               classes, each with its primary and all
 *                               teachers
 *   classTeachers([classIds]) → for each class, its primary and all teachers
 *
 * "Primary teacher" is Toddle's own setting — Class settings > Staff members
 * > Primary teacher — which it stores as the staff member's userMap link to
 * the class's learning course (or, in a multi-subject class, to a subject).
 * "Teachers" is everyone on the class (collaborator). Never the order of a
 * list: the first teacher listed is often not the primary one.
 *
 * Use it from the extension's page-world scripts:
 *   window.TEE_ROSTER.studentRoster(id).then(...)
 *   window.TEE_ROSTER.classTeachers(["123", "456"]).then(...)
 * It answers no messages: there is no channel for anything outside the
 * extension to ask it for data.
 *
 * Every request goes to Toddle only, read-only, through hook.js's GBX_QUERY
 * proxy (which holds Toddle's auth and refuses mutations). Answers are kept
 * for a few minutes and shared: ask twice, fetch once.
 */
(function () {
  "use strict";
  if (window.TEE_ROSTER) return;
  function root() {
    return window;
  }

  /* ================= pure helpers (tested in test/roster.test.mjs) ================= */

  function personName(u) {
    if (!u) return "";
    return [u.preferredName || u.firstName, u.lastName]
      .filter(function (s) {
        return s && String(s).trim();
      })
      .join(" ")
      .trim();
  }

  /** A teacher: id, name, and their email when it is a real address. */
  function person(u) {
    return {
      id: String(u.id),
      name: personName(u),
      email: isEmail(u.email) ? u.email.trim() : "",
    };
  }

  /** Everyone on the class, from `collaborator`. */
  function teachersOf(collaborator) {
    var edges =
      collaborator && Array.isArray(collaborator.edges)
        ? collaborator.edges
        : [];
    var seen = {},
      out = [];
    edges.forEach(function (e) {
      var u = e && e.node;
      if (!u || u.id == null || seen[u.id]) return;
      seen[u.id] = true;
      out.push(person(u));
    });
    return out;
  }

  /** The primary teacher(s), from `userMap`: staff linked to the learning
      course or a subject, not removed from the class, each once. */
  function primaryOf(userMap) {
    var edges = userMap && Array.isArray(userMap.edges) ? userMap.edges : [];
    var seen = {},
      out = [];
    edges.forEach(function (e) {
      var node = e && e.node;
      if (!node || node.isRemovedFromClass || !Array.isArray(node.entities))
        return;
      node.entities.forEach(function (en) {
        var u = en && en.user;
        if (!u || u.id == null || seen[u.id]) return;
        seen[u.id] = true;
        out.push(person(u));
      });
    });
    return out;
  }

  /** "Ada Huang, Sam Price" — for display. */
  function names(people) {
    return (people || [])
      .map(function (p) {
        return p.name;
      })
      .filter(Boolean)
      .join(", ");
  }

  /** "11:30", "11:30:00", "1:30 pm", "2026-10-01T11:30:00" -> minutes after
      midnight (local), or null. Toddle's slot startTime format is not known
      for certain, so each of these is read. */
  function slotStart(v) {
    if (typeof v !== "string" || !v.trim()) return null;
    var s = v.trim().toLowerCase();
    if (/^\d{4}-\d{2}-\d{2}t/.test(s)) {
      var d = new Date(v);
      return isNaN(d.getTime()) ? null : d.getHours() * 60 + d.getMinutes();
    }
    var m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/);
    if (!m) return null;
    var h = Number(m[1]),
      min = Number(m[2]);
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      h = (h % 12) + (m[3] === "pm" ? 12 : 0);
    }
    return h < 24 && min < 60 ? h * 60 + min : null;
  }

  /** The class's timetable slots: { location, start } each. */
  function slotsOf(periods) {
    var edges = periods && Array.isArray(periods.edges) ? periods.edges : [];
    return edges
      .map(function (e) {
        var n = e && e.node;
        if (!n) return null;
        return {
          location: typeof n.location === "string" ? n.location.trim() : "",
          start: slotStart(n.startTime),
        };
      })
      .filter(Boolean);
  }

  /** A class, as every feature sees it. */
  function classEntry(c) {
    var course = c.learningCourse && c.learningCourse.title;
    return {
      id: String(c.id),
      title: c.title || "",
      course: course && course !== c.title ? course : "",
      primaryTeachers: primaryOf(c.userMap),
      teachers: teachersOf(c.collaborator),
      slots: slotsOf(c.periodsV3),
    };
  }

  /* Query text comes from queries.js — the only queries hook.js will run. */
  function studentQuery() {
    return root().TEEQueries.studentRoster();
  }

  function isEmail(s) {
    return (
      typeof s === "string" &&
      /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(s.trim())
    );
  }

  /** Only https images are ever used. */
  function photoUrl(s) {
    return typeof s === "string" && /^https:\/\//.test(s) ? s : "";
  }

  /** The roster, from a studentQuery result. */
  function parseStudent(result) {
    var s = (result && result.data && result.data.node) || {};
    return {
      student: {
        id: s.id != null ? String(s.id) : "",
        name: personName(s),
        email: isEmail(s.email) ? s.email.trim() : "",
        studentId:
          s.sourceId != null && s.sourceId !== "" ? String(s.sourceId) : "",
        photo: photoUrl(s.profileImage),
        enrolled: s.enrollmentDate ? String(s.enrollmentDate).slice(0, 10) : "",
        /* The year group's grade and name ("Grade 12", "Class of 2027"),
           or empty when the school has not set a year group. */
        grade:
          (s.yearGroup && s.yearGroup.grade && s.yearGroup.grade.name) || "",
        yearGroup: (s.yearGroup && s.yearGroup.name) || "",
        contacts: (Array.isArray(s.familyMembers) ? s.familyMembers : []).map(
          function (f) {
            return {
              id: f.id != null ? String(f.id) : "",
              name: personName(f),
              email: isEmail(f.email) ? f.email.trim() : "",
            };
          },
        ),
      },
      classes: (Array.isArray(s.courses) ? s.courses : []).map(classEntry),
    };
  }

  /** One request for many classes: c0: node(id: $c0, type: COURSE) ... The
      ids go in as variables, never spliced into the query text. */
  function classesQuery(ids) {
    var variables = {};
    ids.forEach(function (id, i) {
      variables["c" + i] = String(id);
    });
    return {
      query: root().TEEQueries.classTeachers(ids.length),
      variables: variables,
    };
  }

  /** { classId: classEntry } from a classesQuery result. A class Toddle did
      not return maps to an entry with no teachers, so it is not asked again. */
  function parseClasses(result, ids) {
    var data = (result && result.data) || {};
    var out = {};
    ids.forEach(function (id, i) {
      var node = data["c" + i];
      out[id] = node
        ? classEntry(node)
        : {
            id: String(id),
            title: "",
            course: "",
            primaryTeachers: [],
            teachers: [],
            slots: [],
          };
    });
    return out;
  }

  /** A color Toddle gives a mark, if it is a plain CSS color. */
  function safeColor(c) {
    return typeof c === "string" &&
      (/^#[0-9a-f]{3,8}$/i.test(c.trim()) ||
        /^rgba?\([\d\s.,%]+\)$/i.test(c.trim()))
      ? c.trim()
      : "";
  }

  /** An attendance mark: its words, its short form, its colour. */
  function markOf(value) {
    if (!value || typeof value !== "object") return null;
    var cat = value.attendanceCategory;
    var label = value.label || value.abbreviation || "";
    if (!label) return null;
    return {
      label: String(label),
      abbreviation: value.abbreviation ? String(value.abbreviation) : "",
      color: safeColor(value.color) || safeColor(cat && cat.color),
    };
  }

  /** The student's day from a teeStudentNow result: the blocks (with
      times, and the class in each) and the mark per block. A homeroom mark
      gives way to the block's own. */
  function parseNow(result, day) {
    var s = (result && result.data && result.data.node) || {};
    var periods = [],
      seen = {},
      marks = {};
    function addPeriod(p, course) {
      if (!p || p.id == null) return;
      var id = String(p.id);
      if (seen[id]) {
        if (!seen[id].course && course) seen[id].course = course;
        return;
      }
      seen[id] = {
        id: id,
        label: p.label ? String(p.label) : "",
        start: slotStart(p.startTime),
        end: slotStart(p.endTime),
        course: course,
      };
      periods.push(seen[id]);
    }
    function courseOf(c) {
      return c && c.id != null
        ? { id: String(c.id), title: c.title ? String(c.title) : "" }
        : null;
    }
    (Array.isArray(s.enrolledPeriodsV2) ? s.enrolledPeriodsV2 : []).forEach(
      function (e) {
        if (e && e.isSelected !== false)
          addPeriod(e.period, courseOf(e.course));
      },
    );
    var edges =
      s.attendanceV2 && Array.isArray(s.attendanceV2.edges)
        ? s.attendanceV2.edges
        : [];
    edges.forEach(function (e) {
      var n = e && e.node;
      if (!n || !n.period || n.period.id == null) return;
      if (day && n.date && String(n.date).slice(0, 10) !== day) return;
      addPeriod(n.period, courseOf(n.course));
      var m = markOf(n.value);
      var pid = String(n.period.id);
      if (m && (!marks[pid] || !n.isHomeroomAttendance)) marks[pid] = m;
    });
    return { periods: periods, marks: marks };
  }

  var pure = {
    personName: personName,
    teachersOf: teachersOf,
    primaryOf: primaryOf,
    names: names,
    classEntry: classEntry,
    studentQuery: studentQuery,
    parseStudent: parseStudent,
    classesQuery: classesQuery,
    parseClasses: parseClasses,
    isEmail: isEmail,
    photoUrl: photoUrl,
    slotStart: slotStart,
    slotsOf: slotsOf,
    markOf: markOf,
    safeColor: safeColor,
    parseNow: parseNow,
  };
  if (window.__TEE_TEST_HOOK__) {
    window.__TEE_TEST_HOOK__(pure);
    return;
  }

  /* ================= talking to Toddle, through hook.js ================= */

  var seq = 0;
  var TTL_MS = 5 * 60 * 1000;
  var NOT_READY_RETRIES = 10;

  /** Run a read-only query through hook.js. Waits for the hook to have
      Toddle's auth (it has none until Toddle makes its first request). */
  function query(q, variables, opName, attempt) {
    attempt = attempt || 0;
    return new Promise(function (resolve, reject) {
      var id = "tee-roster-" + ++seq;
      function onResult(ev) {
        var d = ev.data;
        if (
          ev.source !== window ||
          !d ||
          d.source !== "GBX_PAGE" ||
          d.type !== "GBX_QUERY_RESULT" ||
          !d.payload ||
          d.payload.id !== id
        )
          return;
        window.removeEventListener("message", onResult);
        var p = d.payload;
        if (p.error === "not-ready" && attempt < NOT_READY_RETRIES) {
          setTimeout(function () {
            query(q, variables, opName, attempt + 1).then(resolve, reject);
          }, 1000);
          return;
        }
        if (p.error) return reject(new Error(p.error));
        if (!p.result) return reject(new Error("no result"));
        if (p.result.errors && !p.result.data)
          return reject(
            new Error(p.result.errors[0] && p.result.errors[0].message),
          );
        resolve(p.result);
      }
      window.addEventListener("message", onResult);
      window.postMessage(
        {
          source: "GBX_CONTENT",
          type: "GBX_QUERY",
          id: id,
          opName: opName,
          query: q,
          variables: variables,
        },
        window.location.origin,
      );
    });
  }

  /* cache: key -> { at, promise }. A failed request is forgotten at once so
     the next ask tries again. */
  var cache = {};
  function cached(key, make) {
    var hit = cache[key];
    if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
    var promise = make();
    cache[key] = { at: Date.now(), promise: promise };
    promise.catch(function () {
      if (cache[key] && cache[key].promise === promise) delete cache[key];
    });
    return promise;
  }

  var CLASS_CACHE = {}; // classId -> { at, entry }

  function rememberClass(entry) {
    if (entry && entry.id)
      CLASS_CACHE[entry.id] = { at: Date.now(), entry: entry };
  }

  /**
   * The student (with their year group's grade), their contacts, and their
   * active classes with teachers.
   */
  function studentRoster(studentId) {
    var key = "student:" + studentId;
    return cached(key, function () {
      return query(
        studentQuery(),
        { id: String(studentId) },
        "teeStudentRoster",
      ).then(function (result) {
        var roster = parseStudent(result);
        roster.classes.forEach(rememberClass);
        return roster;
      });
    });
  }

  var BATCH = 40;

  /** { classId: { id, title, course, primaryTeachers, teachers } } for each
      id asked for. Classes already known are not fetched again. */
  function classTeachers(classIds) {
    var ids = (classIds || []).map(String).filter(function (id, i, all) {
      return id && all.indexOf(id) === i;
    });
    var out = {},
      missing = [];
    ids.forEach(function (id) {
      var hit = CLASS_CACHE[id];
      if (hit && Date.now() - hit.at < TTL_MS) out[id] = hit.entry;
      else missing.push(id);
    });
    var batches = [];
    for (var i = 0; i < missing.length; i += BATCH)
      batches.push(missing.slice(i, i + BATCH));
    return Promise.all(
      batches.map(function (batch) {
        return cached("classes:" + batch.join(","), function () {
          var q = classesQuery(batch);
          return query(q.query, q.variables, "teeClassTeachers").then(
            function (result) {
              var parsed = parseClasses(result, batch);
              Object.keys(parsed).forEach(function (id) {
                rememberClass(parsed[id]);
              });
              return parsed;
            },
          );
        });
      }),
    ).then(function (parts) {
      parts.forEach(function (part) {
        Object.keys(part).forEach(function (id) {
          out[id] = part[id];
        });
      });
      return out;
    });
  }

  /**
   * The student's day: { periods, marks } for `day` ("YYYY-MM-DD"), in the
   * academic year and programme Toddle is showing. Asked again after two
   * minutes at most, so a fresh mark shows.
   */
  function studentNow(studentId, day, academicYearId, programmeId) {
    var key =
      "now:" +
      [studentId, day, academicYearId, programmeId].join(":") +
      ":" +
      Math.floor(Date.now() / 120000);
    return cached(key, function () {
      return query(
        root().TEEQueries.studentNow(),
        {
          id: String(studentId),
          att: {
            startDate: day,
            endDate: day,
            academicYearIds: String(academicYearId),
            curriculumProgramIds: String(programmeId),
            isPeriodByAttendance: true,
            onlyHomeroomAttendance: false,
          },
          per: {
            startDate: day,
            endDate: day,
            academicYearId: String(academicYearId),
            curriculumProgramIds: String(programmeId),
            isAllDayPeriods: false,
            excludeAttendanceDisabledCourses: true,
          },
        },
        "teeStudentNow",
      ).then(function (result) {
        return parseNow(result, day);
      });
    });
  }

  var api = Object.assign({}, pure, {
    query: query,
    studentNow: studentNow,
    studentRoster: studentRoster,
    classTeachers: classTeachers,
    /** Let a feature that already has class data (the home page's course
        list) share it, so others need not ask Toddle again. */
    rememberClass: rememberClass,
  });
  Object.defineProperty(window, "TEE_ROSTER", { value: Object.freeze(api) });
})();
