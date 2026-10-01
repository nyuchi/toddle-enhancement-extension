/**
 * Tests for src/gradebook-core.js — what is expanded in the gradebook.
 *
 * Expansion is per assessment tool: opening one tool of an assignment must
 * never open its other tools, nor any other assignment. The assignment-level
 * control opens or closes all of that one assignment's tools.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const ctx = { window: {} };
runInNewContext(
  readFileSync(new URL("../src/gradebook-core.js", import.meta.url), "utf8"),
  ctx,
);
const C = ctx.window.GBXCore;
const plain = (x) => JSON.parse(JSON.stringify(x));

const KNOWN = {
  STANDARD_BASED_RUBRIC: {},
  SCORE_BASED_RUBRIC: {},
  CHECKLIST: {},
  SCORE: {},
};

// An essay with a rubric AND a checklist AND learning goals; a quiz with a score.
const essay = {
  assignmentId: "100",
  tools: ["STANDARD_BASED_RUBRIC", "CHECKLIST"],
  toolIds: ["7_RUBRIC", "8_CHECKLIST"],
  learningGoals: true,
};
const quiz = {
  assignmentId: "200",
  tools: ["SCORE", "SOMETHING_NEW"],
  toolIds: ["9_SCORE", "10_NEW"],
  learningGoals: false,
};
const essayCols = () => C.toolColumns(essay, KNOWN, false).map((t) => t.column);
const quizCols = () => C.toolColumns(quiz, KNOWN, false).map((t) => t.column);

/* ------------------------------ column ids ------------------------------ */

test("column ids match Toddle's: <aid>__evaluationStatus__<anchor>", () => {
  assert.equal(
    C.columnId("100", "7_RUBRIC"),
    "100__evaluationStatus__7_RUBRIC",
  );
  assert.deepEqual(plain(C.parseColumnId("100__evaluationStatus__7_RUBRIC")), {
    assignmentId: "100",
    anchor: "7_RUBRIC",
  });
  assert.deepEqual(
    plain(C.parseColumnId("100__evaluationStatus__learningGoals")),
    {
      assignmentId: "100",
      anchor: "learningGoals",
    },
  );
});

test("ids that are not tool columns are refused", () => {
  for (const bad of [
    "",
    null,
    "student",
    "100__N-GRADE_SCALE-5", // a grade column, not a tool
    "__evaluationStatus__7", // no assignment
    "100__evaluationStatus__", // no anchor
  ])
    assert.equal(C.parseColumnId(bad), null, String(bad));
});

/* ------------------------------ which tools ------------------------------ */

test("each known tool gets its own column, in Toddle's order, then learning goals", () => {
  assert.deepEqual(plain(C.toolColumns(essay, KNOWN, false)), [
    {
      column: "100__evaluationStatus__7_RUBRIC",
      anchor: "7_RUBRIC",
      type: "STANDARD_BASED_RUBRIC",
    },
    {
      column: "100__evaluationStatus__8_CHECKLIST",
      anchor: "8_CHECKLIST",
      type: "CHECKLIST",
    },
    {
      column: "100__evaluationStatus__learningGoals",
      anchor: "learningGoals",
      type: "LEARNING_GOALS",
    },
  ]);
});

test("unknown tool types are not offered", () => {
  assert.deepEqual(plain(quizCols()), ["200__evaluationStatus__9_SCORE"]);
});

test("learning goals also come from the grid's own column", () => {
  const cols = C.toolColumns(
    { ...quiz, learningGoals: false },
    KNOWN,
    true,
  ).map((t) => t.column);
  assert.ok(cols.includes("200__evaluationStatus__learningGoals"));
});

test("a tool without an id is skipped rather than guessed", () => {
  const a = {
    assignmentId: "300",
    tools: ["SCORE"],
    toolIds: [],
    learningGoals: false,
  };
  assert.deepEqual(plain(C.toolColumns(a, KNOWN, false)), []);
});

/* ------------------------------ one tool ------------------------------ */

test("opening ONE tool opens only that tool — not the assignment's others", () => {
  const [rubric, checklist, goals] = essayCols();
  const open = C.toggleTool({}, rubric);
  assert.deepEqual(Object.keys(open), [rubric]);
  assert.equal(open[checklist], undefined);
  assert.equal(open[goals], undefined);
});

test("opening one tool never opens another assignment", () => {
  const open = C.toggleTool({}, essayCols()[0]);
  assert.equal(C.anyOpen(open, quizCols()), false);
});

test("a second click on the same tool closes it, and only it", () => {
  const [rubric, checklist] = essayCols();
  let open = C.toggleTool({}, rubric);
  open = C.toggleTool(open, checklist);
  open = C.toggleTool(open, rubric);
  assert.deepEqual(Object.keys(open), [checklist]);
});

test("toggling never changes the object it was given", () => {
  const before = { [essayCols()[0]]: true };
  const snapshot = JSON.stringify(before);
  C.toggleTool(before, essayCols()[1]);
  C.toggleAll(before, essayCols());
  assert.equal(JSON.stringify(before), snapshot);
});

/* ------------------------------ all tools of one assignment ------------------------------ */

test("the assignment control opens all of that assignment's tools, and no others", () => {
  const open = C.toggleAll({}, essayCols());
  assert.equal(C.allOpen(open, essayCols()), true);
  assert.equal(C.anyOpen(open, quizCols()), false);
});

test("with some tools open, the assignment control opens the rest", () => {
  const [rubric] = essayCols();
  const open = C.toggleAll(C.toggleTool({}, rubric), essayCols());
  assert.equal(C.allOpen(open, essayCols()), true);
});

test("with all tools open, the assignment control closes them all", () => {
  const open = C.toggleAll(C.toggleAll({}, essayCols()), essayCols());
  assert.equal(C.anyOpen(open, essayCols()), false);
});

test("closing one assignment leaves another's open tools alone", () => {
  let open = C.toggleAll({}, quizCols());
  open = C.toggleAll(open, essayCols());
  open = C.toggleAll(open, essayCols()); // close the essay
  assert.equal(C.allOpen(open, quizCols()), true);
  assert.equal(C.anyOpen(open, essayCols()), false);
});

test("an empty list is never 'all open'", () => {
  assert.equal(C.allOpen({}, []), false);
  assert.deepEqual(plain(C.toggleAll({}, [])), {});
});

/* ------------------------------ what gets drawn ------------------------------ */

test("only the open tools' groups are drawn", () => {
  const groups = [
    { anchor: "7_RUBRIC", cols: [1, 2] },
    { anchor: "8_CHECKLIST", cols: [3] },
    { anchor: "learningGoals", cols: [4] },
  ];
  const open = C.toggleTool({}, "100__evaluationStatus__8_CHECKLIST");
  assert.deepEqual(
    C.openGroups(open, "100", groups).map((g) => g.anchor),
    ["8_CHECKLIST"],
  );
  assert.deepEqual(plain(C.openGroups({}, "100", groups)), []);
});

test("another assignment's open tool never draws here", () => {
  const groups = [{ anchor: "7_RUBRIC", cols: [1] }];
  const open = C.toggleTool({}, "999__evaluationStatus__7_RUBRIC");
  assert.deepEqual(plain(C.openGroups(open, "100", groups)), []);
});
