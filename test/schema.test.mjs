/**
 * Every query the extension may send, against the schema rules of Toddle's
 * that broke it live (the stand-in Toddle, e2e/toddle.mjs, enforces the
 * same rules, so the end-to-end run would fail too):
 *
 *  - `designation` exists only on Staff: under `user { }` (the User
 *    interface) it must sit in `... on Staff { }`;
 *  - `displayRole` too, and the same under a collaborator's `node { }`;
 *  - staffRelation's `relation` is a String: quoted;
 *  - `academicYearIds` takes a list: not an `ID!` variable.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { schemaErrors } from "../e2e/toddle.mjs";

const ctx = { window: {}, URL };
runInNewContext(
  readFileSync(
    new URL("../src/page-world/queries.js", import.meta.url),
    "utf8",
  ),
  ctx,
);
const Q = ctx.window.TEEQueries;

test("every query the extension sends keeps to Toddle's schema rules", () => {
  const all = {
    getStudentDetails: Q.studentRoster(),
    getCourseDetailsBatch: Q.classTeachers(3),
    getCourseDetailsByIds: Q.classDetails(3),
    getTimetableWidgetEnrolledPeriods: Q.studentDay(false),
    getStudentTabsAttendanceDetails: Q.studentDay(true),
    getStudentsTimetableSlots: Q.studentWeek(false),
    getEnrolledPeriodsV3: Q.studentWeek(true),
    getStudentHomeroomAdvisors: Q.studentHomeroom(),
    getStudentAlerts: Q.studentAlerts(),
    getAssignmentBasicDetails: Q.GRADEBOOK,
    getAssignmentBasicDetailsPlain: Q.GRADEBOOK_PLAIN,
  };
  for (const [name, text] of Object.entries(all))
    assert.deepEqual(schemaErrors(text), [], name);
});

test("designation directly under user (the User interface) is refused", () => {
  assert.deepEqual(
    schemaErrors(
      "query x { a { entities { user { id email designation { id title } } } } }",
    ),
    [
      'Cannot query field "designation" on type "User". Did you mean to use an inline fragment on "Staff"?',
    ],
  );
  assert.deepEqual(
    schemaErrors(
      "query x { a { user { id ... on Staff { designation { id title } displayRole } } } }",
    ),
    [],
  );
});

test("an unquoted staffRelation relation is refused", () => {
  assert.deepEqual(
    schemaErrors(
      "query x { staffRelation(filters: {academicYearIds: [$ay], archivalState: ALL, relation: HOMEROOM}) { totalCount } }",
    ),
    ["String cannot represent a non string value: HOMEROOM"],
  );
  assert.match(Q.studentHomeroom(), /relation: "HOMEROOM"/);
});

test("displayRole directly under user or a node is refused", () => {
  assert.deepEqual(
    schemaErrors(
      "query x { a { user { id displayRole ... on Staff { designation { id title } } } } }",
    ),
    [
      'Cannot query field "displayRole" on type "User". Did you mean to use an inline fragment on "Staff"?',
    ],
  );
  assert.deepEqual(
    schemaErrors(
      "query x { collaborator { edges { node { id email displayRole } } } }",
    ),
    [
      'Cannot query field "displayRole" on type "User". Did you mean to use an inline fragment on "Staff"?',
    ],
  );
});

test("an ID! variable for academicYearIds is refused; a list is fine", () => {
  assert.deepEqual(
    schemaErrors(
      'query h($id: ID!, $ay: ID!) { staffRelation(filters: {academicYearIds: $ay, relation: "HOMEROOM"}) { totalCount } }',
    ),
    ['Variable "$ay" of type "ID!" used in position expecting type "[ID!]"'],
  );
  assert.deepEqual(
    schemaErrors(
      'query h($id: ID!, $ay: ID!) { staffRelation(filters: {academicYearIds: [$ay], relation: "HOMEROOM"}) { totalCount } }',
    ),
    [],
  );
  assert.match(Q.studentHomeroom(), /academicYearIds: \[\$ay\]/);
});
