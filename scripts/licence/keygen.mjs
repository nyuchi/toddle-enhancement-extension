#!/usr/bin/env node
/**
 * Issue and verify licence keys.
 *
 * A key is a signed statement, not a database lookup. It carries who it is
 * for, what it entitles them to and when it expires, signed with an Ed25519
 * key we hold. The extension verifies it with the matching public key, which
 * is embedded in the package.
 *
 * That choice is the reason the extension can still say it sends nothing
 * anywhere on its own (feedback a teacher chooses to send is the one
 * exception). A licence server would mean every teacher's browser calling us on
 * a schedule, which is a privacy claim thrown away for very little: what a
 * server buys is revocation, and an annual key already expires.
 *
 * It also means the extension works with no connectivity beyond Toddle itself,
 * which matters for the schools this is built for.
 *
 *   node scripts/licence/keygen.mjs --new-keypair
 *   node scripts/licence/keygen.mjs --issue --email a@school.org --plan individual
 *   node scripts/licence/keygen.mjs --issue --email it@school.org --plan org --seats 60
 *   node scripts/licence/keygen.mjs --verify <key>
 */
import {
  generateKeyPairSync,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
} from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const PLANS = {
  individual: { label: "Individual", months: 12 },
  org: { label: "Organisation", months: 12 },
};

const b64url = (buf) => Buffer.from(buf).toString("base64url");
const unb64url = (str) => Buffer.from(str, "base64url");

function arg(flag, fallback = null) {
  const i = process.argv.indexOf(flag);
  return i !== -1 &&
    process.argv[i + 1] &&
    !process.argv[i + 1].startsWith("--")
    ? process.argv[i + 1]
    : fallback;
}
const has = (flag) => process.argv.includes(flag);

/** Raw 32-byte Ed25519 keys, base64url — the shape the browser's WebCrypto wants. */
function newKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ type: "spki", format: "der" });
  const pkcs8 = privateKey.export({ type: "pkcs8", format: "der" });
  return {
    // The last 32 bytes of an Ed25519 SPKI/PKCS8 DER are the raw key.
    publicKey: b64url(spki.subarray(spki.length - 32)),
    privateKey: b64url(pkcs8.subarray(pkcs8.length - 32)),
    publicKeySpki: b64url(spki),
    privateKeyPkcs8: b64url(pkcs8),
  };
}

function privateKeyFrom(raw) {
  // Wrap the raw 32 bytes back into the PKCS8 the Node API expects.
  const prefix = Buffer.from("302e020100300506032b657004220420", "hex");
  return createPrivateKey({
    key: Buffer.concat([prefix, unb64url(raw)]),
    format: "der",
    type: "pkcs8",
  });
}

function publicKeyFrom(raw) {
  const prefix = Buffer.from("302a300506032b6570032100", "hex");
  return createPublicKey({
    key: Buffer.concat([prefix, unb64url(raw)]),
    format: "der",
    type: "spki",
  });
}

function issue({ email, plan, seats, months, privateKeyRaw }) {
  if (!PLANS[plan])
    throw new Error(
      `unknown plan "${plan}" — one of ${Object.keys(PLANS).join(", ")}`,
    );
  const normalised = String(email).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalised)) {
    throw new Error(`"${email}" is not an email address`);
  }
  const issued = new Date();
  const expires = new Date(issued);
  expires.setMonth(expires.getMonth() + (months ?? PLANS[plan].months));

  const payload = {
    v: 1,
    sub: normalised,
    plan,
    ...(plan === "org" ? { seats: Number(seats) || 1 } : {}),
    iat: Math.floor(issued.getTime() / 1000),
    exp: Math.floor(expires.getTime() / 1000),
  };

  const body = b64url(JSON.stringify(payload));
  const signature = b64url(
    sign(null, Buffer.from(body), privateKeyFrom(privateKeyRaw)),
  );
  return { key: `TEE1.${body}.${signature}`, payload, expires };
}

function verifyKey(key, publicKeyRaw) {
  const parts = String(key).trim().split(".");
  if (parts.length !== 3 || parts[0] !== "TEE1")
    return { ok: false, reason: "malformed" };
  const [, body, signature] = parts;
  if (
    !verify(
      null,
      Buffer.from(body),
      publicKeyFrom(publicKeyRaw),
      unb64url(signature),
    )
  ) {
    return { ok: false, reason: "bad signature" };
  }
  const payload = JSON.parse(unb64url(body).toString("utf8"));
  if (payload.exp * 1000 < Date.now())
    return { ok: false, reason: "expired", payload };
  return { ok: true, payload };
}

/* Only act as a CLI when run directly. browser-test.mjs imports issue() and
   newKeypair() from here, and an import that prints usage and exits is a
   module that cannot be reused. */
const isCli =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (!isCli) {
  // imported — export only
} else if (has("--new-keypair")) {
  const pair = newKeypair();
  console.log(
    [
      "Generated an Ed25519 licence keypair.",
      "",
      "PRIVATE — store as the LICENCE_PRIVATE_KEY secret. Losing it means",
      "every key you have issued stays valid but you can issue no more;",
      "leaking it means anyone can mint keys.",
      `  ${pair.privateKey}`,
      "",
      "PUBLIC — paste into src/lib/licence.ts as LICENCE_PUBLIC_KEY. Safe to ship.",
      `  ${pair.publicKey}`,
    ].join("\n"),
  );
} else if (has("--issue")) {
  const privateKeyRaw = process.env.LICENCE_PRIVATE_KEY || arg("--private-key");
  if (!privateKeyRaw)
    throw new Error("set LICENCE_PRIVATE_KEY or pass --private-key");
  const result = issue({
    email: arg("--email"),
    plan: arg("--plan", "individual"),
    seats: arg("--seats"),
    months: arg("--months") ? Number(arg("--months")) : undefined,
    privateKeyRaw,
  });
  console.log(
    JSON.stringify(
      { ...result, expires: result.expires.toISOString() },
      null,
      2,
    ),
  );
} else if (has("--verify")) {
  const publicKeyRaw = process.env.LICENCE_PUBLIC_KEY || arg("--public-key");
  if (!publicKeyRaw)
    throw new Error("set LICENCE_PUBLIC_KEY or pass --public-key");
  console.log(
    JSON.stringify(verifyKey(arg("--verify"), publicKeyRaw), null, 2),
  );
} else {
  console.log(readmeUsage());
}

function readmeUsage() {
  return [
    "usage:",
    "  node scripts/licence/keygen.mjs --new-keypair",
    "  LICENCE_PRIVATE_KEY=… node scripts/licence/keygen.mjs --issue --email a@b.org --plan individual",
    "  LICENCE_PUBLIC_KEY=…  node scripts/licence/keygen.mjs --verify TEE1.…",
  ].join("\n");
}

export { issue, verifyKey, newKeypair };
