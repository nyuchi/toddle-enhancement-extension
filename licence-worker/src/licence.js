/**
 * Mint a licence key, in exactly the format scripts/licence/keygen.mjs issues
 * and src/licence.js verifies:
 *
 *   TEE1.<base64url(JSON payload)>.<base64url(Ed25519 signature over that body)>
 *
 * The signature covers the ASCII of the base64url body, not the decoded JSON,
 * so the payload's key order does not matter to verification — but it is kept
 * the same as keygen's anyway, so a key from either source reads identically.
 *
 * WebCrypto only, so the same code runs on Workers and in Node's test runner.
 */

const PREFIX = "TEE1";

/** Plan → licence length. Mirrors PLANS in scripts/licence/keygen.mjs. */
export const PLANS = {
  individual: { months: 12 },
  org: { months: 12 },
};

/* WebCrypto will not import a raw Ed25519 private key, so the 32-byte seed is
   wrapped in the fixed PKCS8 header — the same bytes keygen.mjs prepends. */
const PKCS8_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04,
  0x22, 0x04, 0x20,
]);

export function b64url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64url(s) {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function importPrivate(rawSeed) {
  const seed = unb64url(rawSeed);
  if (seed.length !== 32)
    throw new Error("LICENCE_PRIVATE_KEY is not a 32-byte Ed25519 seed");
  const pkcs8 = new Uint8Array(PKCS8_PREFIX.length + 32);
  pkcs8.set(PKCS8_PREFIX);
  pkcs8.set(seed, PKCS8_PREFIX.length);
  return crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, [
    "sign",
  ]);
}

async function importPublic(rawPublic) {
  return crypto.subtle.importKey(
    "raw",
    unb64url(rawPublic),
    { name: "Ed25519" },
    false,
    ["verify"],
  );
}

/**
 * @param {{email: string, plan: "individual"|"org", seats?: number, now?: Date}} order
 * @param {string} privateKeyRaw base64url 32-byte seed (LICENCE_PRIVATE_KEY)
 */
export async function mint(
  { email, plan, seats, now = new Date() },
  privateKeyRaw,
) {
  if (!PLANS[plan]) throw new Error(`unknown plan "${plan}"`);
  const sub = String(email).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(sub))
    throw new Error(`"${email}" is not an email address`);

  const issued = new Date(now);
  const expires = new Date(issued);
  expires.setMonth(expires.getMonth() + PLANS[plan].months);

  const payload = {
    v: 1,
    sub,
    plan,
    ...(plan === "org" ? { seats: Number(seats) || 1 } : {}),
    iat: Math.floor(issued.getTime() / 1000),
    exp: Math.floor(expires.getTime() / 1000),
  };

  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importPrivate(privateKeyRaw);
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      { name: "Ed25519" },
      key,
      new TextEncoder().encode(body),
    ),
  );
  return { key: `${PREFIX}.${body}.${b64url(sig)}`, payload, expires };
}

/**
 * Verify a key against a public key, the way the extension does. The Worker
 * checks every key it mints before sending it, so a misconfigured secret — a
 * private key that does not match the public key shipped in the extension —
 * fails loudly here instead of mailing a customer a key that will never work.
 */
export async function verify(key, publicKeyRaw) {
  const parts = String(key).trim().split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX)
    return { ok: false, reason: "malformed" };
  const ok = await crypto.subtle.verify(
    { name: "Ed25519" },
    await importPublic(publicKeyRaw),
    unb64url(parts[2]),
    new TextEncoder().encode(parts[1]),
  );
  if (!ok) return { ok: false, reason: "bad signature" };
  return {
    ok: true,
    payload: JSON.parse(new TextDecoder().decode(unb64url(parts[1]))),
  };
}
