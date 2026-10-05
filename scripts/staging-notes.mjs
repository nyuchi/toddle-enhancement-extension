#!/usr/bin/env node
/**
 * A staging patch's release notes: the CHANGELOG.md "## Unreleased" notes
 * added since the previous tag.
 *
 *   node scripts/staging-notes.mjs --since v0.8.3 [--version 0.8.4]
 *
 * Prints Markdown for the patch's GitHub pre-release. With no earlier tag (or
 * no Unreleased section at it), every Unreleased note counts as new.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { added, render } from "./lib/changelog.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const since = arg("--since", "");
const version = arg("--version", "");

let before = "";
if (since) {
  try {
    before = execFileSync("git", ["show", `${since}:CHANGELOG.md`], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    before = "";
  }
}
const after = readFileSync(join(root, "CHANGELOG.md"), "utf8");
const list = added(before, after);

const head = version ? [`## ${version}`, ""] : [];
const body = list.length
  ? render(list)
  : "No changelog notes were added since the previous release.";
process.stdout.write([...head, body, ""].join("\n"));
