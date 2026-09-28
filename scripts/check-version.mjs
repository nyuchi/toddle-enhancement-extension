#!/usr/bin/env node
/**
 * Guard: a pull request that changes what ships must bump manifest.json.
 *
 * Releases are cut from the version in the manifest, so a merge that forgets to
 * bump it produces a release that collides with the previous tag and is skipped
 * — the change quietly never reaches anyone's browser. Catching that on the PR
 * is the difference between a review note and a silent non-release.
 *
 *   node scripts/check-version.mjs --against origin/main
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const baseRef = arg("--against", "origin/main");

/** Paths whose change requires a version bump. Docs and CI do not. */
const SHIPPED = ["manifest.json", "src/", "icons/"];

function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function parse(version) {
  return String(version)
    .split(".")
    .map((part) => Number(part) || 0);
}

/** Chrome's own ordering: compare part by part, missing parts are zero. */
function compare(a, b) {
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

const current = JSON.parse(
  readFileSync(join(root, "manifest.json"), "utf8"),
).version;

let baseManifest;
try {
  baseManifest = JSON.parse(git("show", `${baseRef}:manifest.json`));
} catch {
  console.log(
    `no manifest.json at ${baseRef} — treating as the first release (v${current})`,
  );
  process.exit(0);
}

let changed;
try {
  changed = git("diff", "--name-only", `${baseRef}...HEAD`)
    .split("\n")
    .filter(Boolean);
} catch {
  console.log(`cannot diff against ${baseRef} — skipping the bump check`);
  process.exit(0);
}

const shipped = changed.filter((file) =>
  SHIPPED.some((prefix) => file === prefix || file.startsWith(prefix)),
);
if (shipped.length === 0) {
  console.log(
    `no packaged files changed against ${baseRef} — no version bump needed (v${current})`,
  );
  process.exit(0);
}

if (compare(current, baseManifest.version) > 0) {
  console.log(
    `version bumped ${baseManifest.version} → ${current} for ${shipped.length} changed packaged file(s)`,
  );
  process.exit(0);
}

console.error(
  [
    `manifest.json version must be bumped: it is still ${current} on ${baseRef}, but these packaged files changed:`,
    ...shipped.map((file) => `  - ${file}`),
    "",
    "Releases are cut from the manifest version, so without a bump this change never ships.",
    `Set a version above ${baseManifest.version} in manifest.json.`,
  ].join("\n"),
);
process.exit(1);
