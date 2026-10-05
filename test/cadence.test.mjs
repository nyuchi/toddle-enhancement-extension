/**
 * Tests for scripts/lib/cadence.mjs: what the scheduled staging check does.
 * A store review can take a day and a half and the store holds one pending
 * version, so a patch goes out only when the store is free, work is lined up,
 * and the last patch is 48 hours old; a staged patch waits for its testers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { decide } from "../scripts/lib/cadence.mjs";

const free = { state: "PUBLISHED", version: "0.8.4" };
const ready = { submitted: free, lastTagAgeHours: 50, linedUp: true };

test("releases when work is lined up, the store is free and 48h have passed", () => {
  const d = decide(ready);
  assert.equal(d.release, true);
  assert.equal(d.announce, null);
});

test("never while a patch is in review", () => {
  const d = decide({
    ...ready,
    submitted: { state: "PENDING_REVIEW", version: "0.8.5" },
  });
  assert.equal(d.release, false);
  assert.match(d.reason, /in review/);
});

test("a staged patch is announced once, and blocks the next until it is published or cancelled", () => {
  const staged = { state: "STAGED", version: "0.8.5" };
  const first = decide({ ...ready, submitted: staged });
  assert.deepEqual(first.announce, { kind: "staged", version: "0.8.5" });
  assert.equal(first.release, false, "never replaced by a newer patch");
  const again = decide({ ...ready, submitted: staged, announced: ["0.8.5"] });
  assert.equal(again.announce, null, "announced once");
  assert.equal(again.release, false);
});

test("a rejected patch is announced, and the fix can go out", () => {
  const d = decide({
    ...ready,
    submitted: { state: "REJECTED", version: "0.8.5" },
  });
  assert.deepEqual(d.announce, { kind: "rejected", version: "0.8.5" });
  assert.equal(d.release, true);
});

test("a cancelled patch frees the store", () => {
  const d = decide({
    ...ready,
    submitted: { state: "CANCELLED", version: "0.8.5" },
  });
  assert.equal(d.release, true);
});

test("waits out the 48 hours, and for something to release", () => {
  assert.equal(decide({ ...ready, lastTagAgeHours: 47 }).release, false);
  assert.match(decide({ ...ready, lastTagAgeHours: 47 }).reason, /48h/);
  assert.equal(decide({ ...ready, linedUp: false }).release, false);
  assert.equal(decide({ ...ready, lastTagAgeHours: null }).release, true);
});

test("an unconfigured store: nothing happens", () => {
  const d = decide({ ...ready, configured: false });
  assert.equal(d.release, false);
  assert.equal(d.announce, null);
});

test("the notices say what to do, with the release and the version", async () => {
  const { announcement } = await import("../scripts/lib/announce.mjs");
  const staged = announcement({
    kind: "staged",
    version: "0.8.5",
    repo: "o/r",
  });
  assert.equal(staged.title, "Test staged release v0.8.5");
  assert.match(
    staged.body,
    /https:\/\/github\.com\/o\/r\/releases\/tag\/v0\.8\.5/,
  );
  assert.match(staged.body, /Publish staged release/);
  assert.match(staged.body, /Load unpacked/);
  const rejected = announcement({
    kind: "rejected",
    version: "0.8.5",
    repo: "o/r",
  });
  assert.equal(rejected.title, "Store rejected v0.8.5");
  assert.throws(() => announcement({ kind: "x", version: "1", repo: "o/r" }));
});
