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
 *   node scripts/check-version.mjs --against origin/staging --staging
 *
 * --staging: into staging the release tag sets the version, not the pull
 * request. A patch is tagged on each merge (staging-version.yml), and its build
 * carries the tag's version, so a pull request into staging keeps
 * manifest.json as it is and adds its notes under "## Unreleased" in
 * CHANGELOG.md, whatever it changes, docs included.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { added, escapeRegExp, securitySection } from "./lib/changelog.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const baseRef = arg("--against", "origin/main");
const staging = process.argv.includes("--staging");

/** Paths whose change requires a version bump: what is packaged, and what
    builds build/ (packaged too). Docs and CI do not. */
const SHIPPED = [
  "manifest.json",
  "src/",
  "icons/",
  "vite.config.ts",
  "vite.content.config.ts",
  "vite.worker.config.ts",
  "tsconfig.json",
  "scripts/build.mjs",
  "scripts/build-pages.mjs",
  "scripts/lib/pages.mjs",
  "package-lock.json",
];
/** Under those, what never reaches build/: tests. */
const NOT_SHIPPED = [/\.test\.tsx?$/];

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

if (staging) {
  const fail = (lines) => {
    console.error(lines.join("\n"));
    process.exit(1);
  };
  /* The one version change staging takes: catching up to the release on
     main or the patch after it (the back-merge after each release), so
     staging's manifest is not left on an old patch. Never backwards; the
     org's release-version-check says which patch is next. */
  let mainVersion = "";
  try {
    mainVersion = JSON.parse(git("show", "origin/main:manifest.json")).version;
  } catch {
    mainVersion = "";
  }
  const catchUp =
    mainVersion !== "" &&
    compare(current, mainVersion) >= 0 &&
    compare(current, baseManifest.version) > 0;
  if (current !== baseManifest.version && !catchUp)
    fail([
      `manifest.json says ${current}, but ${baseRef} says ${baseManifest.version}.`,
      "",
      "On staging the release tag sets the version: a patch is tagged on each merge and",
      `its build carries the tag's version. Keep manifest.json at ${baseManifest.version},`,
      `or, after a release, bring it up to main's${mainVersion ? ` (${mainVersion})` : ""} or the next patch.`,
    ]);
  let before = "";
  try {
    before = git("show", `${baseRef}:CHANGELOG.md`);
  } catch {
    before = "";
  }
  const after = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  const notes = added(before, after);
  // Dependabot cannot write a changelog note, and its bumps are routine:
  // its pull requests into staging are exempt. Everyone else's are not.
  if (!notes.length && process.env.PR_AUTHOR === "dependabot[bot]") {
    console.log(
      `staging: version left to the release tag (v${current}); Dependabot pull request, no changelog note required`,
    );
    process.exit(0);
  }
  if (!notes.length)
    fail([
      'CHANGELOG.md has no new note under "## Unreleased".',
      "",
      "Every pull request into staging says what it changes, docs included: add a",
      'bullet under "## Unreleased" (in its Added, Changed or Fixed group). The notes',
      "added since the last tag become that patch's release notes.",
    ]);
  console.log(
    `staging: version left to the release tag (v${current}); ${notes.length} new changelog note(s) under Unreleased`,
  );
  process.exit(0);
}

const shipped = changed.filter(
  (file) =>
    SHIPPED.some((prefix) => file === prefix || file.startsWith(prefix)) &&
    !NOT_SHIPPED.some((re) => re.test(file)),
);
if (shipped.length === 0) {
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
  const heading = new RegExp("^## " + escapeRegExp(current) + "\\s*$", "m");
  if (!heading.test(log))
    return `CHANGELOG.md has no "## ${current}" section for this version.`;
  if (!securitySection(log, current))
    return `CHANGELOG.md's "## ${current}" section has no "### Security" heading: every release says, in plain words, what its security review found and what changed for the safety of teachers' and students' data (RELEASING.md).`;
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
    `manifest.json version must be bumped: it is still ${current} on ${baseRef}, but these packaged files changed:`,
    ...shipped.map((file) => `  - ${file}`),
    "",
    "Releases are cut from the manifest version, so without a bump this change never ships.",
    `Set a version above ${baseManifest.version} in manifest.json.`,
  ].join("\n"),
);
process.exit(1);
