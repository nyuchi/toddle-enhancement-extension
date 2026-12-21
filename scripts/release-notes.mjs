#!/usr/bin/env node
/**
 * Print the release notes for a version, taken from CHANGELOG.md.
 *
 * The changelog is the human record, so the release body is read out of it
 * rather than generated from commit subjects — which on this repo are mostly
 * "fix the header selector again" and tell a teacher nothing.
 *
 * The install section describes only what this release actually offers. It used
 * to promise a `.crx` and an `update.xml` unconditionally, and v0.7.0 shipped
 * saying so with neither attached: the build only signs a CRX when
 * CRX_PRIVATE_KEY is set, so a school IT admin following those notes went
 * looking for files that were never there. What to say is therefore derived
 * from the artefacts, not assumed.
 *
 *   node scripts/release-notes.mjs 0.5.0
 *   node scripts/release-notes.mjs 0.5.0 dist/x.zip dist/x.crx dist/update.xml
 *
 * Given asset paths, it describes exactly those — the release workflow passes
 * the same list it attaches, so the notes cannot drift from the release. Given
 * none, it reads dist/ by the same rule, so running it by hand to preview the
 * notes shows what a release cut now would say.
 *
 * Environment:
 *   CWS_EXTENSION_ID  the Chrome Web Store listing exists, so installing is one
 *                     click and that becomes the path teachers are pointed at
 *   PUBLISHABLE       "true" when this build is fit for the store
 *   MINOR             "false" when it is a patch: a test build, sent to neither
 *                     store (only minors are); anything else, or unset, means it is
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { escapeRegExp } from "./lib/changelog.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [version, ...given] = process.argv.slice(2);
if (!version) {
  console.error("usage: node scripts/release-notes.mjs <version> [asset...]");
  process.exit(1);
}

/* The artefacts this release carries. The workflow passes what it attaches;
   without that, read dist/ the same way it does. */
function assets() {
  if (given.length) return given;
  const dist = join(root, "dist");
  if (!existsSync(dist)) return [];
  return readdirSync(dist)
    .filter((name) => {
      const file = join(dist, name);
      if (!statSync(file).isFile()) return false;
      return [".zip", ".crx"].includes(extname(name)) || name === "update.xml";
    })
    .sort();
}

const names = assets().map((path) => path.split(/[\\/]+/).pop());
const hasCrx = names.some((name) => extname(name) === ".crx");
const hasZip = names.some((name) => extname(name) === ".zip");
const hasFirefox = names.some((name) => name.endsWith("-firefox.zip"));

let changelog = "";
try {
  changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
} catch {
  /* No changelog yet — fall through to the generic body. */
}

/** The section from this version's heading up to the next version heading.
    The version (from the command line) is matched literally and whole:
    0.9.1 is not the start of 0.9.10 or 0.9.1-beta. */
const heading = new RegExp(
  `^##\\s*\\[?v?${escapeRegExp(version)}(?![\\w.-])\\]?.*$`,
  "m",
);
const match = heading.exec(changelog);
let body = "";
if (match) {
  const rest = changelog.slice(match.index + match[0].length);
  const next = /^##\s/m.exec(rest);
  body = (next ? rest.slice(0, next.index) : rest).trim();
}

const storeId = (process.env.CWS_EXTENSION_ID || "").trim();
const storeUrl = storeId
  ? `https://chromewebstore.google.com/detail/${storeId}`
  : "";
/* Whether THIS build is the one going to the store. A prerelease is not, so it
   must not imply that the files below are what the store link installs. */
const publishable = (process.env.PUBLISHABLE || "").trim() === "true";
/* A patch is a test build on GitHub; only minors go to the stores. */
const patchOnly = (process.env.MINOR || "").trim() === "false";

/* The same instructions in the two places they are needed: on their own when
   there is no listing, and as the fallback under the store link when there is.
   Written out twice rather than assembled, so each wraps like prose instead of
   landing as one long line in whichever branch did not shape it. */
const unpackedOnly = [
  "**Teachers** — download the `-unpacked.zip`, unzip it, then in Chrome open",
  "`chrome://extensions`, turn on **Developer mode**, and click **Load unpacked** on",
  "the unzipped folder. It has the Chrome Web Store's extension ID, so a school's",
  "policy applies to it too. (The plain `.zip` is the store's upload.)",
];
const unpackedAlso = [
  "To load this exact build instead, remove the store's copy first, then download the",
  "`-unpacked.zip`, unzip it, open `chrome://extensions`, turn on **Developer mode**, and",
  "click **Load unpacked** on the unzipped folder. It has the store's extension ID, so",
  "a school's policy applies to it too. (The plain `.zip` is the store's upload.)",
];

const install = ["### Install", ""];

if (storeUrl) {
  install.push(
    `**Teachers** — [install from the Chrome Web Store](${storeUrl}). One click, and`,
    "Chrome keeps it up to date.",
  );
  if (!publishable) {
    install.push(
      "",
      "This build is a prerelease and is **not** the one on the store — the link above",
      "installs the current published version.",
    );
  } else if (patchOnly) {
    install.push(
      "",
      "This is a patch, a test build: patches are **not** sent to the stores, so the",
      "link above installs the latest minor. The stores get this fix with the next minor.",
    );
  }
  if (hasZip) {
    install.push("", ...unpackedAlso);
  }
} else if (hasZip) {
  install.push(...unpackedOnly);
}

if (hasFirefox) {
  install.push(
    "",
    "**Firefox** — [install from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/toddle-enhancement-extension/)",
    "(Firefox 140 or newer). To try this exact build, open",
    "`about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and",
    "choose the `-firefox.zip`; Firefox removes it on restart.",
  );
}

if (install.length > 2) {
  install.push(
    "",
    "To build it yourself instead, see the README's",
    "[Install](https://github.com/nyuchi/toddle-enhancement-extension#from-the-source)",
    "section.",
  );
}

if (hasCrx) {
  install.push(
    "",
    "**Schools** — the `.crx` and `update.xml` in this release are for a managed",
    "force-install via the Google Admin console. See `docs/enterprise-deploy.md`.",
  );
}

const head = body || `Toddle Enhancement Extension v${version}.`;
/* Only two lines means the heading and its blank line: nothing to install from,
   so print the body alone rather than an empty section. */
console.log(install.length > 2 ? `${head}\n\n${install.join("\n")}` : head);
