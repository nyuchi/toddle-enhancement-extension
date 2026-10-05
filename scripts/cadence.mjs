#!/usr/bin/env node
/**
 * The scheduled staging check's decision (lib/cadence.mjs), from the facts:
 *
 *   node scripts/cadence.mjs --status status.json --announced issues.json
 *
 *   status.json     scripts/store-status.mjs's output
 *   issues.json     gh issue list --label staged-release --json title
 *
 * Run in a checkout of staging with its tags. Prints the decision as JSON and,
 * under GitHub Actions, writes release / announce_kind / announce_version /
 * last_tag / reason to $GITHUB_OUTPUT.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { added } from "./lib/changelog.mjs";
import { decide } from "./lib/cadence.mjs";

function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i !== -1 ? process.argv[i + 1] : "";
}
const git = (...a) =>
  execFileSync("git", a, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

const status = JSON.parse(readFileSync(arg("--status"), "utf8"));
const issues = arg("--announced")
  ? JSON.parse(readFileSync(arg("--announced"), "utf8"))
  : [];
/* An announcement's title carries its version: "Test staged release v0.8.5". */
const announced = issues
  .map((i) => (/\bv(\d+(?:\.\d+){1,3})\b/.exec(i.title || "") || [])[1])
  .filter(Boolean);

const lastTag =
  git("tag", "-l", "v*", "--sort=-v:refname").split("\n")[0] || "";
let lastTagAgeHours = null;
let linedUp = false;
if (lastTag) {
  const created = Number(
    git("for-each-ref", "--format=%(creatordate:unix)", `refs/tags/${lastTag}`),
  );
  lastTagAgeHours = (Date.now() / 1000 - created) / 3600;
  let ahead = 0;
  try {
    ahead = Number(git("rev-list", "--count", `${lastTag}..HEAD`));
  } catch {
    ahead = 0;
  }
  let before = "";
  try {
    before = git("show", `${lastTag}:CHANGELOG.md`);
  } catch {
    before = "";
  }
  const notes = added(before, readFileSync("CHANGELOG.md", "utf8"));
  linedUp = ahead > 0 && notes.length > 0;
} else {
  linedUp = true; // no patch yet: whatever staging holds is lined up
}

const d = decide({
  configured: status.configured !== false,
  submitted: status.submitted,
  lastTagAgeHours,
  linedUp,
  announced,
});
const out = { ...d, lastTag, lastTagAgeHours, linedUp };
process.stdout.write(JSON.stringify(out, null, 2) + "\n");

if (process.env.GITHUB_OUTPUT)
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    [
      `release=${d.release}`,
      `announce_kind=${d.announce ? d.announce.kind : ""}`,
      `announce_version=${d.announce ? d.announce.version : ""}`,
      `last_tag=${lastTag}`,
      `reason=${d.reason}`,
      "",
    ].join("\n"),
  );
