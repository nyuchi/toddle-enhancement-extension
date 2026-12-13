#!/usr/bin/env node
/**
 * Cheap pre-release gate: the things that make Chrome reject an upload, or make
 * the extension load but do nothing, checked without a browser.
 *
 *   node scripts/validate.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { lmsParts, withLms } from "./lib/lms-manifest.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const check = (ok, message) => {
  if (!ok) errors.push(message);
};

let manifest;
try {
  manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
} catch (error) {
  console.error(`manifest.json is not valid JSON: ${error.message}`);
  process.exit(1);
}

check(manifest.manifest_version === 3, "manifest_version must be 3");
/* Every LMS's hosts and content scripts are written from
   src/lms/<id>.manifest.json by scripts/manifest.mjs, and never drift. */
check(
  isDeepStrictEqual(manifest, withLms(manifest, lmsParts(root))),
  "manifest.json is out of date with src/lms/*.manifest.json: run node scripts/manifest.mjs",
);
check(
  typeof manifest.name === "string" && manifest.name.length <= 75,
  "name must be a string of at most 75 characters",
);
check(
  typeof manifest.description === "string" &&
    manifest.description.length <= 132,
  "description must be a string of at most 132 characters (Chrome Web Store limit)",
);
check(
  /^\d+(\.\d+){0,3}$/.test(String(manifest.version)),
  `version "${manifest.version}" must be one to four dot-separated integers`,
);
check(
  String(manifest.version)
    .split(".")
    .every((part) => Number(part) <= 65535),
  "each version part must be 0-65535",
);

/** Every file the manifest points at has to exist, or the load silently half-works. */
const referenced = [
  ...Object.values(manifest.icons || {}),
  ...(manifest.background?.service_worker
    ? [manifest.background.service_worker]
    : []),
  ...(manifest.content_scripts || []).flatMap((script) => [
    ...(script.js || []),
    ...(script.css || []),
  ]),
  ...(manifest.storage?.managed_schema
    ? [manifest.storage.managed_schema]
    : []),
];
for (const file of referenced) {
  check(
    existsSync(join(root, file)),
    `manifest references a missing file: ${file}`,
  );
}

/* The toolbar menu and the extension's other pages. A page under build/ is
   built from src/ (scripts/lib/pages.mjs), so its source must exist; any
   other must exist as it is. */
for (const page of [manifest.action?.default_popup, manifest.options_page]) {
  if (!page) continue;
  const built = /^build\/(src\/pages\/[\w-]+\.html)$/.exec(page);
  check(
    existsSync(join(root, built ? built[1] : page)),
    built
      ? `manifest page ${page} has no source at ${built[1]}`
      : `manifest references a missing page: ${page}`,
  );
}

check(
  (manifest.content_scripts || []).length > 0,
  "no content scripts declared",
);
/* Toddle's own addresses only: the host is toddleapp.com, a subdomain, or
   Chrome's subdomain wildcard (*.toddleapp.com), read as a host, then any
   path. "toddleapp.com" anywhere else in a pattern (a path, or a host such
   as toddleapp.com.example.org) does not count. The exact list is pinned
   in test/closed-loop.test.mjs. */
const TODDLE_HOST = /^https:\/\/(\*\.)?([a-z0-9-]+\.)*toddleapp\.com\//;
check(
  (manifest.host_permissions || []).length > 0 &&
    manifest.host_permissions.every((pattern) => TODDLE_HOST.test(pattern)),
  "host_permissions should be scoped to toddleapp.com",
);

/* The page-world hook must run at document_start: it wraps window.fetch, and a
   later injection would miss the requests it exists to read. */
const hook = (manifest.content_scripts || []).find((script) =>
  (script.js || []).some((file) => file.endsWith("hook.js")),
);
check(hook?.world === "MAIN", "hook.js must run in the MAIN world");
check(hook?.run_at === "document_start", "hook.js must run at document_start");

/* The switches (concealing student flags among them) live in
   chrome.storage: without it every switch resets on each page load. */
check(
  (manifest.permissions || []).includes("storage"),
  'the "storage" permission is required to keep the switches',
);

if (errors.length) {
  console.error("manifest validation failed:");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(
  `manifest.json OK — ${manifest.name} v${manifest.version}, ${referenced.length} referenced files present`,
);
