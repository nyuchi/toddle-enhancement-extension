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

/* ------------------------------ the type filter ------------------------------ */

test("SA and FA are both assessments; other codes are their own task types", () => {
  assert.equal(C.taskTypeOf("SA"), "assessment");
  assert.equal(C.taskTypeOf("FA"), "assessment");
  assert.equal(C.taskTypeOf("le"), "le");
  assert.equal(C.taskTypeOf("QT"), "QT");
  assert.equal(C.taskTypeOf("worksheet"), "worksheet");
  assert.equal(C.kindOf("SA"), "summative");
  assert.equal(C.kindOf("FA"), "formative");
  assert.equal(C.kindOf("worksheet"), null);
});

test("with nothing selected, everything shows", () => {
  for (const code of ["SA", "FA", "le", "QT", "worksheet", ""])
    assert.equal(C.typeVisible(code, null, null), true, code);
});

test("the task-type filter hides whole task types", () => {
  const tasks = { assessment: true, le: false, QT: true, worksheet: false };
  assert.equal(C.typeVisible("SA", tasks, null), true);
  assert.equal(C.typeVisible("FA", tasks, null), true);
  assert.equal(C.typeVisible("le", tasks, null), false);
  assert.equal(C.typeVisible("worksheet", tasks, null), false);
});

test("summative/formative applies to assessments only", () => {
  const kinds = { summative: true, formative: false };
  assert.equal(C.typeVisible("SA", null, kinds), true);
  assert.equal(C.typeVisible("FA", null, kinds), false);
  for (const other of ["le", "QT", "worksheet"])
    assert.equal(
      C.typeVisible(other, null, kinds),
      true,
      `${other} is not affected`,
    );
});

test("assessments off hides both kinds, whatever the kind switch says", () => {
  const tasks = { assessment: false, worksheet: true };
  assert.equal(
    C.typeVisible("SA", tasks, { summative: true, formative: true }),
    false,
  );
  assert.equal(C.typeVisible("FA", tasks, null), false);
  assert.equal(C.typeVisible("worksheet", tasks, null), true);
});

test("flipping a chip: off from all-on, and back to 'all' (null) when all are on again", () => {
  const keys = ["assessment", "le", "worksheet"];
  const one = C.flip(null, keys, "le");
  assert.deepEqual(plain(one), {
    assessment: true,
    le: false,
    worksheet: true,
  });
  assert.equal(C.flip(one, keys, "le"), null);
});

test("flipping never changes the selection it was given", () => {
  const keys = ["summative", "formative"];
  const sel = { summative: true, formative: false };
  C.flip(sel, keys, "summative");
  assert.deepEqual(sel, { summative: true, formative: false });
});

test("a grade scale colour is Toddle's, made safe to paint, or nothing", () => {
  assert.equal(C.gradeColour("#2E7D32"), "#2e7d32");
  assert.equal(C.gradeColour(" #fa0 "), "#ffaa00");
  for (const bad of [
    "",
    null,
    undefined,
    42,
    "green",
    "var(--teal-600)",
    "#12345",
    "#1234567g",
    "url(x)",
    "#fff;background:url(x)",
  ])
    assert.equal(C.gradeColour(bad), "", String(bad));
});

test("a badge's text is dark on a light colour and white on a dark one", () => {
  assert.equal(C.inkOn("#ffffff"), "#1f2933");
  assert.equal(C.inkOn("#fdd835"), "#1f2933", "yellow");
  assert.equal(C.inkOn("#1b5e20"), "#ffffff", "dark green");
  assert.equal(C.inkOn("#000000"), "#ffffff");
  assert.equal(C.inkOn("green"), "", "no colour, no ink");
});
