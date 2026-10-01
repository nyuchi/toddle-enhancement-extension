/**
 * Every query the extension may send, against the schema rules of Toddle's
 * that broke it live (the stand-in Toddle, e2e/toddle.mjs, enforces the
 * same rules, so the end-to-end run would fail too):
 *
 *  - `designation` exists only on Staff: under `user { }` (the User
 *    interface) it must sit in `... on Staff { }`;
 *  - staffRelation's `relation` is a String: quoted.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { schemaErrors } from "../e2e/toddle.mjs";

const ctx = { window: {}, URL };
runInNewContext(
  readFileSync(new URL("../src/queries.js", import.meta.url), "utf8"),
  ctx,
);
const Q = ctx.window.TEEQueries;

test("every query the extension sends keeps to Toddle's schema rules", () => {
  const all = {
    teeStudentRoster: Q.studentRoster(),
    teeClassTeachers: Q.classTeachers(3),
    teeStudentDay: Q.studentDay(false),
    teeStudentDayV3: Q.studentDay(true),
    teeStudentHomeroom: Q.studentHomeroom(),
    teeStudentAlerts: Q.studentAlerts(),
    gbxAssessment: Q.GRADEBOOK,
  };
  for (const [name, text] of Object.entries(all))
    assert.deepEqual(schemaErrors(text), [], name);
});

test("designation directly under user (the User interface) is refused", () => {
  assert.deepEqual(
    schemaErrors(
      "query x { a { entities { user { id email designation { id title } displayRole } } } }",
    ),
    [
      'Cannot query field "designation" on type "User". Did you mean to use an inline fragment on "Staff"?',
    ],
  );
  assert.deepEqual(
    schemaErrors(
      "query x { a { user { id displayRole ... on Staff { designation { id title } } } } }",
    ),
    [],
  );
});

test("an unquoted staffRelation relation is refused", () => {
  assert.deepEqual(
    schemaErrors(
      "query x { staffRelation(filters: {academicYearIds: $ay, archivalState: ALL, relation: HOMEROOM}) { totalCount } }",
    ),
    ["String cannot represent a non string value: HOMEROOM"],
  );
  assert.match(Q.studentHomeroom(), /relation: "HOMEROOM"/);
});
