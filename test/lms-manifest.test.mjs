import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { adapterIds, lmsParts, withLms } from "../scripts/lib/lms-manifest.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  readFileSync(resolve(root, "manifest.json"), "utf8"),
);

test("one extension: manifest.json is the shared manifest with every LMS's part in it", () => {
  assert.deepEqual(adapterIds(root), ["toddle", "classroom"]);
  assert.deepEqual(withLms(manifest, lmsParts(root)), manifest);
});

test("Google Classroom adds no host an install or the update asks for: its site is optional, and its script is not in the manifest", () => {
  assert.deepEqual(manifest.host_permissions, ["https://web.toddleapp.com/*"]);
  assert.deepEqual(manifest.optional_host_permissions, [
    "https://classroom.google.com/*",
  ]);
  for (const cs of manifest.content_scripts)
    assert.deepEqual(cs.matches, ["https://web.toddleapp.com/*"]);
  /* registered by the worker once Chrome grants the site (lms-scripts.ts) */
  assert.ok(!JSON.stringify(manifest.content_scripts).includes("classroom"));
});

test("two LMSs: both hosts, each once, and both sets of content scripts, in order", () => {
  const base = {
    name: "One extension",
    version: "1.2.3",
    host_permissions: ["https://old.example/*"],
    content_scripts: [{ matches: ["https://old.example/*"], js: ["old.js"] }],
  };
  const a = {
    host_permissions: ["https://a.example/*"],
    content_scripts: [{ matches: ["https://a.example/*"], js: ["a.js"] }],
  };
  const b = {
    host_permissions: ["https://b.example/*", "https://a.example/*"],
    optional_host_permissions: ["https://api.b.example/*"],
    content_scripts: [{ matches: ["https://b.example/*"], js: ["b.js"] }],
  };
  const m = withLms(base, [a, b]);
  assert.deepEqual(m, {
    name: "One extension",
    version: "1.2.3",
    host_permissions: ["https://a.example/*", "https://b.example/*"],
    content_scripts: [...a.content_scripts, ...b.content_scripts],
    optional_host_permissions: ["https://api.b.example/*"],
  });
  assert.equal(base.host_permissions[0], "https://old.example/*");
});

test("an LMS's part may not set what is shared: the name, version, permissions, the worker", () => {
  for (const key of ["name", "version", "permissions", "background", "key"])
    assert.throws(() => withLms(manifest, [{ [key]: "x" }]), /may not set/);
});

test("a manifest whose hosts drift is caught", () => {
  const stale = { ...manifest, host_permissions: ["https://other.example/*"] };
  assert.notDeepEqual(withLms(stale, lmsParts(root)), stale);
});

test("scripts/manifest.mjs --check passes on manifest.json as it is in git", () => {
  assert.doesNotThrow(() =>
    execFileSync("node", ["scripts/manifest.mjs", "--check"], { cwd: root }),
  );
});
