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
const { isOn } = api;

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
    { sidebar: true, teacherNames: true },
  );
  assert.deepEqual(
    { ...S.normalise({ sidebar: false, teacherNames: "yes", junk: 1 }) },
    { sidebar: false, teacherNames: true },
  );
});
