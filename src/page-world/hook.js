/* Toddle Enhancement Extension — the query channel and the write block (MAIN world, document_start).
 *
 * The extension reads Toddle with the teacher's own sign-in, which only
 * Toddle's page holds. This file is the one place that touches it:
 *
 *  1. It wraps fetch and remembers the GraphQL endpoint and the sign-in
 *     headers Toddle's own requests use, inside this closure only (never on
 *     window, never in storage). Toddle's requests go out and come back
 *     untouched.
 *  2. It runs a query for the extension, and only one of its own, word for
 *     word (queries.js `allowed()`), to Toddle's own API host, checked again
 *     on the very string it is sent to. The answer goes back on a private
 *     port, never on the window.
 *  3. It refuses any mutation on the query channel. The one exception is
 *     the gradebook's writes (issue 208): a grade, as Toddle's own gradebook
 *     saves it, from the gradebook's private handle only, while the
 *     teacher's "Edit grades" switch is on (runWrite).
 *
 * Everything it uses is captured before any page script runs. The
 * gradebook's grid patch is src/page-world/gradebook-grid.js, which takes this file's
 * private handle (the query runner, and Toddle's answers by operation
 * name) and removes it from window before any page script runs.
 */
(function () {
  "use strict";
  if (window.__GBX_HOOKED__ === true) return;
  window.__GBX_HOOKED__ = true;

  var S = {
    endpoint: null,
    headers: null,
  };

  /* What the query channel uses, taken now, before any page script runs:
     a page script that later replaces MessagePort's, MessageEvent's,
     Promise's, Response's or JSON's methods does not see or change what is
     said here. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var defineOwn = Object.defineProperty;
  var keysOf = Object.keys;
  var isArray = Array.isArray;
  var setProto = Object.setPrototypeOf;
  var stringify = JSON.stringify;
  var promiseThen = uncurry(Promise.prototype.then);
  var responseJson =
    typeof Response === "function" ? uncurry(Response.prototype.json) : null;
  var portPost =
    typeof MessagePort === "function"
      ? uncurry(MessagePort.prototype.postMessage)
      : null;
  var portClose =
    typeof MessagePort === "function"
      ? uncurry(MessagePort.prototype.close)
      : null;
  function eventGetter(name) {
    if (typeof MessageEvent !== "function") return null;
    var d = Object.getOwnPropertyDescriptor(MessageEvent.prototype, name);
    return d && d.get ? uncurry(d.get) : null;
  }
  var evData = eventGetter("data");
  var evPorts = eventGetter("ports");
  var evSource = eventGetter("source");
  var evOrigin = eventGetter("origin");
  /* oxlint-enable typescript/unbound-method */

  /* ================= 1. network capture ================= */
  var origFetch = window.fetch;
  /* queries.js's gate, as it was when this file loaded (before any page
     script): never looked up again on window. */
  var Q = Object.getOwnPropertyDescriptor(window, "__TEE_QUERIES_UNTRUSTED__")
    ? null
    : window.TEEQueries || null;
  var RequestCtor = typeof Request === "function" ? Request : null;
  var URLCtor = typeof URL === "function" ? URL : null;

  /** A fetch's address as one plain string, resolved against the page:
      a string, or a real Request's url; anything else is not looked at. */
  function urlOf(input) {
    var raw =
      typeof input === "string"
        ? input
        : RequestCtor && input instanceof RequestCtor
          ? input.url
          : "";
    if (typeof raw !== "string" || !raw || !URLCtor) return "";
    try {
      return new URLCtor(raw, window.location.href).href;
    } catch {
      return "";
    }
  }

  function normalize(h) {
    if (!h) return null;
    var o = {};
    try {
      if (typeof Headers !== "undefined" && h instanceof Headers)
        h.forEach(function (v, k) {
          o[k.toLowerCase()] = v;
        });
      else if (Array.isArray(h))
        h.forEach(function (p) {
          o[String(p[0]).toLowerCase()] = p[1];
        });
      else
        Object.keys(h).forEach(function (k) {
          o[k.toLowerCase()] = h[k];
        });
    } catch {
      return null;
    }
    return o;
  }
  function remember(h) {
    var n = normalize(h) || {};
    if (!n.authorization) return;
    var keep = [
      "authorization",
      "x-tod-source",
      "x-tod-lang",
      "x-tod-connection-id",
      "x-tod-lsn",
    ];
    var picked = { "content-type": "application/json" };
    keep.forEach(function (k) {
      if (n[k]) picked[k] = n[k];
    });
    S.headers = picked;
  }

  /* Toddle's own answers, by operation name, for src/page-world/gradebook-grid.js:
     read from a copy, never changed, after Toddle has its own. */
  var WATCH = Object.create(null); // operationName -> [fn(json, firstPage)]

  function watched(body) {
    if (!body) return null;
    var ops;
    try {
      ops = JSON.parse(body);
    } catch {
      return null;
    }
    var list = Array.isArray(ops) ? ops : [ops];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      var name =
        o && typeof o.operationName === "string" ? o.operationName : "";
      var fns = name && WATCH[name];
      if (fns)
        return {
          fns: fns,
          firstPage: list.some(function (x) {
            return (
              x &&
              x.operationName === name &&
              (!x.variables || !x.variables.after)
            );
          }),
        };
    }
    return null;
  }

  window.fetch = function (input, init) {
    var url = urlOf(input);
    /* Only Toddle's own API counts (queries.js): a request anywhere else is
       never taken as the endpoint, and its headers are never remembered.
       The endpoint is kept as the plain string that was checked. */
    var isGql = !!(url && Q && Q.isToddleGraphql(url));
    var bodyP = Promise.resolve(null);
    if (isGql) {
      if (!S.endpoint) S.endpoint = url;
      if (init && init.headers) remember(init.headers);
      else if (input && input.headers) remember(input.headers);
      if (init && typeof init.body === "string")
        bodyP = Promise.resolve(init.body);
      else if (input && typeof input !== "string" && input.clone)
        bodyP = input
          .clone()
          .text()
          .catch(function () {
            return null;
          });
    }
    var p = origFetch.apply(this, arguments);
    if (!isGql) return p;
    return p.then(function (res) {
      bodyP
        .then(function (body) {
          var w = watched(body);
          if (!w) return;
          res
            .clone()
            .text()
            .then(function (txt) {
              var j;
              try {
                j = JSON.parse(txt);
              } catch {
                return;
              }
              w.fns.forEach(function (fn) {
                try {
                  fn(j, w.firstPage);
                } catch {}
              });
            })
            .catch(function () {});
        })
        .catch(function () {
          /* reading Toddle's answer must never break Toddle's own
             request: a failure here leaves the page as Toddle drew it */
        });
      return res;
    });
  };

  /* A value as JSON, with nothing a page script can reach: no toJSON is
     looked up (arrays and objects are copied with no prototype), and only
     strings, finite numbers, booleans and null are kept. The gate has
     already checked the variables; this only makes sure that what is sent
     is what it checked. */
  function inert(v, depth) {
    if (
      v === null ||
      typeof v === "string" ||
      typeof v === "boolean" ||
      (typeof v === "number" && isFinite(v))
    )
      return v;
    if (!v || typeof v !== "object" || depth > 4) return null;
    var out, i;
    if (isArray(v)) {
      out = [];
      for (i = 0; i < v.length; i++)
        defineOwn(out, i, {
          value: inert(v[i], depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
    } else {
      out = {};
      var keys = keysOf(v);
      for (i = 0; i < keys.length; i++)
        defineOwn(out, keys[i], {
          value: inert(v[keys[i]], depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
    }
    setProto(out, null);
    return out;
  }

  /* One query, for the gradebook (on its port) or for the roster
     (src/toddle/roster.js, isolated world; on the port that came with the
     question). `reply` is given the answer once. */
  function runQuery(d, reply) {
    // read-only proxy: this extension never writes to Toddle
    if (
      /^\s*mutation\b/i.test(String(d.query || "")) ||
      /\bmutation\s*[\w(]/i.test(String(d.query || "").split("{")[0])
    ) {
      reply({ id: d.id, error: "mutations-blocked" });
      return;
    }
    /* Only the extension's own queries, word for word (queries.js). Any
       script in the page can post here; none can make this channel read
       anything the extension does not. */
    if (
      !Q ||
      typeof d.query !== "string" ||
      !Q.allowed(d.opName, d.query, d.variables)
    ) {
      reply({ id: d.id, error: "not-allowed" });
      return;
    }
    if (!S.headers || !S.endpoint || !responseJson) {
      reply({ id: d.id, error: "not-ready" });
      return;
    }
    /* Toddle's sign-in goes to Toddle's API only: checked again, on the
       very string it is sent to. */
    if (typeof S.endpoint !== "string" || !Q.isToddleGraphql(S.endpoint)) {
      reply({ id: d.id, error: "not-ready" });
      return;
    }
    /* The body is built from the checked strings and an inert copy of the
       checked variables, and the request's options have no prototype: a
       toJSON or a getter a page script put on Object.prototype can neither
       change what is sent (into a mutation, say) nor how. */
    var body =
      '{"operationName":' +
      stringify(d.opName) +
      ',"query":' +
      stringify(d.query) +
      ',"variables":' +
      stringify(inert(d.variables, 0)) +
      "}";
    var init = inert({ method: "POST", body: body }, 0);
    defineOwn(init, "headers", { value: S.headers, enumerable: true });
    var done = function (j) {
      reply({ id: d.id, result: j });
    };
    /* A request that never got an answer (a TypeError from fetch: a
       network failure, or an answer the browser threw away for having no
       CORS headers) is told apart by asking Toddle the smallest thing:
       Toddle answering that means this request was refused (`blocked`),
       not answering means Toddle cannot be reached (`offline`). */
    var failed = function (e) {
      if (e && e.name === "TypeError")
        probe(function (reachable) {
          reply({ id: d.id, error: reachable ? "blocked" : "offline" });
        });
      else reply({ id: d.id, error: String(e) });
    };
    try {
      promiseThen(
        origFetch(S.endpoint, init),
        function (r) {
          promiseThen(responseJson(r), done, failed);
        },
        failed,
      );
    } catch (e) {
      failed(e);
    }
  }

  /* Can Toddle's API be reached at all? One unnamed `{ __typename }`
     (read-only, nothing about anyone) to the endpoint already checked,
     with Toddle's own sign-in. Asked at most once per PROBE_MS: a page of
     failed requests waits on the same answer. */
  var PROBE_MS = 30 * 1000;
  var PROBE_BODY = '{"query":"query { __typename }"}';
  var probeAt = 0;
  var probeOk = false;
  var probeWaiting = null;
  function probe(cb) {
    if (probeWaiting) {
      probeWaiting.push(cb);
      return;
    }
    if (probeAt && Date.now() - probeAt < PROBE_MS) {
      cb(probeOk);
      return;
    }
    probeWaiting = [cb];
    var end = function (ok) {
      probeAt = Date.now();
      probeOk = ok;
      var all = probeWaiting;
      probeWaiting = null;
      for (var i = 0; i < all.length; i++) all[i](ok);
    };
    try {
      if (
        typeof S.endpoint !== "string" ||
        !Q ||
        !Q.isToddleGraphql(S.endpoint)
      )
        return end(false);
      var init = inert({ method: "POST", body: PROBE_BODY }, 0);
      defineOwn(init, "headers", { value: S.headers, enumerable: true });
      promiseThen(
        origFetch(S.endpoint, init),
        function (r) {
          end(!!r && r.ok === true);
        },
        function () {
          end(false);
        },
      );
    } catch {
      end(false);
    }
  }

  /* The gradebook's writes (issue 208): a grade, as Toddle's own gradebook
     saves it, and nothing else (queries.js allowedWrite, word for word).
     Off until the gradebook says the teacher's "Edit grades" switch is on
     (setWriting, on its private handle), and off again when it says so.
     Reached only through that handle: the window channel below can never
     write. */
  var writing = false;
  function runWrite(d, reply) {
    if (writing !== true) {
      reply({ id: d.id, error: "writes-off" });
      return;
    }
    if (
      !Q ||
      typeof Q.allowedWrite !== "function" ||
      typeof d.query !== "string" ||
      !Q.allowedWrite(d.opName, d.query, d.variables)
    ) {
      reply({ id: d.id, error: "not-allowed" });
      return;
    }
    if (!S.headers || !S.endpoint || !responseJson) {
      reply({ id: d.id, error: "not-ready" });
      return;
    }
    if (typeof S.endpoint !== "string" || !Q.isToddleGraphql(S.endpoint)) {
      reply({ id: d.id, error: "not-ready" });
      return;
    }
    var body =
      '{"operationName":' +
      stringify(d.opName) +
      ',"query":' +
      stringify(d.query) +
      ',"variables":' +
      stringify(inert(d.variables, 0)) +
      "}";
    var init = inert({ method: "POST", body: body }, 0);
    defineOwn(init, "headers", { value: S.headers, enumerable: true });
    var failed = function (e) {
      reply({ id: d.id, error: String(e) });
    };
    try {
      promiseThen(
        origFetch(S.endpoint, init),
        function (r) {
          promiseThen(
            responseJson(r),
            function (j) {
              reply({ id: d.id, result: j });
            },
            failed,
          );
        },
        failed,
      );
    } catch (e) {
      failed(e);
    }
  }

  /* src/page-world/gradebook-grid.js's handle, in this same world: taken and removed
     from window by it, before any page script runs (it is listed right
     after this file). Nothing on window a page could write to. */
  try {
    Object.defineProperty(window, "__TEE_QUERY_PRIVATE__", {
      configurable: true,
      value: Object.freeze({
        run: runQuery,
        write: runWrite,
        setWriting: function (on) {
          writing = on === true;
        },
        watch: function (opName, fn) {
          if (typeof opName !== "string" || typeof fn !== "function") return;
          (WATCH[opName] = WATCH[opName] || []).push(fn);
        },
      }),
    });
  } catch {}

  /* The window: the query channel only, for the roster
     (src/toddle/roster.js, in the extension's isolated world).
     The gradebook does not use it. */
  window.addEventListener("message", function (ev) {
    var d, port;
    try {
      /* evOrigin is the untampered getter; the plain read is the same
         check in a form static analysis recognises. Both must pass. */
      if (
        ev.origin !== window.location.origin ||
        evSource(ev) !== window ||
        evOrigin(ev) !== window.location.origin
      )
        return;
      d = evData(ev);
      port = evPorts(ev)[0];
    } catch {
      return;
    }
    if (!d || d.source !== "GBX_CONTENT" || d.type !== "GBX_QUERY") return;
    /* The answer goes back only on the port the asker sent with its
       question (a MessageChannel): no other script sees it. A script
       already listening can answer first on the same port
       (docs/security-review.md, "What the page world cannot promise"). No
       port, no answer. */
    if (!port) return;
    runQuery(d, function (payload) {
      try {
        portPost(port, payload);
        portClose(port);
      } catch {}
    });
  });
})();
