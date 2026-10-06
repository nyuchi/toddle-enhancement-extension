/* Toddle Enhancement Extension — the home page's course list, page half (MAIN world, document_start).
 *
 * My classes and the primary teacher names are the extension's own
 * (app/features/my-classes, app/features/teacher-names), and so is every
 * decision about the course list (app/toddle/home/feed.ts, in
 * build/content/start.js). This is only what has to run in Toddle's page:
 *
 *  1. Toddle's getCoursesFeed request, which only this world can see go
 *     out and come back. On its way out a fixed text (INJECTED) is added to
 *     the classes it already asks for: `collaborator` (every teacher on the
 *     class) and `userMap` (which of them is marked Primary teacher). On its
 *     way back the answer is handed to the extension's world, which reads
 *     the teachers, narrows the list for My classes, takes the added fields
 *     out again and hands back what Toddle gets: exactly the shape Toddle
 *     asked for. Before it goes out, the extension's world says whether My
 *     classes is in force (bigger pages) and may hand back the first page
 *     it kept from moments ago instead (when My classes was just switched).
 *  2. Asking Toddle's own Apollo client (under React's root) to load the
 *     list again, when the extension's world asks.
 *
 * It decides nothing: told nothing, it adds nothing and Toddle's request
 * goes as Toddle made it. If the extension's world does not answer in time,
 * Toddle gets its own answer, with the added fields taken out (strip()).
 *
 * The two halves talk on a private MessageChannel port that
 * build/content/start.js (app/content/channels.ts) hands this file once,
 * in an event at document_start, before Toddle's own scripts run. Nothing
 * is posted on the window. Everything said is a plain object or string,
 * posted with the postMessage taken at document_start.
 *
 * Nothing leaves the page: every request goes to Toddle, with Toddle's auth.
 */
(function () {
  "use strict";
  if (window.__TEE_COURSES_PAGE__ === true) return;
  window.__TEE_COURSES_PAGE__ = true;

  var OP = "getCoursesFeed";
  var CLASSES_SELECTION = "classes(filters: $classesFilters) {";
  /* The fields added, word for word (app/toddle/home/feed.ts reads them):
     collaborator, every staff member on the class; userMap, each staff
     member's entity links, of which the one(s) linked to the class's
     learning course (or a subject) are its primary teacher(s). */
  var INJECTED =
    " collaborator { edges { node { id __typename } __typename } __typename } " +
    "userMap(filters: {userTypes: [staff]}) { edges { node { isRemovedFromClass entities { entityType user { id firstName lastName } } } } }";
  var MY_CLASSES_PAGE_SIZE = 50;
  /* how long Toddle's request or answer waits for the extension's world */
  /* the extension's world answers from document_start, in milliseconds;
     the room is for a main thread busy at boot, and for its first read of
     the switches from storage */
  var BEFORE_MS = 1500;
  var AFTER_MS = 2000;

  /** Add the fixed fields to the classes selection; with My classes, ask
      for bigger pages. null when Toddle's query no longer looks the way
      this was written against: then it is left alone. Pure. */
  function withTeachers(query, myClasses) {
    if (typeof query !== "string") return null;
    var at = query.indexOf(CLASSES_SELECTION);
    if (at === -1) return null;
    var end = at + CLASSES_SELECTION.length;
    var q = query.slice(0, end) + INJECTED + query.slice(end);
    if (myClasses)
      q = q.replace(
        /learningCourses\(first:\s*\d+/,
        "learningCourses(first: " + MY_CLASSES_PAGE_SIZE,
      );
    return q;
  }

  /** Take the added fields back out of every class in an answer, when the
      extension's world did not answer: Toddle's cache sees the shape it
      asked for. Mutates and returns `json`. Pure. */
  function strip(json) {
    var list = Array.isArray(json) ? json : [json];
    list.forEach(function (r) {
      var lc = r && r.data && r.data.node && r.data.node.learningCourses;
      var edges = lc && Array.isArray(lc.edges) ? lc.edges : [];
      edges.forEach(function (e) {
        var classes = e && e.node && e.node.classes;
        if (!Array.isArray(classes)) return;
        classes.forEach(function (c) {
          if (!c || typeof c !== "object") return;
          delete c.collaborator;
          delete c.userMap;
        });
      });
    });
    return json;
  }

  var api = { withTeachers: withTeachers, strip: strip };
  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__(api);
    return;
  }

  /* MessagePort's postMessage and MessageEvent's data, and JSON's two
     methods, as they were at document_start, before Toddle's own scripts
     ran: a page script that later replaces them does not see or change
     what is said on the port. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var portPost = uncurry(MessagePort.prototype.postMessage);
  var dataOf = uncurry(
    Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data").get,
  );
  /* oxlint-enable typescript/unbound-method */
  var stringify = JSON.stringify;
  var parse = JSON.parse;

  /* ================= the extension's world ================= */

  var PORT = null;
  /* Toddle's feed is touched only while the extension's world says My
     classes or teacher names is switched on. Until it says (the first feed
     of a page can go out before it has read its storage), it is: the
     answer is handed over either way, and narrowed only as it decides. */
  var FEED_ON = true;
  var seq = 0;
  var waiting = Object.create(null); // id -> function(answer)

  function say(msg) {
    if (!PORT) return false;
    try {
      portPost(PORT, msg);
      return true;
    } catch {
      return false;
    }
  }

  /** Ask, and get the answer (or null after `ms`) exactly once. `build`
      makes the message, its id in the literal: a property is never set on
      it afterwards, where a setter a page script put on Object.prototype
      could take it. */
  function ask(build, ms) {
    return new Promise(function (resolve) {
      var id = "f" + ++seq;
      var msg = build(id);
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        delete waiting[id];
        resolve(v);
      }
      waiting[id] = finish;
      if (!say(msg)) return finish(null);
      setTimeout(function () {
        finish(null);
      }, ms);
    });
  }

  /* Toddle's own Apollo client (under React's root): asked to fetch the
     course list again, through Toddle's own query. */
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

  /** What the extension's world says, on the port. */
  function hear(ev) {
    var d = null;
    try {
      d = dataOf(ev);
    } catch {}
    if (!d || typeof d !== "object") return;
    if (d.type === "answer" && typeof d.id === "string") {
      var fn = waiting[d.id];
      if (fn) fn(d);
      return;
    }
    if (d.type === "feed") {
      FEED_ON = d.on !== false;
      return;
    }
    /* My classes applied or taken off, and Toddle has not loaded the list
       again by itself: its client is asked to; only if there is none,
       reload. */
    if (d.type === "refetch") {
      if (!refetchFeed()) window.location.reload();
    }
  }

  /* ================= Toddle's request ================= */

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

  function jsonResponse(text, from) {
    return new Response(text, {
      status: from ? from.status : 200,
      statusText: from ? from.statusText : "",
      headers: from ? from.headers : { "content-type": "application/json" },
    });
  }

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    var self = this,
      args = arguments;
    var url = requestUrl(input);
    if (
      !PORT ||
      !FEED_ON ||
      !(GATE && GATE.isToddleGraphql(url)) ||
      !init ||
      typeof init.body !== "string" ||
      init.body.indexOf(OP) === -1
    )
      return origFetch.apply(self, args);

    var body,
      list,
      targets = [],
      ops = [];
    try {
      body = parse(init.body);
      list = Array.isArray(body) ? body : [body];
      list.forEach(function (op, i) {
        if (!op || op.operationName !== OP) return;
        if (withTeachers(op.query, false) === null) return;
        targets.push(i);
        /* the request's variables, as text: the extension's world reads
           who is asking, which school, which page and which filters */
        ops.push(stringify(op.variables || {}));
      });
    } catch {
      return origFetch.apply(self, args);
    }
    if (!targets.length) return origFetch.apply(self, args);

    return ask(function (id) {
      return { type: "before", id: id, ops: ops, batched: list.length !== 1 };
    }, BEFORE_MS).then(function (before) {
      var myClasses = !!(before && before.myClasses === true);
      /* the first page kept moments ago, as it stands now */
      if (before && typeof before.serve === "string")
        return jsonResponse(before.serve, null);
      try {
        targets.forEach(function (i) {
          list[i].query = withTeachers(list[i].query, myClasses);
        });
      } catch {
        return origFetch.apply(self, args);
      }
      var nextInit = Object.assign({}, init, { body: stringify(body) });
      return origFetch.call(self, input, nextInit).then(function (res) {
        if (!res.ok) return res;
        return res
          .clone()
          .text()
          .then(function (text) {
            return ask(function (id) {
              return {
                type: "after",
                id: id,
                ops: ops,
                batched: list.length !== 1,
                targets: targets,
                text: text,
              };
            }, AFTER_MS).then(function (after) {
              if (after && typeof after.text === "string")
                return jsonResponse(after.text, res);
              return jsonResponse(stringify(strip(parse(text))), res);
            });
          })
          .catch(function () {
            return res;
          });
      });
    });
  };

  /* The port. build/content/start.js (app/content/channels.ts, the
     extension's isolated world, listed after this file in the manifest)
     dispatches this event once, synchronously, at document_start, before
     Toddle's own scripts run. The first port is the only one taken, and the
     listener goes after the first task either way, so a port offered later
     is never taken, and nothing is ever posted on the window for a script
     to overhear. This keeps out a script that arrives later, not one that
     was in this window first (a same-origin opener can be:
     docs/security-review.md, "What the page world cannot promise"), which
     could take the port too; so the extension's world checks everything it
     hears again (app/toddle/home/feed.ts), and nothing it hears can do more
     than show Toddle a course list or ask Toddle for it again. */
  function takePort(ev) {
    window.removeEventListener("tee-home-port", takePort, true);
    var p = ev && ev.ports && ev.ports[0];
    if (PORT || !p) return;
    PORT = p;
    PORT.onmessage = hear;
  }
  window.addEventListener("tee-home-port", takePort, true);
  setTimeout(function () {
    window.removeEventListener("tee-home-port", takePort, true);
  }, 0);
})();
