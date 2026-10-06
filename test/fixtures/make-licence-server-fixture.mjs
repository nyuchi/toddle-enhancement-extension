/* Generate test/fixtures/licence-server.json with nyuchi-licence-server's own
   code (app/lib/licence.ts mint, src/revocations.js signRevocations, src/http.js
   sha256), using a throwaway key pair. */
/* usage: NYUCHI_LICENCE_SERVER=<checkout>/src/ node test/fixtures/make-licence-server-fixture.mjs test/fixtures/licence-server.json */
const SERVER = process.env.NYUCHI_LICENCE_SERVER;
if (!SERVER)
  throw new Error(
    "set NYUCHI_LICENCE_SERVER to the server checkout's src/ folder",
  );
const OUT = process.argv[2];
const L = await import(SERVER + "app/lib/licence.ts");
const R = await import(SERVER + "revocations.js");
const H = await import(SERVER + "http.js");
const { webcrypto } = await import("node:crypto");
const { writeFileSync } = await import("node:fs");
const kp = await webcrypto.subtle.generateKey({ name: "Ed25519" }, true, [
  "sign",
  "verify",
]);
const pkcs8 = new Uint8Array(
  await webcrypto.subtle.exportKey("pkcs8", kp.privateKey),
);
const seed = L.b64url(pkcs8.slice(16));
const publicKey = L.b64url(
  new Uint8Array(await webcrypto.subtle.exportKey("raw", kp.publicKey)),
);
const exp = Math.floor(Date.UTC(2099, 0, 1) / 1000);
const iat = Math.floor(Date.UTC(2026, 9, 1) / 1000);
const individual = await L.mint(
  { email: "tari.teacher@school.example", plan: "individual", iat, exp },
  seed,
);
const org = await L.mint(
  {
    email: "office@school.example",
    plan: "org",
    seats: 30,
    domains: ["school.example"],
    iat,
    exp,
  },
  seed,
);
const revokedHash = await H.sha256(org.key);
const list = await R.signRevocations([revokedHash], seed, iat);
writeFileSync(
  OUT,
  JSON.stringify(
    {
      note: "Made by nyuchi-licence-server's own mint, signRevocations and sha256, with a throwaway key pair (test/fixtures/make-licence-server-fixture.mjs).",
      publicKey,
      individualKey: individual.key,
      orgKey: org.key,
      revokedHash,
      listIat: iat,
      list,
    },
    null,
    2,
  ) + "\n",
);
console.log("ok", revokedHash);
