/**
 * The background worker (src/background/worker.ts), as it ships: the built,
 * unminified build/background.js (`npm test` builds first), run in a vm
 * with a test key pair. The signed revocation list: only the result kept,
 * the request carrying nothing, the age and signature rules, and the
 * licence server's own list.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash, generateKeyPairSync, sign, webcrypto } from "node:crypto";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const WORKER = read("build/background.js");
const withKey = (key) => {
  const src = WORKER.replace(
    /var LICENCE_PUBLIC_KEY = "[^"]+";/,
    `var LICENCE_PUBLIC_KEY = "${key}";`,
  );
  assert.notEqual(src, WORKER, "the worker's public key was found");
  return src;
};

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

function background({ stored, answer, managed }) {
  const src = withKey(PUBLIC);
  const store = { ...stored };
  const calls = [];
  const listeners = {};
  const chrome = {
    runtime: {
      id: "ourid",
      onInstalled: { addListener: () => {} },
      onMessage: { addListener: (fn) => (listeners.message = fn) },
      onStartup: { addListener: (fn) => (listeners.startup = fn) },
      onMessageExternal: { addListener: (fn) => (listeners.external = fn) },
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
      /* the switches and the school's modules (src/lib/school-modules.ts) */
      onChanged: { addListener: (fn) => (listeners.storage = fn) },
      /* chrome.storage.managed: what a school's policy sets, if anything */
      ...(managed === undefined
        ? {}
        : {
            managed: {
              get: () =>
                managed instanceof Error
                  ? Promise.reject(managed)
                  : Promise.resolve({ ...managed }),
            },
          }),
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
    btoa,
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
/* Keys in the shape the worker hashes (the fixture's, made by the licence
   server): the worker checks the key's spelling, not its signature. */
const FIXTURE = JSON.parse(read("test/fixtures/licence-server.json"));
const KEY = FIXTURE.individualKey;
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
  assert.equal(b.calls[0].url, "https://licenses.nyuchi.com/v1/revocations");
  assert.equal(b.calls[0].opts.method, "GET");
  assert.equal(b.calls[0].opts.credentials, "omit");
  assert.equal(b.calls[0].opts.body, undefined);
  assert.equal(b.calls[0].opts.headers, undefined);
  const r = plain(b.store.licenceCheck);
  assert.deepEqual(Object.keys(r).sort(), [
    "checkedAt",
    "iat",
    "revoked",
    "sha",
  ]);
  assert.equal(r.revoked, true);
  /* which key the result is about: its hash, as the list holds it */
  assert.equal(r.sha, HASH);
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

/* ---------- with the licence server's own list ---------- */

const SERVER = JSON.parse(read("test/fixtures/licence-server.json"));

function backgroundWith(publicKey) {
  const src = withKey(publicKey);
  const listener = { addListener() {} };
  const ctx = {
    chrome: {
      runtime: {
        onInstalled: listener,
        onMessage: listener,
        onStartup: listener,
        onMessageExternal: listener,
      },
      storage: { onChanged: listener },
    },
    fetch() {},
    crypto: webcrypto,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
  };
  runInNewContext(src, ctx);
  return ctx;
}

test("the server's revocation list verifies in the extension, and its hash is the extension's", async () => {
  const bg = backgroundWith(SERVER.publicKey);
  const list = await bg.checkList(
    SERVER.list,
    SERVER.listIat * 1000 + 1000,
    0,
    SERVER.publicKey,
  );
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
    await otherBg.checkList(SERVER.list, SERVER.listIat * 1000, 0, PUBLIC),
    null,
  );
});

/* ---------- the school's key (chrome.storage.managed) ---------- */

const SCHOOL = FIXTURE.orgKey;
const SCHOOL_HASH = createHash("sha256").update(SCHOOL).digest("hex");

test("the school's key (policy) is the one checked, over a key typed here", async () => {
  const b = background({
    stored: licensed,
    managed: { licenceKey: ` ${SCHOOL} ` },
    answer: signedList({
      typ: "tee-revocations",
      iat: now() - 60,
      revoked: [SCHOOL_HASH],
    }),
  });
  b.ask();
  await b.settle();
  assert.equal(b.calls.length, 1);
  assert.equal(b.store.licenceCheck.revoked, true);
  assert.equal(b.store.licenceCheck.sha, SCHOOL_HASH);
});

test("the school's key alone, with nothing typed, is checked", async () => {
  const b = background({
    stored: {},
    managed: { licenceKey: SCHOOL },
    answer: signedList({
      typ: "tee-revocations",
      iat: now() - 60,
      revoked: [],
    }),
  });
  b.ask();
  await b.settle();
  assert.equal(b.calls.length, 1);
  assert.equal(b.store.licenceCheck.revoked, false);
  assert.equal(b.store.licenceCheck.sha, SCHOOL_HASH);
});

test("a result about another key is not this key's: checked as a new key, within minutes", async () => {
  const iat = now() - 3600;
  /* the typed key was found revoked an hour ago; the school's key is new */
  const b = background({
    stored: {
      ...licensed,
      licenceCheck: {
        revoked: true,
        iat,
        checkedAt: Date.now() - 10 * 60 * 1000,
        sha: HASH,
      },
    },
    managed: { licenceKey: SCHOOL },
    /* the same list as before: taken again, because it is about a new key */
    answer: signedList({ typ: "tee-revocations", iat, revoked: [HASH] }),
  });
  b.ask();
  await b.settle();
  assert.equal(b.calls.length, 1, "not held back by the once-a-day limit");
  assert.equal(b.store.licenceCheck.revoked, false);
  assert.equal(b.store.licenceCheck.sha, SCHOOL_HASH);
});

test("managed storage missing, empty, not a string, or failing: the key typed here, as before", async () => {
  for (const managed of [
    undefined,
    {},
    { licenceKey: "" },
    { licenceKey: 7 },
    new Error("no policy"),
  ]) {
    const b = background({
      stored: licensed,
      managed,
      answer: signedList({
        typ: "tee-revocations",
        iat: now() - 60,
        revoked: [HASH],
      }),
    });
    b.ask();
    await b.settle();
    assert.equal(b.calls.length, 1, JSON.stringify(managed ?? null));
    assert.equal(b.store.licenceCheck.sha, HASH);
    assert.equal(b.store.licenceCheck.revoked, true);
  }
});

/* ---------- one key, one spelling ---------- */

test("a key in a tampered spelling is not a key: nothing is fetched, and its hash is never the one recorded", async () => {
  const B64URL =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const last = KEY.charAt(KEY.length - 1);
  const flipped = KEY.slice(0, -1) + B64URL.charAt(B64URL.indexOf(last) | 3);
  const [, body, sig] = KEY.split(".");
  for (const bad of [
    KEY + "==",
    flipped,
    `TEE1.${body}. ${sig}`,
    `TEE1.${body}==.${sig}`,
    `TEE1.${body}.${sig.slice(0, 85)}`,
  ]) {
    for (const where of ["typed", "school"]) {
      const b = background({
        stored: where === "typed" ? { licence: { key: bad } } : {},
        managed: where === "school" ? { licenceKey: bad } : undefined,
        answer: signedList({
          typ: "tee-revocations",
          iat: now() - 60,
          revoked: [HASH],
        }),
      });
      b.ask();
      await b.settle();
      assert.equal(b.calls.length, 0, `${where}: ${bad}`);
      assert.equal(b.store.licenceCheck, undefined);
    }
  }
});

test("the key as issued, trimmed, is what is hashed: the same hash the server lists", async () => {
  const b = background({
    stored: { licence: { key: `\n ${SCHOOL} \t` } },
    answer: signedList({
      typ: "tee-revocations",
      iat: now() - 60,
      revoked: [FIXTURE.revokedHash],
    }),
  });
  b.ask();
  await b.settle();
  assert.equal(b.calls.length, 1);
  assert.equal(SCHOOL_HASH, FIXTURE.revokedHash);
  assert.equal(b.store.licenceCheck.sha, FIXTURE.revokedHash);
  assert.equal(b.store.licenceCheck.revoked, true);
});
