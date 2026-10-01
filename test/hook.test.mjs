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
