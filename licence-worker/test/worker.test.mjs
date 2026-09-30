/**
 * Tests for the licence Worker, run with Node's built-in runner:
 *   node --test licence-worker/test/
 *
 * Every test uses a throwaway keypair generated here. The production private
 * key never comes near a test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { mint, verify } from "../src/licence.js";
import { licenceOrders, sign } from "../src/bmc.js";
import { handleBmc } from "../src/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const keygen = resolve(repo, "scripts/licence/keygen.mjs");

function testKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ type: "spki", format: "der" });
  const pkcs8 = privateKey.export({ type: "pkcs8", format: "der" });
  const b64u = (b) => Buffer.from(b).toString("base64url");
  return { pub: b64u(spki.subarray(-32)), priv: b64u(pkcs8.subarray(-32)) };
}

const PAIR = testKeypair();
const SECRET = "whsec_test_only";
const PRODUCTS = { 581737: "individual", 581738: "org" };

/* ---------- the key format must match keygen.mjs in both directions ---------- */

test("a key the Worker mints verifies with keygen.mjs --verify", async () => {
  const { key } = await mint(
    { email: "Teacher@School.org", plan: "individual" },
    PAIR.priv,
  );
  const out = JSON.parse(
    execFileSync(process.execPath, [keygen, "--verify", key], {
      encoding: "utf8",
      env: { ...process.env, LICENCE_PUBLIC_KEY: PAIR.pub },
    }),
  );
  assert.equal(out.ok, true);
  assert.equal(out.payload.sub, "teacher@school.org");
  assert.equal(out.payload.plan, "individual");
});

test("a key keygen.mjs issues verifies in the Worker", async () => {
  const issued = JSON.parse(
    execFileSync(
      process.execPath,
      [
        keygen,
        "--issue",
        "--email",
        "it@school.org",
        "--plan",
        "org",
        "--seats",
        "40",
      ],
      /* Via the environment, not --private-key: keygen's argument parser takes
         any value starting "--" for a flag, and a random seed occasionally does. */
      {
        encoding: "utf8",
        env: { ...process.env, LICENCE_PRIVATE_KEY: PAIR.priv },
      },
    ),
  );
  const check = await verify(issued.key, PAIR.pub);
  assert.equal(check.ok, true);
  assert.equal(check.payload.seats, 40);
});

test("a key signed by a different private key is rejected", async () => {
  const other = testKeypair();
  const { key } = await mint(
    { email: "a@b.co", plan: "individual" },
    other.priv,
  );
  assert.equal((await verify(key, PAIR.pub)).ok, false);
});

test("an org key carries seats; an individual key does not", async () => {
  const org = await mint(
    { email: "it@s.org", plan: "org", seats: 60 },
    PAIR.priv,
  );
  const ind = await mint(
    { email: "t@s.org", plan: "individual", seats: 60 },
    PAIR.priv,
  );
  assert.equal(org.payload.seats, 60);
  assert.equal("seats" in ind.payload, false);
  const year = 365 * 24 * 3600;
  assert.ok(Math.abs(org.payload.exp - org.payload.iat - year) < 2 * 24 * 3600);
});

/* ------------------------------ order parsing ------------------------------ */

test("individual: a valid email answer overrides the purchase email", () => {
  const [o] = licenceOrders(
    {
      id: 9,
      supporter_email: "payer@home.com",
      extras: [{ id: 581737, question_answers: ["teacher@school.org"] }],
    },
    PRODUCTS,
  );
  assert.equal(o.email, "teacher@school.org");
  assert.equal(o.purchaseEmail, "payer@home.com");
});

test("individual: a blank or non-email answer falls back to the purchase email", () => {
  for (const answer of [undefined, "", "please use my school one"]) {
    const [o] = licenceOrders(
      {
        id: 9,
        supporter_email: "payer@home.com",
        extras: [
          {
            id: 581737,
            question_answers: answer === undefined ? [] : [answer],
          },
        ],
      },
      PRODUCTS,
    );
    assert.equal(o.email, "payer@home.com");
  }
});

test("org: the answer names the school and yields a seat count, never the address", () => {
  const [o] = licenceOrders(
    {
      id: 9,
      supporter_email: "bursar@school.org",
      extras: [
        { id: 581738, question_answers: ["Riverside High, about 60 teachers"] },
      ],
    },
    PRODUCTS,
  );
  assert.equal(o.email, "bursar@school.org");
  assert.equal(o.seats, 60);
  assert.equal(o.answer, "Riverside High, about 60 teachers");
});

test("items that are not licence products are ignored", () => {
  const orders = licenceOrders(
    { id: 9, supporter_email: "a@b.co", extras: [{ id: 1234 }] },
    PRODUCTS,
  );
  assert.deepEqual(orders, []);
});

/* ------------------------------ the handler ------------------------------ */

/** Just enough of D1 for the handler's four statements. */
function fakeD1() {
  const rows = new Map();
  const k = (p, e) => `${p}:${e}`;
  return {
    rows,
    prepare(sql) {
      return {
        bind(...a) {
          return {
            async first() {
              const r = rows.get(k(a[0], a[1]));
              return r ? { ...r } : null;
            },
            async run() {
              if (sql.includes("INSERT INTO licences")) {
                const key = k(a[0], a[1]);
                /* Behave like SQLite: a duplicate primary key is an error
                   unless the statement says ON CONFLICT DO NOTHING. A fake
                   that forgave duplicates would hide a missing guard. */
                if (
                  rows.has(key) &&
                  !/ON CONFLICT[\s\S]*DO NOTHING/.test(sql)
                ) {
                  throw new Error(
                    "UNIQUE constraint failed: licences.purchase_id, licences.extra_id",
                  );
                }
                if (!rows.has(key)) {
                  rows.set(key, {
                    purchase_id: a[0],
                    extra_id: a[1],
                    plan: a[2],
                    email: a[3],
                    purchase_email: a[4],
                    seats: a[5],
                    answer: a[6],
                    licence_key: a[7],
                    issued_at: a[8],
                    expires_at: a[9],
                    emailed_at: null,
                    status: "issued",
                  });
                }
                return { meta: { changes: 1 } };
              }
              if (sql.includes("SET emailed_at")) {
                rows.get(k(a[1], a[2])).emailed_at = a[0];
                return { meta: { changes: 1 } };
              }
              if (sql.includes("SET status = 'refunded'")) {
                let changes = 0;
                for (const r of rows.values())
                  if (r.purchase_id === a[1]) {
                    r.status = "refunded";
                    r.refunded_at = a[0];
                    changes++;
                  }
                return { meta: { changes } };
              }
              throw new Error("unexpected SQL: " + sql);
            },
          };
        },
      };
    },
  };
}

function env(db = fakeD1()) {
  return {
    DB: db,
    LICENCE_PRIVATE_KEY: PAIR.priv,
    LICENCE_PUBLIC_KEY: PAIR.pub,
    BMC_WEBHOOK_SECRET: SECRET,
    PRODUCTS: JSON.stringify(PRODUCTS),
    MAIL_FROM: "Nyuchi Learning <licences@notifications.nyuchi.com>",
    MAIL_REPLY_TO: "support@nyuchi.com",
  };
}

async function deliver(event, e, deps, { signature } = {}) {
  const raw = JSON.stringify(event);
  const req = new Request("https://licences.test/webhooks/bmc", {
    method: "POST",
    headers: { "x-signature-sha256": signature ?? (await sign(raw, SECRET)) },
    body: raw,
  });
  const res = await handleBmc(req, e, deps);
  return { status: res.status, body: await res.json() };
}

const purchase = (over = {}) => ({
  event_id: 1001,
  type: "extra_purchase.created",
  live_mode: true,
  created: 1790000000,
  attempt: 1,
  data: {
    id: 555,
    status: "succeeded",
    supporter_email: "teacher@school.org",
    extras: [{ id: 581737, question_answers: [""] }],
  },
  ...over,
});

function mailbox({ fail = 0 } = {}) {
  const sent = [];
  let failures = fail;
  return {
    sent,
    send: async (_env, mail) => {
      if (failures > 0) {
        failures--;
        return { ok: false, status: 503 };
      }
      sent.push(mail);
      return { ok: true, status: 200 };
    },
  };
}

test("rejects a request whose signature does not match", async () => {
  const box = mailbox();
  const r = await deliver(purchase(), env(), box, {
    signature: "00".repeat(32),
  });
  assert.equal(r.status, 401);
  assert.equal(box.sent.length, 0);
});

test("rejects a request with no signature", async () => {
  const box = mailbox();
  const r = await deliver(purchase(), env(), box, { signature: "" });
  assert.equal(r.status, 401);
});

test("a live purchase mints one key, stores it, and emails a key that verifies", async () => {
  const e = env();
  const box = mailbox();
  const r = await deliver(purchase(), e, box);
  assert.equal(r.status, 200);
  assert.equal(box.sent.length, 1);
  assert.equal(box.sent[0].to, "teacher@school.org");
  const key = box.sent[0].text.match(/TEE1\.[\w-]+\.[\w-]+/)[0];
  assert.equal((await verify(key, PAIR.pub)).ok, true);
  assert.equal(e.DB.rows.get("555:581737").licence_key, key);
  assert.ok(e.DB.rows.get("555:581737").emailed_at);
});

test("a retried delivery (new event_id) sends nothing new and mints nothing new", async () => {
  const e = env();
  const box = mailbox();
  await deliver(purchase(), e, box);
  const firstKey = e.DB.rows.get("555:581737").licence_key;
  const r = await deliver(purchase({ event_id: 1002, attempt: 2 }), e, box);
  assert.equal(r.status, 200);
  assert.equal(box.sent.length, 1, "no second email");
  assert.equal(
    e.DB.rows.get("555:581737").licence_key,
    firstKey,
    "same key kept",
  );
});

test("if the email fails, the Worker returns 5xx and the retry sends the same key", async () => {
  const e = env();
  const box = mailbox({ fail: 1 });
  const first = await deliver(purchase(), e, box);
  assert.equal(first.status, 502);
  const storedKey = e.DB.rows.get("555:581737").licence_key;
  const retry = await deliver(purchase({ event_id: 1002, attempt: 2 }), e, box);
  assert.equal(retry.status, 200);
  assert.equal(box.sent.length, 1);
  assert.ok(
    box.sent[0].text.includes(storedKey),
    "the retry mails the key minted first time",
  );
});

test("a dashboard test event mints and verifies, but stores and emails nothing", async () => {
  const e = env();
  const box = mailbox();
  const r = await deliver(purchase({ live_mode: false }), e, box);
  assert.equal(r.status, 200);
  assert.equal(r.body.test, true);
  assert.equal(r.body.results[0].verified, true);
  assert.equal(e.DB.rows.size, 0);
  assert.equal(box.sent.length, 0);
});

test("a private key that does not match the public key refuses to send", async () => {
  const e = { ...env(), LICENCE_PRIVATE_KEY: testKeypair().priv };
  const box = mailbox();
  const r = await deliver(purchase(), e, box);
  assert.equal(r.status, 500);
  assert.equal(box.sent.length, 0);
  assert.equal(e.DB.rows.size, 0);
});

test("a refund marks the licence refunded", async () => {
  const e = env();
  const box = mailbox();
  await deliver(purchase(), e, box);
  const r = await deliver(
    { ...purchase(), type: "extra_purchase.refunded", event_id: 2001 },
    e,
    box,
  );
  assert.equal(r.body.refunded, 1);
  assert.equal(e.DB.rows.get("555:581737").status, "refunded");
});

test("unrelated events and non-licence items are acknowledged and ignored", async () => {
  const box = mailbox();
  const a = await deliver(
    { ...purchase(), type: "donation.created" },
    env(),
    box,
  );
  const b = await deliver(
    purchase({
      data: {
        id: 1,
        status: "succeeded",
        supporter_email: "a@b.co",
        extras: [{ id: 42 }],
      },
    }),
    env(),
    box,
  );
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(box.sent.length, 0);
});
