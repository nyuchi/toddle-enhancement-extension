/**
 * Licences: who a key is for (bind), and the signed revocation list the
 * background worker fetches. Runs the real files in a vm.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash, generateKeyPairSync, sign, webcrypto } from "node:crypto";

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
  const ctx = {
    chrome,
    fetch,
    crypto: webcrypto,
    TextEncoder,
    TextDecoder,
    atob,
  };
  runInNewContext(src, ctx);
  const ask = () =>
    listeners.message({ type: "TEE_LICENCE_CHECK" }, { id: "ourid" });
  const settle = () => new Promise((r) => setTimeout(r, 200));
  const send = (m, sender) => listeners.message(m, sender);
  return {
    ctx,
    store,
    calls,
    ask,
    send,
    startup: () => listeners.startup(),
    settle,
  };
}

const now = () => Math.floor(Date.now() / 1000);
const KEY = "TEE1.x.y";
const HASH = createHash("sha256").update(KEY).digest("hex");
const licensed = { licence: { key: KEY } };
const plain = (x) => JSON.parse(JSON.stringify(x));
const HOUR = 60 * 60 * 1000;

test("a genuine list: only the result is kept, for the stored key; the request carries nothing", async () => {
  const iat = now() - 60;
  const b = background({
    stored: licensed,
    answer: signedList({
      typ: "tee-revocations",
      iat,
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
  const r = plain(b.store.licenceCheck);
  assert.deepEqual(Object.keys(r).sort(), ["checkedAt", "iat", "revoked"]);
  assert.equal(r.revoked, true);
  assert.equal(r.iat, iat);
  /* the list itself is never stored */
  assert.deepEqual(Object.keys(b.store).sort(), ["licence", "licenceCheck"]);
  /* a list without this key's hash: not revoked */
  const ok = background({
    stored: licensed,
    answer: signedList({
      typ: "tee-revocations",
      iat: now(),
      revoked: ["cd".repeat(32)],
    }),
  });
  ok.ask();
  await ok.settle();
  assert.equal(ok.store.licenceCheck.revoked, false);
});

test("no licence stored: no request; at most once a day; a key just entered within 5 minutes", async () => {
  const none = background({ stored: {}, answer: signedList({}) });
  none.ask();
  none.startup();
  await none.settle();
  assert.equal(none.calls.length, 0);
  const list = signedList({ typ: "tee-revocations", iat: now(), revoked: [] });
  const day = background({
    stored: {
      ...licensed,
      licenceCheck: {
        revoked: false,
        iat: now() - 99,
        checkedAt: Date.now() - HOUR,
      },
    },
    answer: list,
  });
  day.ask();
  await day.settle();
  assert.equal(day.calls.length, 0, "checked an hour ago");
  /* a new key: its result cleared (iat 0); checked once 5 minutes have passed */
  const fresh = background({
    stored: {
      ...licensed,
      licenceCheck: {
        revoked: false,
        iat: 0,
        checkedAt: Date.now() - 6 * 60 * 1000,
      },
    },
    answer: list,
  });
  fresh.ask();
  await fresh.settle();
  assert.equal(fresh.calls.length, 1);
  const soon = background({
    stored: {
      ...licensed,
      licenceCheck: {
        revoked: false,
        iat: 0,
        checkedAt: Date.now() - 2 * 60 * 1000,
      },
    },
    answer: list,
  });
  soon.ask();
  await soon.settle();
  assert.equal(soon.calls.length, 0, "not more than once every 5 minutes");
});

test("a bad signature, the wrong type, a stale, future or older list: the last result stands", async () => {
  const kept = {
    revoked: true,
    iat: now() - 3600,
    checkedAt: Date.now() - 2 * 24 * HOUR,
  };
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
      stored: { ...licensed, licenceCheck: { ...kept } },
      answer,
    });
    b.ask();
    await b.settle();
    const r = b.store.licenceCheck;
    assert.equal(r.revoked, true, JSON.stringify(answer));
    assert.equal(r.iat, kept.iat, JSON.stringify(answer));
  }
});

test("a list within the clock skew is taken; a newer one replaces the result", async () => {
  const ahead = now() + 120;
  const b = background({
    stored: {
      ...licensed,
      licenceCheck: { revoked: true, iat: now() - 3600, checkedAt: 0 },
    },
    answer: signedList({
      typ: "tee-revocations",
      iat: ahead,
      revoked: [],
    }),
  });
  b.ask();
  await b.settle();
  assert.equal(b.store.licenceCheck.revoked, false);
  assert.equal(b.store.licenceCheck.iat, ahead);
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

/* ---------- with the licence server's own keys and list ---------- */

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

function backgroundWith(publicKey) {
  const src = read("background.js").replace(
    /var LICENCE_PUBLIC_KEY = "[^"]+";/,
    `var LICENCE_PUBLIC_KEY = "${publicKey}";`,
  );
  const listener = { addListener() {} };
  const ctx = {
    chrome: {
      runtime: {
        onInstalled: listener,
        onMessage: listener,
        onStartup: listener,
      },
    },
    fetch() {},
    crypto: webcrypto,
    TextEncoder,
    TextDecoder,
    atob,
  };
  runInNewContext(src, ctx);
  return ctx;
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

test("the server's revocation list verifies in the extension, and its hash is the extension's", async () => {
  const bg = backgroundWith(SERVER.publicKey);
  const list = await bg.checkList(SERVER.list, SERVER.listIat * 1000 + 1000, 0);
  assert.ok(list, "the server's list is accepted");
  assert.equal(list.iat, SERVER.listIat);
  /* the server hashes the key as issued; the extension the stored, trimmed key */
  const extHash = await bg.sha256Hex(("  " + SERVER.orgKey + "\n").trim());
  assert.equal(extHash, SERVER.revokedHash);
  assert.ok(list.revoked.includes(extHash));
  assert.ok(!list.revoked.includes(await bg.sha256Hex(SERVER.individualKey)));
  /* signed by another key: rejected */
  const otherBg = backgroundWith(PUBLIC);
  assert.equal(
    await otherBg.checkList(SERVER.list, SERVER.listIat * 1000, 0),
    null,
  );
});
