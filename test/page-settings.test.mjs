/**
 * Tests for src/page-settings.js — whether a feature is on in the page: its
 * switch is on AND the licence allows it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = (f) =>
  readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
let api;
runInNewContext(read("page-settings.js"), {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});
const { isOn, switchedOn } = api;

const licensed = { sidebar: true, teacherNames: true, myClasses: true };
const free = { sidebar: false, teacherNames: false, myClasses: true };

test("on when licensed and not switched off", () => {
  assert.equal(isOn({ settings: {}, features: licensed }, "sidebar"), true);
  assert.equal(
    isOn({ settings: { sidebar: true }, features: licensed }, "sidebar"),
    true,
  );
});

test("off when switched off, licence or not", () => {
  assert.equal(
    isOn({ settings: { sidebar: false }, features: licensed }, "sidebar"),
    false,
  );
});

test("off without a licence, even switched on", () => {
  assert.equal(
    isOn({ settings: { sidebar: true }, features: free }, "sidebar"),
    false,
  );
});

test("licensed features stay off until the licence is known", () => {
  assert.equal(
    isOn({ settings: { sidebar: true }, features: null }, "sidebar"),
    false,
  );
  assert.equal(isOn(null, "sidebar"), false);
});

test("settings.js: unknown or missing switches fall back to on", () => {
  const ctx = { window: {} };
  runInNewContext(read("settings.js"), ctx);
  const S = ctx.window.TEESettings;
  assert.deepEqual(
    { ...S.normalise(null) },
    {
      enabled: true,
      myClasses: true,
      sidebar: true,
      teacherNames: true,
      gradebook: true,
      attendance: true,
    },
  );
  assert.deepEqual(
    { ...S.normalise({ sidebar: false, teacherNames: "yes", junk: 1 }) },
    {
      enabled: true,
      myClasses: true,
      sidebar: false,
      teacherNames: true,
      gradebook: true,
      attendance: true,
    },
  );
});

/* Until 0.8.4 the Attendance dashboard's details answered to the teacher
   names switch: whoever had switched that off keeps the details off. */
test("settings.js: teacher names off before 0.8.4 keeps the attendance details off", () => {
  const ctx = { window: {} };
  runInNewContext(read("settings.js"), ctx);
  const S = ctx.window.TEESettings;
  assert.equal(S.normalise({ teacherNames: false }).attendance, false);
  assert.equal(S.normalise({ teacherNames: true }).attendance, true);
  /* once chosen, the attendance switch is its own */
  assert.equal(
    S.normalise({ teacherNames: false, attendance: true }).attendance,
    true,
  );
  assert.equal(
    S.normalise({ teacherNames: true, attendance: false }).attendance,
    false,
  );
});

/* ---------------------------- the master switch --------------------------- */

test("the master switch beats every other answer", () => {
  const off = {
    settings: { enabled: false, sidebar: true },
    features: licensed,
  };
  assert.equal(isOn(off, "sidebar"), false, "licensed and switched on");
  assert.equal(isOn(off, "myClasses"), false, "and free features too");
  assert.equal(switchedOn(off, "myClasses"), false, "ignoring the licence");
});

test("the master switch is on unless stored off", () => {
  for (const settings of [{}, { enabled: true }, { enabled: "yes" }])
    assert.equal(
      switchedOn({ settings }, "myClasses"),
      true,
      JSON.stringify(settings),
    );
});

test("switchedOn answers for free features without licence state", () => {
  /* myClasses is free: it must not wait for the licence to resolve, or the
     home-page filter blinks off on every page load. */
  const st = { settings: {}, features: null };
  assert.equal(switchedOn(st, "myClasses"), true);
  assert.equal(isOn(st, "myClasses"), false, "isOn still wants the licence");
});

test("a feature's own switch still turns it off", () => {
  const st = { settings: { myClasses: false }, features: licensed };
  assert.equal(switchedOn(st, "myClasses"), false);
});

test("settings.js: switchedOn agrees with the page-world copy", () => {
  const ctx = { window: {} };
  runInNewContext(read("settings.js"), ctx);
  const S = ctx.window.TEESettings;
  assert.equal(
    S.switchedOn({ enabled: false, sidebar: true }, "sidebar"),
    false,
  );
  assert.equal(S.switchedOn({ enabled: false }, "enabled"), false);
  assert.equal(S.switchedOn({}, "enabled"), true);
  assert.equal(S.switchedOn({ sidebar: false }, "sidebar"), false);
  assert.equal(S.switchedOn({}, "sidebar"), true);
});
