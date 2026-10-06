/**
 * Tests for src/page-settings.js — whether a feature is on in the page: its
 * switch is on AND the licence allows it. The switches themselves
 * (app/lib/settings.ts) are tested in app/lib/settings.test.ts.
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
