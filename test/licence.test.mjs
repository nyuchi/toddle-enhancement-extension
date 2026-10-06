/**
 * Licences: who a key is for (bind), and the server's keys. Runs the real
 * file in a vm. The revocation list the background worker fetches:
 * test/background.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { generateKeyPairSync, webcrypto } from "node:crypto";

const read = (f) =>
  readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
let L;
runInNewContext(read("licence.js"), {
  window: { __TEE_TEST_HOOK__: (a) => (L = a) },
});

/* ---------- who a key is for ---------- */

test("an individual key: the signed-in Toddle account must be that email", () => {
  const bind = { email: "alex.moyo@school.org" };
  assert.equal(L.bindStatus(bind, "alex.moyo@school.org"), "ok");
  assert.equal(L.bindStatus(bind, " Alex.Moyo@SCHOOL.org "), "ok");
  assert.equal(L.bindStatus(bind, "sam.price@school.org"), "mismatch");
  assert.equal(
    L.bindStatus(bind, "alex.moyo@school.org.evil.example"),
    "mismatch",
  );
});

test("an organisation key: the email's domain, exactly, any case, no subdomains", () => {
  const bind = { domains: ["school.org", "Other-School.ac.uk"] };
  assert.equal(L.bindStatus(bind, "anyone@school.org"), "ok");
  assert.equal(L.bindStatus(bind, "head@OTHER-SCHOOL.AC.UK"), "ok");
  assert.equal(L.bindStatus(bind, "someone@staff.school.org"), "mismatch");
  assert.equal(L.bindStatus(bind, "someone@school.org.uk"), "mismatch");
  assert.equal(L.bindStatus(bind, "someone@notschool.org"), "mismatch");
});

test("look-alike letters from other scripts never match; compatibility forms do (NFKC)", () => {
  /* Cyrillic "а" in place of Latin "a" */
  assert.equal(
    L.bindStatus({ email: "alex@school.org" }, "аlex@school.org"),
    "mismatch",
  );
  assert.equal(
    L.bindStatus({ domains: ["school.org"] }, "a@schоol.org"),
    "mismatch",
  );
  assert.equal(L.normEmail("аlex@school.org"), "");
  /* full-width forms normalise to ASCII */
  assert.equal(L.normEmail("ａlex@school.org"), "alex@school.org");
  /* a key whose own email is not plain ASCII matches nothing */
  assert.equal(
    L.bindStatus({ email: "аlex@school.org" }, "alex@school.org"),
    "mismatch",
  );
});

test("a key without bind (issued before) keeps working; no Toddle account seen yet is unconfirmed", () => {
  assert.equal(L.bindStatus(undefined, "anyone@anywhere.org"), "legacy");
  assert.equal(L.bindStatus(null, ""), "legacy");
  assert.equal(L.bindStatus({ email: "alex@school.org" }, ""), "unconfirmed");
  assert.equal(
    L.bindStatus({ domains: ["school.org"] }, undefined),
    "unconfirmed",
  );
  /* something that is not an address is not a match */
  assert.equal(
    L.bindStatus({ email: "alex@school.org" }, "not an email"),
    "mismatch",
  );
});

test("the mismatch message names who the licence is for, masked", () => {
  assert.equal(L.maskEmail("alex.moyo@school.org"), "a…@school.org");
  assert.equal(
    L.mismatchMessage({ email: "alex.moyo@school.org" }),
    "This licence is for a…@school.org; you're signed in to Toddle as another account.",
  );
  assert.equal(
    L.mismatchMessage({ domains: ["school.org"] }),
    "This licence is for school.org; you're signed in to Toddle as another account.",
  );
  assert.equal(
    L.mismatchMessage({ domains: ["a.org", "b.org"] }),
    "This licence is for a.org or b.org; you're signed in to Toddle as another account.",
  );
});

const b64u = (b) => Buffer.from(b).toString("base64url");
const { publicKey } = generateKeyPairSync("ed25519");
const PUBLIC = b64u(
  publicKey.export({ type: "spki", format: "der" }).subarray(-32),
);
const plain = (x) => JSON.parse(JSON.stringify(x));

/* ---------- with the licence server's own keys ---------- */

/* test/fixtures/licence-server.json: two keys and a revocation list made by
   nyuchi-licence-server's own code (mint, signRevocations, sha256), with a
   throwaway key pair (test/fixtures/make-licence-server-fixture.mjs). */
const SERVER = JSON.parse(
  readFileSync(
    new URL("./fixtures/licence-server.json", import.meta.url),
    "utf8",
  ),
);

function extensionLicence(publicKey) {
  const src = read("licence.js").replace(
    /var LICENCE_PUBLIC_KEY = "[^"]+";/,
    `var LICENCE_PUBLIC_KEY = "${publicKey}";`,
  );
  const window = { crypto: webcrypto };
  runInNewContext(src, {
    window,
    chrome: {
      storage: {
        local: { get: (k, cb) => cb({}) },
        onChanged: { addListener() {} },
      },
    },
    TextEncoder,
    TextDecoder,
    atob,
  });
  return window.TEELicence;
}

test("the server's keys verify in the extension, with their bind", async () => {
  const T = extensionLicence(SERVER.publicKey);
  const ind = await T.verify(SERVER.individualKey);
  assert.equal(ind.ok, true);
  assert.deepEqual(plain(ind.payload.bind), {
    email: "tari.teacher@school.example",
  });
  assert.equal(
    L.bindStatus(ind.payload.bind, "tari.teacher@school.example"),
    "ok",
  );
  const org = await T.verify("  " + SERVER.orgKey + "\n");
  assert.equal(org.ok, true);
  assert.deepEqual(plain(org.payload.bind), { domains: ["school.example"] });
  assert.equal(L.bindStatus(org.payload.bind, "anyone@School.Example"), "ok");
  /* and not with another public key */
  assert.equal(
    (await extensionLicence(PUBLIC).verify(SERVER.orgKey)).ok,
    false,
  );
});
