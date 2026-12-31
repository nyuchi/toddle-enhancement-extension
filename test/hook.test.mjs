/**
 * Tests for src/page-world/gradebook-grid.js's own small helpers: which student a
 * gradebook row is, for the student column's click (the sidebar opens for
 * them). Runs the real file in a vm with a stub window; it hands over its
 * helpers and stops before touching the grid. The students by email come
 * from the gradebook (src/toddle/gradebook/bridge.ts studentsFrom).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/page-world/gradebook-grid.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: {
    __TEE_TEST_HOOK__: (a) => (api = a),
    location: { origin: "https://web.toddleapp.com" },
    postMessage() {},
    fetch() {},
  },
});
const plain = (x) => JSON.parse(JSON.stringify(x));

const cell = (v, extra = {}) => JSON.stringify({ value: [v], ...extra });

test("a row's student: an id on the cell itself", () => {
  assert.deepEqual(
    plain(api.studentForRow(cell({ id: "8001", title: "Alex Moyo" }), {})),
    { id: "8001", name: "Alex Moyo" },
  );
});

test("else the cell's email, looked up in what the gradebook loaded", () => {
  /* as the gradebook sends them: by email, lower case */
  const byEmail = {
    "bo.chen@school.example": { id: "8002", name: "Bo Chen" },
  };
  assert.deepEqual(
    plain(
      api.studentForRow(
        cell({ title: "", subtext: " bo.chen@school.example " }),
        byEmail,
      ),
    ),
    { id: "8002", name: "Bo Chen" },
  );
  assert.equal(
    api.studentForRow(cell({ subtext: "who@else.example" }), byEmail),
    null,
  );
});

test("nothing for a cell that is not a student's", () => {
  assert.equal(api.studentForRow("not json", {}), null);
  assert.equal(api.studentForRow(cell({ id: "x1" }), {}), null);
  assert.equal(api.studentForRow(undefined, {}), null);
});

/* The student cell as Toddle's gradebook draws it (read live): copyData is
   the email; the student's id is on the tooltip, Toddle's own access point. */
const realCell = (over = {}) => ({
  kind: "custom",
  allowOverlay: false,
  readonly: true,
  copyData: "alex.moyo@school.example",
  data: {
    cellType: "studentV2",
    alertIcons: [],
    value: [
      {
        prefix: null,
        title: "Alex Moyo",
        subtext: "alex.moyo@school.example",
        suffix: null,
      },
    ],
    tooltip: {
      type: "AccessPoint",
      props: {
        id: "8001",
        userType: "student",
        name: "Alex Moyo",
        isOpen: false,
      },
    },
  },
  ...over,
});

test("the real cell: the student's id from the tooltip", () => {
  assert.deepEqual(plain(api.studentForCell(realCell(), {})), {
    id: "8001",
    name: "Alex Moyo",
  });
});

test("the real cell without a usable tooltip: its email, looked up", () => {
  const byEmail = {
    "alex.moyo@school.example": { id: "8001", name: "Alex Moyo" },
  };
  const cell = realCell();
  cell.data.tooltip = { props: { id: "5001", userType: "staff" } };
  assert.deepEqual(plain(api.studentForCell(cell, byEmail)), {
    id: "8001",
    name: "Alex Moyo",
  });
  cell.copyData = "ALEX.MOYO@school.example";
  assert.equal(api.studentForCell(cell, byEmail).id, "8001");
  assert.equal(api.studentForCell(cell, {}), null);
  assert.equal(api.studentForCell(null, byEmail), null);
});

/* ---------- the header's labels: keys first, then exact ids in props ---------- */

/* A header cell as React leaves it: its fiber (key, props), up a few levels. */
const th = (key, props = {}, upProps = {}) => ({
  __reactFiber$x: {
    key,
    memoizedProps: props,
    return: { key: null, memoizedProps: upProps, return: null },
  },
});

test("an assignment cell: its React key when it is the id", () => {
  const how = { key: 0, props: 0 };
  assert.equal(api.aidOf(th("4001"), { 4001: 1 }, how), "4001");
  assert.deepEqual(plain(how), { key: 1, props: 0 });
});

test("a changed key: the id from the cell's props, only when it is exactly one Toddle's list holds", () => {
  const aids = { 4001: 1, 4002: 1 };
  const how = { key: 0, props: 0 };
  /* the new key says nothing; the props carry the assignment */
  assert.equal(
    api.aidOf(
      th("hc_0", { colSpan: 2 }, { assignment: { id: 4002 } }),
      aids,
      how,
    ),
    "4002",
  );
  assert.equal(
    api.aidOf(th("hc_1", { assignmentId: "4001" }), aids, how),
    "4001",
  );
  /* a number that is not an assignment of this list: nothing, never a guess */
  assert.equal(
    api.aidOf(th("hc_2", { colSpan: 2, width: 128 }), aids, how),
    null,
  );
  assert.equal(api.aidOf(th("hc_3", { title: "Essay 4001" }), aids, how), null);
  assert.equal(api.aidOf(th(null), aids, how), null);
  assert.deepEqual(plain(how), { key: 0, props: 2 });
});

test("a tool cell: its key, else a column id in the grid's own format from its props", () => {
  const how = { key: 0, props: 0 };
  assert.equal(
    api.colOf(th("4001__evaluationStatus__71_RUBRIC"), how),
    "4001__evaluationStatus__71_RUBRIC",
  );
  assert.equal(
    api.colOf(
      th(
        "leaf-3",
        {},
        { column: { id: "4001__evaluationStatus__learningGoals" } },
      ),
      how,
    ),
    "4001__evaluationStatus__learningGoals",
  );
  assert.equal(api.colOf(th("leaf-4", { label: "Rubric" }), how), null);
  assert.equal(api.colOf(th("leaf-5", { id: "4001__other__x" }), how), null);
  assert.deepEqual(plain(how), { key: 1, props: 1 });
});

test("a row's keys, a few, as they are (the gradebook masks them)", () => {
  assert.deepEqual(
    plain(
      api.sampleKeys([
        th("student"),
        th("hc_0"),
        th("hc_0"),
        th(null),
        th("x".repeat(200)),
      ]),
    ),
    ["student", "hc_0", "<none>", "x".repeat(80)],
  );
});

/* Which row a grade goes in (emailForRow): the gradebook keys each
   student's cells by email and by student ID (model.ts inlineGroups), as
   Toddle shows one or the other under the name (a school setting). */
const rowCell = (subtext) => () => ({
  kind: "custom",
  copyData: "Example, Diego",
  data: { value: [{ title: "Example, Diego", subtext }] },
});

test("a row's key: the email under the name, lower case", () => {
  assert.equal(
    api.emailForRow(rowCell(" Diego.Example@School.example "), 0, {}),
    "diego.example@school.example",
  );
});

test("a row's key: the student ID under the name, when that is shown", () => {
  assert.equal(
    api.emailForRow(rowCell("TD-79739238941196798"), 0, {}),
    "td-79739238941196798",
  );
});

test("a row's key: nothing under the name, nothing", () => {
  assert.equal(api.emailForRow(rowCell(""), 0, {}), "");
});

test("a row's keys: the email or ID shown, and Toddle's id from the tooltip", () => {
  const c = {
    copyData: "Example, Diego",
    data: {
      value: [{ title: "Example, Diego", subtext: "TD-797" }],
      tooltip: { props: { userType: "student", id: "8001" } },
    },
  };
  assert.deepEqual(plain(api.rowKeys(c)), ["td-797", "id:8001"]);
  /* nothing under the name: the tooltip's id still finds the row */
  const bare = {
    copyData: "Example, Diego",
    data: {
      value: [{ title: "Example, Diego", subtext: "" }],
      tooltip: { props: { userType: "student", id: "8001" } },
    },
  };
  assert.equal(
    api.emailForRow(() => bare, 0, {}),
    "id:8001",
  );
  assert.deepEqual(plain(api.rowKeys(null)), []);
});

/* The export of a class with no tool to expand reads what each score,
   grade and total cell shows (issue 225). Toddle's cell shapes are not
   all known, so text is taken from the first plain field. */
test("a grid cell's shown text: displayData, data, a first value's title, copyData", () => {
  assert.equal(
    api.cellText({ kind: "text", displayData: "7 / 10", data: "7" }),
    "7 / 10",
  );
  assert.equal(api.cellText({ kind: "number", data: 85 }), "85");
  assert.equal(
    api.cellText({ kind: "custom", data: { value: [{ title: "B+" }] } }),
    "B+",
  );
  assert.equal(
    api.cellText({ kind: "custom", copyData: " 42 ", data: {} }),
    "42",
  );
});

test("a grid cell's shown text: never a cell's data as JSON, nothing for no cell", () => {
  assert.equal(
    api.cellText({ kind: "custom", copyData: '{"value":[]}', data: {} }),
    "",
  );
  assert.equal(api.cellText(null), "");
  assert.equal(
    api.cellText({ kind: "text", displayData: "x".repeat(300) }).length,
    200,
  );
});

test("a student cell's name, for the score export", () => {
  assert.equal(
    api.studentName({
      data: { value: [{ title: " Alex Moyo ", subtext: "a@x.test" }] },
    }),
    "Alex Moyo",
  );
  assert.equal(api.studentName(undefined), "");
});
