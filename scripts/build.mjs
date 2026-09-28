#!/usr/bin/env node
/**
 * Package the extension for release.
 *
 * Always writes dist/<name>-<version>.zip — the artefact the Chrome Web Store
 * takes and the one a teacher can unzip and load unpacked.
 *
 * When CRX_PRIVATE_KEY is set (a PEM RSA key, held as a repository secret) it
 * also writes the signed .crx and the update.xml Chrome polls, which is what a
 * Google Admin console force-install needs. No key, no CRX — the zip release
 * still succeeds, so the self-hosted channel is opt-in rather than required.
 *
 * Usage:
 *   node scripts/build.mjs [--out dist] [--base-url https://…]
 */
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { makeZip } from "./lib/zip.mjs";
import { extensionId, makeCrx, updateManifest } from "./lib/crx.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Everything that ships. Anything not listed here stays out of the package. */
const INCLUDE = ["manifest.json", "src", "icons"];

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function walk(absolute) {
  if (statSync(absolute).isFile()) return [absolute];
  return readdirSync(absolute)
    .sort()
    .flatMap((child) => walk(join(absolute, child)));
}

function collect() {
  const files = INCLUDE.flatMap((entry) => walk(join(root, entry)));
  return files.map((absolute) => ({
    name: relative(root, absolute)
      .split(/[\\/]+/)
      .join(posix.sep),
    data: readFileSync(absolute),
  }));
}

const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const { version } = manifest;
if (!/^\d+(\.\d+){0,3}$/.test(version)) {
  throw new Error(
    `manifest version "${version}" is not a Chrome-valid version`,
  );
}

const outDir = resolve(root, arg("--out", "dist"));
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const slug = "toddle-enhancement-extension";
const entries = collect();
const zip = makeZip(entries);
const zipName = `${slug}-${version}.zip`;
writeFileSync(join(outDir, zipName), zip);

const summary = {
  version,
  zip: zipName,
  bytes: zip.length,
  files: entries.length,
};

const pem = process.env.CRX_PRIVATE_KEY;
if (pem && pem.trim()) {
  // The update manifest has to point at a URL that exists before Chrome polls
  // it, so the codebase is the release asset and the manifest itself is served
  // from a stable path (GitHub Pages) that never moves between versions.
  const baseUrl = arg("--base-url", process.env.CRX_BASE_URL || "").replace(
    /\/+$/,
    "",
  );
  if (!baseUrl) {
    throw new Error(
      "CRX signing requested but no --base-url / CRX_BASE_URL given",
    );
  }
  const { crx, id } = makeCrx(zip, pem);
  const crxName = `${slug}-${version}.crx`;
  writeFileSync(join(outDir, crxName), crx);
  writeFileSync(
    join(outDir, "update.xml"),
    updateManifest({ id, version, codebase: `${baseUrl}/${crxName}` }),
  );
  summary.crx = crxName;
  summary.extensionId = id;
  summary.updateManifest = "update.xml";
} else {
  summary.crx = null;
  summary.note = "CRX_PRIVATE_KEY not set — zip only";
}

writeFileSync(
  join(outDir, "build.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
);
console.log(JSON.stringify(summary, null, 2));

// Make the version and paths available to the workflow without re-parsing JSON.
if (process.env.GITHUB_OUTPUT) {
  const lines = [
    `version=${version}`,
    `zip=${join(outDir, zipName)}`,
    `zip_name=${zipName}`,
    `crx=${summary.crx ? join(outDir, summary.crx) : ""}`,
    `extension_id=${summary.extensionId || ""}`,
  ];
  writeFileSync(process.env.GITHUB_OUTPUT, `${lines.join("\n")}\n`, {
    flag: "a",
  });
}
