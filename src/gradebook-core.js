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

  root.GBXCore = {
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
