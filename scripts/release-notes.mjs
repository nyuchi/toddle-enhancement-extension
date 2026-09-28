#!/usr/bin/env node
/**
 * Print the release notes for a version, taken from CHANGELOG.md.
 *
 * The changelog is the human record, so the release body is read out of it
 * rather than generated from commit subjects — which on this repo are mostly
 * "fix the header selector again" and tell a teacher nothing.
 *
 *   node scripts/release-notes.mjs 0.5.0
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = process.argv[2];
if (!version) {
  console.error("usage: node scripts/release-notes.mjs <version>");
  process.exit(1);
}

let changelog = "";
try {
  changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
} catch {
  /* No changelog yet — fall through to the generic body. */
}

/** The section from this version's heading up to the next version heading. */
const heading = new RegExp(
  `^##\\s*\\[?v?${version.replace(/\./g, "\\.")}\\]?.*$`,
  "m",
);
const match = heading.exec(changelog);
let body = "";
if (match) {
  const rest = changelog.slice(match.index + match[0].length);
  const next = /^##\s/m.exec(rest);
  body = (next ? rest.slice(0, next.index) : rest).trim();
}

const install = [
  "### Install",
  "",
  "**Teachers** — download the `.zip`, unzip it, then in Chrome open `chrome://extensions`,",
  "turn on **Developer mode**, and click **Load unpacked** on the unzipped folder.",
  "",
  "**Schools** — the `.crx` and `update.xml` in this release are for a managed",
  "force-install via the Google Admin console. See `docs/enterprise-deploy.md`.",
].join("\n");

console.log(
  body
    ? `${body}\n\n${install}`
    : `Toddle Enhancement Extension v${version}.\n\n${install}`,
);
