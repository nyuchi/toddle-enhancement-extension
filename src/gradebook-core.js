/* Toddle Enhancement Extension — what is expanded in the gradebook (ISOLATED world).
 *
 * Pure rules, no DOM, so they are tested in node (test/gradebook-core.test.mjs)
 * and shared by content.js.
 *
 * Expansion is per assessment TOOL, not per assignment. An assignment can use
 * several tools (a rubric and learning goals, say); each has its own column
 * in Toddle's grid, whose id is
 *
 *   <assignmentId>__evaluationStatus__<anchor>
 *
 * where the anchor is the tool's node id (or "learningGoals"). That column id
 * is the key of everything here: the toggle on a tool's header opens that
 * tool only; the toggle on an assignment's header opens or closes all of its
 * tools at once.
 *
 * `open` is a plain object: { columnId: true }. Functions return a new object
 * rather than changing the one given.
 */
(function (root) {
  "use strict";

  var SEP = "__evaluationStatus__";

  function columnId(assignmentId, anchor) {
    return String(assignmentId) + SEP + String(anchor);
  }

  /** "<aid>__evaluationStatus__<anchor>" → { assignmentId, anchor }, or null. */
  function parseColumnId(col) {
    var s = String(col || "");
    var i = s.indexOf(SEP);
    if (i < 1) return null;
    var anchor = s.slice(i + SEP.length);
    return anchor ? { assignmentId: s.slice(0, i), anchor: anchor } : null;
  }

  /**
   * The expandable tools of an assignment, in the order Toddle lists them:
   * [{ column, anchor, type }]. `known` is the map of tool types this
   * extension can expand (content.js TOOLS). Learning goals come last when the
   * assignment evaluates them (or `hasLgColumn` says the grid shows them).
   */
  function toolColumns(a, known, hasLgColumn) {
    var out = [];
    var types = (a && a.tools) || [];
    var ids = (a && a.toolIds) || [];
    types.forEach(function (type, i) {
      var anchor = ids[i];
      if (!anchor || !known[type]) return;
      out.push({
        column: columnId(a.assignmentId, anchor),
        anchor: anchor,
        type: type,
      });
    });
    if (a && (a.learningGoals || hasLgColumn)) {
      out.push({
        column: columnId(a.assignmentId, "learningGoals"),
        anchor: "learningGoals",
        type: "LEARNING_GOALS",
      });
    }
    return out;
  }

  function copy(open) {
    var o = {};
    Object.keys(open || {}).forEach(function (k) {
      if (open[k]) o[k] = true;
    });
    return o;
  }

  /** Open or close ONE tool. */
  function toggleTool(open, column) {
    var o = copy(open);
    if (o[column]) delete o[column];
    else o[column] = true;
    return o;
  }

  /** Every listed tool open → close them all; otherwise open them all. */
  function toggleAll(open, columns) {
    var o = copy(open);
    var allOpen =
      columns.length > 0 &&
      columns.every(function (c) {
        return o[c];
      });
    columns.forEach(function (c) {
      if (allOpen) delete o[c];
      else o[c] = true;
    });
    return o;
  }

  function openAll(open, columns) {
    var o = copy(open);
    columns.forEach(function (c) {
      o[c] = true;
    });
    return o;
  }

  function anyOpen(open, columns) {
    return columns.some(function (c) {
      return !!(open && open[c]);
    });
  }

  function allOpen(open, columns) {
    return (
      columns.length > 0 &&
      columns.every(function (c) {
        return !!(open && open[c]);
      })
    );
  }

  /** The loaded groups of an assignment that are open. */
  function openGroups(open, assignmentId, groups) {
    return (groups || []).filter(function (g) {
      return !!(open && open[columnId(assignmentId, g.anchor)]);
    });
  }

  /* ---------- the type filter ----------
   *
   * Toddle keeps one code per task in `assessmentType`: SA and FA are both
   * ASSESSMENTS (summative and formative); le, QT and worksheet are other
   * task types. The filter has two levels to match: which task types to
   * show, and — for assessments only — summative, formative or both.
   */
  var KIND = { SA: "summative", FA: "formative" };

  /** The task type of a code: "assessment" for SA and FA, else the code. */
  function taskTypeOf(code) {
    return KIND[code] ? "assessment" : String(code || "");
  }

  /** "summative" / "formative" for an assessment, else null. */
  function kindOf(code) {
    return KIND[code] || null;
  }

  /**
   * Is a task of this code shown? `tasks` is null (all) or { taskType: bool };
   * `kinds` is null (both) or { summative: bool, formative: bool } and only
   * ever applies to assessments.
   */
  function typeVisible(code, tasks, kinds) {
    var t = taskTypeOf(code);
    if (tasks && !tasks[t]) return false;
    var k = kindOf(code);
    if (k && kinds && !kinds[k]) return false;
    return true;
  }

  /** Flip one key of a selection; a selection with everything on is null. */
  function flip(selection, keys, key) {
    var sel = {};
    keys.forEach(function (k) {
      sel[k] = selection ? !!selection[k] : true;
    });
    sel[key] = !sel[key];
    return keys.every(function (k) {
      return sel[k];
    })
      ? null
      : sel;
  }

  /** Rich text as plain text. With a DOMParser (the browser), parsed into
      an inert document, where nothing runs or loads; without one, tags
      dropped and the common entities read. */
  function textFromHtml(s, Parser) {
    if (s == null || s === "") return "";
    s = String(s);
    if (s.indexOf("<") === -1 && s.indexOf("&") === -1) return s;
    if (typeof Parser === "function") {
      try {
        var doc = new Parser().parseFromString(s, "text/html");
        return (doc && doc.body && doc.body.textContent) || "";
      } catch (e) {}
    }
    return s
      .replace(/<[^>]*>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&");
  }

  /** One CSV cell: quoted, and a value a spreadsheet would run as a
      formula (=, +, -, @, tab, return first) made plain text with '. */
  function csvCell(v) {
    var t = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  }

  /** A grade scale level's colour, as Toddle stores it, made safe to paint:
      "#abc" or "#aabbcc" (lower case), else "". The colour is the school's,
      set on its grade scale in Toddle; none is ever chosen here. */
  function gradeColour(c) {
    var s = typeof c === "string" ? c.trim() : "";
    if (/^#[0-9a-f]{3}$/i.test(s))
      s =
        "#" +
        s.charAt(1) +
        s.charAt(1) +
        s.charAt(2) +
        s.charAt(2) +
        s.charAt(3) +
        s.charAt(3);
    return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : "";
  }

  /** Text on a badge of that colour: dark on a light colour, white on a dark
      one, whichever has the higher contrast (WCAG relative luminance). */
  var INK_DARK = "#1f2933";
  var INK_LIGHT = "#ffffff";
  function lum(hex) {
    var v = [1, 3, 5].map(function (i) {
      var c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function inkOn(colour) {
    var hex = gradeColour(colour);
    if (!hex) return "";
    var L = lum(hex);
    var dark = (L + 0.05) / (lum(INK_DARK) + 0.05);
    var light = 1.05 / (L + 0.05);
    return dark >= light ? INK_DARK : INK_LIGHT;
  }

  root.GBXCore = {
    gradeColour: gradeColour,
    inkOn: inkOn,
    textFromHtml: textFromHtml,
    csvCell: csvCell,
    taskTypeOf: taskTypeOf,
    kindOf: kindOf,
    typeVisible: typeVisible,
    flip: flip,
    columnId: columnId,
    parseColumnId: parseColumnId,
    toolColumns: toolColumns,
    toggleTool: toggleTool,
    toggleAll: toggleAll,
    openAll: openAll,
    anyOpen: anyOpen,
    allOpen: allOpen,
    openGroups: openGroups,
  };
})(typeof window !== "undefined" ? window : globalThis);
