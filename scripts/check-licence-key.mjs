#!/usr/bin/env node
/**
 * Is the shipped licence public key a real one, or still the placeholder?
 *
 * src/lib/licence.ts is committed with the public half of a throwaway keypair so
 * that the module, its tests and the build all work before anyone has decided
 * to sell anything. That placeholder is harmless in a checkout and dangerous in
 * a release: a package carrying it verifies keys minted by a private half that
 * was generated once and thrown away, so every key issued from the real one
 * would be rejected on every machine that installed it.
 *
 * Catching that after the fact means a Web Store review cycle to undo. So the
 * release gate asks this question first and declines to cut a version until the
 * answer changes.
 *
 *   node scripts/check-licence-key.mjs        # exit 0 real, 1 placeholder
 *   node scripts/check-licence-key.mjs --quiet
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/* The exact key committed alongside the licence module as a stand-in. Pinned
   here rather than sniffed for, because "looks like a placeholder" is a guess
   and this is a fact: any other value is somebody's real key. */
const PLACEHOLDER = "LEfmGbVFzrdEHmK_zz2HGpPxP7CrW0Uv0OuOeAlqjus";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "src", "lib", "licence.ts"), "utf8");
const quiet = process.argv.includes("--quiet");

const match = source.match(/LICENCE_PUBLIC_KEY\s*=\s*["']([A-Za-z0-9_-]+)["']/);
if (!match) {
  console.error("src/lib/licence.ts declares no LICENCE_PUBLIC_KEY");
  process.exit(1);
}

const key = match[1];

if (key === PLACEHOLDER) {
  if (!quiet) {
    console.error(
      [
        "src/lib/licence.ts still carries the placeholder licence public key.",
        "",
        "Keys minted against it are not keys you control, so this version",
        "cannot be released. To fix it, once:",
        "",
        "  node scripts/licence/keygen.mjs --new-keypair",
        "",
        "Store the private half as the LICENCE_PRIVATE_KEY secret — it is the",
        "only thing that can mint a key, and it is not recoverable. Paste the",
        "public half into src/lib/licence.ts, commit, and the merge releases.",
      ].join("\n"),
    );
  }
  process.exit(1);
}

/* Raw Ed25519 public keys are 32 bytes, which is 43 base64url characters. A
   value of any other length is a paste that went wrong, and it would fail at
   importKey in the browser rather than here. */
if (Buffer.from(key, "base64url").length !== 32) {
  console.error(
    `LICENCE_PUBLIC_KEY is ${Buffer.from(key, "base64url").length} bytes, not 32 — an Ed25519 public key is 32. Check the paste.`,
  );
  process.exit(1);
}

if (!quiet)
  console.log("licence public key looks real (32 bytes, not the placeholder)");
