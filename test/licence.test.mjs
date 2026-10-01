/**
 * Licences: who a key is for (bind), and the signed revocation list the
 * background worker fetches. Runs the real files in a vm.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { generateKeyPairSync, sign, webcrypto } from "node:crypto";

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

test("a revoked key: its hash on the stored list", () => {
  const list = { iat: 1, revoked: ["ab".repeat(32)] };
  assert.equal(L.isRevoked("ab".repeat(32), list), true);
  assert.equal(L.isRevoked("cd".repeat(32), list), false);
  assert.equal(L.isRevoked("ab".repeat(32), null), false);
  assert.equal(L.isRevoked("", list), false);
});

/* ---------- the revocation list (background.js) ---------- */

const b64u = (b) => Buffer.from(b).toString("base64url");
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const PUBLIC = b64u(
  publicKey.export({ type: "spki", format: "der" }).subarray(-32),
);
const other = generateKeyPairSync("ed25519").privateKey;

function signedList(payload, key = privateKey) {
  const p = b64u(JSON.stringify(payload));
  return { payload: p, sig: b64u(sign(null, Buffer.from(p), key)) };
}

function background({ stored, answer }) {
  const src = read("background.js").replace(
    /var LICENCE_PUBLIC_KEY = "[^"]+";/,
    `var LICENCE_PUBLIC_KEY = "${PUBLIC}";`,
  );
  const store = { ...stored };
  const calls = [];
  const listeners = {};
  const chrome = {
    runtime: {
      id: "ourid",
      onInstalled: { addListener: () => {} },
      onMessage: { addListener: (fn) => (listeners.message = fn) },
      onStartup: { addListener: (fn) => (listeners.startup = fn) },
      getURL: (p) => p,
      openOptionsPage: () => {},
    },
    tabs: { create: () => {} },
    storage: {
      local: {
        get: (keys, cb) =>
          cb(Object.fromEntries(keys.map((k) => [k, store[k]]))),
        set: (o) => Object.assign(store, o),
      },
    },
  };
  const fetch = (url, opts) => {
    calls.push({ url, opts });
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve({ ok: true, json: () => Promise.resolve(answer) });
  };
  runInNewContext(src, {
    chrome,
    fetch,
    crypto: webcrypto,
    TextEncoder,
    TextDecoder,
    atob,
  });
  const ask = () =>
    listeners.message({ type: "TEE_LICENCE_CHECK" }, { id: "ourid" });
  const settle = () => new Promise((r) => setTimeout(r, 50));
  const send = (m, sender) => listeners.message(m, sender);
  return {
    store,
    calls,
    ask,
    send,
    startup: () => listeners.startup(),
    settle,
  };
}

const now = () => Math.floor(Date.now() / 1000);
const HASH = "ab".repeat(32);
const licensed = { licence: { key: "TEE1.x.y" } };

test("a genuine, recent list is kept; the request carries nothing", async () => {
  const b = background({
    stored: licensed,
    answer: signedList({
      typ: "tee-revocations",
      iat: now() - 60,
      revoked: [HASH],
    }),
  });
  b.ask();
  await b.settle();
  assert.equal(b.calls.length, 1);
  assert.equal(b.calls[0].url, "https://licences.nyuchi.dev/v1/revocations");
  assert.equal(b.calls[0].opts.method, "GET");
  assert.equal(b.calls[0].opts.credentials, "omit");
  assert.equal(b.calls[0].opts.body, undefined);
  assert.equal(b.calls[0].opts.headers, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(b.store.revocations.revoked)), [
    HASH,
  ]);
});

test("no licence stored: no request at all; and at most once a day", async () => {
  const none = background({ stored: {}, answer: signedList({}) });
  none.ask();
  none.startup();
  await none.settle();
  assert.equal(none.calls.length, 0);
  const b = background({
    stored: { ...licensed, revocationsCheckedAt: Date.now() - 60 * 60 * 1000 },
    answer: signedList({ typ: "tee-revocations", iat: now(), revoked: [] }),
  });
  b.ask();
  await b.settle();
  assert.equal(b.calls.length, 0, "checked an hour ago");
});

test("a bad signature, the wrong type, a stale or future list: the last good list stands", async () => {
  const kept = { iat: now() - 3600, revoked: [HASH] };
  for (const answer of [
    signedList({ typ: "tee-revocations", iat: now(), revoked: [] }, other),
    signedList({ typ: "something-else", iat: now(), revoked: [] }),
    signedList({
      typ: "tee-revocations",
      iat: now() - 31 * 86400,
      revoked: [],
    }),
    signedList({ typ: "tee-revocations", iat: now() + 3600, revoked: [] }),
    signedList({ typ: "tee-revocations", iat: now() - 7200, revoked: [] }), // older than kept
    signedList({ typ: "tee-revocations", iat: now(), revoked: ["not-a-hash"] }),
    { payload: 1, sig: 2 },
    null,
    new Error("offline"),
  ]) {
    const b = background({
      stored: { ...licensed, revocations: kept },
      answer,
    });
    b.ask();
    await b.settle();
    assert.equal(b.store.revocations, kept, JSON.stringify(answer));
  }
});

test("a list within the clock skew is taken; a newer one replaces the kept one", async () => {
  const b = background({
    stored: {
      ...licensed,
      revocations: { iat: now() - 3600, revoked: [HASH] },
    },
    answer: signedList({
      typ: "tee-revocations",
      iat: now() + 120,
      revoked: [],
    }),
  });
  b.ask();
  await b.settle();
  assert.deepEqual(JSON.parse(JSON.stringify(b.store.revocations.revoked)), []);
});

test("only this extension can ask for a check", async () => {
  const b = background({
    stored: licensed,
    answer: signedList({ typ: "tee-revocations", iat: now(), revoked: [] }),
  });
  b.send({ type: "TEE_LICENCE_CHECK" }, { id: "another-extension" });
  b.send({ type: "TEE_LICENCE_CHECK" }, undefined);
  await b.settle();
  assert.equal(b.calls.length, 0);
  b.startup();
  await b.settle();
  assert.equal(b.calls.length, 1, "at browser start, with a licence stored");
});
