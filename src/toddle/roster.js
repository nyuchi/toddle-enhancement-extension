/* Toddle Enhancement Extension — the student / class / teacher roster (ISOLATED world, document_idle).
 *
 * One place that knows how to answer two questions, for every feature:
 *
 *   studentRoster(studentId)  → the student, their contacts, and their
 *                               classes, each with its primary and all
 *                               teachers
 *   classTeachers([classIds]) → for each class, its primary and all teachers
 *   classDetails([classIds])  → for each class, its subjects and grades (a
 *                               query of its own, whose field names are
 *                               not confirmed: it may fail on its own)
 *
 * "Primary teacher" is Toddle's own setting — Class settings > Staff members
 * > Primary teacher — which it stores as the staff member's userMap link to
 * the class's learning course (or, in a multi-subject class, to a subject).
 * "Teachers" is everyone on the class (collaborator). Never the order of a
 * list: the first teacher listed is often not the primary one.
 *
 * In the extension's isolated world only, built into build/content/toddle.js
 * (imported first by src/content/toddle.tsx; it was src/roster.js, and ran
 * in Toddle's page world too until the home page's half stopped needing
 * it): the student sidebar, the home page's teacher names, the Attendance
 * dashboard. One cache for all of them. Use it:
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
  /* Its own property only: in the extension's isolated world it loads at
     document_idle, when an element id="TEE_ROSTER" on Toddle's page would
     make window.TEE_ROSTER truthy (DOM clobbering) and stop it loading. */
  if (Object.getOwnPropertyDescriptor(window, "TEE_ROSTER")) return;
  /* queries.js's list, as it was when this file loaded (before any page
     script): never looked up on window again. */
  var QUERIES = Object.getOwnPropertyDescriptor(
    window,
    "__TEE_QUERIES_UNTRUSTED__",
  )
    ? null
    : window.TEEQueries || null;
  function queries() {
    if (!QUERIES) throw new Error("no queries");
    return QUERIES;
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
    /* the Display Title is displayRole; designation is only the generic
       type ("Teacher"), used when there is no display title */
    var role =
      (u.designation &&
        typeof u.designation.title === "string" &&
        u.designation.title.trim()) ||
      "";
    var title =
      (typeof u.displayRole === "string" && u.displayRole.trim()) || role;
    return {
      id: String(u.id),
      name: personName(u),
      email: isEmail(u.email) ? u.email.trim() : "",
      /* the staff member's Display Title */
      title: title,
      /* their designation, the generic type ("Teacher"): the sidebar's
         staff view shows it as their role */
      role: role,
      /* their photo: an https address only, and only where a query already
         asks for it (a day's timetabled teachers, the homeroom advisor) */
      photo: photoUrl(u.profileImage),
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

  /** A class's course title. Toddle answers a class's learningCourse as a
      list (a live gradebook, 9 December 2026: [{ id, title }]); an object
      is read too. The first with a title, or "". */
  function courseTitle(lc) {
    var list = Array.isArray(lc) ? lc : lc ? [lc] : [];
    for (var i = 0; i < list.length; i++)
      if (list[i] && typeof list[i].title === "string" && list[i].title)
        return list[i].title;
    return "";
  }

  /** A class, as every feature sees it. */
  function classEntry(c) {
    var course = courseTitle(c.learningCourse);
    return {
      id: String(c.id),
      title: c.title || "",
      course: course && course !== c.title ? course : "",
      /* the parent course, even when it is named like the class: the
         class view always says what it is */
      parentCourse: typeof course === "string" ? course.trim() : "",
      primaryTeachers: primaryOf(c.userMap),
      teachers: teachersOf(c.collaborator),
    };
  }

  /* Query text comes from queries.js — the only queries hook.js will run. */
  function studentQuery() {
    return queries().studentRoster();
  }

  /** A plain address: no characters that could add to a mailto: link
      (?, &, %, =, commas, semicolons...) and a plain domain. */
  function isEmail(s) {
    return (
      typeof s === "string" &&
      /^[^@\s<>"?&%=,;:/\\]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s.trim())
    );
  }

  /** Only https images are ever used. */
  /* https only, a host, no user or password, not too long: anything else
     is no photo (the extension's world checks it again, photoSrc) */
  function photoUrl(s) {
    if (typeof s !== "string" || s.length > 2000) return "";
    if (s.slice(0, 8) !== "https://") return "";
    try {
      var u = new URL(s);
      if (u.protocol !== "https:" || !u.hostname) return "";
      if (u.username || u.password) return "";
      return u.href;
    } catch {
      return "";
    }
  }

  /* Student.otherDetails, slot by slot (Toddle's additional fields). */
  var SLOT_FIELDS = [
    "firstNameLocale",
    "lastNameLocale",
    "birthPlaceLocale",
    "dobLocale",
    "religionLocale",
    "primaryNationalityLocale",
    "seventhAdditionalField",
    "eighthAdditionalField",
  ];

  function text(v) {
    return typeof v === "string" ? v.trim() : "";
  }

  /** The contacts: the profile's personal contacts (relationship, phones,
      email), each matched to its family account (by email, else by name)
      for messaging; family accounts no contact matches are kept apart.
      With no personal contacts, the family accounts are the contacts. */
  function contactsOf(personal, family) {
    var accounts = (Array.isArray(family) ? family : []).map(function (f) {
      var phone = text(f.phoneNumber);
      return {
        id: f.id != null ? String(f.id) : "",
        accountId: f.id != null ? String(f.id) : "",
        name: personName(f),
        relationship: "",
        email: isEmail(f.email) ? f.email.trim() : "",
        phones: phone ? [phone] : [],
      };
    });
    var list = Array.isArray(personal) ? personal : [];
    if (!list.length) return { contacts: accounts, familyAccounts: [] };
    var used = {};
    var contacts = list.map(function (c) {
      var email = isEmail(c.email) ? c.email.trim() : "";
      var name = [c.firstName, c.middleName, c.lastName]
        .map(text)
        .filter(Boolean)
        .join(" ");
      var match = accounts.filter(function (a, i) {
        if (used[i]) return false;
        if (email && a.email)
          return a.email.toLowerCase() === email.toLowerCase();
        return !!name && a.name.toLowerCase() === name.toLowerCase();
      })[0];
      if (match) used[accounts.indexOf(match)] = true;
      return {
        id: c.id != null ? String(c.id) : "",
        accountId: match ? match.accountId : "",
        name: name,
        relationship: text(c.relationship),
        email: email || (match ? match.email : ""),
        phones: [c.phoneNumber, c.secondPhoneNumber, c.thirdPhoneNumber]
          .map(text)
          .filter(Boolean),
      };
    });
    return {
      contacts: contacts,
      familyAccounts: accounts.filter(function (a, i) {
        return !used[i];
      }),
    };
  }

  /** The roster, from a studentQuery result. */
  function parseStudent(result) {
    var s = (result && result.data && result.data.node) || {};
    var contacts = contactsOf(s.personalContacts, s.familyMembers);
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
        contacts: contacts.contacts,
        familyAccounts: contacts.familyAccounts,
        /* the date of birth, as Toddle has it (for the age only) */
        dob:
          s.otherDetails && typeof s.otherDetails.dob === "string"
            ? s.otherDetails.dob.trim()
            : "",
        /* the additional profile fields, slots 1-8, as strings */
        additional: SLOT_FIELDS.map(function (f) {
          var o = s.otherDetails;
          var v = o && typeof o === "object" ? o[f] : null;
          return typeof v === "string" || typeof v === "number"
            ? String(v).trim()
            : "";
        }),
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
      query: queries().classTeachers(ids.length),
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
            parentCourse: "",
            primaryTeachers: [],
            teachers: [],
          };
    });
    return out;
  }

  /** One request for many classes' subjects and grades (getCourseDetailsByIds),
      the ids as variables, as classesQuery. */
  function detailsQuery(ids) {
    var variables = {};
    ids.forEach(function (id, i) {
      variables["c" + i] = String(id);
    });
    return {
      query: queries().classDetails(ids.length),
      variables: variables,
    };
  }

  /** The names in a list of { id, name }: each once, as text. */
  function namesOf(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var n = x ? text(x.name) : "";
      if (n && out.indexOf(n) < 0) out.push(n);
    });
    return out;
  }

  /** { classId: { subjects, grades } } from a detailsQuery result: their
      names only. A class Toddle did not return has none. */
  function parseDetails(result, ids) {
    var data = (result && result.data) || {};
    var out = {};
    ids.forEach(function (id, i) {
      var node = data["c" + i] || {};
      out[id] = {
        subjects: namesOf(node.subjects),
        grades: namesOf(node.grades),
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

  /** The chip's colour as Toddle draws it: the attendance category's colour
      (a CSS variable of Toddle's, e.g. var(--teal-600), or a hex colour);
      anything else, Toddle's neutral. */
  function toddleColor(c) {
    var s = typeof c === "string" ? c.trim() : "";
    return /^var\(--[a-z]+-\d{3}\)$/.test(s) || /^#[0-9a-f]{3,8}$/i.test(s)
      ? s
      : "var(--neutral-600)";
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
      color: toddleColor(cat && cat.color),
    };
  }

  /** The homeroom advisors, from a getStudentHomeroomAdvisors result. */
  function parseHomeroom(result) {
    var s = (result && result.data && result.data.node) || {};
    var edges =
      s.staffRelation && Array.isArray(s.staffRelation.edges)
        ? s.staffRelation.edges
        : [];
    var seen = {};
    return edges
      .map(function (e) {
        return e && e.node;
      })
      .filter(function (u) {
        if (!u || u.id == null || seen[u.id]) return false;
        seen[u.id] = true;
        return true;
      })
      .map(person);
  }

  /** A teacher's classes, from a getStaffCourses result: id, title and
      course, each class once, in the order Toddle gives (by title). */
  function parseStaffClasses(result) {
    var s = (result && result.data && result.data.node) || {};
    var seen = {};
    return (Array.isArray(s.courses) ? s.courses : [])
      .filter(function (c) {
        if (!c || c.id == null || seen[c.id]) return false;
        seen[c.id] = true;
        return true;
      })
      .map(function (c) {
        return {
          id: String(c.id),
          title: c.title ? String(c.title) : "",
          course: courseTitle(c.learningCourse),
        };
      });
  }

  /** A staff member, from a getStaffBasicDetails result: as person() reads a
      teacher anywhere, with the names of the subjects they teach; null
      when Toddle gave no one. */
  function parseStaffProfile(result) {
    var s = result && result.data && result.data.node;
    if (!s || s.id == null) return null;
    var p = person(s);
    var seen = {};
    p.subjects = (Array.isArray(s.subjects) ? s.subjects : [])
      .map(function (x) {
        return x && typeof x.name === "string" ? x.name.trim() : "";
      })
      .filter(function (n) {
        if (!n || seen[n]) return false;
        seen[n] = true;
        return true;
      })
      .slice(0, 20);
    return p;
  }

  /** A class's students, from a getCourseStudents result: id, name and
      school email, each once, by last name then first. Nothing else is
      kept, whatever the answer carries. */
  function parseClassStudents(result) {
    var s = (result && result.data && result.data.node) || {};
    var list = Array.isArray(s.students)
      ? s.students
      : s.students && Array.isArray(s.students.edges)
        ? s.students.edges.map(function (e) {
            return e && e.node;
          })
        : [];
    var seen = {};
    function key(u) {
      return (
        String(u.lastName || "").toLowerCase() +
        "\u0000" +
        String(u.preferredName || u.firstName || "").toLowerCase()
      );
    }
    return list
      .filter(function (u) {
        if (!u || u.id == null || seen[u.id]) return false;
        seen[u.id] = true;
        return true;
      })
      .sort(function (a, b) {
        var x = key(a),
          y = key(b);
        return x < y ? -1 : x > y ? 1 : 0;
      })
      .map(function (u) {
        return {
          id: String(u.id),
          name: personName(u),
          email: isEmail(u.email) ? u.email.trim() : "",
        };
      });
  }

  /** The student's day from a studentDay result: today's timetable slots
      in time order (block, times, class, room, timetabled teachers) and
      the mark per block. A homeroom mark gives way to the block's own.
      v3: Toddle's newer timetable, its teachers as { staff, type }. */
  function parseDay(result, day, v3) {
    var s = (result && result.data && result.data.node) || {};
    var raw = v3 ? s.enrolledPeriodsV3 : s.enrolledPeriodsV2;
    var slots = [],
      marks = {},
      byCourse = {};
    function staffOf(list) {
      return (Array.isArray(list) ? list : [])
        .map(function (t) {
          return t && t.staff !== undefined ? t.staff : t;
        })
        .filter(function (u) {
          return u && u.id != null;
        })
        .map(person);
    }
    (Array.isArray(raw) ? raw : []).forEach(function (e) {
      if (!e || e.isSelected === false) return;
      if (day && e.date && String(e.date).slice(0, 10) !== day) return;
      var p = e.period || {};
      var teachers = staffOf(e.teachers);
      if (!teachers.length && !v3) teachers = staffOf(e.teachersV2);
      var loc = e.locationV2 && e.locationV2.label;
      slots.push({
        id: String(e.timetableSlotId != null ? e.timetableSlotId : p.id),
        periodId: p.id != null ? String(p.id) : "",
        label: p.label ? String(p.label) : "",
        start:
          slotStart(e.startTime) != null
            ? slotStart(e.startTime)
            : slotStart(p.startTime),
        end:
          slotStart(e.endTime) != null
            ? slotStart(e.endTime)
            : slotStart(p.endTime),
        course:
          e.course && e.course.id != null
            ? {
                id: String(e.course.id),
                title: e.course.title ? String(e.course.title) : "",
              }
            : null,
        room: text(loc) || text(e.location),
        teachers: teachers,
      });
    });
    slots.sort(function (a, b) {
      return (
        (a.start == null ? 1e9 : a.start) - (b.start == null ? 1e9 : b.start)
      );
    });
    var edges =
      s.attendanceV2 && Array.isArray(s.attendanceV2.edges)
        ? s.attendanceV2.edges
        : [];
    edges.forEach(function (e) {
      var n = e && e.node;
      if (!n || !n.period || n.period.id == null) return;
      if (day && n.date && String(n.date).slice(0, 10) !== day) return;
      var m = markOf(n.value);
      var pid = String(n.period.id);
      if (m && (!marks[pid] || !n.isHomeroomAttendance)) marks[pid] = m;
      if (m && n.course && n.course.id != null && !n.isHomeroomAttendance)
        byCourse[String(n.course.id)] = m;
    });
    /* the day's own mark: none when the school keeps no daily attendance
       (or has not marked it yet) */
    var dEdges = s.daily && Array.isArray(s.daily.edges) ? s.daily.edges : [];
    var daily = null;
    dEdges.forEach(function (e) {
      var n = e && e.node;
      if (!n || daily) return;
      if (day && n.date && String(n.date).slice(0, 10) !== day) return;
      daily = markOf(n.value);
    });
    return { slots: slots, marks: marks, byCourse: byCourse, daily: daily };
  }

  /** A student's week from a studentWeek result: each date's slots, as
      parseDay gives one day's (in time order), keyed "YYYY-MM-DD". A date
      with nothing timetabled is not there. */
  function parseWeek(result, v3) {
    var s = (result && result.data && result.data.node) || {};
    var raw = v3 ? s.enrolledPeriodsV3 : s.enrolledPeriodsV2;
    var days = {};
    (Array.isArray(raw) ? raw : []).forEach(function (e) {
      var d = e && e.date ? String(e.date).slice(0, 10) : "";
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) days[d] = true;
    });
    var out = {};
    Object.keys(days)
      .sort()
      .forEach(function (d) {
        var slots = parseDay(result, d, v3).slots;
        if (slots.length) out[d] = slots;
      });
    return out;
  }

  /** A student's flags from a getStudentAlerts result, newest first: what
      Toddle returned to this teacher's own session, nothing more. */
  function parseAlerts(result) {
    var s = (result && result.data && result.data.node) || {};
    var edges = s.alerts && Array.isArray(s.alerts.edges) ? s.alerts.edges : [];
    return edges
      .map(function (e) {
        var n = e && e.node;
        if (!n || n.id == null) return null;
        return {
          id: String(n.id),
          title: text(n.title),
          description: text(n.description),
          type: (n.alertType && text(n.alertType.name)) || "",
          createdAt: text(n.createdAt),
        };
      })
      .filter(Boolean)
      .sort(function (a, b) {
        return a.createdAt < b.createdAt
          ? 1
          : a.createdAt > b.createdAt
            ? -1
            : 0;
      });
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
    detailsQuery: detailsQuery,
    parseDetails: parseDetails,
    isEmail: isEmail,
    photoUrl: photoUrl,
    slotStart: slotStart,
    markOf: markOf,
    safeColor: safeColor,
    contactsOf: contactsOf,
    parseHomeroom: parseHomeroom,
    parseAlerts: parseAlerts,
    parseDay: parseDay,
    parseWeek: parseWeek,
    parseStaffClasses: parseStaffClasses,
    parseStaffProfile: parseStaffProfile,
    parseClassStudents: parseClassStudents,
  };
  if (typeof window.__TEE_TEST_HOOK__ === "function") {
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
      /* The answer comes back on a channel of our own (hook.js replies on
         the port sent with the question): no other script can read it. One
         already listening could answer first (SECURITY.md, "The honest
         limit"). */
      var channel = new MessageChannel();
      channel.port1.onmessage = function (ev) {
        channel.port1.close();
        var p = ev.data;
        if (!p || p.id !== id) return reject(new Error("bad answer"));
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
      };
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
        [channel.port2],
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
        "getStudentDetails",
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
          return query(q.query, q.variables, "getCourseDetailsBatch").then(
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

  /** { classId: { subjects, grades } } for each id asked for. A request of
      its own (getCourseDetailsByIds), so that if Toddle refuses its field names
      only this fails: nothing that asks for a class or its teachers waits
      on it or fails with it. */
  function classDetails(classIds) {
    var ids = (classIds || []).map(String).filter(function (id, i, all) {
      return id && all.indexOf(id) === i;
    });
    var batches = [];
    for (var i = 0; i < ids.length; i += BATCH)
      batches.push(ids.slice(i, i + BATCH));
    return Promise.all(
      batches.map(function (batch) {
        return cached("details:" + batch.join(","), function () {
          var q = detailsQuery(batch);
          return query(q.query, q.variables, "getCourseDetailsByIds").then(
            function (result) {
              return parseDetails(result, batch);
            },
          );
        });
      }),
    ).then(function (parts) {
      var out = {};
      parts.forEach(function (part) {
        Object.keys(part).forEach(function (id) {
          out[id] = part[id];
        });
      });
      return out;
    });
  }

  /**
   * The student's day: { slots, marks } for `day` ("YYYY-MM-DD"), in the
   * academic year and programme Toddle is showing; v3 for schools on
   * Toddle's newer timetable. Asked again after two minutes at most, so a
   * fresh mark shows.
   */
  function studentDay(studentId, day, academicYearId, programmeId, v3) {
    var key =
      "day:" +
      [studentId, day, academicYearId, programmeId, v3 ? 3 : 2].join(":") +
      ":" +
      Math.floor(Date.now() / 120000);
    return cached(key, function () {
      return query(
        queries().studentDay(!!v3),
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
          daily: {
            startDate: day,
            endDate: day,
            academicYearIds: String(academicYearId),
            curriculumProgramIds: String(programmeId),
            isPeriodByAttendance: false,
            onlyHomeroomAttendance: true,
          },
          per: {
            startDate: day,
            endDate: day,
            academicYearId: String(academicYearId),
            isAllDayPeriods: false,
            onlySelectedSlots: true,
            filterByViewerClassAccess: false,
          },
        },
        v3
          ? "getStudentTabsAttendanceDetails"
          : "getTimetableWidgetEnrolledPeriods",
      ).then(function (result) {
        return parseDay(result, day, !!v3);
      });
    });
  }

  /** A student's timetable from one date to another (seven days at
      most, the query's gate says): no marks, kept as the day is. */
  function studentWeek(studentId, from, to, academicYearId, v3) {
    var key =
      "week:" + [studentId, from, to, academicYearId, v3 ? 3 : 2].join(":");
    return cached(key, function () {
      return query(
        queries().studentWeek(!!v3),
        {
          id: String(studentId),
          per: {
            startDate: from,
            endDate: to,
            academicYearId: String(academicYearId),
            isAllDayPeriods: false,
            onlySelectedSlots: true,
            filterByViewerClassAccess: false,
          },
        },
        v3 ? "getEnrolledPeriodsV3" : "getStudentsTimetableSlots",
      ).then(function (result) {
        return parseWeek(result, !!v3);
      });
    });
  }

  /** The student's homeroom advisor(s) in an academic year. */
  function studentHomeroom(studentId, academicYearId) {
    return cached("homeroom:" + studentId + ":" + academicYearId, function () {
      return query(
        queries().studentHomeroom(),
        { id: String(studentId), ay: String(academicYearId) },
        "getStudentHomeroomAdvisors",
      ).then(parseHomeroom);
    });
  }

  /** A student's flags. Never kept here: asked for each time. */
  function studentAlerts(studentId) {
    return query(
      queries().studentAlerts(),
      { id: String(studentId) },
      "getStudentAlerts",
    ).then(parseAlerts);
  }

  /** A staff member's active classes (their class lists' headings). Its
      own request: Toddle refusing it costs only the Class lists. */
  function staffClasses(staffId) {
    return cached("staffClasses:" + staffId, function () {
      return query(
        queries().staffClasses(),
        { id: String(staffId) },
        "getStaffCourses",
      ).then(parseStaffClasses);
    });
  }

  /** A staff member's own record: asked when their view opens. */
  function staffProfile(staffId) {
    return cached("staffProfile:" + staffId, function () {
      return query(
        queries().staffProfile(),
        { id: String(staffId) },
        "getStaffBasicDetails",
      ).then(parseStaffProfile);
    });
  }

  /** One class's students, for its class list: asked when it is opened. */
  function classStudents(classId) {
    return cached("classStudents:" + classId, function () {
      return query(
        queries().classStudents(),
        { id: String(classId) },
        "getCourseStudents",
      ).then(parseClassStudents);
    });
  }

  var api = Object.assign({}, pure, {
    query: query,
    studentAlerts: studentAlerts,
    studentHomeroom: studentHomeroom,
    studentDay: studentDay,
    studentWeek: studentWeek,
    studentRoster: studentRoster,
    classTeachers: classTeachers,
    classDetails: classDetails,
    staffClasses: staffClasses,
    staffProfile: staffProfile,
    classStudents: classStudents,
  });
  Object.defineProperty(window, "TEE_ROSTER", { value: Object.freeze(api) });
})();
