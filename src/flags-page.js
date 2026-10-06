/* Toddle Enhancement Extension — student flags, page-world half (MAIN world, document_start).
 *
 * Follows the teacher's flag visibility (app/features/flags): shown unless
 * a teacher conceals them. Flags Toddle draws as DOM are concealed by the
 * class on <html> this sets early (src/flags.css). Canvas grids
 * (glide-data-grid, e.g. the gradebook) draw student flags from the student
 * cell's data.alertIcons, and a canvas cannot be covered: while flags are
 * concealed we register a transform with hook.js that returns a shallow
 * copy of each student cell with alertIcons emptied (Toddle's own objects
 * are never mutated).
 *
 * One student's row keeps its icons while the student sidebar shows their
 * flags ("Show flags", app/features/flags/reveal.ts): `reveal`, their id,
 * matched against the id Toddle's own access point carries in the cell
 * (data.tooltip.props, as hook.js reads it). A cell without that id is
 * never revealed. Only ever icons Toddle itself put in the cell.
 *
 * State arrives from the isolated-world flags feature (app/features/flags) via window.postMessage
 * ({source:'GBX_FLAGS', type:'GBX_FLAGS_STATE', hidden: <concealed>,
 * reveal: <student id or null>, nonce}). A localStorage mirror (its name,
 * tee-blur-flags, from when concealing was blurring) lets us apply the last
 * choice at document_start, before anything paints. A reveal is never
 * mirrored: it starts afresh, from a click, on every page.
 */
(function () {
  "use strict";
  if (window.__GBX_FLAGS_PAGE__ === true) return;
  window.__GBX_FLAGS_PAGE__ = true;

  var LS_KEY = "tee-blur-flags";
  var HTML_CLASS = "tee-conceal-flags";
  var hidden = false;
  /* the one student whose row keeps its icons, or null */
  var reveal = null;

  /* hook.js's grid handle, taken privately and removed before any page
     script runs: the transform list and the repaint are not on window. */
  var GRID = null;
  try {
    GRID = window.__GBX_PRIVATE__ || null;
    delete window.__GBX_PRIVATE__;
  } catch {}

  /* Only the flags feature (the extension's isolated world) may change whether
     flags show: its messages carry this secret, which settings-bridge.js
     takes from the page before any page script runs. It stops scripts that
     are not listening; one already listening can read it (SECURITY.md,
     "The honest limit"). */
  var NONCE = "";
  try {
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    for (var b = 0; b < bytes.length; b++)
      NONCE += (bytes[b] < 16 ? "0" : "") + bytes[b].toString(16);
    document.documentElement.setAttribute("data-tee-fn", NONCE);
  } catch {
    NONCE = "";
  }

  function stripped(obj) {
    var o = {},
      k;
    for (k in obj)
      if (Object.prototype.hasOwnProperty.call(obj, k)) o[k] = obj[k];
    return o;
  }

  function hasIcons(a) {
    return Array.isArray(a) && a.length > 0;
  }

  /** The student a grid cell is about: the numeric id on Toddle's own
      access point in the cell (data.tooltip.props, userType "student"), or
      null. Nothing else (a name, an email) is trusted to tie a flag to a
      student. Pure. */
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

  // fn(cell, origCol, row, colId) => cell
  function hideFlagsTransform(cell) {
    if (
      !hidden ||
      !cell ||
      cell.kind !== "custom" ||
      !cell.data ||
      typeof cell.data !== "object"
    )
      return cell;
    /* the sidebar shows this student's flags: their row as Toddle drew it */
    if (reveal && cellStudent(cell) === reveal) return cell;
    var d = cell.data,
      touched = false,
      nd = null;
    if (hasIcons(d.alertIcons)) {
      nd = stripped(d);
      nd.alertIcons = [];
      touched = true;
    }
    // Defensive: some cell types may nest the icons in value[0].
    var v = d.value;
    if (
      Array.isArray(v) &&
      v[0] &&
      typeof v[0] === "object" &&
      hasIcons(v[0].alertIcons)
    ) {
      nd = nd || stripped(d);
      var v0 = stripped(v[0]);
      v0.alertIcons = [];
      nd.value = [v0].concat(v.slice(1));
      touched = true;
    }
    if (!touched) return cell;
    var out = stripped(cell);
    out.data = nd;
    return out;
  }

  function register(on) {
    if (!GRID) return;
    if (on) GRID.addTransform(hideFlagsTransform);
    else GRID.removeTransform(hideFlagsTransform);
  }

  /* Repaint the grid. A grid that has only just mounted may not be ready
     to take it (the repaint reports false), so keep trying for a while, and
     after the first one that lands, nudge once more in case it landed
     mid-render. Without the retries, flags could stay on a gradebook that
     loaded slowly. */
  var RETRY = [0, 300, 800, 1500, 3000, 6000];
  var rerenderSeq = 0;
  function rerender() {
    var mine = ++rerenderSeq;
    var i = 0;
    (function attempt() {
      if (mine !== rerenderSeq) return; // a newer change took over
      var ok = false;
      try {
        ok = !!GRID && !!GRID.rerender();
      } catch {}
      if (ok) {
        setTimeout(function () {
          try {
            GRID.rerender();
          } catch {}
        }, 300);
        return;
      }
      if (++i < RETRY.length) setTimeout(attempt, RETRY[i] - RETRY[i - 1]);
    })();
  }

  function setClass(on) {
    var el = document.documentElement;
    if (!el) return;
    if (on) el.classList.add(HTML_CLASS);
    else el.classList.remove(HTML_CLASS);
  }

  function setHidden(next, force, who) {
    next = !!next;
    who =
      next && typeof who === "string" && /^\d{1,30}$/.test(who) ? who : null;
    var changed = next !== hidden || who !== reveal;
    hidden = next;
    reveal = who;
    register(hidden);
    setClass(hidden);
    if (changed || force) rerender();
  }

  /* Early apply from the mirror, so the first paint already respects the
     choice. It fails closed: concealed unless the mirror says exactly "0"
     (shown, as the flags feature last wrote it). No mirror (a first visit,
     an update from a version that kept another, storage refused) is
     concealed until the flags feature reads the real choice and says so a
     moment later: a brief conceal, never a flash of a flag. */
  var early = null;
  try {
    early = window.localStorage.getItem(LS_KEY);
  } catch {}
  if (early !== "0") {
    hidden = true;
    register(true);
    setClass(true);
  }

  window.addEventListener("message", function (ev) {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    var d = ev.data;
    if (!d || d.source !== "GBX_FLAGS") return;
    /* from the flags feature only: a page script cannot show flags */
    if (!NONCE || d.nonce !== NONCE) return;
    if (d.type === "GBX_FLAGS_STATE") {
      // reason 'grid': a new canvas grid mounted; make sure it is patched + repainted.
      setHidden(d.hidden, d.reason === "grid" && !!d.hidden, d.reveal);
    }
  });

  /* No "hello" asking for the state: the isolated half always starts after
     this file (document_idle, against document_start) and says the state
     itself. A request for it would let any page script ask for the
     message, secret included, whenever it liked. */
})();
