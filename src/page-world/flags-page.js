/* Toddle Enhancement Extension — student flags on canvas grids, page-world half (MAIN world, document_start).
 *
 * The one part of flags that has to run in Toddle's page. A canvas grid
 * (glide-data-grid: the gradebook) draws a student's flag icons from the
 * student cell's data.alertIcons, and asks for every cell synchronously,
 * in this world. A canvas cannot be covered, so while flags are concealed
 * the grid is handed, through gradebook-grid.js's private grid handle, a copy of
 * each student cell with its flag icons emptied. Toddle's own objects are
 * never changed.
 *
 * Nothing is decided here. The flags feature, in the extension's isolated
 * world (src/features/flags, src/toddle/flags/page-channel.ts), says
 * whether flags are concealed, whose row a reveal keeps as Toddle drew it,
 * and when to repaint, on a private MessageChannel handed to this file at
 * document_start, before Toddle's own scripts run. The <html> class and
 * the stylesheet that conceal flags Toddle draws as DOM are the isolated
 * world's too.
 *
 * Fails closed: concealed from the start, until told otherwise; a state
 * that is not exactly `hidden: false` conceals.
 */
(function () {
  "use strict";
  if (window.__GBX_FLAGS_PAGE__ === true) return;
  window.__GBX_FLAGS_PAGE__ = true;

  /* gradebook-grid.js's grid handle, taken privately and removed before any page
     script runs: the transform list and the repaint are not on window. */
  var GRID = null;
  try {
    GRID = window.__GBX_PRIVATE__ || null;
    delete window.__GBX_PRIVATE__;
  } catch {}

  /* MessagePort's postMessage and MessageEvent's data, as they were at
     document_start: a page script that later replaces either does not see
     or change what is said on the port. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var portPost = uncurry(MessagePort.prototype.postMessage);
  var dataOf = uncurry(
    Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data").get,
  );
  /* oxlint-enable typescript/unbound-method */

  var hidden = false;
  /* the one student whose row keeps its icons, or null */
  var reveal = null;

  function own(obj) {
    var o = {},
      k;
    for (k in obj)
      if (Object.prototype.hasOwnProperty.call(obj, k)) o[k] = obj[k];
    return o;
  }

  function hasIcons(a) {
    return Array.isArray(a) && a.length > 0;
  }

  /* The student a grid cell is about: the numeric id on Toddle's own
     access point in the cell (data.tooltip.props, userType "student"), or
     null. Nothing else (a name, an email) ties a flag to a student. */
  function cellStudent(cell) {
    var d = cell && cell.data;
    var tip = d && typeof d === "object" && d.tooltip && d.tooltip.props;
    if (
      tip &&
      typeof tip === "object" &&
      String(tip.userType).toLowerCase() === "student" &&
      /^\d{1,30}$/.test(String(tip.id))
    )
      return String(tip.id);
    return null;
  }

  /* fn(cell, origCol, row, colId) => cell: a copy without flag icons */
  function emptyFlags(cell) {
    if (
      !hidden ||
      !cell ||
      cell.kind !== "custom" ||
      !cell.data ||
      typeof cell.data !== "object"
    )
      return cell;
    if (reveal && cellStudent(cell) === reveal) return cell;
    var d = cell.data,
      nd = null;
    if (hasIcons(d.alertIcons)) {
      nd = own(d);
      nd.alertIcons = [];
    }
    /* some cell types nest the icons in value[0] */
    var v = d.value;
    if (
      Array.isArray(v) &&
      v[0] &&
      typeof v[0] === "object" &&
      hasIcons(v[0].alertIcons)
    ) {
      nd = nd || own(d);
      var v0 = own(v[0]);
      v0.alertIcons = [];
      nd.value = [v0].concat(v.slice(1));
    }
    if (!nd) return cell;
    var out = own(cell);
    out.data = nd;
    return out;
  }

  function set(next, who) {
    hidden = next;
    reveal =
      next && typeof who === "string" && /^\d{1,30}$/.test(who) ? who : null;
    if (!GRID) return;
    if (hidden) GRID.addTransform(emptyFlags);
    else GRID.removeTransform(emptyFlags);
  }
  set(true, null);

  /* ================= the private channel ================= */

  var PORT = null;

  function hear(ev) {
    var d = null;
    try {
      d = dataOf(ev);
    } catch {}
    if (!d || typeof d !== "object") return;
    if (d.t === "state") set(d.hidden !== false, d.reveal);
    else if (d.t === "repaint") {
      var ok = false;
      try {
        ok = !!GRID && !!GRID.rerender();
      } catch {}
      try {
        portPost(PORT, {
          t: "painted",
          seq: typeof d.seq === "number" ? d.seq : -1,
          ok: ok,
        });
      } catch {}
    }
  }

  /* build/content/start.js (the extension's isolated world, listed after
     this file in the manifest) dispatches this event once, synchronously,
     at document_start, before Toddle's own scripts run. The first port is
     the only one taken, and the listener goes after the first task either
     way, so a port offered later is never taken. A script that was in this
     window first can take one too (docs/security-review.md, "What the page
     world cannot promise"): at most it shows a canvas's flags, as a page
     script can by drawing its own. */
  function takePort(ev) {
    window.removeEventListener("tee-flags-port", takePort, true);
    var p = ev && ev.ports && ev.ports[0];
    if (PORT || !p) return;
    PORT = p;
    PORT.onmessage = hear;
  }
  window.addEventListener("tee-flags-port", takePort, true);
  setTimeout(function () {
    window.removeEventListener("tee-flags-port", takePort, true);
  }, 0);
})();
