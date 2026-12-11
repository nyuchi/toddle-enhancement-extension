#!/usr/bin/env node
/**
 * Writes every supported LMS's part (src/lms/<id>.manifest.json, for each in
 * src/lms/adapters.json) into manifest.json: one extension, every LMS
 * (scripts/lib/lms-manifest.mjs).
 *
 *   node scripts/manifest.mjs          write manifest.json (then npm run fmt)
 *   node scripts/manifest.mjs --check  fail if manifest.json is out of date
 *
 * manifest.json stays in git, as Chrome reads it and as the release reads its
 * version: this keeps its hosts and content scripts from drifting from the
 * adapters'.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { lmsParts, withLms } from "./lib/lms-manifest.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const path = join(root, "manifest.json");
const current = JSON.parse(readFileSync(path, "utf8"));
const wanted = withLms(current, lmsParts(root));

if (process.argv.includes("--check")) {
  if (!isDeepStrictEqual(current, wanted)) {
    console.error(
      "manifest.json is out of date with src/lms/*.manifest.json: run node scripts/manifest.mjs",
    );
    process.exit(1);
  }
  console.log("manifest.json matches src/lms/*.manifest.json");
} else if (isDeepStrictEqual(current, wanted)) {
  console.log("manifest.json is already up to date");
} else {
  writeFileSync(path, JSON.stringify(wanted, null, 2) + "\n");
  console.log("manifest.json written: run npm run fmt to format it");
}
