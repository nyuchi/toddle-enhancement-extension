/* Toddle Enhancement Extension — the home page's course list (MAIN world, document_start).
 *
 * Two additions to the home page's "Courses and classes", and one to the
 * student profile:
 *
 *  1. The primary teacher's name beside every class.
 *  2. A third view in the filter's Courses section — All courses, My courses,
 *     and "My classes": only the classes you teach, and only the courses that
 *     still have one of them.
 *  3. On a student profile, the primary teacher beside each of the student's
 *     classes — asked for by class id through hook.js's read-only proxy.
 *
 * The home page needs no extra request. Toddle loads the list with the
 * getCoursesFeed GraphQL query; on its way out we add two things to the
 * classes it already asks for: `collaborator` (every teacher on the class)
 * and `userMap` (which of them is marked Primary teacher — see
 * PRIMARY_FIELDS). On the way back we read both, take the fields out again so
 * Toddle's own cache sees exactly the shape it asked for, and, in "My
 * classes", drop the classes whose teachers do not include you. Toddle then
 * renders an ordinary, correct table: no rows are hidden after the fact, so
 * nothing breaks the row spans.
 *
 * "You" is the userId Toddle itself sends in the same query's classesFilters.
 *
 * Nothing leaves the page: every request goes to Toddle, with Toddle's auth.
 */
(function () {
  "use strict";
  if (window.__TEE_COURSES_PAGE__) return;
  window.__TEE_COURSES_PAGE__ = true;

  var LS_KEY = "tee-course-view"; // "MY_CLASSES" or absent
  var OP = "getCoursesFeed";
  var CLASSES_SELECTION = "classes(filters: $classesFilters) {";
  /* Two different things Toddle keeps per class:
     - collaborator: every staff member on the class ("associated teachers").
       "My classes" uses this — you teach it if you are on it.
     - userMap: each staff member's entity links. The one(s) linked to the
       class's learning course (or, in a multi-subject class, to a subject)
       are its primary teacher(s) — the Primary teacher checkbox in Class
       settings > Staff members, which Toddle's code calls the primary
       subject teacher. The name shown comes from this, never from the
       order of collaborator. */
  var PRIMARY_FIELDS =
    "userMap(filters: {userTypes: [staff]}) { edges { node { isRemovedFromClass entities { entityType user { id firstName lastName } } } } }";
  var INJECTED =
    " collaborator { edges { node { id __typename } __typename } __typename } " +
    PRIMARY_FIELDS;
  var MY_CLASSES_PAGE_SIZE = 50;

  /* ================= pure helpers (tested in test/courses-page.test.mjs) ================= */

  /** Add the teachers to the classes selection. Returns null if Toddle's
      query no longer looks the way this was written against — in which case
      we leave it alone rather than guess. */
  function withTeachers(query, myClasses) {
    if (typeof query !== "string") return null;
    var at = query.indexOf(CLASSES_SELECTION);
    if (at === -1) return null;
    var end = at + CLASSES_SELECTION.length;
    var q = query.slice(0, end) + INJECTED + query.slice(end);
    /* Few courses survive "My classes", so ask for bigger pages rather than
       making someone scroll through empty ones. */
    if (myClasses)
      q = q.replace(
        /learningCourses\(first:\s*\d+/,
        "learningCourses(first: " + MY_CLASSES_PAGE_SIZE,
      );
    return q;
  }

  function teacherName(node) {
    if (!node) return "";
    return [node.firstName, node.lastName]
      .filter(function (s) {
        return s && String(s).trim();
      })
      .join(" ")
      .trim();
  }

  /** "Ada Huang" — or "Ada Huang, Sam Price" when a class has a primary
      teacher per subject — from a class's userMap. "" when none is set. */
  function primaryTeachers(userMap) {
    var edges = userMap && Array.isArray(userMap.edges) ? userMap.edges : [];
    var seen = {},
      names = [];
    edges.forEach(function (e) {
      var node = e && e.node;
      if (!node || node.isRemovedFromClass || !Array.isArray(node.entities))
        return;
      node.entities.forEach(function (en) {
        var u = en && en.user;
        if (!u || seen[u.id]) return;
        seen[u.id] = true;
        var name = teacherName(u);
        if (name) names.push(name);
      });
    });
    return names.join(", ");
  }

  /**
   * Read the teachers out of one getCoursesFeed result, strip the field we
   * added, and (myClasses) keep only the classes `me` teaches. Mutates and
   * returns `result`; returns teachers as { classId: { primary, mine } }.
   */
  function processFeed(result, me, myClasses) {
    var teachers = {};
    var lc =
      result &&
      result.data &&
      result.data.node &&
      result.data.node.learningCourses;
    if (!lc || !Array.isArray(lc.edges))
      return { result: result, teachers: teachers };

    lc.edges.forEach(function (edge) {
      var course = edge && edge.node;
      if (!course || !Array.isArray(course.classes)) return;
      course.classes.forEach(function (cls) {
        var list = (
          cls.collaborator && Array.isArray(cls.collaborator.edges)
            ? cls.collaborator.edges
            : []
        )
          .map(function (e) {
            return e && e.node;
          })
          .filter(Boolean);
        teachers[cls.id] = {
          primary: primaryTeachers(cls.userMap),
          mine:
            !!me &&
            list.some(function (t) {
              return String(t.id) === String(me);
            }),
        };
        delete cls.collaborator;
        delete cls.userMap;
      });
      if (myClasses)
        course.classes = course.classes.filter(function (cls) {
          return teachers[cls.id] && teachers[cls.id].mine;
        });
    });
    if (myClasses)
      lc.edges = lc.edges.filter(function (edge) {
        return (
          edge && edge.node && edge.node.classes && edge.node.classes.length
        );
      });
    return { result: result, teachers: teachers };
  }

  /**
   * One read-only query for the teachers of several classes at once, by id:
   * c0: node(id: $c0, type: COURSE) { ... }. The ids go in as variables, never
   * spliced into the query text. (In Toddle's API a class is a "Course".)
   */
  function teachersQuery(ids) {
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
          ", type: COURSE) { ... on Course { id " +
          PRIMARY_FIELDS +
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

  /** { classId: "Primary Teacher" } from a teachersQuery result. A class the
      query could not see maps to "" so it is not asked for again. */
  function parseTeachers(result, ids) {
    var out = {};
    var data = (result && result.data) || {};
    ids.forEach(function (id, i) {
      var node = data["c" + i];
      out[id] = primaryTeachers(node && node.userMap);
    });
    return out;
  }

  var api = {
    withTeachers: withTeachers,
    processFeed: processFeed,
    teacherName: teacherName,
    teachersQuery: teachersQuery,
    primaryTeachers: primaryTeachers,
    parseTeachers: parseTeachers,
  };
  if (window.__TEE_TEST_HOOK__) {
    window.__TEE_TEST_HOOK__(api);
    return;
  }

  /* ================= state ================= */

  var TEACHERS = {}; // classId -> { primary, mine }
  var lastFeedAt = 0;

  function myClassesOn() {
    try {
      return window.localStorage.getItem(LS_KEY) === "MY_CLASSES";
    } catch (e) {
      return false;
    }
  }
  function setMyClasses(on) {
    try {
      if (on) window.localStorage.setItem(LS_KEY, "MY_CLASSES");
      else window.localStorage.removeItem(LS_KEY);
    } catch (e) {}
  }

  /* ================= network ================= */

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    if (
      url.indexOf("/graphql") === -1 ||
      !init ||
      typeof init.body !== "string" ||
      init.body.indexOf(OP) === -1
    )
      return origFetch.apply(this, arguments);

    var body,
      list,
      targets = [],
      me = null,
      myClasses = myClassesOn();
    try {
      body = JSON.parse(init.body);
      list = Array.isArray(body) ? body : [body];
      list.forEach(function (op, i) {
        if (!op || op.operationName !== OP) return;
        var q = withTeachers(op.query, myClasses);
        if (!q) return;
        op.query = q;
        targets.push(i);
        var cf = op.variables && op.variables.classesFilters;
        if (cf && cf.userId) me = cf.userId;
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
          targets.forEach(function (i) {
            if (!results[i]) return;
            var out = processFeed(results[i], me, myClasses);
            Object.assign(TEACHERS, out.teachers);
          });
          lastFeedAt = Date.now();
          scheduleDecorate();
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

  /* ================= primary teacher beside each class ================= */

  /* Every place a class row appears that we annotate: how to find the rows,
     read the class id, and where the name goes. The home page's rows get
     their teachers from the feed we already rewrite; the student profile's
     are asked for (see askForTeachers). */
  var CLASS_PREFIX = "course-feed-table-class-";
  var PROFILE_PREFIX = "studentProfile-classes-";
  var PLACES = [
    {
      prefix: CLASS_PREFIX,
      id: function (tid) {
        return tid.slice(CLASS_PREFIX.length);
      },
      /* Beside the class name, inside the row's left-hand part — not after
         the row's own arrow button. */
      home: function (el) {
        var left = el.querySelector('[class*="classesLeftContainer"]');
        return (left && left.querySelector(".text-body")) || left || el;
      },
      ask: false,
    },
    {
      /* Every row has a remove button and, where you can open the class, a
         navigate button; either carries the class id. Rows are found by
         those buttons' ids — the buttons themselves are never touched. */
      prefix: PROFILE_PREFIX,
      id: function (tid) {
        var m = tid.match(/-(?:navigateToClass|removeClass)-(\d+)-button$/);
        return m ? m[1] : null;
      },
      row: function (el) {
        return el.closest('[class*="Classes__classContainer"]') || el;
      },
      /* Inside the class title itself, so the name sits on the same line. */
      home: function (row) {
        return (
          row.querySelector('[class*="Classes__titleLabel___"]') ||
          row.querySelector('[class*="titleLabel"]') ||
          row
        );
      },
      ask: true,
    },
  ];
  var decorateQueued = false;

  function decorate() {
    decorateQueued = false;
    var missing = [];
    PLACES.forEach(function (place) {
      var els = document.querySelectorAll(
        '[data-test-id^="' + place.prefix + '"]',
      );
      var seen = [];
      for (var i = 0; i < els.length; i++) {
        var id = place.id(els[i].getAttribute("data-test-id"));
        if (!id) continue;
        var el = place.row ? place.row(els[i]) : els[i];
        if (seen.indexOf(el) !== -1) continue;
        seen.push(el);
        var info = TEACHERS[id];
        if (!info && place.ask) missing.push(id);
        var existing = el.querySelector(".tee-primary-teacher");
        var text = info && info.primary ? info.primary : "";
        if (existing && existing.textContent === text) continue;
        if (existing) existing.remove();
        if (!text) continue;
        var span = document.createElement("span");
        span.className = "tee-primary-teacher";
        span.textContent = text;
        span.title = "Primary teacher";
        place.home(el).appendChild(span);
      }
    });
    if (missing.length) askForTeachers(missing);
  }
  function scheduleDecorate() {
    if (decorateQueued) return;
    decorateQueued = true;
    requestAnimationFrame(decorate);
  }

  /* Ask hook.js — which holds Toddle's auth and only runs read-only queries —
     for the teachers of classes we have not seen yet. One request per batch
     of rows, never per row, and never twice for the same class. */
  var ASKED = {};
  var TRIES = {}; // classId -> failed attempts; give up after MAX_TRIES
  var MAX_TRIES = 5;
  var askSeq = 0;
  var BATCH = 40;

  function askForTeachers(ids) {
    var fresh = ids.filter(function (id) {
      return !ASKED[id] && !TEACHERS[id] && (TRIES[id] || 0) < MAX_TRIES;
    });
    for (var i = 0; i < fresh.length; i += BATCH)
      send(fresh.slice(i, i + BATCH));
  }

  function send(ids) {
    ids.forEach(function (id) {
      ASKED[id] = true;
    });
    var q = teachersQuery(ids);
    var id = "tee-teachers-" + ++askSeq;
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
      if (d.payload.error) {
        /* Most often "not-ready": Toddle has not made a request yet, so the
           hook has no auth to reuse. Let these be asked for again shortly. */
        ids.forEach(function (cid) {
          delete ASKED[cid];
          TRIES[cid] = (TRIES[cid] || 0) + 1;
        });
        setTimeout(scheduleDecorate, 1500);
        return;
      }
      var names = parseTeachers(d.payload.result, ids);
      Object.keys(names).forEach(function (cid) {
        TEACHERS[cid] = { primary: names[cid], mine: false };
      });
      scheduleDecorate();
    }
    window.addEventListener("message", onResult);
    window.postMessage(
      {
        source: "GBX_CONTENT",
        type: "GBX_QUERY",
        id: id,
        opName: "teeClassTeachers",
        query: q.query,
        variables: q.variables,
      },
      window.location.origin,
    );
  }

  /* ================= "My classes" in the filter ================= */

  var GROUP_PROBE =
    '[data-test-id="learningCoursesList-FilterHeader-courseView-MY_COURSES-radio-button"]';
  var OURS = "tee-courseView-MY_CLASSES-radio-button";
  var pending = null; // what the open popup will apply: true, false, or null (untouched)

  function radios(group) {
    return Array.prototype.slice.call(
      group.querySelectorAll('input[type="radio"]'),
    );
  }

  function showOurs(group, on) {
    radios(group).forEach(function (input) {
      if (input.closest("[data-test-id]").getAttribute("data-test-id") === OURS)
        input.checked = on;
      else if (on) input.checked = false;
    });
  }

  function addOption(theirs) {
    var group = theirs.closest('[role="radiogroup"]');
    if (!group || group.querySelector('[data-test-id="' + OURS + '"]')) return;
    var item = theirs.parentElement; // the wrapper div around one option
    var mine = item.cloneNode(true);
    var label = mine.querySelector("label");
    label.setAttribute("data-test-id", OURS);
    var input = label.querySelector("input");
    input.value = "TEE_MY_CLASSES";
    input.checked = false;
    var text = label.querySelector(".text-body") || label;
    text.textContent = "My classes";
    label.title = "Only the classes you teach";
    item.parentElement.appendChild(mine);

    /* Toddle's own two radios stay in charge of Toddle's state. Choosing
       "My classes" moves Toddle to All courses (so every course is fetched)
       and then shows our radio as the selected one. */
    label.addEventListener("click", function (e) {
      e.preventDefault();
      pending = true;
      var all = group.querySelector(
        '[data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"]',
      );
      var allInput = all && all.querySelector("input");
      if (allInput && !allInput.checked) all.click();
      setTimeout(function () {
        showOurs(group, true);
      }, 0);
    });
    radios(group).forEach(function (r) {
      if (r === input) return;
      r.addEventListener("click", function () {
        pending = false;
        input.checked = false;
      });
    });

    if (myClassesOn()) showOurs(group, true);
    hookApply(group);
  }

  /* The popup's Apply button: the nearest one walking out from the radio
     group, so a different popup's Apply is never picked up. */
  function findApply(group) {
    for (var el = group; el && el !== document.body; el = el.parentElement) {
      var hit = Array.prototype.slice
        .call(el.querySelectorAll("button"))
        .filter(function (b) {
          return b.textContent.trim() === "Apply";
        })[0];
      if (hit) return hit;
    }
    return null;
  }

  function hookApply(group) {
    var apply = findApply(group);
    if (!apply || apply.__teeHooked) return;
    apply.__teeHooked = true;
    apply.addEventListener(
      "click",
      function () {
        if (pending === null) return;
        var was = myClassesOn();
        setMyClasses(pending);
        var changed = was !== pending;
        pending = null;
        if (!changed) return;
        /* Toddle refetches when its own filters changed. Going between All
           courses and My classes changes nothing Toddle knows about, so if no
           fresh list arrives, reload to get one. */
        var since = Date.now();
        setTimeout(function () {
          if (lastFeedAt < since) window.location.reload();
        }, 1500);
      },
      true,
    );
  }

  /* A small marker beside the section title while My classes is on, so a
     short list never looks like missing data. */
  function markHeader() {
    var heading = Array.prototype.slice
      .call(document.querySelectorAll("h1, h2, h3, h4, h5, h6, div, span"))
      .filter(function (el) {
        return (
          el.textContent.trim().indexOf("Courses and classes") === 0 &&
          !el.querySelector("h1, h2, h3, h4, h5, h6, div")
        );
      })[0];
    if (!heading) return;
    /* Inside the heading, so it sits right after the words rather than
       being spread across the header row with Toddle's buttons. */
    var badge = heading.querySelector(".tee-view-badge");
    if (myClassesOn()) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "tee-view-badge";
        badge.textContent = "My classes";
        badge.title =
          "Showing only the classes you teach. Change it in the filter.";
        heading.appendChild(badge);
      }
    } else if (badge) badge.remove();
  }

  function scan() {
    var theirs = document.querySelector(GROUP_PROBE);
    if (theirs) addOption(theirs);
    if (document.querySelector('[data-test-id^="' + CLASS_PREFIX + '"]')) {
      scheduleDecorate();
      markHeader();
    }
    if (document.querySelector('[data-test-id^="' + PROFILE_PREFIX + '"]'))
      scheduleDecorate();
  }

  function style() {
    var css =
      ".tee-primary-teacher{margin-left:8px;color:#6b7280;font-size:12px;white-space:nowrap}" +
      ".tee-view-badge{margin-left:10px;font-weight:500;padding:2px 8px;border-radius:999px;font-size:12px;" +
      "background:#ede7f6;color:#4B0082;vertical-align:middle}";
    var el = document.createElement("style");
    el.id = "tee-courses-style";
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
  }

  /* Toddle re-renders often; look at most once a frame. */
  var scanQueued = false;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(function () {
      scanQueued = false;
      scan();
    });
  }

  function start() {
    style();
    new MutationObserver(scheduleScan).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    scan();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();
