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
 * Use it from the page world:
 *   window.TEE_ROSTER.studentRoster(id, { academicYearId }).then(...)
 *   window.TEE_ROSTER.classTeachers(["123", "456"]).then(...)
 * or from an isolated-world content script, by message:
 *   window.postMessage({ source: "TEE_ROSTER", type: "studentRoster",
 *     id: <yours>, args: [studentId, { academicYearId }] }, location.origin)
 *   → { source: "TEE_ROSTER_RESULT", id, result } or { ..., error }
 *
 * Every request goes to Toddle only, read-only, through hook.js's GBX_QUERY
 * proxy (which holds Toddle's auth and refuses mutations). Answers are kept
 * for a few minutes and shared: ask twice, fetch once.
 */
(function () {
  "use strict";
  if (window.TEE_ROSTER) return;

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

  function person(u) {
    return { id: String(u.id), name: personName(u) };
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

  var CLASS_FIELDS =
    "id title learningCourse { id title } " +
    "collaborator { edges { node { id firstName lastName } } } " +
    "userMap(filters: {userTypes: [staff]}) { edges { node { isRemovedFromClass entities { entityType user { id firstName lastName } } } } }";

  /** A class, as every feature sees it. */
  function classEntry(c) {
    var course = c.learningCourse && c.learningCourse.title;
    return {
      id: String(c.id),
      title: c.title || "",
      course: course && course !== c.title ? course : "",
      primaryTeachers: primaryOf(c.userMap),
      teachers: teachersOf(c.collaborator),
    };
  }

  function studentQuery(withYear) {
    return (
      "query teeStudentRoster($id: ID!" +
      (withYear ? ", $ay: ID!" : "") +
      ") { node(id: $id, type: STUDENT) { ... on Student { id firstName lastName preferredName " +
      "email sourceId profileImage enrollmentDate " +
      (withYear
        ? "allGrades(filters: {academicYearId: $ay}) { id name } "
        : "") +
      "familyMembers { id firstName lastName preferredName email } " +
      "courses(orderBy: TITLE, orderByDirection: ASC, filters: {archivalState: ACTIVE}) { " +
      CLASS_FIELDS +
      " } } } }"
    );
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
        grades: (Array.isArray(s.allGrades) ? s.allGrades : [])
          .map(function (g) {
            return g && g.name;
          })
          .filter(Boolean),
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
    var params = [],
      fields = [],
      variables = {};
    ids.forEach(function (id, i) {
      params.push("$c" + i + ": ID!");
      fields.push(
        "c" +
          i +
          ": node(id: $c" +
          i +
          ", type: COURSE) { ... on Course { " +
          CLASS_FIELDS +
          " } }",
      );
      variables["c" + i] = String(id);
    });
    return {
      query:
        "query teeClassTeachers(" +
        params.join(", ") +
        ") { " +
        fields.join(" ") +
        " }",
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
          };
    });
    return out;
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
   * The student, their contacts, and their active classes with teachers.
   * opts.academicYearId adds the student's grade for that year.
   */
  function studentRoster(studentId, opts) {
    var ay = (opts && opts.academicYearId) || null;
    var key = "student:" + studentId + ":" + (ay || "");
    return cached(key, function () {
      return query(
        studentQuery(!!ay),
        ay
          ? { id: String(studentId), ay: String(ay) }
          : { id: String(studentId) },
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

  var api = Object.assign({}, pure, {
    query: query,
    studentRoster: studentRoster,
    classTeachers: classTeachers,
    /** Let a feature that already has class data (the home page's course
        list) share it, so others need not fetch it. */
    rememberClass: rememberClass,
  });
  Object.defineProperty(window, "TEE_ROSTER", { value: Object.freeze(api) });

  /* The same two questions, by message, for isolated-world scripts. */
  var BY_MESSAGE = {
    studentRoster: studentRoster,
    classTeachers: classTeachers,
  };
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (ev.source !== window || !d || d.source !== "TEE_ROSTER") return;
    var fn = BY_MESSAGE[d.type];
    if (!fn) return;
    fn.apply(null, Array.isArray(d.args) ? d.args : [])
      .then(function (result) {
        window.postMessage(
          { source: "TEE_ROSTER_RESULT", id: d.id, result: result },
          window.location.origin,
        );
      })
      .catch(function (err) {
        window.postMessage(
          {
            source: "TEE_ROSTER_RESULT",
            id: d.id,
            error: String((err && err.message) || err),
          },
          window.location.origin,
        );
      });
  });
})();
