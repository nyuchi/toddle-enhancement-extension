/**
 * Tests for src/hook.js's own small helpers: which student a gradebook row
 * is, for the student column's click (the sidebar opens for them). Runs the
 * real file in a vm with a stub window; it hands over its helpers and stops
 * before touching fetch or the grid.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/hook.js", import.meta.url), "utf8");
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
  const byEmail = {};
  api.learnStudents(
    {
      data: {
        node: {
          assignedStudents: [
            {
              student: {
                id: "8002",
                firstName: "Bo",
                lastName: "Chen",
                email: "Bo.Chen@school.example",
              },
            },
            { student: { id: "8003", email: null } },
            null,
          ],
        },
      },
    },
    byEmail,
  );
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
