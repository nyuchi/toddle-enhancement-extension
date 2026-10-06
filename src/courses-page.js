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
 *     classes — from the shared roster (roster.js).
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
    var teachers = {};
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
  };
  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__(api);
    return;
  }

  /* ================= state ================= */

  var TEACHERS = {}; // classId -> { primary, mine }
  var lastFeedAt = 0;

  /* Whether this school has any class the viewer teaches. Unknown until a
     feed arrives: assume it does, so a teacher's chosen filter is not
     dropped for a moment on every load. Per school (organisation), and
     sticky: once any page of a school's feed has shown one of the viewer's
     classes, a later page or a search without one does not change it. */
  var HAVE_MINE = true;
  var MINE_IN = {}; // organisationId -> true once a class of the viewer's is seen
  var SEEN = {}; // organisationId -> haveMine()'s { mine, none }
  var WALK = {}; // organisationId -> a walk of the feed in progress

  /** The teacher's own switch, in the toolbar menu. Free, so it does not
      wait on licence state — but the master switch still silences it. */
  function myClassesAllowed() {
    var f = window.TEE_FEATURES;
    return !f || !f.switchedOn || f.switchedOn("myClasses");
  }

  /* On, only where it means something: chosen, switched on, and with at
     least one class of yours in this school to narrow to. */
  function myClassesOn() {
    if (!myClassesAllowed() || !HAVE_MINE) return false;
    try {
      return window.localStorage.getItem(LS_KEY) === "MY_CLASSES";
    } catch {
      return false;
    }
  }

  /** Was it chosen, whether or not it currently applies? The popup's radio
      shows the teacher's choice; myClassesOn() says what the feed does. */
  function myClassesChosen() {
    try {
      return window.localStorage.getItem(LS_KEY) === "MY_CLASSES";
    } catch {
      return false;
    }
  }
  function setMyClasses(on) {
    try {
      if (on) window.localStorage.setItem(LS_KEY, "MY_CLASSES");
      else window.localStorage.removeItem(LS_KEY);
    } catch {}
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
          var known = !!(org && MINE_IN[org]);
          var sawMine = false;
          var last = false;
          targets.forEach(function (i) {
            if (!results[i]) return;
            var lc =
              results[i].data &&
              results[i].data.node &&
              results[i].data.node.learningCourses;
            if (lc && lc.pageInfo && lc.pageInfo.hasNextPage === false)
              last = true;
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

  /* Teacher names are a licensed feature with their own switch
     (page-settings.js). My classes is free and does not depend on them. */
  function namesOn() {
    return !!(window.TEE_FEATURES && window.TEE_FEATURES.on("teacherNames"));
  }

  function decorate() {
    decorateQueued = false;
    if (!namesOn()) {
      var shown = document.querySelectorAll(".tee-primary-teacher");
      for (var j = 0; j < shown.length; j++) shown[j].remove();
      return;
    }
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

  /* Classes we have no teachers for yet (the student profile's) come from
     the shared roster (roster.js), in one batched request per screenful.
     Each class is asked for once; a failure is let go rather than retried
     in a loop. */
  var ASKED = {};

  function askForTeachers(ids) {
    var roster = window.TEE_ROSTER;
    var fresh = ids.filter(function (id) {
      return !ASKED[id] && !TEACHERS[id];
    });
    if (!roster || !fresh.length) return;
    fresh.forEach(function (id) {
      ASKED[id] = true;
    });
    roster.classTeachers(fresh).then(
      function (byId) {
        Object.keys(byId).forEach(function (id) {
          TEACHERS[id] = {
            primary: roster.names(byId[id].primaryTeachers),
            mine: false,
          };
        });
        scheduleDecorate();
      },
      function () {},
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

  /* What the open popup shows as chosen: what was clicked (pending), else
     what is applied. Toddle's radios are React's: React sets their
     `checked` again when it re-renders, so this is re-applied on every
     scan while the popup is open. With My classes chosen, it alone shows
     checked. */
  function paint(group) {
    var want = pending !== null ? pending : myClassesChosen();
    radios(group).forEach(function (input) {
      var holder = input.closest("[data-test-id]");
      var mine = holder && holder.getAttribute("data-test-id") === OURS;
      if (mine) {
        if (input.checked !== want) input.checked = want;
        if (holder.getAttribute("aria-checked") !== String(want))
          holder.setAttribute("aria-checked", String(want));
      } else if (want && input.checked) input.checked = false;
    });
  }

  var selfClick = false; // our own click on Toddle's All courses

  /* One listener on the radio group (React may replace the radios inside
     it): which option was chosen. */
  function onGroupClick(e) {
    var label =
      e.target.closest && e.target.closest('[data-test-id$="-radio-button"]');
    if (!label || selfClick) return;
    var group = e.currentTarget;
    if (label.getAttribute("data-test-id") === OURS) {
      e.preventDefault();
      pending = true;
      /* Toddle fetches every course for All courses: move it there. */
      var all = group.querySelector(
        '[data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"]',
      );
      var allInput = all && all.querySelector("input");
      if (all && allInput && !allInput.checked) {
        selfClick = true;
        try {
          all.click();
        } finally {
          selfClick = false;
        }
      }
    } else pending = false;
    setTimeout(function () {
      paint(group);
    }, 0);
  }

  /** Take our option back out: this school has no classes of the viewer's. */
  function removeOption(theirs) {
    var group = theirs.closest('[role="radiogroup"]');
    var ours = group && group.querySelector('[data-test-id="' + OURS + '"]');
    var item = ours && ours.parentElement;
    if (item && item.parentElement) item.parentElement.removeChild(item);
  }

  function addOption(theirs) {
    var group = theirs.closest('[role="radiogroup"]');
    if (!group) return;
    if (!group.querySelector('[data-test-id="' + OURS + '"]')) {
      var item = theirs.parentElement; // the wrapper div around one option
      var mine = item.cloneNode(true);
      var label = mine.querySelector("label");
      label.setAttribute("data-test-id", OURS);
      label.setAttribute("role", "radio");
      var input = label.querySelector("input");
      input.value = "TEE_MY_CLASSES";
      input.checked = false;
      var text = label.querySelector(".text-body") || label;
      text.textContent = "My classes";
      label.title = "Only the classes you teach";
      item.parentElement.appendChild(mine);
    }
    if (!group.__teeDelegated) {
      group.__teeDelegated = true;
      group.addEventListener("click", onGroupClick, true);
    }
    hookApply(group);
    paint(group);
  }

  /* The popup's Apply button: the nearest one walking out from the radio
     group, so a different popup's Apply is never picked up. */
  function findButton(group, words) {
    for (var el = group; el && el !== document.body; el = el.parentElement) {
      var hit = Array.prototype.slice
        .call(el.querySelectorAll("button"))
        .filter(function (b) {
          return b.textContent.trim() === words;
        })[0];
      if (hit) return hit;
    }
    return null;
  }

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

  function hookApply(group) {
    var apply = findButton(group, "Apply");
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
        markHeader();
        if (!changed) return;
        /* Toddle fetches again when its own filter changed. Between All
           courses and My classes nothing changed that Toddle knows of: ask
           its client to ask for the list again (which we filter). Only if
           there is no client, reload. */
        var since = Date.now();
        setTimeout(function () {
          if (lastFeedAt >= since) return;
          if (!refetchFeed()) window.location.reload();
        }, 300);
        /* Toddle leaves its popup open when nothing of its own changed:
           close it as its Cancel does (Toddle's state is already applied). */
        setTimeout(function () {
          if (!group.isConnected || !group.offsetParent) return;
          var cancel = findButton(group, "Cancel");
          if (cancel) cancel.click();
        }, 150);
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
    /* the popup open: our option, its listeners, one radio shown chosen;
       closed (gone, or hidden) without Apply: nothing pending */
    /* Toddle shows its own "My courses" only where you are assigned to a
       course. "My classes" follows the same rule, for the same reason: an
       option that can only ever return an empty list is not a filter, it is a
       dead end — and offering one is what made the home page look broken at a
       school where the teacher is on no class. */
    if (theirs && HAVE_MINE && myClassesAllowed()) addOption(theirs);
    else if (theirs) removeOption(theirs);
    if (!theirs || !theirs.offsetParent) pending = null;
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
    /* A switch flipped in the toolbar menu, or a licence activated: redraw. */
    if (window.TEE_FEATURES) window.TEE_FEATURES.onChange(scheduleDecorate);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start);
  else start();
})();
