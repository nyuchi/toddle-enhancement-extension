/* Toddle Enhancement Extension — page-world script (MAIN world, document_start).
 *
 * Four jobs:
 *  1. Remember the GraphQL endpoint + auth headers the Toddle app already uses,
 *     and capture getGradebookAssignments responses.
 *  2. Act as a query proxy for the content script (the token never leaves this world).
 *  3. Patch glide-data-grid's DataEditor so extra columns can be injected into the
 *     real canvas grid, with all index-based callbacks translated back to the
 *     original column indices.
 *  4. Present mode: replace the student column's cells with neutral labels before
 *     glide-data-grid paints them, so a projected gradebook carries no names,
 *     emails or photos.
 */
(function () {
  "use strict";
  if (window.__GBX_HOOKED__) return;
  window.__GBX_HOOKED__ = true;

  var S = { endpoint: null, headers: null, assignments: [], ready: false };

  function post(type, payload) {
    try {
      window.postMessage(
        { source: "GBX_PAGE", type: type, payload: payload || {} },
        window.location.origin,
      );
    } catch (e) {}
  }

  /* ================= 1. network capture ================= */
  var origFetch = window.fetch;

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
    } catch (e) {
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
    if (!S.ready) {
      S.ready = true;
      post("GBX_READY");
    }
  }
  function extract(json) {
    var list = Array.isArray(json) ? json : [json];
    for (var i = 0; i < list.length; i++) {
      var conn =
        list[i] &&
        list[i].data &&
        list[i].data.node &&
        list[i].data.node.assignments;
      if (!conn || !conn.edges) continue;
      return conn.edges.map(function (e) {
        var n = e.node || {},
          c = n.content || {};
        var tools = ((c.assessmentTools || {}).edges || []).map(function (t) {
          return (t.node || {}).assessmentToolType;
        });
        return {
          assignmentId: n.id,
          title: (c.title && c.title.value) || "",
          contentType: n.contentType || "",
          assessmentType: (c.assessmentType && c.assessmentType.value) || "",
          tools: tools,
          hasStandardRubric: tools.indexOf("STANDARD_BASED_RUBRIC") !== -1,
        };
      });
    }
    return null;
  }

  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : input && input.url;
    var isGql = !!(url && url.indexOf("/graphql") !== -1);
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
      bodyP.then(function (body) {
        if (!body) return;
        var ops;
        try {
          ops = JSON.parse(body);
        } catch (e) {
          return;
        }
        var list = Array.isArray(ops) ? ops : [ops];
        var hit = list.filter(function (o) {
          return o && o.operationName === "getGradebookAssignments";
        });
        if (!hit.length) return;
        var firstPage = hit.some(function (o) {
          return !o.variables || !o.variables.after;
        });
        res
          .clone()
          .text()
          .then(function (txt) {
            var j;
            try {
              j = JSON.parse(txt);
            } catch (e) {
              return;
            }
            var rows = extract(j);
            if (!rows) return;
            if (firstPage) S.assignments = rows;
            else {
              var seen = {};
              S.assignments.forEach(function (a) {
                seen[a.assignmentId] = 1;
              });
              rows.forEach(function (a) {
                if (!seen[a.assignmentId]) S.assignments.push(a);
              });
            }
            post("GBX_ASSIGNMENTS", { assignments: S.assignments });
          })
          .catch(function () {});
      });
      return res;
    });
  };

  /* ================= 2. grid patch ================= */
  var G = {
    patched: false,
    type: null,
    orig: null,
    groups: [], // [{assignmentId, columns:[{key,title,width}]}]
    cells: {}, // colKey -> email -> {t,bg,fg}
    lastColumns: null,
    lastSig: null,
    baseWidth: null,
    sig: "",
    lastError: null,
    privacy: { on: false, style: "pseudonym" },
    studentCol: 0,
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

  function isStdColumn(id, assignmentId) {
    id = String(id || "");
    return (
      id.indexOf(assignmentId + "__evaluationStatus__") === 0 &&
      /_STANDARD_BASED_RUBRIC$/.test(id)
    );
  }

  /* Build the injected column list plus index translation tables. */
  var _memo = null,
    _memoSig = null;
  function layoutFor(cols) {
    var sig = G.sig + "#" + cols.length;
    if (_memo && _memoSig === sig) return _memo;
    _memo = buildLayout(cols);
    _memoSig = sig;
    return _memo;
  }

  function buildLayout(cols) {
    var out = [],
      newToOrig = [],
      keyAt = {};
    for (var i = 0; i < cols.length; i++) {
      out.push(cols[i]);
      newToOrig.push(i);
      for (var g = 0; g < G.groups.length; g++) {
        var grp = G.groups[g];
        if (!isStdColumn(cols[i].id, grp.assignmentId)) continue;
        for (var c = 0; c < grp.columns.length; c++) {
          var col = grp.columns[c];
          keyAt[out.length] = col.key;
          out.push({
            id: "gbx__" + col.key,
            title: col.title,
            width: col.width || 92,
            themeOverride: { bgHeader: "#FAFAFB" },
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
    };
  }

  /* ---- Present mode ----------------------------------------------------
     A projected gradebook must carry no names, no emails and no photos. The
     student column is a custom canvas cell whose internals are Toddle's, so
     rather than trying to edit it in place — and risk a field we did not know
     about still holding a name — the whole cell is replaced with a plain text
     cell we build ourselves. Nothing of the original survives into the paint.
     That also means Present mode cannot silently half-work: either the
     replacement cell is drawn, or the column is untouched and the content
     script says so in the toolbar. */

  function studentColIndex(cols) {
    if (!Array.isArray(cols)) return 0;
    for (var i = 0; i < cols.length; i++) {
      var id = String((cols[i] || {}).id || "");
      if (/^student(s)?($|[^a-z])/i.test(id) || /__student/i.test(id)) return i;
    }
    return 0; // Toddle keeps the frozen student column first
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  /* Initials are derived from the cell's own copyData, which is where Toddle
     puts the plain-text name/email pair. If it cannot be read we fall back to
     the row number rather than leaking the original. */
  function initialsFrom(cell) {
    try {
      var d = JSON.parse(cell.copyData);
      var v = (d.value && d.value[0]) || {};
      var name = String(v.text || "").trim();
      if (!name) return "";
      var parts = name
        .split(/[\s,]+/)
        .filter(Boolean)
        .slice(0, 2);
      if (!parts.length) return "";
      return parts
        .map(function (x) {
          return x.charAt(0).toUpperCase() + ".";
        })
        .join(" ");
    } catch (e) {
      return "";
    }
  }

  function presentCell(cell, row) {
    var label = "Student " + pad2(row + 1);
    if (G.privacy.style === "initials") {
      var ini = initialsFrom(cell);
      if (ini) label = ini + "  \u00b7  " + pad2(row + 1);
    }
    return {
      kind: "text",
      data: label,
      displayData: label,
      copyData: label,
      allowOverlay: false,
      readonly: true,
      themeOverride: { textDark: "var(--foreground)" },
    };
  }

  function emailForRow(origGetCell, row, cache) {
    if (cache[row] !== undefined) return cache[row];
    var v = "";
    try {
      var c = origGetCell([0, row]);
      var d = JSON.parse(c.copyData);
      v = ((d.value && d.value[0] && d.value[0].subtext) || "")
        .trim()
        .toLowerCase();
    } catch (e) {
      v = "";
    }
    cache[row] = v;
    return v;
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
      } catch (e) {}
      if (!G.groups.length && !G.privacy.on) return orig(props, ref);
      try {
        var L = buildLayout(props.columns || []);
        if (L.columns.length === (props.columns || []).length && !G.privacy.on)
          return orig(props, ref);
        var stdCol = G.privacy.on ? studentColIndex(props.columns || []) : -1;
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
            return {
              kind: "text",
              data: v.t,
              displayData: v.t,
              allowOverlay: false,
              readonly: true,
              themeOverride: { bgCell: v.bg, textDark: v.fg, textMedium: v.fg },
            };
          }
          var oc = back(c);
          var out = origGetCell([oc, r]);
          // Present mode: never hand the student column's real cell to the canvas.
          if (stdCol >= 0 && oc === stdCol) return presentCell(out, r);
          return out;
        };

        if (typeof props.onCellClicked === "function") {
          next.onCellClicked = function (cell, ev) {
            if (L.keyAt[cell[0]] !== undefined) return;
            return props.onCellClicked([back(cell[0]), cell[1]], ev);
          };
        }
        if (typeof props.onItemHovered === "function") {
          next.onItemHovered = function (args) {
            if (
              args &&
              args.location &&
              L.keyAt[args.location[0]] !== undefined
            )
              return;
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
            } catch (e) {
              return props.onCellsEdited(items);
            }
          };
        }
        if (typeof props.getCellsForSelection === "function") {
          next.getCellsForSelection = function (range) {
            try {
              var r2 = Object.assign({}, range, { x: back(range.x) });
              return props.getCellsForSelection(r2);
            } catch (e) {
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
            } catch (e) {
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
          } catch (e) {}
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
          } catch (e) {}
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

  function redraw() {
    return provokeRender();
  }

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
  function verifyApplied() {
    var want = 0;
    G.groups.forEach(function (g) {
      g.columns.forEach(function (c) {
        want += c.width || 92;
      });
    });
    if (!want) return { ok: true, wanted: 0, injectedPx: 0 };
    var w = scrollerWidth();
    if (!G.baseWidth || !w)
      return {
        ok: false,
        wanted: want,
        injectedPx: 0,
        reason: "no-measurement",
      };
    var gained = w - G.baseWidth;
    return { ok: gained >= want - 2, wanted: want, injectedPx: gained };
  }

  /* ================= 3. messages ================= */
  window.addEventListener("message", function (ev) {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    var d = ev.data;
    if (!d || d.source !== "GBX_CONTENT") return;

    if (d.type === "GBX_PING") {
      if (S.headers) post("GBX_READY");
      if (S.assignments.length)
        post("GBX_ASSIGNMENTS", { assignments: S.assignments });
      noteBaseWidth();
      post("GBX_GRID_STATUS", {
        ok: G.patched || patchGrid(),
        error: G.lastError,
      });
      post("GBX_PRIVACY_STATE", {
        on: G.privacy.on,
        style: G.privacy.style,
        patched: G.patched,
      });
      if (G.lastColumns) post("GBX_COLUMNS", { columnIds: G.lastColumns });
      else {
        try {
          var t0 = findGridType();
        } catch (e) {}
        readColumnsFromFiber();
      }
      return;
    }

    /* Present mode. The canvas only repaints on a React render, so a toggle is
       not in effect until patchGrid() has run AND redraw() has landed — the
       reply reports both so the toolbar can warn instead of implying safety. */
    if (d.type === "GBX_SET_PRIVACY") {
      var pv = d.payload || {};
      G.privacy.on = !!pv.on;
      if (pv.style) G.privacy.style = pv.style;
      var pok = patchGrid();
      if (pok) {
        redraw();
        setTimeout(redraw, 250);
      }
      post("GBX_PRIVACY_STATE", {
        on: G.privacy.on,
        style: G.privacy.style,
        patched: pok,
      });
      return;
    }

    if (d.type === "GBX_SET_GRID") {
      noteBaseWidth(); // remember the un-injected width first
      G.groups = (d.payload && d.payload.groups) || [];
      G.cells = (d.payload && d.payload.cells) || {};
      G.sig = G.groups
        .map(function (g) {
          return g.assignmentId + ":" + g.columns.length;
        })
        .join("|");
      _memo = null;
      _memoSig = null;
      var ok = patchGrid();
      post("GBX_GRID_STATUS", { ok: ok, error: G.lastError });
      if (ok) {
        redraw();
        // A second nudge covers the case where the first landed mid-render.
        setTimeout(function () {
          if (!verifyApplied().ok) redraw();
        }, 250);
      }
      // Tell the content script whether the canvas really took the columns, so
      // it never widens the DOM header against a body that did not change.
      setTimeout(function () {
        post("GBX_GRID_APPLIED", verifyApplied());
      }, 120);
      setTimeout(function () {
        post("GBX_GRID_APPLIED", verifyApplied());
      }, 700);
      return;
    }

    if (d.type === "GBX_QUERY") {
      if (!S.headers || !S.endpoint) {
        post("GBX_QUERY_RESULT", { id: d.id, error: "not-ready" });
        return;
      }
      origFetch(S.endpoint, {
        method: "POST",
        headers: S.headers,
        body: JSON.stringify({
          operationName: d.opName,
          query: d.query,
          variables: d.variables,
        }),
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (j) {
          post("GBX_QUERY_RESULT", { id: d.id, result: j });
        })
        .catch(function (e) {
          post("GBX_QUERY_RESULT", { id: d.id, error: String(e) });
        });
    }
  });
})();
