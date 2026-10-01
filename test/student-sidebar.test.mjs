/**
 * Tests for src/student-sidebar.js's own logic. Its data — the student, their
 * contacts and classes — comes from the shared roster and is tested in
 * test/roster.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/student-sidebar.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});

test("the full-profile link stays in the programme you are in", () => {
  assert.equal(
    api.profileUrl("/platform/797/learning-course/1/class/2/attendance", "302"),
    "/platform/797/student-profile/302/overview?studentId=302",
  );
  assert.equal(api.profileUrl("/somewhere/else", "302"), null);
  assert.equal(api.profileUrl("/platform/797/courses", null), null);
});

test("an id is encoded, never spliced raw into the link", () => {
  assert.equal(
    api.profileUrl("/platform/797/x", "1/../2?a"),
    "/platform/797/student-profile/1%2F..%2F2%3Fa/overview?studentId=1%2F..%2F2%3Fa",
  );
});
