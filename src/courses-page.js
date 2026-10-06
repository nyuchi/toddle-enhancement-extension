/* Toddle Enhancement Extension — the home page's course list, page half (MAIN world, document_start).
 *
 * My classes and the primary teacher names are drawn by the extension's own
 * world (app/features/my-classes, app/features/teacher-names), in closed
 * shadow roots. This is only what has to run in Toddle's page:
 *
 *  1. Toddle's getCoursesFeed request, extended on its way out and back.
 *     Toddle loads the home page's list with it; we add two things to the
 *     classes it already asks for: `collaborator` (every teacher on the
 *     class) and `userMap` (which of them is marked Primary teacher — see
 *     PRIMARY_FIELDS). On the way back we read both, take the fields out
 *     again so Toddle's own cache sees exactly the shape it asked for, and,
 *     in "My classes", drop the classes whose teachers do not include you.
 *     Toddle then renders an ordinary, correct table: no rows are hidden
 *     after the fact, so nothing breaks the row spans. "You" is the userId
 *     Toddle itself sends in the same query's classesFilters.
 *  2. Asking Toddle's own Apollo client (under React's root) to load the
 *     list again, when My classes is applied or taken off.
 *  3. A student profile's classes' teachers, from the shared roster
 *     (roster.js), for the extension's world to draw.
 *
 * What it learns goes to the extension's world on a private MessageChannel
 * port, which app/content/channels.ts hands this file once, in an event at
 * document_start, before Toddle's own scripts run (see "the extension's
 * world" below for what that does and does not keep out). Whether a name is
 * shown at all (the switches and the licence) is decided there, not here.
 *
 * Nothing leaves the page: every request goes to Toddle, with Toddle's auth.
 */
(function () {
  "use strict";
  if (window.__TEE_COURSES_PAGE__ === true) return;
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
   * `known`: this school is already known to have a class `me` teaches (an
   * earlier page of the feed had one), so a page or a search with none of
   * them is still filtered, not shown whole.
   */
  function processFeed(result, me, myClasses, known) {
    /* no prototype: a setter a page script put on Object.prototype for a
       class id is never handed that class's teachers */
    var teachers = Object.create(null);
    var anyMine = false;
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
        if (teachers[cls.id].mine) anyMine = true;
        delete cls.collaborator;
        delete cls.userMap;
      });
    });

    /* "My classes" narrows a list; it does not empty one.
     *
     * The choice is remembered per browser, not per school, so a teacher who
     * switches to a school where they are not on any class used to arrive at a
     * filter that matched nothing and a home page with no classes on it —
     * looking, reasonably, like the extension had broken Toddle.
     *
     * So the filter only applies in a school where the viewer teaches a
     * class: this feed has one, or an earlier page of this school's feed had
     * one (`known`; the next page or a search may have none, and must not
     * spill everyone else's classes into the list). Where neither, every
     * class is shown and the option reports itself as unavailable, which is
     * the truthful answer: there are no "my classes" here to show. */
    var applied = !!myClasses && (anyMine || !!known);
    if (applied) {
      lc.edges.forEach(function (edge) {
        var course = edge && edge.node;
        if (!course || !Array.isArray(course.classes)) return;
        course.classes = course.classes.filter(function (cls) {
          return teachers[cls.id] && teachers[cls.id].mine;
        });
      });
      lc.edges = lc.edges.filter(function (edge) {
        return (
          edge && edge.node && edge.node.classes && edge.node.classes.length
        );
      });
    }
    return {
      result: result,
      teachers: teachers,
      anyMine: anyMine,
      applied: applied,
    };
  }

  /** The class ids the extension asked about, as plain digit strings: at
      most 200, anything else dropped. */
  function classIds(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < 200; i++) {
      var id = list[i];
      if (typeof id === "string" && /^\d{1,30}$/.test(id)) out.push(id);
    }
    return out;
  }

  /** Whether a school has a class of the viewer's, after one feed page.
      `seen` is per school: { mine: true } once any page showed one, and
      { none: true } only once a whole walk of the unfiltered list, from its
      first page to its last, showed none. A page by itself never turns the
      answer off: the viewer's classes may be further down the list.
      `walk` is the walk in progress for this school ({ mine } so far), or
      null. Returns { have, walk }. Pure. */
  function haveMine(seen, walk, page) {
    var w = page.first ? { mine: false } : walk;
    if (w && page.sawMine) w = { mine: true };
    if (page.sawMine) seen.mine = true;
    if (w && page.last) {
      if (!w.mine && page.unfiltered && !seen.mine) seen.none = true;
      w = null;
    }
    return { have: !!seen.mine || !seen.none, walk: w };
  }

  /** No search and no narrowing: every course of the school is listed. */
  function unfiltered(filters) {
    if (!filters || typeof filters !== "object") return true;
    return Object.keys(filters).every(function (k) {
      var v = filters[k];
      return !v || (Array.isArray(v) && !v.length);
    });
  }

  var api = {
    haveMine: haveMine,
    unfiltered: unfiltered,
    withTeachers: withTeachers,
    processFeed: processFeed,
    teacherName: teacherName,
    primaryTeachers: primaryTeachers,
    classIds: classIds,
  };
  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__(api);
    return;
  }

  /* MessagePort's postMessage and MessageEvent's data, as they were at
     document_start, before Toddle's own scripts ran, and called through
     Function.prototype.call's own binding: a page script that later
     replaces either does not see or change what is said on the port. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var portPost = uncurry(MessagePort.prototype.postMessage);
  var dataOf = uncurry(
    Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data").get,
  );
  /* oxlint-enable typescript/unbound-method */

  /* ================= state ================= */

  var TEACHERS = Object.create(null); // classId -> { primary, mine }
  var lastFeedAt = 0;
  var lastFeedAsked = 0; // when the last course list request went out

  /* The first page of the course list as Toddle last sent it, before My
     classes narrowed it (the text of the answer, its variables as a key,
     when it came). Switching My classes on or off changes nothing Toddle
     knows of, so the list has to be loaded again; for the first page, the
     answer that came moments ago is used instead of asking Toddle again
     and waiting. Kept for a short while only, never stored, and only for
     the one load the extension's world asked for. */
  var FIRST_PAGE = null; // { key, at, text }
  var FIRST_PAGE_FOR_MS = 120000;
  var serveFirstPage = 0; // until when the next first-page request may be answered from it

  /* Whether this school has any class the viewer teaches. Unknown until a
     feed arrives: assume it does, so a teacher's chosen filter is not
     dropped for a moment on every load. Per school (organisation), and
     sticky: once any page of a school's feed has shown one of the viewer's
     classes, a later page or a search without one does not change it. */
  var HAVE_MINE = true;
  var MINE_IN = Object.create(null); // organisationId -> true once a class of the viewer's is seen
  var SEEN = Object.create(null); // organisationId -> haveMine()'s { mine, none }
  var WALK = Object.create(null); // organisationId -> a walk of the feed in progress

  /** The teacher's own switch, in the toolbar menu. Free, so it does not
      wait on licence state — but the master switch still silences it. */
  function myClassesAllowed() {
    var f = window.TEE_FEATURES;
    return !f || !f.switchedOn || f.switchedOn("myClasses");
  }

  /* On, only where it means something: chosen (by the extension's world,
     in Toddle's site storage), switched on, and with at least one class of
     yours in this school to narrow to. */
  function myClassesOn() {
    if (!myClassesAllowed() || !HAVE_MINE) return false;
    try {
      return window.localStorage.getItem(LS_KEY) === "MY_CLASSES";
    } catch {
      return false;
    }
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

  /* Toddle's feed is only touched while My classes or teacher names is
     switched on: with both off, or the whole extension off, it goes out and
     comes back exactly as Toddle made it. (The switches, not the licence:
     the first feed of a page goes out before licence state arrives.) */
  function wanted() {
    var f = window.TEE_FEATURES;
    if (!f || !f.switchedOn) return true;
    return f.switchedOn("myClasses") || f.switchedOn("teacherNames");
  }

  /* The request a kept first page stands for: its variables, as sent. */
  function pageKey(variables) {
    try {
      return JSON.stringify(variables || {});
    } catch {
      return "";
    }
  }

  /* An answer worth keeping: one result, with a course list and no errors. */
  function readable(json) {
    var r = Array.isArray(json) ? json[0] : json;
    return !!(
      r &&
      !r.errors &&
      r.data &&
      r.data.node &&
      r.data.node.learningCourses
    );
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
      list,
      targets = [],
      me = null,
      org = null,
      first = false,
      filtersOpen = true,
      key = "",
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
        if (op.variables && op.variables.organizationId != null)
          org = String(op.variables.organizationId);
        first = !(op.variables && op.variables.after);
        filtersOpen = unfiltered(op.variables && op.variables.filters);
        key = pageKey(op.variables);
      });
    } catch {
      return origFetch.apply(this, arguments);
    }
    if (!targets.length) return origFetch.apply(this, arguments);
    lastFeedAsked = Date.now();
    /* one first page alone (not batched with anything else) can be kept,
       and answered from what was kept */
    var single = list.length === 1 && targets.length === 1 && first;

    /* What came back, narrowed and read, as Toddle will get it. */
    function answer(json, keep) {
      if (keep && readable(json))
        try {
          FIRST_PAGE = { key: key, at: Date.now(), text: JSON.stringify(json) };
        } catch {
          FIRST_PAGE = null;
        }
      var results = Array.isArray(json) ? json : [json];
      var known = !!(org && MINE_IN[org]);
      var sawMine = false;
      var last = false;
      targets.forEach(function (i) {
        if (!results[i]) return;
        var lc =
          results[i].data &&
          results[i].data.node &&
          results[i].data.node.learningCourses;
        if (lc && lc.pageInfo && lc.pageInfo.hasNextPage === false) last = true;
        var out = processFeed(results[i], me, myClasses, known);
        Object.assign(TEACHERS, out.teachers);
        if (out.anyMine) sawMine = true;
      });
      if (org && sawMine) MINE_IN[org] = true;
      /* What this school actually has, for the next decision. Only from a
             feed we could read teachers out of: an unreadable one says
             nothing either way, and must not switch a working filter off;
             nor does a page without the viewer's classes, once this school
             is known to have some. */
      if (me && org) {
        var next = haveMine(SEEN[org] || (SEEN[org] = {}), WALK[org], {
          first: first,
          last: last,
          sawMine: sawMine,
          unfiltered: filtersOpen,
        });
        WALK[org] = next.walk;
        HAVE_MINE = next.have;
      } else if (me) HAVE_MINE = HAVE_MINE || sawMine;
      lastFeedAt = Date.now();
      tell();
      return json;
    }

    var kept = FIRST_PAGE;
    if (
      single &&
      kept &&
      kept.key === key &&
      Date.now() < serveFirstPage &&
      Date.now() - kept.at < FIRST_PAGE_FOR_MS
    ) {
      serveFirstPage = 0;
      try {
        var again = answer(JSON.parse(kept.text), false);
        return Promise.resolve(
          new Response(JSON.stringify(again), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      } catch {
        /* fall through: ask Toddle */
      }
    }

    var nextInit = Object.assign({}, init, { body: JSON.stringify(body) });
    return origFetch.call(this, input, nextInit).then(function (res) {
      if (!res.ok) return res;
      return res
        .clone()
        .json()
        .then(function (json) {
          var out = answer(json, single);
          return new Response(JSON.stringify(out), {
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

  /* ================= Toddle's own client: load the list again ================= */

  /* Toddle's own Apollo client (under React's root): asked to fetch the
     course list again, through Toddle's own query, which this file then
     filters. */
  function apolloClient() {
    var rootEl = document.getElementById("root");
    if (!rootEl) return null;
    var key = Object.keys(rootEl).filter(function (k) {
      return k.indexOf("__reactContainer$") === 0;
    })[0];
    var queue = key ? [rootEl[key]] : [];
    for (var seen = 0; queue.length && seen < 3000; seen++) {
      var f = queue.shift();
      var p = f && (f.memoizedProps || f.pendingProps);
      var c = p && typeof p === "object" && p.client;
      if (
        c &&
        (typeof c.refetchQueries === "function" ||
          typeof c.reFetchObservableQueries === "function")
      )
        return c;
      if (f.child) queue.push(f.child);
      if (f.sibling) queue.push(f.sibling);
    }
    return null;
  }

  function refetchFeed() {
    try {
      var c = apolloClient();
      if (!c) return false;
      if (typeof c.refetchQueries === "function")
        c.refetchQueries({ include: [OP] });
      else c.reFetchObservableQueries();
      return true;
    } catch {
      return false;
    }
  }

  /* ================= a student profile's classes ================= */

  /* Classes the feed did not bring (a student profile's) come from the
     shared roster (roster.js), in one batched request per screenful. Each
     class is asked for once; a failure is let go rather than retried in a
     loop. The roster is taken as it was when this file loaded. */
  var ROSTER = window.TEE_ROSTER || null;
  var ASKED = Object.create(null);

  function askForTeachers(ids) {
    var fresh = ids.filter(function (id) {
      return !ASKED[id] && !TEACHERS[id];
    });
    if (!ROSTER || !fresh.length) return;
    fresh.forEach(function (id) {
      ASKED[id] = true;
    });
    ROSTER.classTeachers(fresh).then(
      function (byId) {
        Object.keys(byId).forEach(function (id) {
          TEACHERS[id] = {
            primary: ROSTER.names(byId[id].primaryTeachers),
            mine: false,
          };
        });
        tell();
      },
      function () {},
    );
  }

  /* ================= the extension's world ================= */

  var PORT = null;

  /* What this half knows, to the extension's world only: the teachers of
     each class seen, whether this school has a class of the viewer's, and
     when the list last came. Built as object literals (own properties, so
     a setter a page script put on Object.prototype is never handed any of
     it), the map with no prototype at all, and posted with the postMessage
     captured at document_start. */
  function tell() {
    if (!PORT) return;
    var teachers = Object.create(null);
    Object.keys(TEACHERS).forEach(function (id) {
      var t = TEACHERS[id];
      teachers[id] = { primary: String(t.primary || ""), mine: !!t.mine };
    });
    try {
      portPost(PORT, {
        type: "state",
        teachers: teachers,
        haveMine: HAVE_MINE,
        feedAt: lastFeedAt,
      });
    } catch {}
  }

  /** What the extension's world asks for, on the port. */
  function onAsk(ev) {
    var d = null;
    try {
      d = dataOf(ev);
    } catch {}
    if (!d || typeof d !== "object") return;
    /* My classes applied or taken off: Toddle loads the list again by
       itself when its own filter changed; when it did not (it has no idea
       of ours), its client is asked to. Only if there is none, reload. */
    if (d.type === "refetch") {
      if (typeof d.since !== "number" || lastFeedAsked >= d.since) return;
      serveFirstPage = Date.now() + 5000;
      if (!refetchFeed()) window.location.reload();
      return;
    }
    if (d.type === "classTeachers") {
      var ids = classIds(d.ids);
      if (ids.length) askForTeachers(ids);
    }
  }

  /* The port. app/content/channels.ts (build/content/start.js: the extension's isolated world,
     listed after this file in the manifest) dispatches this event once,
     synchronously, at document_start, before Toddle's own scripts run.
     The first port is the only one taken, and the listener goes after the
     first task either way, so a port offered later is never taken, and
     nothing is ever posted on the window for a script to overhear. This
     keeps out a script that arrives later, not one that was in this window
     first (a same-origin opener can be: SECURITY.md, "The honest limit"),
     which could take the port too; so the extension's world checks
     everything it hears again (app/toddle/home/page-half.ts), and nothing
     it hears can do more than ask for Toddle's list again or for a class's
     teachers. */
  function takePort(ev) {
    window.removeEventListener("tee-home-port", takePort, true);
    var p = ev && ev.ports && ev.ports[0];
    if (PORT || !p) return;
    PORT = p;
    PORT.onmessage = onAsk;
    tell();
  }
  window.addEventListener("tee-home-port", takePort, true);
  setTimeout(function () {
    window.removeEventListener("tee-home-port", takePort, true);
  }, 0);
})();
