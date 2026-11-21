#!/usr/bin/env node
/**
 * Package the extension for release.
 *
 * Always writes dist/<name>-<version>.zip — the artefact the Chrome Web Store
 * takes and the one a teacher can unzip and load unpacked — and
 * dist/<name>-<version>-firefox.zip, the same files with the Firefox
 * manifest (scripts/lib/firefox.mjs), for addons.mozilla.org.
 *
 * When CRX_PRIVATE_KEY is set (a PEM RSA key, held as a repository secret) it
 * also writes the signed .crx and the update.xml Chrome polls, which is what a
 * Google Admin console force-install needs. No key, no CRX — the zip release
 * still succeeds, so the self-hosted channel is opt-in rather than required.
 *
 * Usage:
 *   node scripts/build.mjs [--out dist] [--base-url https://…] [--version x.y.z]
 *
 * --version stamps that version into the packaged manifest.json (and the zip's
 * name) without touching the repo's own. A staging release is versioned by its
 * tag alone (nothing is committed back to staging), so its build carries the
 * tag's version this way.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { makeZip } from "./lib/zip.mjs";
import { makeCrx, updateManifest } from "./lib/crx.mjs";
import { buildPages } from "./lib/pages.mjs";
import { firefoxManifest } from "./lib/firefox.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Everything that ships. Anything not listed here stays out of the package.
    src/page-world/ ships as it is (the page-world halves, plain script);
    the rest of src/ is built by Vite+ below into build/ (the pages, the
    content scripts and the background worker). No other source, and no
    test, is packaged. */
const INCLUDE = [
  "manifest.json",
  "managed_schema.json",
  "src/page-world",
  "icons",
  "build",
];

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

/* The pages are built here, every time, so a package can never carry pages
   older than the code beside them. */
buildPages(root);

const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const stamped = arg("--version", "");
if (stamped) manifest.version = stamped;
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
if (stamped) {
  const at = entries.findIndex((e) => e.name === "manifest.json");
  entries[at] = {
    name: "manifest.json",
    data: Buffer.from(JSON.stringify(manifest, null, 2) + "\n"),
  };
}
const zip = makeZip(entries);
const zipName = `${slug}-${version}.zip`;
writeFileSync(join(outDir, zipName), zip);

/* The zip to load unpacked, with the Chrome Web Store item's public key as
 * the manifest's `key` (store/store-public-key.txt), so an unpacked copy has the
 * store's extension ID (STORE_ID). The ID is what chrome.storage.sync is
 * kept under, so with it a licence entered in an unpacked copy and one in
 * the store's copy follow the same Chrome account. The store's own zip
 * above stays without `key`: the store sets the ID itself. */
const STORE_ID = "ofliokikjmkkdkinbdnadbjjdmkjdjfi";
const pemPath = join(root, "store", "store-public-key.txt");
let unpackedName = null;
if (existsSync(pemPath)) {
  const key = readFileSync(pemPath, "utf8")
    .replace(/-----(BEGIN|END) PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  const id = extensionId(Buffer.from(key, "base64"));
  if (id !== STORE_ID)
    throw new Error(
      `store/store-public-key.txt gives the extension ID ${id}, not the store's ${STORE_ID}`,
    );
  const keyed = entries.map((e) =>
    e.name === "manifest.json"
      ? {
          name: "manifest.json",
          data: Buffer.from(
            JSON.stringify({ ...manifest, key }, null, 2) + "\n",
          ),
        }
      : e,
  );
  unpackedName = `${slug}-${version}-unpacked.zip`;
  writeFileSync(join(outDir, unpackedName), makeZip(keyed));
}

/* Firefox: the same files, its own manifest. */
const firefoxName = `${slug}-${version}-firefox.zip`;
writeFileSync(
  join(outDir, firefoxName),
  makeZip(
    entries
      .filter((e) => e.name !== "managed_schema.json")
      .map((e) =>
        e.name === "manifest.json"
          ? {
              name: "manifest.json",
              data: Buffer.from(
                JSON.stringify(firefoxManifest(manifest), null, 2) + "\n",
              ),
            }
          : e,
      ),
  ),
);

const summary = {
  version,
  zip: zipName,
  firefox: firefoxName,
  unpacked: unpackedName,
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

/* Is this zip safe to publish?
 *
 * The release workflow refuses to cut a version on the placeholder licence key,
 * but a zip built here and uploaded to the store by hand never passes through
 * that gate — and a first submission is exactly the path that skips CI. It is
 * also where the mistake is expensive: a published package carrying the
 * placeholder verifies keys minted by a keypair nobody kept, so the first real
 * licence is rejected on every machine that installed it, and undoing that costs
 * a store review cycle.
 *
 * So the build records it in the artefact and says so on the way past. */
let licenceKey = "real";
try {
  execFileSync(
    process.execPath,
    [join(root, "scripts", "check-licence-key.mjs"), "--quiet"],
    { stdio: "ignore" },
  );
} catch {
  licenceKey = "placeholder";
}
summary.licenceKey = licenceKey;

writeFileSync(
  join(outDir, "build.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
);
console.log(JSON.stringify(summary, null, 2));

if (licenceKey === "placeholder") {
  console.error(
    [
      "",
      "  !!  DO NOT UPLOAD THIS ZIP TO THE CHROME WEB STORE  !!",
      "",
      "  src/lib/licence.ts still carries the placeholder licence public key.",
      "  Every licence you later issue would be rejected by every copy",
      "  installed from this package, and fixing it costs a store review.",
      "",
      "  Fine for testing. Before uploading anywhere:",
      "      node scripts/licence/keygen.mjs --new-keypair",
      "",
    ].join("\n"),
  );
}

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

/** An extension's ID from its public key (DER): the first 128 bits of the
    key's SHA-256, each hex digit written as a letter a–p. */
function extensionId(der) {
  return createHash("sha256")
    .update(der)
    .digest("hex")
    .slice(0, 32)
    .replace(/[0-9a-f]/g, (c) => "abcdefghijklmnop"[parseInt(c, 16)]);
}
