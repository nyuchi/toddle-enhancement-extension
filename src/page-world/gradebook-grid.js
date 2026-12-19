/* Toddle Enhancement Extension — the gradebook's canvas grid, page-world half (MAIN world, document_start).
 *
 * Toddle draws the gradebook body on a <canvas> (glide-data-grid), whose
 * cells, columns and callbacks live in React props in Toddle's own world.
 * This file is the part of the gradebook that can only run there:
 *
 *  1. It patches the grid's DataEditor render so the columns the gradebook
 *     (src/features/gradebook, in the extension's isolated world) hands it
 *     are spliced into the real canvas, with every index-based callback
 *     translated back to Toddle's own column indices, and draws a grade
 *     badge in those cells (a canvas cell renderer, called by the grid in
 *     this world: the one piece of drawing that cannot run anywhere else).
 *  2. It reads what only the page holds: the grid's column ids, the header
 *     cells' React keys (labelled for the gradebook's toggles), the cell
 *     under the pointer, and raw measurements of what the canvas laid out.
 *  3. It hands Toddle's own getGradebookAssignments answers to the
 *     gradebook as they came, and runs the gradebook's queries through
 *     src/page-world/hook.js's query channel (its private handle, taken here and
 *     removed from window before any page script runs).
 *  4. The flags' canvas half (src/page-world/flags-page.js) gets a private handle to
 *     add a cell transform and ask for a repaint.
 *
 * What the columns are, their cells and colours, whether the canvas took
 * them and when to look again, and which student a click is about by
 * email, are all the gradebook's, decided in the isolated world. It talks
 * to this file on a private MessageChannel handed over at document_start
 * (src/content/channels.ts); nothing goes on the window, but for the
 * student column's click, which the sidebar's page half hears.
 */
(function () {
  "use strict";
  /* src/page-world/hook.js's query channel, taken now and removed from window before
     any page script runs (hook.js is listed just before this file), and
     before anything here could stop early. */
  var QUERY = null;
  try {
    QUERY = window.__TEE_QUERY_PRIVATE__ || null;
    delete window.__TEE_QUERY_PRIVATE__;
  } catch {}

  if (window.__GBX_GRID__ === true) return;
  window.__GBX_GRID__ = true;

  var TRANSFORMS = []; // flags-page.js's cell transforms (private)
  /* the extension cell last clicked, for the cell editor's arrows */
  var LAST_CELL = null;
  /* A cell's box on screen from the grid's bounds, or null: four finite
     numbers, a sensible size. */
  function boxOf(b) {
    if (!b || typeof b !== "object") return null;
    var x = b.x,
      y = b.y,
      w = b.width,
      h = b.height;
    var ok = function (n) {
      return typeof n === "number" && isFinite(n);
    };
    if (!ok(x) || !ok(y) || !ok(w) || !ok(h)) return null;
    if (w <= 0 || h <= 0 || w > 2000 || h > 400) return null;
    return { x: x, y: y, w: w, h: h };
  }
  /* student email -> { id, name }, from the gradebook (isolated world),
     for the student column's click */
  var BY_EMAIL = Object.create(null);

  /* ================= the gradebook keeps its scroll ================= */

  /* What the extension does to the grid (a repaint, the sidebar opening
     from a click on a student) must never move it. A teacher who had
     scrolled down to a student, or across to a column, stays there: the
     grid's scroll and the page's are noted first and put back if they
     moved while nobody scrolled. A person's own scroll (wheel, keys, touch,
     a drag on the scrollbar) in that moment always wins. */
  var KEEP_MS = 600;
  var keeping = null;
  function scrollers() {
    var out = [];
    var all = document.querySelectorAll(".dvn-scroller");
    for (var i = 0; i < all.length; i++) out.push(all[i]);
    var el = document.scrollingElement || document.documentElement;
    if (el) out.push(el);
    return out;
  }
  function personScrolled() {
    if (keeping) keeping.cancelled = true;
  }
  try {
    ["wheel", "keydown", "touchmove", "pointerdown"].forEach(function (type) {
      window.addEventListener(type, personScrolled, {
        capture: true,
        passive: true,
      });
    });
  } catch {}
  function restore(k) {
    if (k.cancelled) return;
    for (var i = 0; i < k.saved.length; i++) {
      var s = k.saved[i];
      if (!s.el.isConnected) continue;
      if (s.el.scrollTop !== s.top) s.el.scrollTop = s.top;
      if (s.el.scrollLeft !== s.left) s.el.scrollLeft = s.left;
    }
  }
  function keepScroll(fn) {
    var k = { cancelled: false, saved: [] };
    scrollers().forEach(function (el) {
      k.saved.push({ el: el, top: el.scrollTop, left: el.scrollLeft });
    });
    /* the press that started this (a click) is over: only what follows
       counts as the person scrolling */
    keeping = k;
    var started = Date.now();
    function watch() {
      if (keeping !== k || k.cancelled) return;
      restore(k);
      if (Date.now() - started < KEEP_MS) requestAnimationFrame(watch);
      else if (keeping === k) keeping = null;
    }
    try {
      return fn();
    } finally {
      restore(k);
      requestAnimationFrame(watch);
    }
  }

  /* ================= the gradebook's student column -> the sidebar ================= */

  function isEmailText(s) {
    return (
      typeof s === "string" &&
      /^[^@\s"<>]+@[^@\s"<>]+\.[^@\s"<>]+$/.test(s.trim())
    );
  }

  /** The student a gradebook row is, from its student cell (column 0), as
      Toddle draws it: { kind: "custom", copyData: "<email>", data: {
      cellType: "studentV2", value: [{ title, subtext }], tooltip: <Toddle's
      own access point, props { id, userType: "student", name }> } }.
      In order: the tooltip's student id; an id on the cell; the email (the
      copyData, or the subtext), looked up in what the gradebook loaded. */
  function studentForCell(cell, byEmail) {
    if (!cell || typeof cell !== "object") return null;
    var d = cell.data && typeof cell.data === "object" ? cell.data : {};
    var v = (Array.isArray(d.value) && d.value[0]) || {};
    var name = String(v.title || v.label || v.text || "").trim();
    var tip = d.tooltip && d.tooltip.props;
    if (
      tip &&
      String(tip.userType).toLowerCase() === "student" &&
      /^\d{1,30}$/.test(String(tip.id))
    )
      return {
        id: String(tip.id),
        name: name || (typeof tip.name === "string" ? tip.name.trim() : ""),
      };
    var email = "";
    var cd = cell.copyData;
    if (isEmailText(cd)) email = cd.trim();
    else if (typeof cd === "string") {
      /* an older shape: the cell's data as JSON */
      try {
        var j = JSON.parse(cd);
        var jv = (j && j.value && j.value[0]) || {};
        if (!name) name = String(jv.title || jv.label || jv.text || "").trim();
        v = Object.assign({}, jv, v);
        if (!email && isEmailText(jv.subtext)) email = jv.subtext.trim();
        if (j && j.id != null) v.id = v.id != null ? v.id : j.id;
      } catch {}
    }
    var ids = [v.id, v.userId, v.studentId, d.id];
    for (var i = 0; i < ids.length; i++)
      if (ids[i] != null && /^\d{1,30}$/.test(String(ids[i])))
        return { id: String(ids[i]), name: name };
    if (!email && isEmailText(v.subtext)) email = v.subtext.trim();
    var hit = email && byEmail && byEmail[email.toLowerCase()];
    return hit ? { id: hit.id, name: name || hit.name } : null;
  }

  /** The same, from a copyData string alone (older callers and tests). */
  function studentForRow(copyData, byEmail) {
    return studentForCell({ copyData: copyData }, byEmail);
  }

  /* ---- reading a header cell's id (2b below) ---- */
  function fiberOf(el) {
    var k = Object.keys(el).filter(function (n) {
      return n.indexOf("__reactFiber") === 0;
    })[0];
    return (k && el[k]) || null;
  }
  function fiberKey(el) {
    var f = fiberOf(el);
    for (var i = 0; f && i < 4; i++, f = f.return)
      if (f.key != null) return String(f.key);
    return null;
  }
  /* Plain values in the props of the cell's first few fibers: strings and
     numbers, and the `id` of an object prop, one level down. */
  function propValues(el) {
    var out = [];
    var f = fiberOf(el);
    for (var i = 0; f && i < 4; i++, f = f.return) {
      var p = f.memoizedProps;
      if (!p || typeof p !== "object") continue;
      var keys = Object.keys(p).slice(0, 30);
      for (var j = 0; j < keys.length; j++) {
        var v = p[keys[j]];
        if (typeof v === "string" || typeof v === "number") out.push(String(v));
        else if (v && typeof v === "object" && !Array.isArray(v)) {
          var id = v.id;
          if (typeof id === "string" || typeof id === "number")
            out.push(String(id));
        }
      }
    }
    return out;
  }
  var TOOL_COL = /^\d{1,30}__evaluationStatus__[A-Za-z0-9_-]{1,80}$/;
  function aidOf(c, aids, how) {
    var key = fiberKey(c);
    if (key && /^\d+$/.test(key)) {
      /* counted only for an assignment Toddle's list holds (a total
         column's cell is keyed by digits too) */
      if (aids[key] === 1) how.key++;
      return key;
    }
    var vals = propValues(c);
    for (var i = 0; i < vals.length; i++)
      if (aids[vals[i]] === 1) {
        how.props++;
        return vals[i];
      }
    return null;
  }
  function colOf(c, how) {
    var key = fiberKey(c);
    if (key && key.indexOf("__evaluationStatus__") > 0) {
      how.key++;
      return key;
    }
    var vals = propValues(c);
    for (var i = 0; i < vals.length; i++)
      if (TOOL_COL.test(vals[i])) {
        how.props++;
        return vals[i];
      }
    return null;
  }
  /* A few of a row's keys as they are, for the gradebook to mask: what
     the format is now. */
  function sampleKeys(cells) {
    var seen = [];
    for (var i = 0; i < cells.length && seen.length < 6; i++) {
      var k = fiberKey(cells[i]);
      k = k == null ? "<none>" : k.slice(0, 80);
      if (seen.indexOf(k) === -1) seen.push(k);
    }
    return seen;
  }

  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__({
      studentForCell: studentForCell,
      studentForRow: studentForRow,
      emailForRow: emailForRow,
      rowKeys: rowKeys,
      aidOf: aidOf,
      colOf: colOf,
      sampleKeys: sampleKeys,
      cellText: cellText,
      studentName: studentName,
    });
    return;
  }

  /* The student sidebar's page half (src/page-world/student-sidebar.js, listed later
     at document_start) takes this handle and removes it from window before
     any page script runs, and gives back two things: whether the sidebar
     takes clicks on this page now, and how to open it for a student.
     Nothing goes on the window either way. */
  var SIDEBAR = null;
  try {
    Object.defineProperty(window, "__TEE_STUDENT_CLICKS__", {
      configurable: true,
      value: Object.freeze({
        use: function (on, open) {
          if (SIDEBAR || typeof on !== "function" || typeof open !== "function")
            return;
          SIDEBAR = { on: on, open: open };
        },
      }),
    });
  } catch {}

  function sidebarOn() {
    try {
      return !!(SIDEBAR && SIDEBAR.on() === true);
    } catch {
      return false;
    }
  }

  /* A click on the student column (original column 0): with the sidebar
     on, the sidebar opens for that student (student-sidebar.js, through
     the handle above)
     instead of Toddle's own handling of that cell. Every other cell goes to
     Toddle as before. */
  /* With the sidebar on, hovering the student column does not open
     Toddle's small popover (as everywhere else); a click opens the sidebar. */
  /* ================= a student's flag icons are Toddle's ================= */

  /* A click (or hover) on a student's flag icons in the student column is
     Toddle's: its own flag popup opens, as without the extension. The rest
     of the cell opens the sidebar. The canvas has no elements to hit, so
     where Toddle drew each row's icons is noted as it draws them: the last
     small images or sprites its renderer draws in a cell that has flags, as
     many as the cell has flags, relative to the cell. Concealed flags are
     not drawn, so nothing is noted and a click there is the sidebar's. */
  var ICONS = Object.create(null); // row -> [{ x, y, w, h }]
  var ICON_MAX = 32; // px: bigger is a photo or a name, not a flag icon
  function iconCount(cell) {
    var d = cell && cell.data;
    if (!d || typeof d !== "object") return 0;
    if (Array.isArray(d.alertIcons) && d.alertIcons.length)
      return d.alertIcons.length;
    var v = d.value;
    if (
      Array.isArray(v) &&
      v[0] &&
      typeof v[0] === "object" &&
      Array.isArray(v[0].alertIcons)
    )
      return v[0].alertIcons.length;
    return 0;
  }
  function drawWithIcons(draw, self, all) {
    var args = all[0];
    /* the student column only (original indices here) */
    if (!args || args.col !== 0 || typeof args.row !== "number")
      return draw.apply(self, all);
    var n = 0;
    try {
      n = iconCount(args.cell);
    } catch {}
    if (!n) {
      delete ICONS[args.row];
      return draw.apply(self, all);
    }
    var rect = args.rect || { x: 0, y: 0 };
    var seen = [];
    function note(x, y, w, h) {
      if (
        typeof x === "number" &&
        typeof y === "number" &&
        w > 0 &&
        h > 0 &&
        w <= ICON_MAX &&
        h <= ICON_MAX
      )
        seen.push({ x: x - rect.x, y: y - rect.y, w: w, h: h });
    }
    var ctx = args.ctx;
    var hadOwn = false,
      ownDraw = null,
      next = all;
    try {
      if (ctx && typeof ctx.drawImage === "function") {
        hadOwn = Object.prototype.hasOwnProperty.call(ctx, "drawImage");
        ownDraw = ctx.drawImage;
        var protoDraw = ctx.drawImage;
        ctx.drawImage = function (img, a, b, c, d, e, f, g, h) {
          try {
            if (arguments.length >= 9) note(e, f, g, h);
            else if (arguments.length >= 5) note(a, b, c, d);
            else if (img) note(a, b, img.width, img.height);
          } catch {}
          return protoDraw.apply(this, arguments);
        };
      }
      var sm = args.spriteManager;
      if (sm && typeof sm.drawSprite === "function") {
        var mine = Object.create(sm);
        mine.drawSprite = function (sprite, variant, c2, x, y, size) {
          try {
            note(x, y, size, size);
          } catch {}
          return sm.drawSprite.apply(sm, arguments);
        };
        next = [Object.assign({}, args, { spriteManager: mine })].concat(
          [].slice.call(all, 1),
        );
      }
    } catch {}
    try {
      return draw.apply(self, next);
    } finally {
      try {
        if (ctx) {
          if (hadOwn) ctx.drawImage = ownDraw;
          else delete ctx.drawImage;
        }
      } catch {}
      if (seen.length >= n) ICONS[args.row] = seen.slice(seen.length - n);
      else delete ICONS[args.row];
    }
  }
  function trackIcons(list) {
    if (!Array.isArray(list)) return list;
    if (G.tiSrc === list && G.tiOut) return G.tiOut;
    G.tiSrc = list;
    G.tiOut = list.map(function (r) {
      if (!r || typeof r !== "object" || typeof r.draw !== "function") return r;
      var w = Object.assign({}, r);
      w.draw = function () {
        return drawWithIcons(r.draw, this, arguments);
      };
      return w;
    });
    return G.tiOut;
  }
  /* Is this click or hover on a flag icon Toddle drew in that row? */
  function onFlagIcon(row, ev) {
    var hits = ICONS[row];
    if (!hits || !ev) return false;
    var x = ev.localEventX,
      y = ev.localEventY;
    if (typeof x !== "number" || typeof y !== "number") return false;
    var pad = 3;
    return hits.some(function (r) {
      return (
        x >= r.x - pad &&
        x <= r.x + r.w + pad &&
        y >= r.y - pad &&
        y <= r.y + r.h + pad
      );
    });
  }

  function withStudentHover(handler, toOrig) {
    if (typeof handler !== "function") return handler;
    return function (args) {
      try {
        if (
          sidebarOn() &&
          args &&
          args.location &&
          toOrig(args.location[0]) === 0 &&
          !onFlagIcon(args.location[1], args)
        )
          return;
      } catch {}
      return handler.apply(this, arguments);
    };
  }

  function withStudentClick(handler, origGetCell, toOrig) {
    return function (cell, ev) {
      try {
        if (
          sidebarOn() &&
          cell &&
          toOrig(cell[0]) === 0 &&
          cell[1] >= 0 &&
          !onFlagIcon(cell[1], ev) &&
          typeof origGetCell === "function"
        ) {
          var st = studentForCell(origGetCell([0, cell[1]]), BY_EMAIL);
          if (st) {
            /* ours, instead of Toddle's small popover (even if opening
               fails: never both) */
            keepScroll(function () {
              try {
                SIDEBAR.open(st.id, st.name);
              } catch {}
            });
            return;
          }
        }
      } catch {}
      if (typeof handler === "function") return handler.apply(this, arguments);
    };
  }

  /* ================= the gradebook's private channel ================= */

  /* What the gradebook's channel uses, taken now, before any page script
     runs: a page script that later replaces MessagePort's or MessageEvent's
     methods does not see or change what is said here. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var portPost =
    typeof MessagePort === "function"
      ? uncurry(MessagePort.prototype.postMessage)
      : null;
  var dataGetter =
    typeof MessageEvent === "function"
      ? Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data")
      : null;
  var evData = dataGetter && dataGetter.get ? uncurry(dataGetter.get) : null;
  /* oxlint-enable typescript/unbound-method */

  /* src/content/channels.ts (build/content/start.js: the extension's
     isolated world, listed after this file in the manifest) dispatches
     this event once, synchronously, at document_start, before Toddle's own
     scripts run. The first port is the only one taken, and the listener
     goes after the first task either way, so a port offered later is never
     taken. Everything the gradebook and this file say to each other goes
     on it, its query answers included: nothing is posted on the window, so
     a script that arrives later can neither overhear it, nor answer first,
     nor paint columns into the grid. One that was in this window first can
     (a same-origin opener: docs/security-review.md, "What the page world
     cannot promise"), so the gradebook reads everything it hears as data. */
  var GB_PORT = null;
  function takeGradebookPort(ev) {
    window.removeEventListener("tee-gradebook-port", takeGradebookPort, true);
    var p = ev && ev.ports && ev.ports[0];
    if (GB_PORT || !p || !portPost) return;
    GB_PORT = p;
    GB_PORT.onmessage = hearGradebook;
  }
  window.addEventListener("tee-gradebook-port", takeGradebookPort, true);
  setTimeout(function () {
    window.removeEventListener("tee-gradebook-port", takeGradebookPort, true);
  }, 0);

  /* To the gradebook, on its port only. */
  function post(type, payload) {
    if (!GB_PORT) return;
    try {
      portPost(GB_PORT, {
        source: "GBX_PAGE",
        type: type,
        payload: payload || {},
      });
    } catch {}
  }

  function hearGradebook(ev) {
    var d = null;
    try {
      d = evData ? evData(ev) : null;
    } catch {}
    if (!d || typeof d !== "object" || d.source !== "GBX_CONTENT") return;
    if (d.type === "GBX_QUERY") {
      if (!QUERY) {
        post("GBX_ANSWER", { id: d.id, error: "not-ready" });
        return;
      }
      QUERY.run(d, function (answer) {
        try {
          portPost(GB_PORT, {
            source: "GBX_PAGE",
            type: "GBX_ANSWER",
            payload: answer,
          });
        } catch {}
      });
      return;
    }
    /* the gradebook's writes (issue 208), on this port only: whether the
       teacher's "Edit grades" switch is on, and one grade to save */
    if (d.type === "GBX_WRITING") {
      if (QUERY && QUERY.setWriting) QUERY.setWriting(d.on === true);
      return;
    }
    if (d.type === "GBX_WRITE") {
      if (!QUERY || !QUERY.write) {
        post("GBX_ANSWER", { id: d.id, error: "not-ready" });
        return;
      }
      QUERY.write(d, function (answer) {
        try {
          portPost(GB_PORT, {
            source: "GBX_PAGE",
            type: "GBX_ANSWER",
            payload: answer,
          });
        } catch {}
      });
      return;
    }
    hearGrid(d);
  }

  /* ================= Toddle's own list of assessments ================= */

  /* Toddle's getGradebookAssignments answers, as they came (src/page-world/hook.js
     reads a copy, after Toddle has its own), for the gradebook to read:
     the pages since the last first page, kept so a gradebook that asks
     again (GBX_PING) hears them again. What they mean is the gradebook's
     (src/toddle/gradebook/bridge.ts). */
  var PAGES = [];
  /* An answer that holds no list (an error, an empty reply) changes
     nothing: the list the gradebook has stays. */
  function holdsList(json) {
    var list = Array.isArray(json) ? json : [json];
    return list.some(function (one) {
      var a = one && one.data && one.data.node && one.data.node.assignments;
      return !!(a && Array.isArray(a.edges));
    });
  }
  /* answers that held no list: how many, and the field names Toddle's
     node had instead (names only), for the compatibility check */
  var BAD_PAGES = { count: 0, fields: [] };
  if (QUERY)
    QUERY.watch("getGradebookAssignments", function (json, firstPage) {
      if (!holdsList(json)) {
        BAD_PAGES.count++;
        try {
          var one = Array.isArray(json) ? json[0] : json;
          var node = one && one.data && one.data.node;
          BAD_PAGES.fields =
            node && typeof node === "object"
              ? Object.keys(node).slice(0, 20)
              : [];
        } catch {}
        return;
      }
      if (firstPage) PAGES = [];
      PAGES.push(json);
      post("GBX_ASSIGNMENT_PAGES", { pages: PAGES });
    });

  /* ================= 2. grid patch ================= */
  var G = {
    patched: false,
    type: null,
    orig: null,
    groups: [], // [{afterColumnId, assignmentId, toolType, columns:[{key,title,width}]}]
    cells: {}, // colKey -> email -> {t,bg,fg}
    known: {}, // every student key the cells hold (emailForRow)
    hoverKey: null, // injected cell currently hovered (for the content-script tooltip)
    curL: null, // layout of the latest render (read by wrapped custom renderers)
    curBack: null,
    crSrc: null, // Toddle's customRenderers array we last wrapped ...
    crOut: null, // ... and the wrapped copy
    tiSrc: null, // Toddle's customRenderers array whose flag icons we last tracked ...
    tiOut: null, // ... and the tracking copy handed to the grid
    lastColumns: null,
    lastSig: null,
    baseWidth: null,
    sig: "",
    setSeq: 0,
    lastError: null,
    status: null, // { names: { red: {bg, fg}, … }, hexFg, headerBg } from the gradebook
  };

  function findGridType() {
    var host = document.querySelector('[class*="gdg-"]');
    if (!host) return null;
    var k = null,
      keys = Object.keys(host);
    for (var i = 0; i < keys.length; i++)
      if (keys[i].indexOf("__reactFiber") === 0) {
        k = keys[i];
        break;
      }
    if (!k) return null;
    var f = host[k],
      outer = null;
    for (var n = 0; n < 24 && f; n++) {
      var p = f.memoizedProps || {};
      if (Array.isArray(p.columns) && typeof p.getCellContent === "function")
        outer = f;
      f = f.return;
    }
    if (!outer || !outer.type || typeof outer.type.render !== "function")
      return null;
    return outer.type;
  }

  /* Each injected group anchors right after one exact Toddle column id, e.g.
     `<assignmentId>__evaluationStatus__<toolId>_<TOOL_TYPE>` or
     `<assignmentId>__evaluationStatus__learningGoals`. */
  function isAnchor(id, grp) {
    return !!grp.afterColumnId && String(id || "") === grp.afterColumnId;
  }

  /* Build the injected column list plus index translation tables. */
  function buildLayout(cols) {
    var out = [],
      newToOrig = [],
      keyAt = {},
      anchorAt = {};
    for (var i = 0; i < cols.length; i++) {
      out.push(cols[i]);
      newToOrig.push(i);
      for (var g = 0; g < G.groups.length; g++) {
        var grp = G.groups[g];
        if (!isAnchor(cols[i].id, grp)) continue;
        for (var c = 0; c < grp.columns.length; c++) {
          var col = grp.columns[c];
          anchorAt[out.length] = i;
          keyAt[out.length] = col.key;
          out.push({
            id: "gbx__" + col.key,
            title: col.title,
            width: col.width || 92,
            /* the header colour comes with the statuses (src/tokens/gradebook.ts
               CANVAS_STATUS.headerBg, Mzizi's); none set, Toddle's own */
            themeOverride:
              G.status && typeof G.status.headerBg === "string"
                ? { bgHeader: G.status.headerBg }
                : undefined,
          });
          newToOrig.push(-1);
        }
      }
    }
    var origToNew = [];
    for (var j = 0; j < newToOrig.length; j++)
      if (newToOrig[j] >= 0) origToNew[newToOrig[j]] = j;
    return {
      columns: out,
      newToOrig: newToOrig,
      origToNew: origToNew,
      keyAt: keyAt,
      anchorAt: anchorAt,
    };
  }

  /* Toddle's own submission-status colour for a student/assessment lives on
     its tool cell as data.styles.backgroundColor (a colour NAME), derived
     by Toddle from submission state and due date. The injected cells copy
     it from their anchor cell to stay in step with the row. What each name
     is drawn as is the gradebook's (src/tokens/gradebook.ts), sent with
     the columns: this only looks it up. */
  function toddleStatus(cell) {
    var name =
      cell && cell.data && cell.data.styles && cell.data.styles.backgroundColor;
    if (typeof name !== "string") return null;
    var st = G.status;
    if (st && Object.prototype.hasOwnProperty.call(st.names, name))
      return st.names[name];
    if (st && /^#[0-9a-f]{3,8}$/i.test(name)) return { bg: name, fg: st.hexFg };
    return null; // e.g. CSS variables: canvas cannot use them
  }

  /* A visible range in injected-column space -> the same range over Toddle's
     own columns (Toddle compares it against its own column list). */
  function origRange(L, range) {
    if (!range || typeof range.x !== "number") return range;
    var end = range.x + Math.max(0, (range.width || 0) - 1),
      s = -1,
      e = -1;
    for (var j = range.x; j <= end && j < L.newToOrig.length; j++) {
      if (L.newToOrig[j] >= 0) {
        if (s < 0) s = L.newToOrig[j];
        e = L.newToOrig[j];
      }
    }
    if (s < 0) {
      // only injected columns in view
      for (var k = range.x; k >= 0; k--)
        if (L.newToOrig[k] >= 0) {
          s = e = L.newToOrig[k];
          break;
        }
      if (s < 0) return range;
    }
    return Object.assign({}, range, { x: s, width: e - s + 1 });
  }

  /* Wrapped once per renderer list so identity stays stable across renders;
     the wrappers read the CURRENT layout at call time. */
  function wrapRenderers(list) {
    if (G.crSrc === list && G.crOut) return G.crOut;
    G.crSrc = list;
    G.crOut = list.map(function (r) {
      if (!r || typeof r !== "object") return r;
      var w = Object.assign({}, r);
      if (typeof r.draw === "function") {
        w.draw = function (args) {
          var b = G.curBack,
            rest = [].slice.call(arguments, 1);
          if (b && args && typeof args.col === "number")
            args = Object.assign({}, args, { col: b(args.col) });
          return r.draw.apply(this, [args].concat(rest));
        };
      }
      if (typeof r.onClick === "function") {
        w.onClick = function (args) {
          var b = G.curBack,
            rest = [].slice.call(arguments, 1);
          if (b && args && args.location) {
            if (G.curL && G.curL.keyAt[args.location[0]] !== undefined)
              return undefined;
            args = Object.assign({}, args, {
              location: [b(args.location[0]), args.location[1]],
            });
          }
          return r.onClick.apply(this, [args].concat(rest));
        };
      }
      return w;
    });
    return G.crOut;
  }

  /* The grade badge: the level's text in a rounded box of its grade scale
     colour, inside the cell's submission-status colour. A custom cell for
     the canvas (glide-data-grid's customRenderers), added beside Toddle's
     own renderers and matched only on our own cells. */
  var BADGE_KIND = "gbx-grade-badge";
  function isHex(c) {
    return typeof c === "string" && /^#[0-9a-f]{6}$/.test(c);
  }
  var BADGE = {
    kind: "custom",
    isMatch: function (cell) {
      return !!(cell && cell.data && cell.data.kind === BADGE_KIND);
    },
    draw: function (args, cell) {
      var ctx = args && args.ctx,
        r = args && args.rect,
        d = cell && cell.data;
      if (!ctx || !r || !d || !isHex(d.bg) || !isHex(d.ink)) return false;
      var th = args.theme || {};
      var pad =
        typeof th.cellHorizontalPadding === "number"
          ? th.cellHorizontalPadding
          : 8;
      var text = String(d.text || "");
      ctx.save();
      if (th.baseFontFull) ctx.font = "600 " + th.baseFontFull;
      var room = Math.max(0, r.width - pad * 2);
      var w = Math.min(room, Math.ceil(ctx.measureText(text).width) + 12);
      var h = Math.min(22, Math.max(0, r.height - 8));
      var x = r.x + pad,
        y = r.y + (r.height - h) / 2;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, 4);
      else ctx.rect(x, y, w, h);
      ctx.fillStyle = d.bg;
      ctx.fill();
      ctx.fillStyle = d.ink;
      ctx.textBaseline = "middle";
      ctx.fillText(text, x + 6, y + h / 2, Math.max(0, w - 12));
      ctx.restore();
      return true;
    },
  };
  /* Toddle's renderers and the badge, as one list that keeps its identity
     while Toddle's does (the grid re-measures on a new list). */
  function withBadge(list) {
    if (G.badgeSrc === list && G.badgeOut) return G.badgeOut;
    G.badgeSrc = list;
    G.badgeOut = list.concat([BADGE]);
    return G.badgeOut;
  }

  /* Every key a row's student cell gives, best first: an email; what is
     under the name (the email, or the student ID where the school shows
     that instead); and "id:<Toddle id>" from the cell's tooltip. The
     gradebook keys each student's cells by all three (model.ts
     inlineGroups), so a row matches whichever of them it has. */
  function rowKeys(c) {
    var out = [];
    function add(s) {
      if (typeof s !== "string") return;
      s = s.trim().toLowerCase();
      if (s && out.indexOf(s) === -1) out.push(s);
    }
    if (!c || typeof c !== "object") return out;
    if (isEmailText(c.copyData)) add(c.copyData);
    var d = c.data && typeof c.data === "object" ? c.data : {};
    add(Array.isArray(d.value) && d.value[0] ? d.value[0].subtext : "");
    try {
      var j = JSON.parse(c.copyData); // an older shape: the cell as JSON
      add(j && j.value && j.value[0] ? j.value[0].subtext : "");
    } catch {}
    var tip = d.tooltip && d.tooltip.props;
    if (
      tip &&
      String(tip.userType).toLowerCase() === "student" &&
      /^\d{1,30}$/.test(String(tip.id))
    )
      add("id:" + String(tip.id));
    return out;
  }

  /* The row's key: the first of its keys the gradebook has cells for, else
     its first key. */
  function emailForRow(origGetCell, row, cache) {
    if (cache[row] !== undefined) return cache[row];
    var keys = [];
    try {
      keys = rowKeys(origGetCell([0, row]));
    } catch {}
    var known = (G && G.known) || {};
    var v = keys[0] || "";
    for (var i = 0; i < keys.length; i++)
      if (known[keys[i]]) {
        v = keys[i];
        break;
      }
    cache[row] = v;
    return v;
  }

  /* ================= the score columns, for the export ================= */
  /* A class with no rubric or checklist to expand still shows scores,
     grades and totals in Toddle's grid (issue 225). The export reads them
     as the grid shows them: Toddle's own column list and cell contents,
     text only, from the grid's own props. Nothing on the page changes. */
  var TOOL_COLUMN = /__evaluationStatus__/;
  var MAX_SCORE_ROWS = 1000;
  var MAX_SCORE_COLS = 200;
  function shownText(v) {
    if (typeof v === "number" && isFinite(v)) return String(v);
    if (typeof v !== "string") return null;
    var t = v.trim();
    /* a cell's data as JSON is not what the grid shows */
    if (/^[[{]/.test(t)) return null;
    return t.slice(0, 200);
  }
  /** What a grid cell shows, as text: its displayData, its data, its first
      value's title, or its copyData, the first that is plain text. */
  function cellText(c) {
    if (!c || typeof c !== "object") return "";
    var t = shownText(c.displayData);
    if (t === null) t = shownText(c.data);
    if (t === null && c.data && typeof c.data === "object") {
      var v = Array.isArray(c.data.value) ? c.data.value[0] : null;
      if (v && typeof v === "object")
        t = shownText(v.title) || shownText(v.label) || shownText(v.text);
      if (t === null) t = shownText(c.data.displayData);
    }
    if (t === null) t = shownText(c.copyData);
    return t === null ? "" : t;
  }
  function studentName(c) {
    var d = c && c.data && typeof c.data === "object" ? c.data : {};
    var v = (Array.isArray(d.value) && d.value[0]) || {};
    var n = String(v.title || v.label || v.text || "").trim();
    return n.slice(0, 200);
  }
  /** Every column of Toddle's grid but the student and the tool columns,
      with what each row shows in it; null where there is no grid. */
  function readScores() {
    var fs = gridFibers();
    var p = fs && fs.outer && fs.outer.memoizedProps;
    if (
      !p ||
      !Array.isArray(p.columns) ||
      typeof p.getCellContent !== "function"
    )
      return null;
    var get = p.getCellContent;
    var cols = [];
    p.columns.forEach(function (c, i) {
      var id = String((c && c.id) || "");
      if (i === 0 || TOOL_COLUMN.test(id) || id.indexOf("gbx__") === 0) return;
      if (cols.length >= MAX_SCORE_COLS) return;
      cols.push({
        i: i,
        id: id.slice(0, 120),
        title: c && typeof c.title === "string" ? c.title.slice(0, 200) : "",
      });
    });
    var n = typeof p.rows === "number" && p.rows > 0 ? p.rows : 0;
    var rows = [];
    for (var r = 0; r < Math.min(n, MAX_SCORE_ROWS); r++) {
      var sc = null;
      try {
        sc = get([0, r]);
      } catch {}
      var keys = rowKeys(sc);
      rows.push({
        key: keys[0] || "",
        name: studentName(sc),
        cells: cols.map(function (c) {
          try {
            return cellText(get([c.i, r]));
          } catch {
            return "";
          }
        }),
      });
    }
    return {
      columns: cols.map(function (c) {
        return { id: c.id, title: c.title };
      }),
      rows: rows,
    };
  }

  function patchGrid() {
    if (G.patched) return true;
    var type = findGridType();
    if (!type) return false;
    G.type = type;
    G.orig = type.render;
    var orig = G.orig;

    type.render = function (props, ref) {
      try {
        reportColumns(props.columns);
      } catch {}
      var transforms = TRANSFORMS;
      function same(x) {
        return x;
      }
      /* Nothing injected: Toddle's grid as it is, but for the student
         column's click. */
      function plain() {
        return orig(
          Object.assign({}, props, {
            onCellClicked: withStudentClick(
              props.onCellClicked,
              props.getCellContent,
              same,
            ),
            onItemHovered: withStudentHover(props.onItemHovered, same),
            customRenderers: trackIcons(props.customRenderers),
          }),
          ref,
        );
      }
      if (!G.groups.length && !transforms.length) return plain();
      try {
        var L = buildLayout(props.columns || []);
        if (
          L.columns.length === (props.columns || []).length &&
          !transforms.length
        )
          return plain();
        var rowCache = {};
        var origGetCell = props.getCellContent;

        function back(x) {
          // new index -> original index
          var o = L.newToOrig[x];
          return o === undefined ? x : o;
        }
        function fwd(x) {
          // original index -> new index
          var n = L.origToNew[x];
          return n === undefined ? x : n;
        }

        var next = Object.assign({}, props);
        next.columns = L.columns;
        G.curL = L;
        G.curBack = back;

        /* Toddle's custom cell renderers read `args.location` (onClick -> which
           tool's side panel to open) and `args.col` (draw -> which cell shows the
           open icon popover), so they must see ORIGINAL indices too. */
        /* this grid draws custom cells: the grade badge can be one */
        var canBadge = Array.isArray(props.customRenderers);
        if (canBadge)
          next.customRenderers = withBadge(
            wrapRenderers(trackIcons(props.customRenderers)),
          );
        if (typeof props.onMouseMove === "function") {
          next.onMouseMove = function (args) {
            if (args && args.location) {
              if (L.keyAt[args.location[0]] !== undefined) return;
              return props.onMouseMove(
                Object.assign({}, args, {
                  location: [back(args.location[0]), args.location[1]],
                }),
              );
            }
            return props.onMouseMove(args);
          };
        }
        if (typeof props.onVisibleRegionChanged === "function") {
          next.onVisibleRegionChanged = function (range) {
            var rest = [].slice.call(arguments, 1),
              r2 = range;
            try {
              r2 = origRange(L, range);
            } catch {
              r2 = range;
            }
            return props.onVisibleRegionChanged.apply(this, [r2].concat(rest));
          };
        }
        if (typeof props.onPaste === "function") {
          next.onPaste = function (target, values) {
            if (target && L.keyAt[target[0]] !== undefined) return false;
            return props.onPaste(
              target ? [back(target[0]), target[1]] : target,
              values,
            );
          };
        }

        next.getCellContent = function (cell) {
          var c = cell[0],
            r = cell[1];
          var key = L.keyAt[c];
          if (key !== undefined) {
            var email = emailForRow(origGetCell, r, rowCache);
            var v = (G.cells[key] || {})[email];
            if (!v)
              return {
                kind: "text",
                data: "",
                displayData: "",
                allowOverlay: false,
                readonly: true,
              };
            var bg = v.bg,
              fg = v.fg;
            /* a change not saved yet keeps its own colour: never read as a
               submission status */
            if (v.pending !== true)
              try {
                var ts = toddleStatus(origGetCell([L.anchorAt[c], r]));
                if (ts) {
                  bg = ts.bg;
                  if (!v.empty) fg = ts.fg;
                }
              } catch {}
            /* A level with a grade scale colour: in a badge of it, drawn by
               BADGE, only where this grid takes custom renderers at all.
               Anywhere else it is the plain text it always was. */
            if (canBadge && isHex(v.badge) && isHex(v.ink))
              return {
                kind: "custom",
                data: {
                  kind: BADGE_KIND,
                  text: String(v.t),
                  bg: v.badge,
                  ink: v.ink,
                },
                copyData: String(v.t),
                allowOverlay: false,
                readonly: true,
                themeOverride: { bgCell: bg, textDark: fg, textMedium: fg },
              };
            return {
              kind: "text",
              data: v.t,
              displayData: v.t,
              allowOverlay: false,
              readonly: true,
              themeOverride: { bgCell: bg, textDark: fg, textMedium: fg },
            };
          }
          var oc = back(c);
          var out = origGetCell([oc, r]);
          // Extension point: other page-world modules (e.g. flags) may rewrite
          // ORIGINAL Toddle cells. Each fn(cell, origCol, row, colId) returns a cell.
          for (var ti = 0; ti < transforms.length; ti++) {
            try {
              var colId = props.columns[oc] && props.columns[oc].id;
              out = transforms[ti](out, oc, r, colId) || out;
            } catch {}
          }
          return out;
        };

        next.onCellClicked = withStudentClick(
          function (cell, ev) {
            /* one of the extension's columns: which, and whose, for the
               gradebook's column editor (issue 208); Toddle hears nothing */
            if (L.keyAt[cell[0]] !== undefined) {
              var ck = L.keyAt[cell[0]];
              var cEmail = emailForRow(origGetCell, cell[1], rowCache);
              /* where the cell is on screen, as the grid says (client
                 pixels), for the editor drawn on it: numbers only */
              var box = boxOf(ev && ev.bounds);
              if (typeof ck === "string" && cEmail) {
                /* the up and down arrows in that editor: the student in
                   the row above or below, in the grid's own order */
                LAST_CELL = {
                  key: ck,
                  row: cell[1],
                  rows: typeof props.rows === "number" ? props.rows : 0,
                  box: box,
                  emailAt: function (r) {
                    return emailForRow(origGetCell, r, rowCache);
                  },
                };
                post("GBX_CELL_CLICK", { key: ck, email: cEmail, box: box });
              }
              return;
            }
            if (typeof props.onCellClicked === "function")
              return props.onCellClicked([back(cell[0]), cell[1]], ev);
          },
          origGetCell,
          back,
        );
        if (typeof props.onItemHovered === "function" || G.groups.length) {
          next.onItemHovered = function (args) {
            var hk =
              args && args.location ? L.keyAt[args.location[0]] : undefined;
            /* Only a real cell: the canvas runs on below the last row, and a
               hover there is "out-of-bounds", not the last row's cell. */
            var onCell =
              args &&
              (args.kind === undefined || args.kind === "cell") &&
              args.location &&
              args.location[1] >= 0 &&
              args.location[1] < (props.rows == null ? Infinity : props.rows);
            if (hk !== undefined && onCell) {
              var hEmail = emailForRow(origGetCell, args.location[1], rowCache);
              var sig = hk + "|" + hEmail;
              if (G.hoverKey !== sig) {
                G.hoverKey = sig;
                post("GBX_HOVER", { key: hk, email: hEmail });
              }
              return;
            }
            if (G.hoverKey) {
              G.hoverKey = null;
              post("GBX_HOVER", {});
            }
            if (typeof props.onItemHovered !== "function") return;
            if (
              sidebarOn() &&
              args &&
              args.location &&
              back(args.location[0]) === 0 &&
              !onFlagIcon(args.location[1], args)
            )
              return; // the student column: no small popover on hover
            if (args && args.location) {
              var a2 = Object.assign({}, args, {
                location: [back(args.location[0]), args.location[1]],
              });
              return props.onItemHovered(a2);
            }
            return props.onItemHovered(args);
          };
        }
        if (typeof props.onCellsEdited === "function") {
          next.onCellsEdited = function (items) {
            try {
              return props.onCellsEdited(
                (items || [])
                  .filter(function (it) {
                    return L.keyAt[it.location[0]] === undefined;
                  })
                  .map(function (it) {
                    return Object.assign({}, it, {
                      location: [back(it.location[0]), it.location[1]],
                    });
                  }),
              );
            } catch {
              return props.onCellsEdited(items);
            }
          };
        }
        if (typeof props.getCellsForSelection === "function") {
          next.getCellsForSelection = function (range) {
            try {
              var r2 = Object.assign({}, range, { x: back(range.x) });
              return props.getCellsForSelection(r2);
            } catch {
              return props.getCellsForSelection(range);
            }
          };
        }
        if (typeof props.onGridSelectionChange === "function") {
          next.onGridSelectionChange = function (sel) {
            try {
              if (
                sel &&
                sel.current &&
                sel.current.cell &&
                L.keyAt[sel.current.cell[0]] !== undefined
              )
                return;
              if (sel && sel.current && sel.current.cell) {
                var s2 = Object.assign({}, sel, {
                  current: Object.assign({}, sel.current, {
                    cell: [back(sel.current.cell[0]), sel.current.cell[1]],
                    range: sel.current.range
                      ? Object.assign({}, sel.current.range, {
                          x: back(sel.current.range.x),
                        })
                      : sel.current.range,
                  }),
                });
                return props.onGridSelectionChange(s2);
              }
              return props.onGridSelectionChange(sel);
            } catch {
              return props.onGridSelectionChange(sel);
            }
          };
        }
        if (
          props.gridSelection &&
          props.gridSelection.current &&
          props.gridSelection.current.cell
        ) {
          try {
            var gs = props.gridSelection;
            next.gridSelection = Object.assign({}, gs, {
              current: Object.assign({}, gs.current, {
                cell: [fwd(gs.current.cell[0]), gs.current.cell[1]],
                range: gs.current.range
                  ? Object.assign({}, gs.current.range, {
                      x: fwd(gs.current.range.x),
                    })
                  : gs.current.range,
              }),
            });
          } catch {}
        }
        if (Array.isArray(props.highlightRegions)) {
          try {
            next.highlightRegions = props.highlightRegions.map(function (h) {
              return h && h.range
                ? Object.assign({}, h, {
                    range: Object.assign({}, h.range, { x: fwd(h.range.x) }),
                  })
                : h;
            });
          } catch {}
        }

        return orig(next, ref);
      } catch (e) {
        G.lastError = e && e.message;
        post("GBX_GRID_STATUS", { ok: false, error: G.lastError });
        return orig(props, ref);
      }
    };
    G.patched = true;
    return true;
  }

  function reportColumns(cols) {
    if (!Array.isArray(cols)) return;
    var ids = cols.map(function (c) {
      return String(c.id);
    });
    var sig = ids.join("|");
    if (sig === G.lastSig) return;
    G.lastSig = sig;
    G.lastColumns = ids;
    post("GBX_COLUMNS", { columnIds: ids });
  }

  /* Patching type.render only takes effect on the NEXT render of that element,
     and there is no safe way to force React to re-render from outside — an
     earlier attempt at dispatching state updates crashed the app. So we also
     reach the props object the currently-mounted grid is already holding and
     install getters on it, then provoke a render the way a user does: a
     synthetic pointer move over the canvas, which updates hover state. */
  function gridFibers() {
    var host = document.querySelector('[class*="gdg-"]');
    if (!host) return null;
    var k = null,
      keys = Object.keys(host);
    for (var i = 0; i < keys.length; i++)
      if (keys[i].indexOf("__reactFiber") === 0) {
        k = keys[i];
        break;
      }
    if (!k) return null;
    var f = host[k],
      inner = null,
      outer = null;
    for (var n = 0; n < 24 && f; n++) {
      var p = f.memoizedProps || {};
      if (Array.isArray(p.columns) && typeof p.getCellContent === "function") {
        if (!inner) inner = f;
        outer = f;
      }
      f = f.return;
    }
    return inner ? { inner: inner, outer: outer } : null;
  }

  /* Make React re-render the grid so the patched render runs.
     Container resizes, window resizes and synthetic pointer events all fail —
     the component is memoized. Dispatching into React's hook queues works but
     crashed the app. What does work, safely, is Toddle's OWN selection
     callback: handing it back an equal selection with a fresh object identity
     makes Toddle setState, which re-renders the grid. Nothing the user can see
     changes, and no React internals are touched. */
  function provokeRender() {
    var fs = gridFibers();
    if (!fs) return false;
    var props = fs.outer.memoizedProps;
    if (!props || typeof props.onGridSelectionChange !== "function")
      return false;
    try {
      var gs = props.gridSelection;
      var clone = gs;
      if (gs && typeof gs === "object") {
        // Preserve the prototype: the selection holds CompactSelection
        // instances whose methods must survive the copy.
        clone = Object.assign(
          Object.create(Object.getPrototypeOf(gs) || Object.prototype),
          gs,
        );
      }
      props.onGridSelectionChange(clone);
      return true;
    } catch (e) {
      G.lastError = e && e.message;
      return false;
    }
  }

  /* Report the mounted grid's columns without waiting for a render. */
  function readColumnsFromFiber() {
    var fs = gridFibers();
    if (fs && fs.outer && fs.outer.memoizedProps)
      reportColumns(fs.outer.memoizedProps.columns);
  }

  /* Toddle's selection handed back can move the grid: never let it */
  function redraw() {
    return keepScroll(provokeRender);
  }
  function gridHasAnchor(groups) {
    if (!groups.length) return false;
    var fs = gridFibers();
    var cols =
      fs &&
      fs.outer &&
      fs.outer.memoizedProps &&
      fs.outer.memoizedProps.columns;
    if (!Array.isArray(cols)) return false;
    var ids = {};
    cols.forEach(function (c) {
      ids[String(c && c.id)] = 1;
    });
    return groups.some(function (g) {
      return !!ids[g.afterColumnId];
    });
  }
  /* Shared with flags-page.js only: a cell transform list and a repaint,
     handed over once, privately (flags-page.js takes them and removes the
     handle before any page script runs). Nothing on window a page could
     write to. */
  function rerender() {
    patchGrid();
    return redraw();
  }
  try {
    Object.defineProperty(window, "__GBX_PRIVATE__", {
      configurable: true,
      value: Object.freeze({
        addTransform: function (fn) {
          if (typeof fn === "function" && TRANSFORMS.indexOf(fn) === -1)
            TRANSFORMS.push(fn);
        },
        removeTransform: function (fn) {
          var i = TRANSFORMS.indexOf(fn);
          if (i !== -1) TRANSFORMS.splice(i, 1);
        },
        rerender: rerender,
      }),
    });
  } catch {}

  /* Did the canvas actually take the injected columns?
     This must NOT read the patched props — those are served by our own getters
     and would always agree with us. The grid's scroller width is set by what
     glide-data-grid really laid out, so that is the signal we trust. */
  function scrollerWidth() {
    var sc = document.querySelector(".dvn-scroller");
    if (sc && sc.scrollWidth) return sc.scrollWidth;
    var cvs = document.querySelector('[class*="gdg-"] canvas');
    return cvs ? Math.round(cvs.getBoundingClientRect().width) : 0;
  }
  function noteBaseWidth() {
    if (!G.groups.length) {
      var w = scrollerWidth();
      if (w) G.baseWidth = w;
    }
  }
  /* Total width of Toddle's OWN columns (the un-patched props of the outer
     DataEditor), or 0 when any width is unknown. Independent of timing, so it
     cannot be polluted by a half-loaded grid or by another tab's grid. */
  function toddleColumnsWidth() {
    var fs = gridFibers();
    var cols =
      fs &&
      fs.outer &&
      fs.outer.memoizedProps &&
      fs.outer.memoizedProps.columns;
    if (!Array.isArray(cols) || !cols.length) return 0;
    var sum = 0;
    for (var i = 0; i < cols.length; i++) {
      if (typeof cols[i].width !== "number") return 0;
      sum += cols[i].width;
    }
    return sum;
  }
  /* The content width glide-data-grid actually laid out (it sizes this
     element from its real column list, even when the grid does not overflow). */
  function laidOutWidth() {
    var el = document.querySelector(".dvn-scroller .dvn-stack > div");
    var w = el ? parseFloat(el.style.width) : NaN;
    return isFinite(w) && w > 0 ? w : 0;
  }
  /* What the gradebook needs to tell whether the canvas took its columns:
     raw measurements only. Whether that is a yes, a no or not yet, and
     when to look again, is src/toddle/gradebook/verify.ts's. */
  function measure() {
    var fs = gridFibers();
    var cols =
      (fs &&
        fs.outer &&
        fs.outer.memoizedProps &&
        fs.outer.memoizedProps.columns) ||
      [];
    return {
      own: toddleColumnsWidth(),
      laid: laidOutWidth(),
      scroller: scrollerWidth(),
      base: G.baseWidth || 0,
      ids: (Array.isArray(cols) ? cols : []).map(function (c) {
        return String(c && c.id);
      }),
    };
  }

  /* ================= 2b. header labels ================= */
  /* The gradebook (isolated world, src/toddle/gradebook/dom.ts) places the
     expand controls in Toddle's
     header cells but cannot see React. Toddle keys every header cell by what
     it shows — an assignment cell by the assignment id, a tool cell by its
     column id ("<aid>__evaluationStatus__<anchor>") — so we copy that key onto
     the cell: data-gbx-aid / data-gbx-col. React keeps an element with its
     key, so a label stays right as the grid scrolls and re-renders.

     Since 0.12.0, when a cell's key is not in that format, the id is also
     looked for in the props React keeps for the cell (a few levels up): a
     value that is EXACTLY an assignment id Toddle's own list holds, or a
     tool column id in the grid's own format. Never a guess from position or
     text. Cells with neither get no label, and so no control; and the
     gradebook is told what the keys looked like (GBX_COMPAT, below), so a
     compatibility report says what Toddle changed them to. */
  /* The assignment ids Toddle's own list holds (getGradebookAssignments),
     and those the grid's column ids start with. */
  function knownAids() {
    var ids = Object.create(null);
    PAGES.forEach(function (json) {
      (Array.isArray(json) ? json : [json]).forEach(function (one) {
        var a = one && one.data && one.data.node && one.data.node.assignments;
        (a && Array.isArray(a.edges) ? a.edges : []).forEach(function (e) {
          var id = e && e.node && e.node.id;
          if (id != null && /^\d{1,30}$/.test(String(id))) ids[String(id)] = 1;
        });
      });
    });
    (G.lastColumns || []).forEach(function (c) {
      var m = /^(\d{1,30})__/.exec(c);
      if (m) ids[m[1]] = 1;
    });
    return ids;
  }
  var lastCompat = "";
  function labelHeader() {
    /* `gradebook-table-header` until October 2026; now a CSS-module class
       (src/toddle/gradebook/dom.ts HEADER) */
    var head = document.querySelector(
      'table.gradebook-table-header, table[class*="NewDataGridAdapters__headerTable"]',
    );
    var container = !!document.querySelector(
      '[class*="AssessmentGradebookDataGrid__container"]',
    );
    if (!head || !head.tHead || head.tHead.rows.length < 2) {
      reportCompat({
        page: container,
        container: container,
        table: !!head,
        rows: head && head.tHead ? head.tHead.rows.length : 0,
      });
      return;
    }
    var rows = head.tHead.rows;
    var changed = false;
    var aids = knownAids();
    var aHow = { key: 0, props: 0 },
      cHow = { key: 0, props: 0 };
    var r0 = [].slice.call(rows[0].cells);
    var r1 = [].slice.call(rows[1].cells).filter(function (c) {
      return !c.classList.contains("gbx-th"); // ours, not Toddle's
    });
    r0.forEach(function (c) {
      var aid = aidOf(c, aids, aHow);
      if (aid) {
        if (c.getAttribute("data-gbx-aid") !== aid) {
          c.setAttribute("data-gbx-aid", aid);
          changed = true;
        }
      } else if (c.hasAttribute("data-gbx-aid")) {
        c.removeAttribute("data-gbx-aid");
        changed = true;
      }
    });
    r1.forEach(function (c) {
      var col = colOf(c, cHow);
      if (col) {
        if (c.getAttribute("data-gbx-col") !== col) {
          c.setAttribute("data-gbx-col", col);
          changed = true;
        }
      } else if (c.hasAttribute("data-gbx-col")) {
        c.removeAttribute("data-gbx-col");
        changed = true;
      }
    });
    /* Labels are attributes, which the gradebook's observer does not watch;
       tell it, so the controls follow at once. */
    if (changed) post("GBX_HEADER_LABELS");
    reportCompat({
      page: true,
      container: container,
      table: true,
      rows: rows.length,
      known: Object.keys(aids).length,
      r0: r0.length,
      r1: r1.length,
      aidKey: aHow.key,
      aidProps: aHow.props,
      colKey: cHow.key,
      colProps: cHow.props,
      r0keys: sampleKeys(r0),
      r1keys: sampleKeys(r1),
    });
  }
  /* What the header and the grid looked like, for the gradebook's
     compatibility checks (src/features/gradebook/compat.ts): counts, and a
     few raw keys and column ids that the gradebook masks before anything is
     kept. Said again only when it changed. */
  function reportCompat(h) {
    var fs = null;
    try {
      fs = gridFibers();
    } catch {}
    var cols =
      fs &&
      fs.outer &&
      fs.outer.memoizedProps &&
      fs.outer.memoizedProps.columns;
    var grid = {
      host: !!document.querySelector('[class*="gdg-"]'),
      editor: !!fs,
      columns: Array.isArray(cols) ? cols.length : 0,
      toolCols: Array.isArray(cols)
        ? cols.filter(function (c) {
            return TOOL_COL.test(String(c && c.id));
          }).length
        : 0,
      sample: Array.isArray(cols)
        ? cols.slice(0, 4).map(function (c) {
            return String(c && c.id).slice(0, 80);
          })
        : [],
    };
    var lists = {
      pages: PAGES.length,
      refused: BAD_PAGES.count,
      fields: BAD_PAGES.fields,
    };
    var msg = { header: h, grid: grid, lists: lists };
    var sig = JSON.stringify(msg);
    if (sig === lastCompat) return;
    lastCompat = sig;
    post("GBX_COMPAT", msg);
  }
  var labelQueued = false;
  function scheduleLabels() {
    if (labelQueued) return;
    labelQueued = true;
    requestAnimationFrame(function () {
      labelQueued = false;
      labelHeader();
    });
  }
  var labelsStarted = false;
  function startLabels() {
    labelsStarted = true;
    new MutationObserver(scheduleLabels).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    scheduleLabels();
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", startLabels);
  else startLabels();

  /* ================= messages from the gradebook ================= */

  /* What the gradebook says on its private port (above). Not heard from
     the window: a page script cannot paint columns into the grid or make
     it report. */
  function hearGrid(d) {
    var p = d.payload && typeof d.payload === "object" ? d.payload : {};
    /* the cell editor's up or down arrow (issue 214): the same column's
       cell in the next row, as if it had been clicked; the box moves by
       one row. Nothing past the first or last row. */
    if (d.type === "GBX_CELL_MOVE") {
      var lc = LAST_CELL;
      var dir = p.dir === 1 ? 1 : p.dir === -1 ? -1 : 0;
      if (!lc || !dir) return;
      var r = lc.row + dir;
      if (r < 0 || (lc.rows && r >= lc.rows)) return;
      var em = null;
      try {
        em = lc.emailAt(r);
      } catch {}
      if (!em) return;
      var nb = lc.box
        ? {
            x: lc.box.x,
            y: lc.box.y + dir * lc.box.h,
            w: lc.box.w,
            h: lc.box.h,
          }
        : null;
      LAST_CELL = {
        key: lc.key,
        row: r,
        rows: lc.rows,
        box: nb,
        emailAt: lc.emailAt,
      };
      post("GBX_CELL_CLICK", { key: lc.key, email: em, box: nb });
      return;
    }
    if (d.type === "GBX_PING") {
      /* the compatibility summary again, for a gradebook that came late */
      lastCompat = "";
      if (labelsStarted) scheduleLabels();
      if (PAGES.length) post("GBX_ASSIGNMENT_PAGES", { pages: PAGES });
      noteBaseWidth();
      post("GBX_GRID_STATUS", {
        ok: G.patched || patchGrid(),
        error: G.lastError,
      });
      if (G.lastColumns) post("GBX_COLUMNS", { columnIds: G.lastColumns });
      else {
        try {
          readColumnsFromFiber();
        } catch {}
      }
      return;
    }

    /* the students the gradebook has loaded, by email, for the student
       column's click */
    if (d.type === "GBX_STUDENTS") {
      var list = Array.isArray(p.students) ? p.students : [];
      list.forEach(function (s) {
        if (
          s &&
          typeof s.email === "string" &&
          typeof s.id === "string" &&
          /^\d{1,30}$/.test(s.id)
        )
          BY_EMAIL[s.email] = {
            id: s.id,
            name: typeof s.name === "string" ? s.name : "",
          };
      });
      return;
    }

    if (d.type === "GBX_SET_GRID") {
      noteBaseWidth(); // remember the un-injected width first
      var prevGroups = G.groups;
      G.groups = Array.isArray(p.groups) ? p.groups : [];
      G.cells = p.cells && typeof p.cells === "object" ? p.cells : {};
      G.known = {};
      for (var ck in G.cells)
        if (G.cells[ck] && typeof G.cells[ck] === "object")
          for (var sk in G.cells[ck]) G.known[sk] = true;
      G.status = p.status && typeof p.status === "object" ? p.status : null;
      var ok = patchGrid();
      post("GBX_GRID_STATUS", { ok: ok, error: G.lastError });
      /* Only nudge a grid these groups (old or new) belong to; never poke
         another grid's selection callback (the Standards tab's, say). */
      var nudged = ok && gridHasAnchor(prevGroups.concat(G.groups));
      if (nudged) redraw();
      post("GBX_GRID_SET", { seq: p.seq, nudged: nudged });
      return;
    }

    /* the score, grade and total columns as the grid shows them, for the
       export (issue 225) */
    if (d.type === "GBX_READ_SCORES") {
      var sc = null;
      try {
        sc = readScores();
      } catch {}
      post("GBX_SCORES", {
        seq: p.seq,
        columns: sc ? sc.columns : [],
        rows: sc ? sc.rows : [],
      });
      return;
    }

    /* raw measurements, for the gradebook to tell whether the canvas took
       its columns (src/toddle/gradebook/verify.ts) */
    if (d.type === "GBX_MEASURE") {
      var m = measure();
      m.seq = p.seq;
      m.tag = p.tag;
      post("GBX_MEASURED", m);
      return;
    }

    /* the gradebook asks for another nudge */
    if (d.type === "GBX_REDRAW") {
      if (G.patched && gridHasAnchor(G.groups)) redraw();
    }
  }
})();
