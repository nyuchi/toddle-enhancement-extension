/* Toddle Enhancement Extension — content script (isolated world).
 *
 * Inline mode (default): injects one real column per standard into Toddle's own
 * canvas grid, and the matching header cells into Toddle's DOM header table.
 * Table mode (fallback): renders a standalone standards table using Toddle's own
 * grid metrics, used when the grid patch is unavailable.
 * Present mode: pseudonymises every student across both views, so a gradebook
 * can be put on a projector without showing the class who scored what.
 */
(function () {
  "use strict";

  var GRID = '[class*="AssessmentGradebookDataGrid__container"]';
  var COL_W = 92;
  var pending = {},
    qid = 0;

  var S = {
    assignments: [],
    rubrics: {},
    loading: {},
    columnIds: null,
    gridOk: null,
    applied: null, // did the canvas actually take the injected columns?
    warned: false,
    expanded: {}, // assignmentId -> true
    focus: "", // '' = all, else assignmentId
    types: null, // null = all; else {typeValue: true}
    prefer: "inline", // what the user asked for: 'inline' | 'table'
    headerSig: "", // what we last painted into Toddle's header
    present: false, // Present mode: student identities hidden
    presentStyle: "pseudonym", // 'pseudonym' | 'initials'
    presentPatched: null, // did the page-world hook manage to patch the grid?
  };

  var PRIVACY_KEY = "presentMode";

  /* ---------- palettes ---------- */
  /* Cell colour always means SUBMISSION STATUS, exactly as it does everywhere
     else in the Toddle gradebook. The descriptor is carried by the text, never
     by the background, so the two never compete for the same signal. */
  var STATUS = {
    LATE_SUBMISSION: { bg: "#E0F7FA", fg: "#00626C", label: "Late submission" },
    LATE: { bg: "#E0F7FA", fg: "#00626C", label: "Late submission" },
    NOT_SUBMITTED: { bg: "#FFE5E8", fg: "#A31621", label: "Not submitted" },
    OVERDUE: { bg: "#FFF1D6", fg: "#8A5A00", label: "Submission overdue" },
    SUBMISSION_PENDING: {
      bg: "#F2F2F3",
      fg: "#5F666D",
      label: "Submission pending",
    },
  };

  var TYPE_LABELS = {
    SA: "Summative",
    FA: "Formative",
    le: "Learning experience",
    worksheet: "Worksheet",
    QT: "Quick task",
  };
  function typeLabel(v) {
    return TYPE_LABELS[v] || (v ? String(v) : "Other");
  }

  /* ---------- bridge ---------- */
  window.addEventListener("message", function (ev) {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    var d = ev.data;
    if (!d || d.source !== "GBX_PAGE") return;
    if (d.type === "GBX_ASSIGNMENTS") {
      S.assignments = d.payload.assignments || [];
      mount();
      render();
    }
    if (d.type === "GBX_COLUMNS") {
      S.columnIds = d.payload.columnIds || null;
      render();
    }
    if (d.type === "GBX_GRID_APPLIED") {
      var p = d.payload || {};
      var was = S.applied;
      S.applied = p.wanted === 0 ? null : !!p.ok;
      if (was !== S.applied) render();
      return;
    }
    if (d.type === "GBX_GRID_STATUS") {
      var was = S.gridOk;
      S.gridOk = !!d.payload.ok;
      // The grid mounts after we first ping, so an early false is normal —
      // never latch on it, just re-render when the answer changes.
      if (was !== S.gridOk) render();
    }
    if (d.type === "GBX_PRIVACY_STATE") {
      var p = d.payload || {};
      var was = S.presentPatched;
      S.presentPatched = p.on ? !!p.patched : null;
      if (was !== S.presentPatched) syncBar();
      return;
    }
    if (d.type === "GBX_QUERY_RESULT") {
      var r = pending[d.payload.id];
      if (r) {
        delete pending[d.payload.id];
        r(d.payload);
      }
    }
  });
  function send(type, payload) {
    window.postMessage(
      Object.assign({ source: "GBX_CONTENT", type: type }, payload || {}),
      window.location.origin,
    );
  }
  function ask(opName, query, variables) {
    return new Promise(function (resolve) {
      var id = "q" + ++qid;
      pending[id] = resolve;
      send("GBX_QUERY", {
        id: id,
        opName: opName,
        query: query,
        variables: variables,
      });
      setTimeout(function () {
        if (pending[id]) {
          delete pending[id];
          resolve({ error: "timeout" });
        }
      }, 25000);
    });
  }

  var Q = [
    "query gbxAssessment($id: ID!) {",
    "  node(id: $id, type: ASSIGNMENT) {",
    "    id",
    "    ... on Assignment {",
    "      id contentType",
    "      content { id ... on Assessment { id title { id value } assessmentType { id value }",
    "        assessmentTools { edges { node { id assessmentToolType assessmentToolItem {",
    "          ... on StandardRubric { id label",
    "            standardRubricCriterias { id label displaySequence",
    "              standard { id label code }",
    "              standardRubricDescriptors { id label description displaySequence",
    "                gradeScaleValue { id label abbreviation } } } } } } } } } }",
    "      assignedStudents { id status isSubmitted isEvaluated",
    "        student { id firstName lastName email sourceId }",
    "        toolResponses: toolResponsesV2(filters: {userFilter: ALL}) {",
    "          id toolId toolType toolResponses { id rowId columnId isDeleted } } }",
    "    }",
    "  }",
    "}",
  ].join("\n");

  function loadRubric(id) {
    if (S.rubrics[id] || S.loading[id]) return Promise.resolve();
    S.loading[id] = true;
    return ask("gbxAssessment", Q, { id: id }).then(function (out) {
      delete S.loading[id];
      if (
        !out ||
        out.error ||
        !out.result ||
        out.result.errors ||
        !out.result.data ||
        !out.result.data.node
      ) {
        S.rubrics[id] = {
          error: errText(out),
          criteria: [],
          byStudent: {},
          status: {},
          descriptors: {},
          students: [],
        };
      } else {
        S.rubrics[id] = parse(out.result.data.node);
      }
      render();
    });
  }
  function errText(o) {
    if (!o) return "no response";
    if (o.error) return o.error;
    if (o.result && o.result.errors && o.result.errors[0])
      return o.result.errors[0].message;
    return "unknown error";
  }

  function parse(node) {
    var out = {
      criteria: [],
      byStudent: {},
      status: {},
      descriptors: {},
      students: [],
      error: null,
      assessmentType: ((node.content || {}).assessmentType || {}).value || "",
    };
    (((node.content || {}).assessmentTools || {}).edges || []).forEach(
      function (e) {
        var n = e.node || {};
        if (n.assessmentToolType !== "STANDARD_BASED_RUBRIC") return;
        ((n.assessmentToolItem || {}).standardRubricCriterias || []).forEach(
          function (c) {
            var std = c.standard || {};
            var ds = (c.standardRubricDescriptors || [])
              .slice()
              .sort(function (a, b) {
                return (a.displaySequence || 0) - (b.displaySequence || 0);
              });
            ds.forEach(function (d) {
              var g = d.gradeScaleValue || {};
              out.descriptors[d.id] = {
                abbr: g.abbreviation || d.label || "?",
                name: g.label || "",
                desc: d.description || "",
                seq: d.displaySequence || 0,
                total: ds.length,
              };
            });
            out.criteria.push({
              id: c.id,
              code: std.code || c.label || "Standard",
              label: std.label || c.label || "",
              seq: c.displaySequence || 0,
            });
          },
        );
      },
    );
    out.criteria.sort(function (a, b) {
      return a.seq - b.seq;
    });
    (node.assignedStudents || []).forEach(function (s) {
      var st = s.student || {},
        email = (st.email || "").trim().toLowerCase();
      if (!email) return;
      out.students.push({
        email: email,
        first: st.firstName || "",
        last: st.lastName || "",
        sourceId: st.sourceId || "",
      });
      out.status[email] = s.status || "";
      var map = {};
      (s.toolResponses || []).forEach(function (t) {
        if (t.toolType !== "STANDARD_BASED_RUBRIC") return;
        (t.toolResponses || []).forEach(function (r) {
          if (!r.isDeleted) map[r.rowId] = r.columnId;
        });
      });
      out.byStudent[email] = map;
    });
    return out;
  }

  /* ---------- Present mode ----------
     One switch, both views. The canvas half is done by the page-world hook
     (it replaces the student column's cells outright); everything the content
     script draws itself — the fallback table, the tooltips, the CSV — goes
     through labelFor() instead of the student's name.

     Ordering matters too. Sorting the roster by surname and then numbering
     the rows would hand the room an alphabetical key, so in Present mode the
     roster is ordered by a hash of the email instead: stable for one class,
     and carrying nothing a viewer can read backwards. */

  function hashStr(v) {
    var h = 2166136261;
    for (var i = 0; i < v.length; i++) {
      h ^= v.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  /* Index is the student's position in the roster this view is drawing. */
  function labelFor(s, index) {
    if (!S.present) return nameOf(s);
    var n = pad2(index + 1);
    if (S.presentStyle === "initials") {
      var a = (s.first || "").trim().charAt(0),
        b = (s.last || "").trim().charAt(0);
      var ini =
        (b ? b.toUpperCase() + "." : "") +
        (a ? " " + a.toUpperCase() + "." : "");
      ini = ini.trim();
      if (ini) return ini + "  \u00b7  " + n;
    }
    return "Student " + n;
  }
  function subLabelFor(s) {
    return S.present ? "" : s.email;
  }

  function setPresent(on, style) {
    S.present = !!on;
    if (style) S.presentStyle = style;
    document.documentElement.classList.toggle("gbx-present", S.present);
    if (!S.present) S.presentPatched = null;
    send("GBX_SET_PRIVACY", {
      payload: { on: S.present, style: S.presentStyle },
    });
    try {
      chrome.storage.local.set({
        presentMode: { on: S.present, style: S.presentStyle },
      });
    } catch (e) {}
    render();
  }

  function loadPresent() {
    try {
      chrome.storage.local.get([PRIVACY_KEY], function (got) {
        var v = got && got[PRIVACY_KEY];
        if (!v || !v.on) return;
        S.presentStyle = v.style || "pseudonym";
        setPresent(true, S.presentStyle);
      });
    } catch (e) {}
  }

  /* Alt+P, so it can be armed without hunting for the toolbar mid-lesson. */
  document.addEventListener("keydown", function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (String(e.key).toLowerCase() !== "p") return;
    e.preventDefault();
    setPresent(!S.present, S.presentStyle);
  });

  /* ---------- selection helpers ---------- */
  function stdAssignments() {
    return S.assignments.filter(function (a) {
      if (!a.hasStandardRubric) return false;
      if (S.focus) return a.assignmentId === S.focus;
      if (S.types && !S.types[a.assessmentType || ""]) return false;
      return true;
    });
  }
  function activeAssignments() {
    return stdAssignments().filter(function (a) {
      return S.expanded[a.assignmentId];
    });
  }
  function roster() {
    var seen = {},
      list = [];
    stdAssignments().forEach(function (a) {
      var r = S.rubrics[a.assignmentId];
      if (!r) return;
      r.students.forEach(function (s) {
        if (!seen[s.email]) {
          seen[s.email] = 1;
          list.push(s);
        }
      });
    });
    if (S.present) {
      list.sort(function (a, b) {
        return hashStr(a.email) - hashStr(b.email);
      });
      return list;
    }
    list.sort(function (a, b) {
      var x = (a.last + " " + a.first).trim().toLowerCase(),
        y = (b.last + " " + b.first).trim().toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    });
    return list;
  }
  var NEUTRAL = { bg: "#FFFFFF", fg: "#2B333B" };
  function cellFor(rub, email, crit) {
    var descId = (rub.byStudent[email] || {})[crit.id];
    var d = descId ? rub.descriptors[descId] : null;
    var col = STATUS[rub.status[email]] || NEUTRAL;
    return {
      t: d ? d.abbr : "\u2013",
      bg: col.bg,
      fg: d ? col.fg : "#C2C7CE",
      d: d,
    };
  }

  /* ---------- toolbar ---------- */
  var E = {};
  function gridEl() {
    return document.querySelector(GRID);
  }

  function mount() {
    var g = gridEl();
    if (!g || !g.parentElement) return;
    if (E.bar && E.bar.isConnected) return;

    E.bar = document.createElement("div");
    E.bar.className = "gbx-bar";

    E.toggle = mkBtn("", "gbx-btn", function () {
      var list = stdAssignments();
      var anyClosed = list.some(function (a) {
        return !S.expanded[a.assignmentId];
      });
      list.forEach(function (a) {
        if (anyClosed) {
          S.expanded[a.assignmentId] = true;
          loadRubric(a.assignmentId);
        } else delete S.expanded[a.assignmentId];
      });
      S.applied = null;
      render();
    });
    E.toggle.appendChild(icon());
    E.toggleLabel = document.createElement("span");
    E.toggle.appendChild(E.toggleLabel);

    E.focus = document.createElement("select");
    E.focus.className = "gbx-select";
    E.focus.addEventListener("change", function () {
      S.focus = E.focus.value;
      if (S.focus) {
        S.expanded[S.focus] = true;
        loadRubric(S.focus);
      }
      render();
    });

    E.types = document.createElement("span");
    E.types.className = "gbx-chips";

    E.view = mkBtn("View: in grid", "gbx-btn gbx-ghost", function () {
      S.prefer = S.prefer === "inline" ? "table" : "inline";
      render();
    });
    E.present = mkBtn("", "gbx-btn gbx-ghost gbx-present-btn", function () {
      setPresent(!S.present, S.presentStyle);
    });
    E.present.appendChild(eyeIcon());
    E.presentLabel = document.createElement("span");
    E.present.appendChild(E.presentLabel);

    E.csv = mkBtn("Export CSV", "gbx-btn gbx-ghost", exportCsv);
    E.note = document.createElement("span");
    E.note.className = "gbx-note";
    E.ver = document.createElement("span");
    E.ver.className = "gbx-ver";
    try {
      E.ver.textContent = "v" + chrome.runtime.getManifest().version;
    } catch (e) {
      E.ver.textContent = "";
    }

    [
      E.toggle,
      E.focus,
      E.types,
      E.view,
      E.present,
      E.csv,
      E.note,
      E.ver,
    ].forEach(function (n) {
      E.bar.appendChild(n);
    });

    E.panel = document.createElement("div");
    E.panel.className = "gbx-panel";
    E.panel.style.display = "none";

    g.parentElement.insertBefore(E.bar, g);
    g.parentElement.insertBefore(E.panel, g.nextSibling);
    alignBar();
    syncBar();
  }

  /* Line the toolbar up with the table's left edge, not the container's. */
  function alignBar() {
    if (!E.bar) return;
    var head = document.querySelector("table.gradebook-table-header");
    var g = gridEl();
    if (!head || !g) return;
    var delta = Math.round(
      head.getBoundingClientRect().left - g.getBoundingClientRect().left,
    );
    E.bar.style.paddingLeft = (delta > 0 && delta < 80 ? delta : 0) + "px";
  }

  function icon() {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 16 16");
    s.setAttribute("class", "gbx-icon");
    var parts = [
      ["0.8", "2.5", "3.4", "11", "#FFFFFF"],
      ["5.2", "2.5", "3.4", "11", "#8ED0A0"],
      ["9.6", "2.5", "3.4", "11", "#7FB3E0"],
    ];
    parts.forEach(function (p) {
      var r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      r.setAttribute("x", p[0]);
      r.setAttribute("y", p[1]);
      r.setAttribute("width", p[2]);
      r.setAttribute("height", p[3]);
      r.setAttribute("rx", "1");
      r.setAttribute("fill", p[4]);
      s.appendChild(r);
    });
    return s;
  }
  /* Open eye when identities are visible, struck-through eye when hidden. */
  function eyeIcon() {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 20 20");
    s.setAttribute("class", "gbx-icon gbx-eye");
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "1.6");
    s.setAttribute("stroke-linecap", "round");
    var eye = document.createElementNS(ns, "path");
    eye.setAttribute(
      "d",
      "M1.8 10S4.9 4.8 10 4.8 18.2 10 18.2 10 15.1 15.2 10 15.2 1.8 10 1.8 10Z",
    );
    var pupil = document.createElementNS(ns, "circle");
    pupil.setAttribute("cx", "10");
    pupil.setAttribute("cy", "10");
    pupil.setAttribute("r", "2.4");
    var slash = document.createElementNS(ns, "path");
    slash.setAttribute("d", "M3 17 17 3");
    slash.setAttribute("class", "gbx-eye-slash");
    s.appendChild(eye);
    s.appendChild(pupil);
    s.appendChild(slash);
    return s;
  }

  function mkBtn(text, cls, fn) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    if (text) b.textContent = text;
    b.addEventListener("click", fn);
    return b;
  }

  function syncBar() {
    if (!E.bar) return;
    var list = stdAssignments();
    var anyClosed = list.some(function (a) {
      return !S.expanded[a.assignmentId];
    });
    E.toggleLabel.textContent = anyClosed ? "Show standards" : "Hide standards";
    E.view.textContent = useInline() ? "View: in grid" : "View: table";
    E.presentLabel.textContent = S.present
      ? "Present mode: on"
      : "Present mode";
    E.present.classList.toggle("on", S.present);
    E.present.setAttribute("aria-pressed", S.present ? "true" : "false");
    E.present.title = S.present
      ? "Show student names again (Alt+P)"
      : "Hide student names, emails and photos so the gradebook can be projected (Alt+P)";
    E.view.disabled = S.prefer === "inline" && !useInline();

    // focus dropdown
    var want = [""].concat(
      S.assignments
        .filter(function (a) {
          return a.hasStandardRubric;
        })
        .map(function (a) {
          return a.assignmentId;
        }),
    );
    var have = [].slice.call(E.focus.options).map(function (o) {
      return o.value;
    });
    if (want.join("|") !== have.join("|")) {
      E.focus.textContent = "";
      var all = document.createElement("option");
      all.value = "";
      all.textContent = "All assessments";
      E.focus.appendChild(all);
      S.assignments
        .filter(function (a) {
          return a.hasStandardRubric;
        })
        .forEach(function (a) {
          var o = document.createElement("option");
          o.value = a.assignmentId;
          o.textContent = a.title || "Untitled";
          E.focus.appendChild(o);
        });
    }
    E.focus.value = S.focus;

    // type chips
    var present = {};
    S.assignments
      .filter(function (a) {
        return a.hasStandardRubric;
      })
      .forEach(function (a) {
        present[a.assessmentType || ""] = 1;
      });
    var keys = Object.keys(present);
    var sig =
      keys.join("|") +
      "#" +
      (S.types ? Object.keys(S.types).join(",") : "all") +
      "#" +
      (S.focus ? "f" : "");
    if (E.types.getAttribute("data-sig") !== sig) {
      E.types.setAttribute("data-sig", sig);
      E.types.textContent = "";
      E.types.style.display = keys.length > 1 && !S.focus ? "" : "none";
      if (keys.length > 1 && !S.focus) {
        keys.forEach(function (k) {
          var on = !S.types || !!S.types[k];
          var c = mkBtn(
            typeLabel(k),
            "gbx-chip-btn" + (on ? " on" : ""),
            function () {
              if (!S.types) {
                S.types = {};
                keys.forEach(function (x) {
                  S.types[x] = true;
                });
              }
              S.types[k] = !S.types[k];
              if (
                keys.every(function (x) {
                  return S.types[x];
                })
              )
                S.types = null;
              render();
            },
          );
          E.types.appendChild(c);
        });
      }
    }

    var loaded = list.filter(function (a) {
      return S.rubrics[a.assignmentId];
    }).length;
    var expanded = activeAssignments().length;
    var bits = [];
    if (expanded) bits.push(expanded + " expanded");
    if (loaded < list.length && expanded) bits.push("loading…");
    // A privacy control that silently fails is worse than none, so say so loudly.
    if (S.present && S.presentPatched === false) {
      bits.push(
        "\u26a0 Present mode could not redact Toddle\u2019s own grid — switch to table view before projecting",
      );
    }
    if (S.applied === false)
      bits.push(
        "in-grid columns not accepted by Toddle\u2019s table — showing them below",
      );
    else if (S.prefer === "inline" && S.gridOk === false)
      bits.push("in-grid columns unavailable — showing table");
    E.note.textContent = bits.join(" · ");
    E.note.classList.toggle(
      "gbx-warn",
      S.present && S.presentPatched === false,
    );
  }

  /* ---------- render ---------- */
  function useInline() {
    return (
      S.prefer === "inline" &&
      S.gridOk === true &&
      !!S.columnIds &&
      S.applied !== false
    );
  }

  function render() {
    mount();
    syncBar();
    if (useInline()) renderInline();
    else {
      send("GBX_SET_GRID", { payload: { groups: [], cells: {} } });
      clearHeader();
      renderTable();
    }
    syncArrows(); // the expand control belongs to the header in BOTH modes
  }

  function stdColumnIndex(assignmentId) {
    if (!S.columnIds) return -1;
    for (var i = 0; i < S.columnIds.length; i++) {
      var id = S.columnIds[i];
      if (
        id.indexOf(assignmentId + "__evaluationStatus__") === 0 &&
        /_STANDARD_BASED_RUBRIC$/.test(id)
      )
        return i;
    }
    return -1;
  }

  function renderInline() {
    E.panel.style.display = "none";
    var g = gridEl();
    if (g) g.style.display = "";

    var groups = [],
      cells = {};
    activeAssignments().forEach(function (a) {
      var rub = S.rubrics[a.assignmentId];
      if (!rub || rub.error || !rub.criteria.length) return;
      var cols = rub.criteria.map(function (c) {
        var key = a.assignmentId + "_" + c.id;
        cells[key] = {};
        rub.students.forEach(function (s) {
          var v = cellFor(rub, s.email, c);
          cells[key][s.email] = { t: v.t, bg: v.bg, fg: v.fg };
        });
        return { key: key, title: c.code, width: COL_W };
      });
      groups.push({ assignmentId: a.assignmentId, columns: cols });
    });

    send("GBX_SET_GRID", { payload: { groups: groups, cells: cells } });
    // Painting header cells for columns the canvas did not take would leave the
    // header and the rows out of step, so wait until the body is confirmed.
    paintHeader(S.applied === false ? [] : groups);
  }

  /* Clears only the injected COLUMNS. The expand controls are managed by
     syncArrows() and must survive in table mode too — they are how the user
     expands in the first place. */
  function clearHeader() {
    var head = document.querySelector("table.gradebook-table-header");
    if (!head) return;
    [].slice.call(head.querySelectorAll(".gbx-th")).forEach(function (n) {
      n.remove();
    });
    [].slice
      .call(head.querySelectorAll("[data-gbx-span]"))
      .forEach(function (n) {
        n.colSpan = parseInt(n.getAttribute("data-gbx-span"), 10) || n.colSpan;
        n.removeAttribute("data-gbx-span");
      });
    if (head.hasAttribute("data-gbx-basewidth"))
      head.style.width = head.getAttribute("data-gbx-basewidth") + "px";
    S.headerSig = "";
  }

  /* Insert matching <th> cells into Toddle's DOM header table. */
  function paintHeader(groups) {
    var head = document.querySelector("table.gradebook-table-header");
    if (!head || !head.tHead || head.tHead.rows.length < 2) return;
    var groupRow = head.tHead.rows[0],
      toolRow = head.tHead.rows[1];

    if (!head.hasAttribute("data-gbx-basewidth") && head.style.width) {
      head.setAttribute(
        "data-gbx-basewidth",
        String(parseInt(head.style.width, 10)),
      );
    }
    clearHeader();
    if (!groups.length) return;

    var groupCells = [].slice.call(groupRow.cells).filter(function (c) {
      return c.rowSpan !== 2;
    });
    var byAssignment = {};
    S.assignments.forEach(function (a, i) {
      if (groupCells[i]) byAssignment[a.assignmentId] = groupCells[i];
    });

    var extra = 0;
    groups
      .slice()
      .reverse()
      .forEach(function (grp) {
        var gdgIndex = stdColumnIndex(grp.assignmentId);
        if (gdgIndex < 1) return;
        var toolIndex = gdgIndex - 1; // header row 1 has no Students cell
        var ref = toolRow.cells[toolIndex];
        if (!ref) return;
        var after = ref.nextSibling;
        grp.columns.forEach(function (col) {
          var th = document.createElement("th");
          th.className = "gradebook-header-cell gbx-th";
          th.style.minWidth = col.width + "px";
          th.style.width = col.width + "px";
          var inner = document.createElement("div");
          inner.className = "gbx-th-inner";
          inner.textContent = col.title;
          var rub = S.rubrics[grp.assignmentId];
          var crit =
            rub &&
            rub.criteria.filter(function (c) {
              return grp.assignmentId + "_" + c.id === col.key;
            })[0];
          if (crit) inner.setAttribute("data-gbx-tip", crit.label || crit.code);
          th.appendChild(inner);
          toolRow.insertBefore(th, after);
          extra += col.width;
        });
        var gc = byAssignment[grp.assignmentId];
        if (gc) {
          gc.setAttribute("data-gbx-span", String(gc.colSpan));
          gc.colSpan = gc.colSpan + grp.columns.length;
        }
      });

    var base = parseInt(head.getAttribute("data-gbx-basewidth"), 10);
    if (base) head.style.width = base + extra + "px";
    S.headerSig = groups
      .map(function (g) {
        return g.assignmentId + ":" + g.columns.length;
      })
      .join("|");
  }

  /* Expand/collapse control, placed in the assessment's own header cell.
     Toddle sets `position: static` inline on the <th>, so we anchor to the
     `div.relative` it already renders inside each header cell instead of
     fighting that inline style. */
  function syncArrows() {
    var head = document.querySelector("table.gradebook-table-header");
    if (!head || !head.tHead || !head.tHead.rows.length) return;
    var groupRow = head.tHead.rows[0];
    var groupCells = [].slice.call(groupRow.cells).filter(function (c) {
      return c.rowSpan !== 2;
    });
    S.assignments.forEach(function (a, i) {
      if (!a.hasStandardRubric) return;
      var cell = groupCells[i];
      if (!cell) return;
      var host = cell.children[0] || cell;
      var on = !!S.expanded[a.assignmentId];
      var existing = host.querySelector(".gbx-arrow");
      if (existing) {
        // already there — just reflect state
        existing.textContent = on ? "\u2039" : "\u203A";
        existing.className = "gbx-arrow" + (on ? " on" : "");
        existing.setAttribute("aria-expanded", on ? "true" : "false");
        return;
      }
      var b = mkBtn(
        on ? "\u2039" : "\u203A",
        "gbx-arrow" + (on ? " on" : ""),
        function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          if (S.expanded[a.assignmentId]) delete S.expanded[a.assignmentId];
          else {
            S.expanded[a.assignmentId] = true;
            loadRubric(a.assignmentId);
          }
          S.applied = null; // re-test in-grid for this new set of columns
          render();
        },
      );
      b.title = on
        ? "Hide the standards for this assessment"
        : "Show a column per standard for this assessment";
      b.setAttribute("aria-label", b.title);
      b.setAttribute("aria-expanded", on ? "true" : "false");
      // Toddle's header cell is itself a popover trigger — keep our clicks out of it.
      ["mousedown", "mouseup", "pointerdown", "pointerup"].forEach(
        function (evt) {
          b.addEventListener(evt, function (e) {
            e.stopPropagation();
          });
        },
      );
      host.appendChild(b);
    });
  }

  /* ---------- fallback table ---------- */
  function renderTable() {
    var g = gridEl();
    var list = activeAssignments();
    if (!list.length) {
      E.panel.style.display = "none";
      if (g) g.style.display = "";
      return;
    }
    if (g) g.style.display = "none";
    E.panel.style.display = "";
    E.panel.textContent = "";

    var scroll = document.createElement("div");
    scroll.className = "gbx-scroll";
    var table = document.createElement("table");
    table.className = "gbx-table";
    var thead = document.createElement("thead");
    var r1 = document.createElement("tr"),
      r2 = document.createElement("tr");
    var corner = document.createElement("th");
    corner.className = "gbx-corner";
    corner.rowSpan = 2;
    corner.textContent = S.present ? "Students (hidden)" : "Students";
    r1.appendChild(corner);
    var cols = [];
    list.forEach(function (a) {
      var rub = S.rubrics[a.assignmentId];
      var crits = rub && !rub.error ? rub.criteria : [];
      var th = document.createElement("th");
      th.className = "gbx-group";
      th.colSpan = Math.max(1, crits.length);
      th.textContent = a.title || "Untitled";
      r1.appendChild(th);
      if (!crits.length) {
        var e = document.createElement("th");
        e.className = "gbx-std gbx-muted";
        e.textContent = rub
          ? rub.error
            ? "Unavailable"
            : "No standards"
          : "Loading…";
        r2.appendChild(e);
        cols.push(null);
      } else
        crits.forEach(function (c) {
          var s = document.createElement("th");
          s.className = "gbx-std";
          s.textContent = c.code;
          s.setAttribute("data-gbx-tip", c.label || c.code);
          r2.appendChild(s);
          cols.push({ a: a, c: c });
        });
    });
    thead.appendChild(r1);
    thead.appendChild(r2);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    var people = roster();
    if (!people.length) {
      var er = document.createElement("tr");
      var ec = document.createElement("td");
      ec.className = "gbx-empty";
      ec.colSpan = cols.length + 1;
      var stillLoading = list.some(function (a) {
        return !S.rubrics[a.assignmentId];
      });
      ec.textContent = stillLoading
        ? "Loading students and ratings\u2026"
        : "No students found for these assessments.";
      er.appendChild(ec);
      tbody.appendChild(er);
    }
    people.forEach(function (s, rowIndex) {
      var tr = document.createElement("tr");
      var nm = document.createElement("td");
      nm.className = "gbx-name";
      var a1 = document.createElement("div");
      a1.className = "gbx-name-main";
      a1.textContent = labelFor(s, rowIndex);
      nm.appendChild(a1);
      var sub = subLabelFor(s);
      if (sub) {
        var a2 = document.createElement("div");
        a2.className = "gbx-name-sub";
        a2.textContent = sub;
        nm.appendChild(a2);
      }
      tr.appendChild(nm);
      cols.forEach(function (col) {
        var td = document.createElement("td");
        td.className = "gbx-cell";
        if (!col) {
          tr.appendChild(td);
          return;
        }
        var rub = S.rubrics[col.a.assignmentId];
        var v = cellFor(rub, s.email, col.c);
        var chip = document.createElement("span");
        chip.className = "gbx-chip" + (v.d ? "" : " gbx-chip-empty");
        chip.textContent = v.t;
        chip.style.background = v.bg;
        chip.style.color = v.fg;
        chip.setAttribute("data-gbx-tip", tipFor(v, col.c, rub, s.email));
        td.appendChild(chip);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroll.appendChild(table);
    E.panel.appendChild(scroll);
  }

  function tipFor(v, crit, rub, email) {
    /* The tip is keyed by email but never shows it. */
    var t = v.d
      ? (v.d.name || v.d.abbr) + (v.d.desc ? "\n" + v.d.desc : "")
      : "Not rated";
    var st = STATUS[rub.status[email]];
    if (st) t += "\n" + st.label;
    return t + "\n—\n" + crit.code + " · " + (crit.label || "");
  }
  function nameOf(s) {
    return (
      ((s.last || "") + (s.first ? ", " + s.first : ""))
        .replace(/^,\s*/, "")
        .trim() || s.email
    );
  }

  /* ---------- CSV ---------- */
  function exportCsv() {
    // In Present mode the export is pseudonymised too — a file exported while
    // projecting must not be the thing that re-identifies the class.
    var rows = [
      [
        "Student",
        "Email",
        "Student ID",
        "Assessment",
        "Type",
        "Standard code",
        "Standard",
        "Rating",
        "Rating name",
        "Submission status",
      ],
    ];
    roster().forEach(function (s, rowIndex) {
      stdAssignments().forEach(function (a) {
        var r = S.rubrics[a.assignmentId];
        if (!r || r.error) return;
        r.criteria.forEach(function (c) {
          var id = (r.byStudent[s.email] || {})[c.id];
          var d = id ? r.descriptors[id] : null;
          rows.push([
            labelFor(s, rowIndex),
            S.present ? "" : s.email,
            S.present ? "" : s.sourceId,
            a.title || "",
            typeLabel(a.assessmentType),
            c.code,
            c.label,
            d ? d.abbr : "",
            d ? d.name : "",
            r.status[s.email] || "",
          ]);
        });
      });
    });
    if (rows.length === 1) {
      alert("Nothing to export yet — expand at least one assessment.");
      return;
    }
    var csv = rows
      .map(function (r) {
        return r
          .map(function (v) {
            return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
          })
          .join(",");
      })
      .join("\r\n");
    var blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = S.present
      ? "gradebook-standards-anonymised.csv"
      : "gradebook-standards.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
    }, 3000);
  }

  /* ---------- tooltip ---------- */
  var tip = null;
  document.addEventListener("mouseover", function (e) {
    var el =
      e.target && e.target.closest ? e.target.closest("[data-gbx-tip]") : null;
    if (!el) return;
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "gbx-tip";
      document.body.appendChild(tip);
    }
    tip.textContent = el.getAttribute("data-gbx-tip");
    tip.style.display = "block";
    var r = el.getBoundingClientRect();
    tip.style.left =
      Math.max(8, Math.min(window.innerWidth - 330, r.left)) + "px";
    var top = r.bottom + 8;
    if (top + tip.offsetHeight > window.innerHeight - 8)
      top = Math.max(8, r.top - tip.offsetHeight - 8);
    tip.style.top = top + "px";
  });
  document.addEventListener("mouseout", function (e) {
    if (!tip) return;
    if (e.target && e.target.closest && e.target.closest("[data-gbx-tip]"))
      tip.style.display = "none";
  });

  /* ---------- lifecycle ---------- */
  var t = null;
  function expectedCols() {
    if (!useInline()) return 0;
    var n = 0;
    activeAssignments().forEach(function (a) {
      var r = S.rubrics[a.assignmentId];
      if (r && !r.error) n += r.criteria.length;
    });
    return n;
  }
  function schedule() {
    if (t) return;
    t = setTimeout(function () {
      t = null;
      mount();
      alignBar();
      var head = document.querySelector("table.gradebook-table-header");
      if (!head) return;
      var onScreen = head.querySelectorAll("th.gbx-th").length;
      var arrows = head.querySelectorAll(".gbx-arrow").length;
      var wantArrows = S.assignments.filter(function (a) {
        return a.hasStandardRubric;
      }).length;
      // React re-renders wipe our cells; repaint whenever the DOM drifts from state.
      if (onScreen !== expectedCols() || arrows !== wantArrows) render();
    }, 220);
  }
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  send("GBX_PING");
  setInterval(function () {
    send("GBX_PING");
  }, 4000);
  // Toddle is a single-page app: a route change remounts the grid and the hook
  // loses its patch, so re-assert Present mode rather than assuming it holds.
  setInterval(function () {
    if (S.present)
      send("GBX_SET_PRIVACY", { payload: { on: true, style: S.presentStyle } });
  }, 4000);
  loadPresent();
  schedule();
})();
