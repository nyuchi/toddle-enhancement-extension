#!/usr/bin/env node
/**
 * Guard: a pull request that changes what ships must bump manifest.json,
 * and say what it changed under that version in CHANGELOG.md.
 *
 * Releases are cut from the version in the manifest, so a merge that forgets to
 * bump it produces a release that collides with the previous tag and is skipped
 * — the change quietly never reaches anyone's browser. Catching that on the PR
 * is the difference between a review note and a silent non-release.
 *
 *   node scripts/check-version.mjs --against origin/main
 *   node scripts/check-version.mjs --against origin/staging --every-pr
 *
 * --every-pr: every pull request is a release, whatever it changes. Into
 * staging, each merge is tagged as the next patch and its build is attached
 * to that tag's pre-release for loading unpacked, so a merge that kept the
 * old version would tag a build that calls itself the previous release.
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
const everyPr = process.argv.includes("--every-pr");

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
if (shipped.length === 0 && !everyPr) {
  console.log(
    `no packaged files changed against ${baseRef} — no version bump needed (v${current})`,
  );
  process.exit(0);
}

/* Every release says what changed: a pull request that changes what ships
   must carry its version's section in CHANGELOG.md. The toolbar menu's
   version links straight to that section, so a release without one sends
   teachers to nothing. */
function changelogProblem() {
  if (!changed.includes("CHANGELOG.md"))
    return "CHANGELOG.md was not changed: add what this pull request changes.";
  const log = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  const heading = new RegExp(
    "^## " + current.replace(/\./g, "\\.") + "\\s*$",
    "m",
  );
  if (!heading.test(log))
    return `CHANGELOG.md has no "## ${current}" section for this version.`;
  return "";
}

if (compare(current, baseManifest.version) > 0) {
  const problem = changelogProblem();
  if (problem) {
    console.error(
      [
        problem,
        "",
        "Every pull request that changes the extension adds to its version's",
        "section of CHANGELOG.md; the toolbar menu's version opens that section.",
      ].join("\n"),
    );
    process.exit(1);
  }
  console.log(
    `version bumped ${baseManifest.version} → ${current} for ${shipped.length} changed packaged file(s), with a changelog entry`,
  );
  process.exit(0);
}

console.error(
  [
    ...(shipped.length
      ? [
          `manifest.json version must be bumped: it is still ${current} on ${baseRef}, but these packaged files changed:`,
          ...shipped.map((file) => `  - ${file}`),
          "",
          "Releases are cut from the manifest version, so without a bump this change never ships.",
        ]
      : [
          `manifest.json version must be bumped: it is still ${current} on ${baseRef}.`,
          "",
          "Every pull request into staging is a patch release, docs included: its merge is",
          "tagged as the next patch, and the build attached to that tag must carry its version.",
        ]),
    `Set a version above ${baseManifest.version} in manifest.json.`,
  ].join("\n"),
);
process.exit(1);
