/* Toddle Gradebook Standards Expander — content script (isolated world).
 *
 * Inline mode (default): expands every assessment tool (rubrics, checklists,
 * scores, comments, grade scales, learning goals, standards-based rubrics) into
 * real columns inside Toddle's own canvas grid, with matching header cells in
 * Toddle's DOM header table. Each tool's columns sit right after that tool's
 * own column.
 * Table mode (fallback): renders a standalone table using Toddle's own grid
 * metrics, used when the grid patch is unavailable.
 */
(function () {
  "use strict";

  /* Licensing. src/licence.js runs first in this same isolated world and puts
     TEELicence on the window. If it is somehow absent — an older packaged
     build, a load-order change — everything unlocks rather than everything
     breaking: a teacher losing a feature they paid for is a worse failure than
     a teacher getting one they did not. */
  function licensed(feature) {
    try {
      return !window.TEELicence || window.TEELicence.can(feature);
    } catch (e) {
      return true;
    }
  }

  /* The licence page opens from the extension itself (background.js):
     it is not reachable from any web page. */
  function openLicencePage() {
    try {
      chrome.runtime.sendMessage({ type: "GBX_OPEN_OPTIONS" });
    } catch (e) {}
  }

  /* The gradebook switch (toolbar menu, "Gradebook tools"), under the
     master switch ("Extension on"), which beats it. Off means off: no
     toolbar, no columns, no CSV, and no gradebook queries. Read from the
     extension's own storage, which this world can reach directly. */
  var extensionOn = true;
  (function watchMaster() {
    var T = window.TEESettings;
    if (!T || !chrome || !chrome.storage) return;
    function apply(stored) {
      var on = T.switchedOn(T.normalise(stored), "gradebook");
      if (on === extensionOn) return;
      extensionOn = on;
      render();
    }
    try {
      chrome.storage.local.get(T.KEY, function (r) {
        apply(r && r[T.KEY]);
      });
      chrome.storage.onChanged.addListener(function (ch, area) {
        if (area === "local" && ch[T.KEY]) apply(ch[T.KEY].newValue);
      });
    } catch (e) {}
  })();

  var GRID = '[class*="AssessmentGradebookDataGrid__container"]';
  var pending = {},
    qid = 0;

  var S = {
    assignments: [],
    data: {}, // assignmentId -> parsed assessment (see parse())
    alias: {}, // student ID or email (as the grid shows it) -> student key
    loading: {},
    columnIds: null,
    gridOk: null,
    applied: null, // did the canvas actually take the injected columns?
    open: {}, // columnId -> true: the tools expanded (see gradebook-core.js)
    focus: "", // '' = all, else assignmentId
    tasks: null, // task types shown (null = all), see gradebook-core.js
    kinds: null, // summative/formative, for assessments only (null = both)
    prefer: "inline", // what the user asked for: 'inline' | 'table'
    headerSig: "", // what we last painted into Toddle's header
    gridSig: null, // what we last sent to the page-world grid patch
    version: 0, // bumps whenever loaded data changes
  };

  /* ---------- palettes ---------- */
  /* Cell colour always means SUBMISSION STATUS, exactly as it does everywhere
     else in the Toddle gradebook. The value is carried by the text, never by the
     background, so the two never compete for the same signal. */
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
  var NEUTRAL = { bg: "#FFFFFF", fg: "#2B333B" };
  var EMPTY_FG = "#C2C7CE";
  var DASH = "–";

  /* The type of each task, worded exactly as Toddle words it (its own
     English strings: summative_assessment, formative_assessment,
     learning_experience, quick_task, worksheet). Toddle keeps this in the
     content's `assessmentType` field — the field the type chips filter on. */
  var TYPE_LABELS = {
    SA: "Summative assessment",
    FA: "Formative assessment",
    le: "Learning experience",
    QT: "Quick task",
    worksheet: "Worksheet",
  };
  /* The filter's own labels: task types, and the two kinds of assessment. */
  var TASK_LABELS = {
    assessment: "Assessment",
    le: "Learning experience",
    QT: "Quick task",
    worksheet: "Worksheet",
  };
  var KIND_LABELS = { summative: "Summative", formative: "Formative" };

  function typeLabel(v) {
    if (TYPE_LABELS[v]) return TYPE_LABELS[v];
    if (!v) return "Other";
    /* A type Toddle adds later: "PROJECT_TASK" → "Project task". */
    var s = String(v).replace(/[_-]+/g, " ").toLowerCase().trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /* Tool types we know how to expand, with a display name and column width. */
  var TOOLS = {
    STANDARD_BASED_RUBRIC: { label: "Standards-based rubric", w: 92 },
    SCORE_BASED_RUBRIC: { label: "Score-based rubric", w: 92 },
    RUBRIC: { label: "Rubric", w: 100 },
    SINGLE_POINT_RUBRIC: { label: "Single-point rubric", w: 110 },
    CHECKLIST: { label: "Checklist", w: 92 },
    SCORE: { label: "Score", w: 80 },
    COMMENT: { label: "Comment", w: 170 },
    GRADE_SCALE_TOOL: { label: "Grade", w: 84 },
    STANDARD_TOOL: { label: "Standards", w: 92 },
    LEARNING_GOAL_TOOL: { label: "Learning goals", w: 92 },
    LEARNING_GOALS: { label: "Learning goals", w: 92 },
  };
  function toolLabel(t) {
    return (TOOLS[t] && TOOLS[t].label) || String(t || "");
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
      var ids = d.payload.columnIds || null;
      // A different column set (tab switch, filter, new grid) deserves a fresh
      // in-grid attempt; the same set re-reported by the ping changes nothing.
      if ((ids || []).join("|") !== (S.columnIds || []).join("|"))
        S.applied = null;
      S.columnIds = ids;
      render();
    }
    if (d.type === "GBX_HEADER_LABELS") syncArrows();
    if (d.type === "GBX_HOVER") {
      gridHover(d.payload || {});
      return;
    }
    if (d.type === "GBX_GRID_APPLIED") {
      var p = d.payload || {};
      // A report about an EMPTY column set says nothing about whether the
      // columns fit. Letting it reset `applied` made a real failure oscillate
      // forever: fail -> table mode sends [] -> null -> inline resends -> fail.
      // `applied` is reset explicitly whenever the user changes the selection.
      if (p.wanted === 0) return;
      var was = S.applied;
      S.applied = !!p.ok;
      if (was !== S.applied) render();
      return;
    }
    if (d.type === "GBX_GRID_STATUS") {
      var was2 = S.gridOk;
      S.gridOk = !!d.payload.ok;
      // The grid mounts after we first ping, so an early false is normal —
      // never latch on it, just re-render when the answer changes.
      if (was2 !== S.gridOk) render();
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
      /* hook.js answers on this channel only: no page script can read the
         answer or send a forged one */
      var channel = new MessageChannel();
      channel.port1.onmessage = function (ev) {
        channel.port1.close();
        var p = ev.data;
        if (!p || p.id !== id || !pending[id]) return;
        delete pending[id];
        resolve(p);
      };
      window.postMessage(
        {
          source: "GBX_CONTENT",
          type: "GBX_QUERY",
          id: id,
          opName: opName,
          query: query,
          variables: variables,
        },
        window.location.origin,
        [channel.port2],
      );
      setTimeout(function () {
        if (pending[id]) {
          delete pending[id];
          resolve({ error: "timeout" });
        }
      }, 25000);
    });
  }

  /* Field names come from Toddle's own getAssignmentDetails / getGradebookAssignments
     queries (introspection is disabled). Every inline fragment validates even when
     the assessment has no tool of that type. */
  /* The gradebook query and its learning-goal field ids live in queries.js,
     the list of everything the extension may ask Toddle. */
  var LG_UIDS = window.TEEQueries.LG_UIDS.slice();
  var Q = window.TEEQueries.GRADEBOOK;
  /* Without the grade scale's colours, once Toddle has refused them: the
     badges are a nicety, and never worth the gradebook. */
  var Q_PLAIN = window.TEEQueries.GRADEBOOK_PLAIN;
  var noColour = false;
  function refusedColour(out) {
    var errs = (out && out.result && out.result.errors) || [];
    return errs.some(function (e) {
      return /"color"/.test(String((e && e.message) || ""));
    });
  }

  function loadData(id) {
    if (!extensionOn) return Promise.resolve();
    if (S.data[id] || S.loading[id]) return Promise.resolve();
    S.loading[id] = true;
    var q = noColour ? Q_PLAIN : Q;
    return ask("gbxAssessment", q, { id: id, uids: LG_UIDS }).then(
      function (out) {
        delete S.loading[id];
        if (q === Q && refusedColour(out)) {
          noColour = true;
          return loadData(id);
        }
        if (
          !out ||
          out.error ||
          !out.result ||
          out.result.errors ||
          !out.result.data ||
          !out.result.data.node
        ) {
          S.data[id] = {
            error: errText(out),
            groups: [],
            status: {},
            students: [],
            skipped: [],
          };
        } else {
          try {
            S.data[id] = parse(id, out.result.data.node);
          } catch (e) {
            S.data[id] = {
              error: "parse: " + (e && e.message),
              groups: [],
              status: {},
              students: [],
              skipped: [],
            };
          }
        }
        S.version++;
        render();
      },
    );
  }
  function errText(o) {
    if (!o) return "no response";
    if (o.error) return o.error;
    if (o.result && o.result.errors && o.result.errors[0])
      return o.result.errors[0].message;
    return "unknown error";
  }

  /* ---------- parsing ---------- */
  function bySeq(a, b) {
    return (a.displaySequence || 0) - (b.displaySequence || 0);
  }
  function sorted(list) {
    return (list || []).slice().sort(bySeq);
  }
  /* Many schools prefix a standard's label with its own code in brackets —
     "(ABC.1.2) Uses evidence to support a claim". Where that is how a school
     writes them, the code makes a far better column heading than the full
     sentence, and the full text stays available on hover. Where it is not, the
     label is used as-is: nothing here assumes any particular scheme. */
  function codeOf(label) {
    var m = /^\s*\(([^)]{1,24})\)/.exec(label || "");
    return m ? m[1] : label || "";
  }
  /* Short text for a canvas cell.
     Whatever a school calls its levels is what gets rendered — this only makes
     it fit. A long multi-word level becomes its initials (a three-word level
     becomes three letters), anything else is truncated. No scale, descriptor
     set or abbreviation is defined in this extension; every label comes back
     from Toddle per assessment. */
  function short(s, n) {
    s = String(s == null ? "" : s)
      .replace(/\s+/g, " ")
      .trim();
    n = n || 12;
    if (s.length <= n) return s;
    var w = s.split(" ");
    if (w.length > 1 && w.length <= 5)
      return w
        .map(function (x) {
          return x.charAt(0).toUpperCase();
        })
        .join("");
    return s.slice(0, n - 1) + "…";
  }
  function clip(s, n) {
    s = String(s == null ? "" : s)
      .replace(/\s+/g, " ")
      .trim();
    return s.length <= n ? s : s.slice(0, n - 1) + "…";
  }
  function yesNo(label) {
    var l = String(label || "")
      .trim()
      .toLowerCase();
    if (/^(yes|y|true|done|complete|completed|met|achieved|present)$/.test(l))
      return "✓";
    if (/^(no|n|false|not done|incomplete|not met|not yet|absent)$/.test(l))
      return "✗";
    return null;
  }
  /* Toddle's rich text as plain text, read in an inert document
     (DOMParser): nothing in it runs, no image loads, no handler fires. */
  function stripHtml(s) {
    return window.GBXCore.textFromHtml(s, window.DOMParser);
  }

  /* Returns {groups:[{anchor, toolType, title, cols:[{key, code, label, cells:{email:cell}}]}], ...}
     where cell = {t, label, value, tip}. anchor is the Toddle column-id suffix
     after `__evaluationStatus__`. */
  function parse(aid, node) {
    var content = node.content || {};
    var out = {
      error: null,
      groups: [],
      status: {},
      students: [],
      skipped: [],
      assessmentType: (content.assessmentType || {}).value || "",
    };

    var resp = {},
      ratings = {},
      remarks = {};
    (node.assignedStudents || []).forEach(function (s) {
      /* Each student's key: their email, or, for a student without one,
         their student ID. Toddle's grid shows one or the other under the
         name (a school setting), and the hook matches rows by it, so cells
         are also filed under the ID (alias, below). */
      var st = s.student || {},
        addr = (st.email || "").trim().toLowerCase(),
        sid = (st.sourceId || "").trim().toLowerCase(),
        email = addr || sid || (st.id ? "id:" + st.id : "");
      if (!email) return;
      if (sid) S.alias[sid] = email;
      if (addr) S.alias[addr] = email;
      out.students.push({
        email: email,
        addr: addr,
        first: st.firstName || "",
        last: st.lastName || "",
        sourceId: st.sourceId || "",
      });
      out.status[email] = s.status || "";
      var byTool = {};
      (s.toolResponses || []).forEach(function (t) {
        var rows = byTool[t.toolId] || (byTool[t.toolId] = {});
        (t.toolResponses || []).forEach(function (r) {
          if (r.isDeleted) return;
          rows[r.rowId] = { col: r.columnId, text: r.subjectiveResponse || "" };
        });
      });
      resp[email] = byTool;
      ratings[email] = (s.ibPYPElementRatings || []).filter(function (r) {
        return r && !r.isDeleted;
      });
      remarks[email] = (s.elementRemarks || []).filter(function (r) {
        return r && !r.isDeleted;
      });
    });
    function rowsFor(email, toolId) {
      return (resp[email] || {})[toolId] || {};
    }
    function anyRow(email, toolId) {
      var rows = rowsFor(email, toolId),
        k = Object.keys(rows);
      return k.length ? rows[k[0]] : null;
    }

    function group(anchor, toolType, title, items, valueFn) {
      var cols = items.map(function (it) {
        var cells = {};
        out.students.forEach(function (s) {
          var v = valueFn(it, s.email);
          if (v && v.t !== "" && v.t != null) cells[s.email] = v;
        });
        var code = String(it.code == null ? "" : it.code)
          .replace(/\s+/g, " ")
          .trim();
        var label =
          String(it.label || "")
            .replace(/\s+/g, " ")
            .trim() || code;
        return {
          key: aid + "_" + it.key,
          code: code,
          label: label,
          cells: cells,
        };
      });
      if (cols.length)
        out.groups.push({
          anchor: anchor,
          toolType: toolType,
          title: title || toolLabel(toolType),
          cols: cols,
        });
      else out.skipped.push(toolType + " (no items)");
    }

    ((content.assessmentTools || {}).edges || []).forEach(function (e) {
      var n = e.node || {},
        type = n.assessmentToolType,
        item = n.assessmentToolItem || {};
      var anchor = n.id;
      var toolId = item.id || String(n.id || "").split("_")[0];
      var tkey = toolId;

      if (type === "STANDARD_BASED_RUBRIC" || type === "SCORE_BASED_RUBRIC") {
        var crits =
          item.standardRubricCriterias || item.genericRubricCriterias || [];
        var desc = {};
        var items = sorted(crits).map(function (c) {
          sorted(c.standardRubricDescriptors || c.descriptors).forEach(
            function (d) {
              var g = d.gradeScaleValue || {};
              desc[d.id] = {
                abbr: g.abbreviation || d.label || "?",
                name: g.label || d.label || "",
                colour: window.GBXCore.gradeColour(g.color),
                desc: d.description || "",
                score: d.score,
              };
            },
          );
          var std = c.standard || c.benchmark || {};
          return {
            key: tkey + "_" + c.id,
            id: c.id,
            code: std.code || codeOf(c.label) || "Criterion",
            label: std.label || c.label || "",
          };
        });
        group(anchor, type, item.label, items, function (it, email) {
          var r = rowsFor(email, toolId)[it.id];
          var d = r ? desc[r.col] : null;
          if (!d) return null;
          var scored =
            type === "SCORE_BASED_RUBRIC" && d.score != null && d.score !== "";
          var t = scored ? String(d.score) : short(d.abbr);
          return {
            t: t,
            badge: d.colour,
            value: scored ? String(d.score) : d.abbr,
            label: d.name || d.abbr,
            tip:
              (scored ? d.score + " · " : "") +
              (d.name || d.abbr) +
              (d.desc ? "\n" + d.desc : ""),
          };
        });
        return;
      }

      if (type === "RUBRIC") {
        var levels = {};
        (item.criterias || []).forEach(function (c) {
          levels[c.id] = c.label || "";
        });
        var cellText = {};
        (item.descriptors || []).forEach(function (d) {
          if (d.criteria && d.indicator)
            cellText[d.indicator.id + "|" + d.criteria.id] = stripHtml(d.label);
        });
        var rItems = sorted(item.indicators).map(function (ind) {
          return {
            key: tkey + "_" + ind.id,
            id: ind.id,
            code: codeOf(ind.label) || "Criterion",
            label: ind.label || "",
          };
        });
        group(anchor, type, item.title, rItems, function (it, email) {
          var r = rowsFor(email, toolId)[it.id];
          if (!r || levels[r.col] === undefined) return null;
          var lv = levels[r.col],
            dt = cellText[it.id + "|" + r.col];
          return {
            t: short(lv),
            value: lv,
            label: lv,
            tip: lv + (dt ? "\n" + dt : "") + (r.text ? "\n" + r.text : ""),
          };
        });
        return;
      }

      if (type === "SINGLE_POINT_RUBRIC") {
        var spCols = {};
        (item.criterias || []).forEach(function (c) {
          spCols[c.id] = c;
        });
        var spItems = sorted(item.standards).map(function (st) {
          return {
            key: tkey + "_" + st.id,
            id: st.id,
            code: codeOf(st.title) || "Criterion",
            label: (st.title || "") + (st.subTitle ? " — " + st.subTitle : ""),
          };
        });
        group(anchor, type, item.title, spItems, function (it, email) {
          var r = rowsFor(email, toolId)[it.id];
          if (!r) return null;
          var c = spCols[r.col] || {};
          var lv = c.title || "";
          var text = stripHtml(r.text);
          if (!lv && !text) return null;
          return {
            t: short(lv || text, 14),
            value: text || lv,
            label: lv,
            tip: (lv ? lv : "") + (text ? (lv ? "\n" : "") + text : ""),
          };
        });
        return;
      }

      if (type === "CHECKLIST") {
        var opts = {};
        (item.checklistOptionItems || []).forEach(function (o) {
          opts[o.id] = o.label || "";
        });
        var cItems = sorted(item.checklistItems).map(function (ci) {
          return {
            key: tkey + "_" + ci.id,
            id: ci.id,
            code: ci.label || "Item",
            label: ci.label || "",
          };
        });
        group(anchor, type, item.title, cItems, function (it, email) {
          var r = rowsFor(email, toolId)[it.id];
          if (!r || opts[r.col] === undefined) return null;
          var lab = opts[r.col];
          return {
            t: yesNo(lab) || short(lab),
            value: lab,
            label: lab,
            tip: lab,
          };
        });
        return;
      }

      if (type === "SCORE") {
        var max = (item.scoreToolData || {}).maxScore;
        var scoreCode = max ? "Score /" + max : "Score";
        group(
          anchor,
          type,
          "",
          [{ key: tkey + "_v", code: scoreCode, label: scoreCode }],
          function (it, email) {
            var sc = null;
            (ratings[email] || []).forEach(function (r) {
              if (
                r.ibPYPElementType === "SCORE" &&
                r.value != null &&
                r.value !== ""
              )
                sc = r.value;
            });
            if (sc == null) {
              var r0 = anyRow(email, toolId);
              if (r0 && r0.text) sc = r0.text;
            }
            if (sc == null) return null;
            var t = max ? sc + "/" + max : String(sc);
            return { t: t, value: String(sc), label: t, tip: "Score " + t };
          },
        );
        return;
      }

      if (type === "COMMENT") {
        group(
          anchor,
          type,
          "",
          [{ key: tkey + "_v", code: "Comment", label: "Comment" }],
          function (it, email) {
            var r0 = anyRow(email, toolId),
              text = r0 && r0.text ? stripHtml(r0.text) : "";
            if (!text) {
              (remarks[email] || []).forEach(function (m) {
                if (
                  !text &&
                  m.ibPYPElementType === "STUDENT_ASSIGNMENT" &&
                  m.message
                )
                  text = stripHtml(m.message);
              });
            }
            text = String(text || "").trim();
            if (!text) return null;
            return { t: clip(text, 26), value: text, label: "", tip: text };
          },
        );
        return;
      }

      if (type === "GRADE_SCALE_TOOL") {
        var gsv = {};
        var vals =
          ((item.gradeScaleToolData || {}).gradeScaleEntityDetail || {})
            .gradeScaleValues ||
          item.gradeScaleValues ||
          [];
        vals.forEach(function (v) {
          gsv[v.id] = v;
        });
        group(
          anchor,
          type,
          "",
          [{ key: tkey + "_v", code: "Grade", label: "Grade" }],
          function (it, email) {
            var v = null,
              r0 = anyRow(email, toolId);
            if (r0 && gsv[r0.col]) v = gsv[r0.col];
            if (!v) {
              (ratings[email] || []).forEach(function (r) {
                if (v || !/GRADE/i.test(r.ibPYPElementType || "")) return;
                if (r.academicCriteriaValue) v = r.academicCriteriaValue;
                else if (gsv[r.value]) v = gsv[r.value];
                else if (r.value != null && r.value !== "")
                  v = { label: String(r.value) };
              });
            }
            if (!v && r0 && r0.text) v = { label: r0.text };
            if (!v) return null;
            var lab = v.label || v.abbreviation || "";
            return {
              t: short(v.abbreviation || lab),
              badge: window.GBXCore.gradeColour(v.color),
              value: v.abbreviation || lab,
              label: lab,
              tip: lab,
            };
          },
        );
        return;
      }

      if (type === "STANDARD_TOOL" || type === "LEARNING_GOAL_TOOL") {
        var tItems = sorted(item.toolData).map(function (td) {
          var st = td.standard || td.benchmark || {};
          return {
            key: tkey + "_" + td.id,
            id: td.id,
            entityId: td.entityId,
            code: st.code || codeOf(st.label) || "Goal",
            label: st.label || "",
          };
        });
        group(anchor, type, item.label, tItems, function (it, email) {
          var rows = rowsFor(email, toolId),
            r = rows[it.id] || rows[it.entityId];
          var v = null;
          (ratings[email] || []).forEach(function (x) {
            if (
              !v &&
              x.ibPYPElementId &&
              (x.ibPYPElementId === it.entityId || x.ibPYPElementId === it.id)
            )
              v = x;
          });
          if (v) return ratingCell(v);
          if (r && (r.text || r.col))
            return {
              t: short(r.text || DASH),
              value: r.text || "",
              label: r.text || "",
              tip: r.text || "",
            };
          return null;
        });
        return;
      }

      out.skipped.push(type || "UNKNOWN");
    });

    /* Learning goals are not an assessment tool: the goals come from the
       assessment's planner fields, ratings from ibPYPElementRatings. */
    if (content.isLearningGoalsEvaluationEnabled) {
      var goals = [],
        seen = {};
      (content.fields || [])
        .slice()
        .sort(function (x, y) {
          return LG_UIDS.indexOf(x.uid) - LG_UIDS.indexOf(y.uid); // standards before ATLs
        })
        .forEach(function (f) {
          var t = f.resolvedMinimalTree || {};
          var list =
            t.nodes || t.benchmarks || t.atls || t.learnerProfiles || [];
          sorted(list).forEach(function (g) {
            if (!g || !g.id || seen[g.id]) return;
            seen[g.id] = 1;
            goals.push({
              key: "lg_" + g.id,
              id: g.id,
              code: g.code || codeOf(g.label) || "Goal",
              label: g.label || g.code || "",
            });
          });
        });
      if (goals.length) {
        group(
          "learningGoals",
          "LEARNING_GOALS",
          "Learning goals",
          goals,
          function (it, email) {
            var v = null;
            (ratings[email] || []).forEach(function (x) {
              if (x.ibPYPElementId === it.id) v = x;
            });
            return v ? ratingCell(v) : null;
          },
        );
      } else out.skipped.push("LEARNING_GOALS (no goals found)");
    }
    return out;
  }
  function ratingCell(r) {
    var a = r.academicCriteriaValue;
    if (a)
      return {
        t: short(a.abbreviation || a.label),
        value: a.abbreviation || a.label || "",
        label: a.label || "",
        tip: a.label || a.abbreviation || "",
      };
    if (r.value != null && r.value !== "")
      return {
        t: short(r.value),
        value: String(r.value),
        label: String(r.value),
        tip: String(r.value),
      };
    return null;
  }

  /* ---------- selection helpers ---------- */
  function hasLgColumn(a) {
    if (!S.columnIds) return false;
    var want = a.assignmentId + "__evaluationStatus__learningGoals";
    return S.columnIds.indexOf(want) !== -1;
  }
  function expandableTools(a) {
    var list = (a.tools || []).filter(function (t) {
      return !!TOOLS[t];
    });
    if (a.learningGoals || hasLgColumn(a)) list.push("LEARNING_GOALS");
    return list;
  }
  function isExpandable(a) {
    if (expandableTools(a).length) return true;
    var d = S.data[a.assignmentId];
    return !!(d && d.groups.length);
  }
  /* Every expandable tool column of an assignment: the tools Toddle lists,
     plus any group its loaded data has (a tool type we learnt to expand
     after the list was taken). */
  function toolCols(a) {
    var cols = window.GBXCore.toolColumns(a, TOOLS, hasLgColumn(a)).map(
      function (t) {
        return t.column;
      },
    );
    var d = S.data[a.assignmentId];
    if (d && !d.error)
      d.groups.forEach(function (g) {
        var c = window.GBXCore.columnId(a.assignmentId, g.anchor);
        if (cols.indexOf(c) === -1) cols.push(c);
      });
    return cols;
  }
  function openGroupsOf(a) {
    var d = S.data[a.assignmentId];
    return d && !d.error
      ? window.GBXCore.openGroups(S.open, a.assignmentId, d.groups)
      : [];
  }
  function expandableAssignments() {
    return S.assignments.filter(isExpandable);
  }
  function visibleAssignments() {
    return expandableAssignments().filter(function (a) {
      if (S.focus) return a.assignmentId === S.focus;
      if (!window.GBXCore.typeVisible(a.assessmentType, S.tasks, S.kinds))
        return false;
      return true;
    });
  }
  function activeAssignments() {
    return visibleAssignments().filter(function (a) {
      return window.GBXCore.anyOpen(S.open, toolCols(a));
    });
  }
  function roster() {
    var seen = {},
      list = [];
    visibleAssignments().forEach(function (a) {
      var r = S.data[a.assignmentId];
      if (!r) return;
      r.students.forEach(function (s) {
        if (!seen[s.email]) {
          seen[s.email] = 1;
          list.push(s);
        }
      });
    });
    list.sort(function (a, b) {
      var x = (a.last + " " + a.first).trim().toLowerCase(),
        y = (b.last + " " + b.first).trim().toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    });
    return list;
  }
  /* The cell's background is the submission status, as everywhere in
     Toddle's gradebook. A level whose grade scale has a colour in Toddle
     sits in a badge of that colour, so the two never share one signal. */
  function paintFor(rub, email, cell) {
    var col = STATUS[rub.status[email]] || NEUTRAL;
    if (!cell) return { t: DASH, bg: col.bg, fg: EMPTY_FG };
    var out = { t: cell.t, bg: col.bg, fg: col.fg };
    var ink = cell.badge && window.GBXCore.inkOn(cell.badge);
    if (ink) {
      out.badge = cell.badge;
      out.ink = ink;
    }
    return out;
  }
  function tipFor(cell, col, grp, rub, email) {
    var t = cell ? cell.tip || cell.t : "Not assessed";
    var st = STATUS[rub.status[email]];
    if (st) t += "\n" + st.label;
    return (
      t + "\n—\n" + toolLabel(grp.toolType) + " · " + (col.label || col.code)
    );
  }
  /* Lookup for the canvas hover tooltip: key -> {col, grp, rub}. */
  var colIndex = {};
  function reindex() {
    colIndex = {};
    Object.keys(S.data).forEach(function (aid) {
      var rub = S.data[aid];
      rub.groups.forEach(function (g) {
        g.cols.forEach(function (c) {
          colIndex[c.key] = { col: c, grp: g, rub: rub };
        });
      });
    });
  }

  /* ---------- toolbar ---------- */
  var E = {};
  function gridEl() {
    return document.querySelector(GRID);
  }

  function chipLabel(text) {
    var l = document.createElement("span");
    l.className = "gbx-chip-label";
    l.textContent = text;
    return l;
  }

  /* A filter chip. Its click changes the selection, then re-renders: the
     chip row is rebuilt whenever any chip's state changes. */
  function chip(text, on, disabled, change) {
    var c = mkBtn(text, "gbx-chip-btn" + (on ? " on" : ""), function () {
      if (disabled) return;
      change();
      S.applied = null;
      render();
    });
    c.setAttribute("aria-pressed", on ? "true" : "false");
    if (disabled) {
      c.disabled = true;
      c.title = "Turn on Assessment above to filter by summative and formative";
    }
    return c;
  }

  function mount() {
    if (!extensionOn) return;
    var g = gridEl();
    if (!g || !g.parentElement) return;
    if (E.bar && E.bar.isConnected) return;

    E.bar = document.createElement("div");
    E.bar.className = "gbx-bar";

    E.toggle = mkBtn("", "gbx-btn", function () {
      if (!licensed("columns")) {
        openLicencePage();
        return;
      }
      var list = visibleAssignments();
      var cols = [];
      list.forEach(function (a) {
        cols = cols.concat(toolCols(a));
      });
      var opening = !window.GBXCore.allOpen(S.open, cols);
      S.open = window.GBXCore.toggleAll(S.open, cols);
      if (opening)
        list.forEach(function (a) {
          loadData(a.assignmentId);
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
        var fa = S.assignments.filter(function (a) {
          return a.assignmentId === S.focus;
        })[0];
        if (fa) S.open = window.GBXCore.openAll(S.open, toolCols(fa));
        loadData(S.focus);
      }
      S.applied = null;
      render();
    });

    E.types = document.createElement("span");
    E.types.className = "gbx-chips";

    E.view = mkBtn("View: in grid", "gbx-btn gbx-ghost", function () {
      S.prefer = S.prefer === "inline" ? "table" : "inline";
      render();
    });
    E.csv = mkBtn("Export CSV", "gbx-btn gbx-ghost", function () {
      if (!licensed("csv")) {
        openLicencePage();
        return;
      }
      exportCsv();
    });
    E.note = document.createElement("span");
    E.note.className = "gbx-note";
    E.ver = document.createElement("span");
    E.ver.className = "gbx-ver";
    try {
      E.ver.textContent = "v" + chrome.runtime.getManifest().version;
    } catch (e) {
      E.ver.textContent = "";
    }

    [E.toggle, E.focus, E.types, E.view, E.csv, E.note, E.ver].forEach(
      function (n) {
        E.bar.appendChild(n);
      },
    );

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
    // The header table scrolls horizontally with the grid; measure its
    // un-scrolled position so the toolbar does not jump while scrolling.
    var hc = head.parentElement,
      scrolled = hc ? hc.scrollLeft || 0 : 0;
    var delta = Math.round(
      head.getBoundingClientRect().left +
        scrolled -
        g.getBoundingClientRect().left,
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
  function mkBtn(text, cls, fn) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    if (text) b.textContent = text;
    b.addEventListener("click", fn);
    return b;
  }

  /* The toolbar says what the licence is, once, without nagging: a teacher who
     has not bought one should be able to see why a button did nothing. */
  function syncLicenceUi() {
    if (!E.bar) return;
    var unlocked = licensed("columns");
    E.toggle.classList.toggle("gbx-locked", !unlocked);
    E.csv.classList.toggle("gbx-locked", !unlocked);
    if (!E.licence) {
      E.licence = mkBtn("", "gbx-licence", openLicencePage);
      E.bar.insertBefore(E.licence, E.note);
    }
    E.licence.hidden = unlocked;
    E.licence.textContent = "Columns need a licence — $5/year";
    E.licence.title = "Open the licence page. Hiding student flags stays free.";
  }

  function syncBar() {
    if (!E.bar) return;
    var list = visibleAssignments();
    var cols = [];
    list.forEach(function (a) {
      cols = cols.concat(toolCols(a));
    });
    E.toggleLabel.textContent = window.GBXCore.allOpen(S.open, cols)
      ? "Collapse all"
      : "Expand all";
    E.view.textContent = useInline() ? "View: in grid" : "View: table";
    E.view.disabled = S.prefer === "inline" && !useInline();

    // focus dropdown: every assessment with at least one expandable tool
    var exp = expandableAssignments();
    var want = [""].concat(
      exp.map(function (a) {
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
      exp.forEach(function (a) {
        var o = document.createElement("option");
        o.value = a.assignmentId;
        o.textContent =
          (a.title || "Untitled") + " · " + typeLabel(a.assessmentType);
        E.focus.appendChild(o);
      });
    }
    E.focus.value = S.focus;

    // type filter: task types, then summative/formative for assessments
    var C = window.GBXCore;
    var taskKeys = [],
      kindKeys = [];
    exp.forEach(function (a) {
      var t = C.taskTypeOf(a.assessmentType || "");
      if (taskKeys.indexOf(t) === -1) taskKeys.push(t);
      var k = C.kindOf(a.assessmentType);
      if (k && kindKeys.indexOf(k) === -1) kindKeys.push(k);
    });
    var TASK_ORDER = ["assessment", "le", "QT", "worksheet"];
    taskKeys.sort(function (x, y) {
      var i = TASK_ORDER.indexOf(x),
        j = TASK_ORDER.indexOf(y);
      return (i === -1 ? 99 : i) - (j === -1 ? 99 : j);
    });
    kindKeys.sort(); // formative, summative
    kindKeys.reverse(); // summative first, as Toddle lists them
    var showTasks = taskKeys.length > 1;
    var showKinds = kindKeys.length > 1;
    var sig = JSON.stringify([taskKeys, kindKeys, S.tasks, S.kinds, !!S.focus]);
    if (E.types.getAttribute("data-sig") !== sig) {
      E.types.setAttribute("data-sig", sig);
      E.types.textContent = "";
      var any = (showTasks || showKinds) && !S.focus;
      E.types.style.display = any ? "" : "none";
      if (any) {
        if (showTasks) {
          var row1 = document.createElement("span");
          row1.className = "gbx-chip-row";
          row1.appendChild(chipLabel("Task type"));
          taskKeys.forEach(function (t) {
            row1.appendChild(
              chip(
                TASK_LABELS[t] || typeLabel(t),
                !S.tasks || !!S.tasks[t],
                false,
                function () {
                  S.tasks = C.flip(S.tasks, taskKeys, t);
                },
              ),
            );
          });
          E.types.appendChild(row1);
        }
        if (showKinds) {
          var assessmentsOff = !!(S.tasks && !S.tasks.assessment);
          var row2 = document.createElement("span");
          row2.className = "gbx-chip-row";
          row2.appendChild(chipLabel("Assessments"));
          kindKeys.forEach(function (k) {
            row2.appendChild(
              chip(
                KIND_LABELS[k],
                !S.kinds || !!S.kinds[k],
                assessmentsOff,
                function () {
                  S.kinds = C.flip(S.kinds, kindKeys, k);
                },
              ),
            );
          });
          E.types.appendChild(row2);
        }
      }
    }

    var act = activeAssignments();
    var loaded = act.filter(function (a) {
      return S.data[a.assignmentId];
    }).length;
    var bits = [];
    if (act.length) bits.push(act.length + " expanded");
    if (loaded < act.length) bits.push("loading…");
    var skipped = {},
      failed = 0;
    act.forEach(function (a) {
      var d = S.data[a.assignmentId];
      if (!d) return;
      if (d.error) failed++;
      d.skipped.forEach(function (t) {
        skipped[t] = 1;
      });
    });
    if (failed) bits.push(failed + " could not be loaded");
    var sk = Object.keys(skipped);
    if (sk.length) bits.push("not expandable: " + sk.join(", "));
    if (S.applied === false)
      bits.push(
        "in-grid columns not accepted by Toddle’s table — showing them below",
      );
    else if (S.prefer === "inline" && S.gridOk === false)
      bits.push("in-grid columns unavailable — showing table");
    syncLicenceUi();
    E.note.textContent = bits.join(" · ");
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

  /* Everything of ours out of the gradebook: Toddle's own, as it was. */
  function unmount() {
    sendGrid([], {}, "off");
    clearHeader();
    var head = document.querySelector("table.gradebook-table-header");
    if (head)
      [].slice.call(head.querySelectorAll(".gbx-arrow")).forEach(function (n) {
        n.remove();
      });
    if (E.bar) E.bar.remove();
    if (E.panel) E.panel.remove();
    E = {};
    var g = gridEl();
    if (g) g.style.display = "";
  }

  function render() {
    if (!extensionOn) return unmount();
    mount();
    // Not on the assessments gradebook yet (e.g. opened on the Standards tab
    // or another page with a canvas grid): nothing of ours exists to update,
    // and E.panel would be undefined below.
    if (!E.bar) return;
    reindex();
    syncBar();
    if (useInline()) renderInline();
    else {
      sendGrid([], {}, "none");
      clearHeader();
      renderTable();
    }
    syncArrows(); // the expand control belongs to the header in BOTH modes
  }

  /* Only re-send when something actually changed: every send provokes a grid
     re-render in the page, which would otherwise feed back through the
     MutationObserver. gridOk is part of the key so a grid that mounts late
     still receives the columns. */
  function sendGrid(groups, cells, sig) {
    var key = sig + "#" + S.gridOk + "#" + S.version;
    if (key === S.gridSig) return;
    S.gridSig = key;
    send("GBX_SET_GRID", { payload: { groups: groups, cells: cells } });
  }

  function columnIndex(fullId) {
    return S.columnIds ? S.columnIds.indexOf(fullId) : -1;
  }
  function anchorId(aid, grp) {
    return aid + "__evaluationStatus__" + grp.anchor;
  }

  /* The groups the canvas should get: only tools whose own column is on screen
     (Toddle can hide columns), so the width check never waits for columns
     that have nowhere to go. */
  function inlineGroups() {
    var groups = [],
      cells = {},
      count = 0;
    activeAssignments().forEach(function (a) {
      var rub = S.data[a.assignmentId];
      if (!rub || rub.error) return;
      openGroupsOf(a).forEach(function (g) {
        var after = anchorId(a.assignmentId, g);
        if (columnIndex(after) < 1) return;
        var w = (TOOLS[g.toolType] || {}).w || 92;
        var cols = g.cols.map(function (c) {
          cells[c.key] = {};
          rub.students.forEach(function (s) {
            var v = paintFor(rub, s.email, c.cells[s.email]);
            cells[c.key][s.email] = v;
            if (s.sourceId) cells[c.key][s.sourceId.trim().toLowerCase()] = v;
          });
          return { key: c.key, title: c.code, width: w };
        });
        count += cols.length;
        groups.push({
          afterColumnId: after,
          assignmentId: a.assignmentId,
          toolType: g.toolType,
          columns: cols,
        });
      });
    });
    return { groups: groups, cells: cells, count: count };
  }

  function renderInline() {
    E.panel.style.display = "none";
    var g = gridEl();
    if (g) g.style.display = "";
    var L = inlineGroups();
    sendGrid(
      L.groups,
      L.cells,
      L.groups
        .map(function (x) {
          return x.afterColumnId + ":" + x.columns.length;
        })
        .join("|"),
    );
    // Painting header cells for columns the canvas did not take would leave the
    // header and the rows out of step, so wait until the body is confirmed.
    paintHeader(S.applied === false ? [] : L.groups);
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
        n.removeAttribute("data-gbx-want");
      });
    if (head.hasAttribute("data-gbx-basewidth"))
      head.style.width = head.getAttribute("data-gbx-basewidth") + "px";
    S.headerSig = "";
  }

  /* Assessment order as the header shows it, taken from the grid's own column
     ids (falls back to the getGradebookAssignments order). */
  function headerOrder() {
    if (S.columnIds) {
      var seen = {},
        order = [];
      S.columnIds.forEach(function (id) {
        var i = id.indexOf("__evaluationStatus__");
        if (i < 1) return;
        var aid = id.slice(0, i);
        if (!seen[aid]) {
          seen[aid] = 1;
          order.push(aid);
        }
      });
      if (order.length) return order;
    }
    return S.assignments.map(function (a) {
      return a.assignmentId;
    });
  }
  /* Toddle's assignment header cells, by assignment id — from the labels
     hook.js puts on them (data-gbx-aid, from Toddle's own React key). Not by
     position: the header has cells that are not assignments. */
  function groupCellsByAssignment(head) {
    var map = {};
    [].slice
      .call(head.tHead.rows[0].querySelectorAll("th[data-gbx-aid]"))
      .forEach(function (c) {
        map[c.getAttribute("data-gbx-aid")] = c;
      });
    return map;
  }

  /* Insert matching <th> cells into Toddle's DOM header table. */
  function paintHeader(groups) {
    var head = document.querySelector("table.gradebook-table-header");
    if (!head || !head.tHead || head.tHead.rows.length < 2) return;
    var toolRow = head.tHead.rows[1];

    if (!head.hasAttribute("data-gbx-basewidth") && head.style.width) {
      head.setAttribute(
        "data-gbx-basewidth",
        String(parseInt(head.style.width, 10)),
      );
    }
    // Every ping re-renders; rebuilding an intact header each time is churn
    // (and resets any hover tooltip), so skip when nothing has drifted.
    var wantSig = groups.length
      ? S.version +
        "#" +
        groups
          .map(function (g) {
            return g.afterColumnId + ":" + g.columns.length;
          })
          .join("|")
      : "";
    if (wantSig && wantSig === S.headerSig && headerIntact(head, groups))
      return;
    clearHeader();
    if (!groups.length) return;

    var byAssignment = groupCellsByAssignment(head);
    var extra = 0,
      spans = {};
    // Right-most anchor first, so earlier header indices stay valid.
    groups
      .map(function (g) {
        return { g: g, i: columnIndex(g.afterColumnId) };
      })
      .sort(function (x, y) {
        return y.i - x.i;
      })
      .forEach(function (o) {
        var grp = o.g;
        if (o.i < 1) return;
        var ref = toolRow.cells[o.i - 1]; // header row 1 has no Students cell
        if (!ref) return;
        var after = ref.nextSibling;
        grp.columns.forEach(function (col) {
          var th = document.createElement("th");
          th.className =
            "gradebook-header-cell gbx-th gbx-th-" +
            String(grp.toolType).toLowerCase();
          // Toddle pins its own cells with min- AND max-width; without the max
          // a long title would widen the header past the canvas column.
          th.style.minWidth = col.width + "px";
          th.style.maxWidth = col.width + "px";
          th.style.width = col.width + "px";
          var inner = document.createElement("div");
          inner.className = "gbx-th-inner";
          inner.style.width = Math.max(20, col.width - 18) + "px"; // th: 8px padding + 1px border each side
          inner.textContent = col.title;
          var ix = colIndex[col.key];
          if (ix)
            inner.setAttribute(
              "data-gbx-tip",
              toolLabel(grp.toolType) + "\n" + (ix.col.label || ix.col.code),
            );
          th.appendChild(inner);
          toolRow.insertBefore(th, after);
          extra += col.width;
        });
        spans[grp.assignmentId] =
          (spans[grp.assignmentId] || 0) + grp.columns.length;
      });
    Object.keys(spans).forEach(function (aid) {
      var gc = byAssignment[aid];
      if (!gc) return;
      gc.setAttribute("data-gbx-span", String(gc.colSpan));
      gc.colSpan = gc.colSpan + spans[aid];
      gc.setAttribute("data-gbx-want", String(gc.colSpan));
    });

    var base = parseInt(head.getAttribute("data-gbx-basewidth"), 10);
    if (base) head.style.width = base + extra + "px";
    head.setAttribute("data-gbx-wantwidth", head.style.width);
    S.headerSig = wantSig;
  }

  function headerIntact(head, groups) {
    var n = 0;
    groups.forEach(function (g) {
      n += g.columns.length;
    });
    if (head.querySelectorAll("th.gbx-th").length !== n) return false;
    // Each group's cells must still sit right after its own anchor header cell.
    var row = head.tHead.rows[1],
      shift = 0,
      ok = true;
    groups
      .map(function (g) {
        return { g: g, i: columnIndex(g.afterColumnId) };
      })
      .sort(function (x, y) {
        return x.i - y.i;
      })
      .forEach(function (o) {
        if (!ok || o.i < 1) return;
        var at = o.i - 1 + shift,
          ref = row.cells[at];
        if (!ref || ref.classList.contains("gbx-th")) {
          ok = false;
          return;
        }
        for (var k = 1; k <= o.g.columns.length; k++) {
          var c = row.cells[at + k];
          if (!c || !c.classList.contains("gbx-th")) {
            ok = false;
            return;
          }
        }
        shift += o.g.columns.length;
      });
    if (!ok) return false;
    var spanned = head.querySelectorAll("[data-gbx-span]");
    for (var i = 0; i < spanned.length; i++) {
      if (
        String(spanned[i].colSpan) !== spanned[i].getAttribute("data-gbx-want")
      )
        return false;
    }
    var base = parseInt(head.getAttribute("data-gbx-basewidth"), 10);
    return (
      !base || head.style.width === head.getAttribute("data-gbx-wantwidth")
    );
  }

  /* The expand controls, in Toddle's own header cells.
   *
   * Every expandable TOOL gets a chevron in its own tool header cell: it opens
   * that tool only. An assignment with two or more expandable tools also gets
   * a double chevron in the assignment's header cell: it opens or closes all
   * of them.
   *
   * Which cell is which comes from hook.js, which labels each header cell
   * with the id Toddle itself keys it by (data-gbx-aid on assignment cells,
   * data-gbx-col on tool cells). Never by counting cells: Toddle's header has
   * cells that are not assignments, and counting put controls on the wrong
   * assignment. A button reads its target from its own data attributes when
   * clicked, so a reused cell can never fire for the assignment it held
   * before. A cell without a label gets no control.
   */
  function syncArrows() {
    var head = document.querySelector("table.gradebook-table-header");
    if (!head || !head.tHead || head.tHead.rows.length < 2) return;
    var byId = {};
    S.assignments.forEach(function (a) {
      byId[a.assignmentId] = a;
    });

    /* tool cells */
    [].slice
      .call(head.tHead.rows[1].querySelectorAll("th[data-gbx-col]"))
      .forEach(function (cell) {
        var col = cell.getAttribute("data-gbx-col");
        var p = window.GBXCore.parseColumnId(col);
        var a = p && byId[p.assignmentId];
        var host = cell.children[0] || cell;
        var btn = host.querySelector(":scope > .gbx-arrow");
        if (!a || toolCols(a).indexOf(col) === -1) {
          if (btn) btn.remove();
          return;
        }
        var on = !!S.open[col];
        if (!btn) {
          btn = mkBtn("", "gbx-arrow", onArrow);
          guardClicks(btn);
          host.classList.add("gbx-host");
          host.appendChild(btn);
        }
        btn.setAttribute("data-gbx-target", col);
        btn.setAttribute("data-gbx-kind", "tool");
        paintArrow(btn, on, on ? "‹" : "›", toolTitle(a, p.anchor, on));
      });

    /* assignment cells: "all tools", only where there is more than one */
    [].slice
      .call(head.tHead.rows[0].querySelectorAll("th[data-gbx-aid]"))
      .forEach(function (cell) {
        var a = byId[cell.getAttribute("data-gbx-aid")];
        var host = cell.children[0] || cell;
        var btn = host.querySelector(":scope > .gbx-arrow");
        var cols = a ? toolCols(a) : [];
        if (cols.length < 2) {
          if (btn) btn.remove();
          return;
        }
        var all = window.GBXCore.allOpen(S.open, cols);
        if (!btn) {
          btn = mkBtn("", "gbx-arrow gbx-arrow-all", onArrow);
          guardClicks(btn);
          host.classList.add("gbx-host");
          host.appendChild(btn);
        }
        btn.setAttribute("data-gbx-target", a.assignmentId);
        btn.setAttribute("data-gbx-kind", "all");
        paintArrow(
          btn,
          all,
          all ? "«" : "»",
          (all ? "Collapse all " : "Expand all ") +
            cols.length +
            " tools of " +
            (a.title || "this assessment"),
        );
      });
  }

  function paintArrow(btn, on, glyph, title) {
    btn.textContent = glyph;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-expanded", on ? "true" : "false");
    btn.title = title;
    btn.setAttribute("aria-label", title);
  }

  /* One handler for every chevron. It works out what was clicked from the
     button itself, at the moment of the click. */
  function onArrow(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    var btn = ev.currentTarget;
    var kind = btn.getAttribute("data-gbx-kind");
    var target = btn.getAttribute("data-gbx-target");
    var cols, aid;
    if (kind === "tool") {
      var p = window.GBXCore.parseColumnId(target);
      if (!p) return;
      aid = p.assignmentId;
      cols = [target];
    } else if (kind === "all") {
      aid = target;
      var a = S.assignments.filter(function (x) {
        return x.assignmentId === aid;
      })[0];
      if (!a) return;
      cols = toolCols(a);
    } else return;

    var opening = !window.GBXCore.allOpen(S.open, cols);
    // Collapsing always works: never trap someone in a state they cannot
    // leave because their licence lapsed.
    if (opening && !licensed("columns")) {
      openLicencePage();
      return;
    }
    S.open =
      kind === "tool"
        ? window.GBXCore.toggleTool(S.open, target)
        : window.GBXCore.toggleAll(S.open, cols);
    if (opening) loadData(aid);
    S.applied = null; // re-test in-grid for this new set of columns
    render();
  }

  /* The chevron is positioned inside its cell, so the cell's wrapper must be
     a positioned box; tool cells are not always. */
  /* Toddle's header cell is itself a popover trigger — keep our clicks out. */
  function guardClicks(btn) {
    ["mousedown", "mouseup", "pointerdown", "pointerup"].forEach(
      function (evt) {
        btn.addEventListener(evt, function (e) {
          e.stopPropagation();
        });
      },
    );
  }

  function toolTitle(a, anchor, on) {
    var type = "LEARNING_GOALS";
    if (anchor !== "learningGoals") {
      var i = (a.toolIds || []).indexOf(anchor);
      type = i !== -1 ? a.tools[i] : "";
    }
    return (
      (on ? "Collapse " : "Expand ") +
      (toolLabel(type) || "this tool") +
      " into columns"
    );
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
    corner.textContent = "Students";
    r1.appendChild(corner);
    var cols = [];
    list.forEach(function (a) {
      var rub = S.data[a.assignmentId];
      var groups = openGroupsOf(a);
      if (!groups.length) {
        var th0 = document.createElement("th");
        th0.className = "gbx-group";
        th0.textContent = a.title || "Untitled";
        r1.appendChild(th0);
        var e = document.createElement("th");
        e.className = "gbx-std gbx-muted";
        e.textContent = rub
          ? rub.error
            ? "Unavailable"
            : "Nothing to expand"
          : "Loading…";
        r2.appendChild(e);
        cols.push(null);
        return;
      }
      groups.forEach(function (grp) {
        var th = document.createElement("th");
        th.className = "gbx-group";
        th.colSpan = grp.cols.length;
        th.textContent =
          (a.title || "Untitled") + " · " + toolLabel(grp.toolType);
        th.setAttribute(
          "data-gbx-tip",
          (a.title || "Untitled") +
            "\n" +
            toolLabel(grp.toolType) +
            (grp.title && grp.title !== toolLabel(grp.toolType)
              ? " · " + grp.title
              : ""),
        );
        r1.appendChild(th);
        var w = (TOOLS[grp.toolType] || {}).w || 92;
        grp.cols.forEach(function (c) {
          var s = document.createElement("th");
          s.className = "gbx-std";
          s.textContent = c.code;
          s.style.minWidth = w + "px";
          s.style.maxWidth = w + "px";
          s.setAttribute("data-gbx-tip", c.label || c.code);
          r2.appendChild(s);
          cols.push({ a: a, g: grp, c: c });
        });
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
        return !S.data[a.assignmentId];
      });
      ec.textContent = stillLoading
        ? "Loading students and results…"
        : "No students found for these assessments.";
      er.appendChild(ec);
      tbody.appendChild(er);
    }
    people.forEach(function (s) {
      var tr = document.createElement("tr");
      var nm = document.createElement("td");
      nm.className = "gbx-name";
      var a1 = document.createElement("div");
      a1.className = "gbx-name-main";
      a1.textContent = nameOf(s);
      var a2 = document.createElement("div");
      a2.className = "gbx-name-sub";
      a2.textContent = s.addr || s.sourceId || "";
      nm.appendChild(a1);
      nm.appendChild(a2);
      tr.appendChild(nm);
      cols.forEach(function (col) {
        var td = document.createElement("td");
        td.className = "gbx-cell";
        if (!col) {
          tr.appendChild(td);
          return;
        }
        var rub = S.data[col.a.assignmentId];
        var cell = col.c.cells[s.email];
        var v = paintFor(rub, s.email, cell);
        var chip = document.createElement("span");
        chip.className =
          "gbx-chip" +
          (cell ? "" : " gbx-chip-empty") +
          (col.g.toolType === "COMMENT" ? " gbx-chip-text" : "");
        chip.style.background = v.bg;
        chip.style.color = v.fg;
        if (v.badge) {
          var badge = document.createElement("span");
          badge.className = "gbx-badge";
          badge.textContent = v.t;
          badge.style.background = v.badge;
          badge.style.color = v.ink;
          chip.appendChild(badge);
        } else chip.textContent = v.t;
        chip.setAttribute(
          "data-gbx-tip",
          tipFor(cell, col.c, col.g, rub, s.email),
        );
        td.appendChild(chip);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroll.appendChild(table);
    E.panel.appendChild(scroll);
  }

  function nameOf(s) {
    return (
      ((s.last || "") + (s.first ? ", " + s.first : ""))
        .replace(/^,\s*/, "")
        .trim() ||
      s.addr ||
      s.sourceId ||
      ""
    );
  }

  /* ---------- CSV ---------- */
  function exportCsv() {
    var rows = [
      [
        "Student",
        "Email",
        "Student ID",
        "Assessment",
        "Type",
        "Tool",
        "Item/criterion",
        "Value",
        "Value label",
        "Submission status",
      ],
    ];
    roster().forEach(function (s) {
      visibleAssignments().forEach(function (a) {
        var r = S.data[a.assignmentId];
        if (!r || r.error) return;
        if (
          r.students.every(function (x) {
            return x.email !== s.email;
          })
        )
          return;
        openGroupsOf(a).forEach(function (g) {
          g.cols.forEach(function (c) {
            var cell = c.cells[s.email];
            rows.push([
              nameOf(s),
              s.addr || "",
              s.sourceId,
              a.title || "",
              typeLabel(a.assessmentType),
              toolLabel(g.toolType),
              c.label && c.label !== c.code ? c.code + " — " + c.label : c.code,
              cell ? cell.value : "",
              cell ? cell.label : "",
              r.status[s.email] || "",
            ]);
          });
        });
      });
    });
    if (rows.length === 1) {
      alert("Nothing to export yet — expand at least one assessment.");
      return;
    }
    var csv = rows
      .map(function (r) {
        return r.map(window.GBXCore.csvCell).join(",");
      })
      .join("\r\n");
    var blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "gradebook-expanded.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
    }, 3000);
  }

  /* ---------- tooltip ---------- */
  var tip = null,
    mouse = { x: 0, y: 0 },
    gridTipOn = false;
  function tipEl() {
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "gbx-tip";
      document.body.appendChild(tip);
    }
    return tip;
  }
  function placeTip(left, top, bottom) {
    var t = tipEl();
    t.style.display = "block";
    t.style.left = Math.max(8, Math.min(window.innerWidth - 330, left)) + "px";
    var y = bottom + 8;
    if (y + t.offsetHeight > window.innerHeight - 8)
      y = Math.max(8, top - t.offsetHeight - 8);
    t.style.top = y + "px";
  }
  document.addEventListener("mouseover", function (e) {
    var el =
      e.target && e.target.closest ? e.target.closest("[data-gbx-tip]") : null;
    if (!el) return;
    gridTipOn = false;
    tipEl().textContent = el.getAttribute("data-gbx-tip");
    var r = el.getBoundingClientRect();
    placeTip(r.left, r.top, r.bottom);
  });
  document.addEventListener("mouseout", function (e) {
    if (!tip) return;
    if (e.target && e.target.closest && e.target.closest("[data-gbx-tip]"))
      tip.style.display = "none";
  });
  document.addEventListener(
    "mousemove",
    function (e) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      if (gridTipOn) {
        var g = gridEl();
        if (!g || !g.contains(e.target)) {
          gridTipOn = false;
          if (tip) tip.style.display = "none";
        }
      }
    },
    true,
  );
  /* Hover over an injected canvas cell: the page world tells us which one. */
  function gridHover(p) {
    var ix = p.key ? colIndex[p.key] : null;
    if (p.email) p = { key: p.key, email: S.alias[p.email] || p.email };
    if (!ix || !p.email) {
      if (gridTipOn && tip) tip.style.display = "none";
      gridTipOn = false;
      return;
    }
    gridTipOn = true;
    tipEl().textContent = tipFor(
      ix.col.cells[p.email],
      ix.col,
      ix.grp,
      ix.rub,
      p.email,
    );
    placeTip(mouse.x + 12, mouse.y - 4, mouse.y + 10);
  }

  /* ---------- lifecycle ---------- */
  var t = null;
  function expectedCols() {
    if (!useInline() || S.applied === false) return 0;
    return inlineGroups().count;
  }
  /* How many expand controls the header should carry right now: one per
     expandable tool cell, plus one per assignment cell with 2+ tools. */
  function arrowsWanted(head) {
    if (!head.tHead || head.tHead.rows.length < 2) return 0;
    var byId = {};
    S.assignments.forEach(function (a) {
      byId[a.assignmentId] = a;
    });
    var n = 0;
    [].slice
      .call(head.tHead.rows[1].querySelectorAll("th[data-gbx-col]"))
      .forEach(function (cell) {
        var col = cell.getAttribute("data-gbx-col");
        var p = window.GBXCore.parseColumnId(col);
        var a = p && byId[p.assignmentId];
        if (a && toolCols(a).indexOf(col) !== -1) n++;
      });
    [].slice
      .call(head.tHead.rows[0].querySelectorAll("th[data-gbx-aid]"))
      .forEach(function (cell) {
        var a = byId[cell.getAttribute("data-gbx-aid")];
        if (a && toolCols(a).length > 1) n++;
      });
    return n;
  }
  function schedule() {
    if (t) return;
    t = setTimeout(function () {
      t = null;
      if (!extensionOn) return;
      mount();
      alignBar();
      var head = document.querySelector("table.gradebook-table-header");
      if (!head) return;
      var onScreen = head.querySelectorAll("th.gbx-th").length;
      var arrows = head.querySelectorAll(".gbx-arrow").length;
      // React re-renders wipe our cells; repaint whenever the DOM drifts from state.
      if (onScreen !== expectedCols() || arrows !== arrowsWanted(head))
        render();
    }, 220);
  }
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  try {
    if (window.TEELicence)
      window.TEELicence.onChange(function () {
        render();
      });
  } catch (e) {}

  send("GBX_PING");
  setInterval(function () {
    send("GBX_PING");
  }, 4000);
  schedule();
})();
