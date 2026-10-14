// @vitest-environment node
/**
 * Licences (licence.ts): who a key is for (bind), verifying a key against
 * the public key, with the licence server's own keys, and the licence's
 * state from what is stored. The revocation list the background worker
 * fetches is tested with the worker.
 */
import { readFileSync } from "node:fs";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FREE,
  LICENSED,
  LICENCE_PUBLIC_KEY,
  bindStatus,
  canonicalKey,
  createLicence,
  parseKey,
  maskEmail,
  mismatchMessage,
  normDomain,
  normEmail,
} from "./licence";

const plain = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;

afterEach(() => vi.unstubAllGlobals());

describe("who a key is for", () => {
  it("an individual key: the signed-in Toddle account must be that email", () => {
    const bind = { email: "alex.moyo@school.org" };
    expect(bindStatus(bind, "alex.moyo@school.org")).toBe("ok");
    expect(bindStatus(bind, " Alex.Moyo@SCHOOL.org ")).toBe("ok");
    expect(bindStatus(bind, "sam.price@school.org")).toBe("mismatch");
    expect(bindStatus(bind, "alex.moyo@school.org.evil.example")).toBe(
      "mismatch",
    );
  });

  it("an organisation key: the email's domain, exactly, any case, no subdomains", () => {
    const bind = { domains: ["school.org", "Other-School.ac.uk"] };
    expect(bindStatus(bind, "anyone@school.org")).toBe("ok");
    expect(bindStatus(bind, "head@OTHER-SCHOOL.AC.UK")).toBe("ok");
    expect(bindStatus(bind, "someone@staff.school.org")).toBe("mismatch");
    expect(bindStatus(bind, "someone@school.org.uk")).toBe("mismatch");
    expect(bindStatus(bind, "someone@notschool.org")).toBe("mismatch");
  });

  it("look-alike letters from other scripts never match; compatibility forms do (NFKC)", () => {
    /* Cyrillic "а" in place of Latin "a" */
    expect(bindStatus({ email: "alex@school.org" }, "аlex@school.org")).toBe(
      "mismatch",
    );
    expect(bindStatus({ domains: ["school.org"] }, "a@schоol.org")).toBe(
      "mismatch",
    );
    expect(normEmail("аlex@school.org")).toBe("");
    /* full-width forms are refused, as the licence server refuses them:
       folding them would let a look-alike address match the real one */
    expect(normEmail("ａlex@school.org")).toBe("");
    /* a key whose own email is not plain ASCII matches nothing */
    expect(bindStatus({ email: "аlex@school.org" }, "alex@school.org")).toBe(
      "mismatch",
    );
  });

  it("an internationalised domain matches the punycode form the server binds", () => {
    expect(normEmail("Lehrer@Schüle.de")).toBe("lehrer@xn--schle-mva.de");
    expect(
      bindStatus({ email: "lehrer@xn--schle-mva.de" }, "lehrer@schüle.de"),
    ).toBe("ok");
    expect(
      bindStatus({ domains: ["xn--schle-mva.de"] }, "anyone@SCHÜLE.de"),
    ).toBe("ok");
    expect(
      bindStatus({ domains: ["xn--e1afmkfd.xn--p1ai"] }, "a@пример.рф"),
    ).toBe("ok");
    expect(normDomain("пример.рф")).toBe("xn--e1afmkfd.xn--p1ai");
    /* a different IDN, or a look-alike, is a different domain */
    expect(bindStatus({ domains: ["school.org"] }, "a@schüle.org")).toBe(
      "mismatch",
    );
    /* a non-ASCII local part (EAI) is still not an address */
    expect(normEmail("борис@пример.рф")).toBe("");
    /* nothing the URL parser would hide: a zero-width space, a full stop
       from another script */
    expect(normEmail("a@sch\u200bule.de")).toBe("");
    expect(normDomain("schüle\u3002de")).toBe("");
  });

  it("a key without bind (issued before) keeps working; no Toddle account seen yet is unconfirmed", () => {
    expect(bindStatus(undefined, "anyone@anywhere.org")).toBe("legacy");
    expect(bindStatus(null, "")).toBe("legacy");
    expect(bindStatus({ email: "alex@school.org" }, "")).toBe("unconfirmed");
    expect(bindStatus({ domains: ["school.org"] }, undefined)).toBe(
      "unconfirmed",
    );
    /* something that is not an address is not a match */
    expect(bindStatus({ email: "alex@school.org" }, "not an email")).toBe(
      "mismatch",
    );
  });

  it("the mismatch message names who the licence is for, masked", () => {
    expect(maskEmail("alex.moyo@school.org")).toBe("a…@school.org");
    expect(mismatchMessage({ email: "alex.moyo@school.org" })).toBe(
      "This licence is for a…@school.org; you're signed in to Toddle as another account.",
    );
    expect(mismatchMessage({ domains: ["school.org"] })).toBe(
      "This licence is for school.org; you're signed in to Toddle as another account.",
    );
    expect(mismatchMessage({ domains: ["a.org", "b.org"] })).toBe(
      "This licence is for a.org or b.org; you're signed in to Toddle as another account.",
    );
  });
});

/* test/fixtures/licence-server.json: two keys and a revocation list made by
   nyuchi-licence-server's own code, with a throwaway key pair. */
const SERVER = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "test/fixtures/licence-server.json"),
    "utf8",
  ),
) as {
  publicKey: string;
  individualKey: string;
  orgKey: string;
  revokedHash: string;
};

const b64u = (b: Uint8Array | string) => Buffer.from(b).toString("base64url");
const pair = generateKeyPairSync("ed25519");
const PUBLIC = b64u(
  pair.publicKey.export({ type: "spki", format: "der" }).subarray(-32),
);
/** A key over exactly this payload. */
function signedKey(payload: unknown, privateKey = pair.privateKey) {
  const body = b64u(JSON.stringify(payload));
  return `TEE1.${body}.${b64u(sign(null, Buffer.from(body), privateKey))}`;
}
/** A licence key, as the server makes them: every one carries `v: 1`. */
function key(payload: object, privateKey = pair.privateKey) {
  return signedKey({ v: 1, ...payload }, privateKey);
}
const future = () => Math.floor(Date.now() / 1000) + 86400;

describe("verifying a key", () => {
  it("the server's keys verify in the extension, with their bind", async () => {
    const T = createLicence(SERVER.publicKey);
    const ind = await T.verify(SERVER.individualKey);
    expect(ind.ok).toBe(true);
    expect(plain(ind.payload!.bind)).toEqual({
      email: "tari.teacher@school.example",
    });
    expect(bindStatus(ind.payload!.bind, "tari.teacher@school.example")).toBe(
      "ok",
    );
    const org = await T.verify("  " + SERVER.orgKey + "\n");
    expect(org.ok).toBe(true);
    expect(plain(org.payload!.bind)).toEqual({ domains: ["school.example"] });
    expect(bindStatus(org.payload!.bind, "anyone@School.Example")).toBe("ok");
    /* and not with another public key */
    expect((await createLicence(PUBLIC).verify(SERVER.orgKey)).ok).toBe(false);
  });

  it("a malformed, forged, damaged or expired key says why", async () => {
    const T = createLicence(PUBLIC);
    expect((await T.verify("nonsense")).reason).toBe(
      "That does not look like a licence key.",
    );
    const other = generateKeyPairSync("ed25519").privateKey;
    expect(
      (await T.verify(key({ sub: "a@b.org", exp: future() }, other))).reason,
    ).toBe("That key is not valid.");
    expect((await T.verify(key({ sub: "a@b.org", exp: 1 }))).reason).toBe(
      "That licence has expired.",
    );
    const good = await T.verify(key({ sub: "a@b.org", exp: future() }));
    expect(good.ok).toBe(true);
  });

  it("the built-in public key is the real one, not a test key", () => {
    expect(LICENCE_PUBLIC_KEY).toBe(
      "_DYqYoauBoTp0hrsThiRulXcqyjIXWGa5BcOhbNKxJc",
    );
  });
});

/* ---------- one key, one spelling (the revocation list's hash) ---------- */

const B64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** The last character with its unused low bits set: it decodes to the
    same bytes (for a signature, the same 64, so Ed25519 still verifies). */
function flipLastBits(k: string): string {
  const last = k.charAt(k.length - 1);
  const i = B64URL.indexOf(last);
  return k.slice(0, -1) + B64URL.charAt(i | 0b0011);
}
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

describe("a key has one spelling, so revocation cannot be dodged", () => {
  const SHAPE = /^TEE1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/;

  it("the server's keys are canonical: they verify, and their hash is the one the server lists", async () => {
    const T = createLicence(SERVER.publicKey);
    for (const k of [SERVER.individualKey, SERVER.orgKey]) {
      expect(k).toMatch(SHAPE);
      expect(canonicalKey(k)).toBe(k);
      expect(canonicalKey(`  ${k}\n`)).toBe(k);
      expect((await T.verify(k)).ok).toBe(true);
    }
    /* the hash is unchanged: the SHA-256 of the key as issued */
    expect(sha256(canonicalKey(SERVER.orgKey))).toBe(SERVER.revokedHash);
    expect(sha256(canonicalKey(` ${SERVER.orgKey}\n`))).toBe(
      sha256(SERVER.orgKey),
    );
  });

  it("the tampered spellings are refused, though Ed25519 alone would accept some of them", async () => {
    const T = createLicence(SERVER.publicKey);
    const k = SERVER.individualKey;
    const [, body, sig] = k.split(".") as [string, string, string];
    const flipped = flipLastBits(k);
    /* proof that these are real bypasses, not just junk: the bytes are the
       same, so the signature checks out, but the hash is a new one */
    expect(Buffer.from(flipped.split(".")[2]!, "base64url")).toEqual(
      Buffer.from(sig, "base64url"),
    );
    expect(sha256(flipped)).not.toBe(sha256(k));
    const tampered: Record<string, string> = {
      "== on the end": k + "==",
      "= on the end": k + "=",
      "the signature's last bits": flipped,
      "a space inside": `TEE1.${body}. ${sig}`,
      "a newline inside the signature": `TEE1.${body}.${sig.slice(0, 40)}\n${sig.slice(40)}`,
      "a tab inside the body": `TEE1.${body.slice(0, 10)}\t${body.slice(10)}.${sig}`,
      "padding on the body": `TEE1.${body}==.${sig}`,
      "standard base64 (+ and /)": `TEE1.${body}.${sig.replace(/-/g, "+").replace(/_/g, "/")}`,
      "a signature one character short": `TEE1.${body}.${sig.slice(0, 85)}`,
      "a signature one character long": `TEE1.${body}.${sig}A`,
      "a 65-byte signature": `TEE1.${body}.${b64u(Buffer.concat([Buffer.from(sig, "base64url"), Buffer.from([0])]))}`,
      "a signature with padding": `TEE1.${body}.${Buffer.from(sig, "base64url").toString("base64")}`,
      "a fourth part": `${k}.x`,
      "another prefix": k.replace(/^TEE1/, "tee1"),
    };
    for (const [why, bad] of Object.entries(tampered)) {
      expect(parseKey(bad), why).toBe(null);
      expect(canonicalKey(bad), why).toBe("");
      const r = await T.verify(bad);
      expect(r.ok, why).toBe(false);
      expect(r.reason, why).toBe("That does not look like a licence key.");
    }
  });

  it("the body's last character with stray bits is refused too", async () => {
    /* a body whose length leaves unused bits in its last character */
    const T = createLicence(PUBLIC);
    let k = "";
    for (let n = 0; ; n++) {
      k = key({ sub: "a@b.org", exp: future(), n });
      if (k.split(".")[1]!.length % 4 !== 0) break;
    }
    expect((await T.verify(k)).ok).toBe(true);
    const [, body, sig] = k.split(".") as [string, string, string];
    const bad = `TEE1.${flipLastBits(body)}.${sig}`;
    expect(bad).not.toBe(k);
    expect(Buffer.from(bad.split(".")[1]!, "base64url")).toEqual(
      Buffer.from(body, "base64url"),
    );
    expect(parseKey(bad)).toBe(null);
    expect((await T.verify(bad)).ok).toBe(false);
  });

  it("a stored key in a tampered spelling stops working on load", async () => {
    const good = key({ sub: "x", exp: future() });
    for (const stored of [good + "==", flipLastBits(good)]) {
      const s = storage({ licence: { key: stored } });
      const T = createLicence(PUBLIC);
      T.reload();
      await ready(T);
      await vi.waitFor(() =>
        expect(T.state.reason).toBe("That does not look like a licence key."),
      );
      expect(T.state.valid).toBe(false);
      expect(T.state.features).toEqual(FREE);
      expect(s.sent).toEqual([{ type: "TEE_LICENCE_CHECK" }]);
    }
  });

  it("a revoked key stays revoked when stored with whitespace around it", async () => {
    const good = key({ sub: "x", exp: future() });
    storage({
      licence: { key: ` ${good}\n` },
      licenceCheck: { revoked: true, iat: 1, checkedAt: 1 },
    });
    const T = createLicence(PUBLIC);
    T.reload();
    await vi.waitFor(() => expect(T.state.revoked).toBe(true));
    expect(T.state.valid).toBe(false);
  });
});

describe("only a licence is a licence (the same key signs the revocation list)", () => {
  it("the revocation list's payload, presented as a key, is refused", async () => {
    const T = createLicence(PUBLIC);
    const list = signedKey({
      typ: "tee-revocations",
      iat: Math.floor(Date.now() / 1000),
      revoked: [],
    });
    expect(parseKey(list)).not.toBe(null);
    expect((await T.verify(list)).ok).toBe(false);
    /* even dressed up with everything a licence has */
    const dressed = signedKey({
      typ: "tee-revocations",
      v: 1,
      sub: "a@b.org",
      plan: "individual",
      exp: future(),
      revoked: [],
    });
    expect((await T.verify(dressed)).ok).toBe(false);
    expect(
      (await T.verify(signedKey({ typ: "anything", v: 1, exp: future() }))).ok,
    ).toBe(false);
  });

  it("the server's own revocation list, in a key's clothes, is refused by the server's public key", async () => {
    const T = createLicence(SERVER.publicKey);
    const { payload, sig } = (
      SERVER as unknown as { list: { payload: string; sig: string } }
    ).list;
    const asKey = `TEE1.${payload}.${sig}`;
    expect(parseKey(asKey)).not.toBe(null);
    const r = await T.verify(asKey);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("That key is not valid.");
  });

  it("no `typ` (every key so far) or the licence's own is fine; `v: 1` and a whole `exp` are required", async () => {
    const T = createLicence(PUBLIC);
    expect((await T.verify(key({ sub: "a@b.org", exp: future() }))).ok).toBe(
      true,
    );
    expect(
      (await T.verify(key({ typ: "tee-licence", sub: "a", exp: future() }))).ok,
    ).toBe(true);
    for (const p of [
      { sub: "a@b.org", exp: future() },
      { v: 2, sub: "a@b.org", exp: future() },
      { v: "1", sub: "a@b.org", exp: future() },
      { v: 1, sub: "a@b.org" },
      { v: 1, sub: "a@b.org", exp: String(future()) },
      { v: 1, sub: "a@b.org", exp: future() + 0.5 },
      [1, 2, 3],
      "a string",
      null,
    ])
      expect((await T.verify(signedKey(p))).ok, JSON.stringify(p)).toBe(false);
  });
});

/** chrome.storage.local with these items, and what is sent. */
function storage(items: Record<string, unknown>) {
  const sent: unknown[] = [];
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: (_k: string[], cb: (got: Record<string, unknown>) => void) =>
          cb({ ...items }),
        set: (o: Record<string, unknown>, cb?: () => void) => {
          Object.assign(items, o);
          cb?.();
          return Promise.resolve();
        },
        remove: (keys: string[]) => {
          for (const k of keys) delete items[k];
          return Promise.resolve();
        },
      },
    },
    runtime: {
      sendMessage: (m: unknown) => void sent.push(m),
      lastError: undefined,
    },
  });
  return { items, sent };
}
const ready = (T: ReturnType<typeof createLicence>) =>
  new Promise<void>((r) =>
    T.onChange((s) => {
      if (s.ready) r();
    }),
  );

describe("the licence's state, from what is stored", () => {
  it("no key: ready, not valid, the free features only", async () => {
    storage({});
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(T.state).toMatchObject({ valid: false, reason: "no key" });
    expect(T.state.features).toEqual(FREE);
    expect(T.can("sidebar")).toBe(false);
    expect(T.can("flags")).toBe(true);
  });

  it("a key for the Toddle account in use: valid, everything licensed, and the revocation list asked about", async () => {
    const s = storage({
      licence: {
        key: key({
          sub: "x",
          exp: future(),
          bind: { domains: ["school.org"] },
        }),
      },
      licenceViewer: { email: "tari@school.org" },
    });
    const T = createLicence(PUBLIC);
    T.reload();
    await vi.waitFor(() => expect(T.state.valid).toBe(true));
    expect(T.state.binding).toBe("ok");
    expect(T.state.features).toEqual(LICENSED);
    expect(s.sent).toEqual([{ type: "TEE_LICENCE_CHECK" }]);
  });

  it("another account, or a revoked key: not valid, and says why", async () => {
    storage({
      licence: {
        key: key({ sub: "x", exp: future(), bind: { email: "a@school.org" } }),
      },
      licenceViewer: { email: "b@school.org" },
    });
    const T = createLicence(PUBLIC);
    T.reload();
    await vi.waitFor(() => expect(T.state.binding).toBe("mismatch"));
    expect(T.state.valid).toBe(false);
    expect(T.state.reason).toMatch(/^This licence is for a…@school\.org;/);
    storage({
      licence: { key: key({ sub: "x", exp: future() }) },
      licenceCheck: { revoked: true, iat: 1, checkedAt: 1 },
    });
    const R = createLicence(PUBLIC);
    R.reload();
    await vi.waitFor(() => expect(R.state.revoked).toBe(true));
    expect(R.state.valid).toBe(false);
    expect(R.state.features).toEqual(FREE);
  });

  it("the Toddle account seen is kept as a plain address only", () => {
    const s = storage({});
    const T = createLicence(PUBLIC);
    T.setViewer("not an address");
    expect(s.items.licenceViewer).toBeUndefined();
    T.setViewer(" Tari@School.org ");
    expect(s.items.licenceViewer).toMatchObject({ email: "tari@school.org" });
  });

  it("removing the key: not valid, the free features only", async () => {
    const s = storage({ licence: { key: key({ sub: "x", exp: future() }) } });
    const T = createLicence(PUBLIC);
    T.reload();
    await vi.waitFor(() => expect(T.state.valid).toBe(true));
    T.clear();
    expect(s.items.licence).toBeUndefined();
    expect(T.state).toMatchObject({ valid: false, reason: "no key" });
    expect(T.state.features).toEqual(FREE);
  });
});

/** chrome.storage.local and chrome.storage.sync, as two devices' worth of
    storage would look from one of them. */
function storages(
  local: Record<string, unknown>,
  sync: Record<string, unknown>,
) {
  const area = (items: Record<string, unknown>) => ({
    get: (_k: string[], cb: (got: Record<string, unknown>) => void) =>
      cb({ ...items }),
    set: (o: Record<string, unknown>, cb?: () => void) => {
      Object.assign(items, o);
      cb?.();
      return Promise.resolve();
    },
    remove: (keys: string[]) => {
      for (const k of keys) delete items[k];
      return Promise.resolve();
    },
  });
  vi.stubGlobal("chrome", {
    storage: { local: area(local), sync: area(sync) },
    runtime: { sendMessage: () => {}, lastError: undefined },
  });
  return { local, sync };
}

describe("the key follows the Chrome account (chrome.storage.sync)", () => {
  it("a key entered on another device is picked up here, and kept locally", async () => {
    const k = key({ sub: "x", exp: future() });
    const s = storages({}, { licence: { key: k, at: 5 } });
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(T.state.valid).toBe(true);
    expect(s.local.licence).toEqual({ key: k, at: 5 });
    expect(s.local.licenceCheck).toMatchObject({ revoked: false, iat: 0 });
  });

  it("a key entered before syncing existed is copied up for the other devices", async () => {
    const k = key({ sub: "x", exp: future() });
    const s = storages({ licence: { key: k } }, {});
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(T.state.valid).toBe(true);
    expect(s.sync.licence).toEqual({ key: k, at: 0 });
  });

  it("activating stores the key on this device and in sync, with when", async () => {
    const k = key({ sub: "x", exp: future() });
    const s = storages({}, {});
    const T = createLicence(PUBLIC);
    await T.activate(k);
    expect(s.local.licence).toMatchObject({ key: k });
    expect(s.sync.licence).toEqual(s.local.licence);
    expect(typeof (s.sync.licence as { at: unknown }).at).toBe("number");
  });

  it("a removal on another device, newer than the key here, removes it here", async () => {
    const k = key({ sub: "x", exp: future() });
    const s = storages(
      { licence: { key: k, at: 1 } },
      { licence: { key: "", at: 2 } },
    );
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(T.state).toMatchObject({ valid: false, reason: "no key" });
    expect(s.local.licence).toBeUndefined();
  });

  it("removing here leaves a removal in sync, not a gap the others would refill", async () => {
    const k = key({ sub: "x", exp: future() });
    const s = storages(
      { licence: { key: k, at: 1 } },
      { licence: { key: k, at: 1 } },
    );
    const T = createLicence(PUBLIC);
    T.clear();
    expect(s.local.licence).toBeUndefined();
    expect(s.sync.licence).toMatchObject({ key: "" });
    expect((s.sync.licence as { at: number }).at).toBeGreaterThan(1);
  });

  it("the newer record wins: a newer key here is not replaced by an older synced one", async () => {
    const mine = key({ sub: "mine", exp: future() });
    const old = key({ sub: "old", exp: future() });
    const s = storages(
      { licence: { key: mine, at: 9 } },
      { licence: { key: old, at: 3 } },
    );
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(s.local.licence).toEqual({ key: mine, at: 9 });
    expect(s.sync.licence).toEqual({ key: mine, at: 9 });
  });

  it("no chrome.storage.sync (switched off by policy): this device's key still works", async () => {
    const k = key({ sub: "x", exp: future() });
    storage({ licence: { key: k } });
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(T.state.valid).toBe(true);
  });

  it("two devices with different keys and the same time settle on one, instead of overwriting each other for ever", async () => {
    const a = key({ sub: "a", exp: future() });
    const b = key({ sub: "b", exp: future() });
    const [win, lose] = a > b ? [a, b] : [b, a];
    /* the device holding the losing key adopts the winner, and writes nothing to sync */
    const s1 = storages(
      { licence: { key: lose } },
      { licence: { key: win, at: 0 } },
    );
    const T1 = createLicence(PUBLIC);
    T1.reload();
    await ready(T1);
    expect(s1.local.licence).toEqual({ key: win, at: 0 });
    expect(s1.sync.licence).toEqual({ key: win, at: 0 });
    /* the device holding the winning key keeps it and pushes it once */
    const s2 = storages(
      { licence: { key: win } },
      { licence: { key: lose, at: 0 } },
    );
    const T2 = createLicence(PUBLIC);
    T2.reload();
    await ready(T2);
    expect(s2.local.licence).toEqual({ key: win });
    expect(s2.sync.licence).toEqual({ key: win, at: 0 });
  });

  it("the same record on both sides: nothing is written", async () => {
    const k = key({ sub: "x", exp: future() });
    const s = storages(
      { licence: { key: k, at: 4 } },
      { licence: { key: k, at: 4 } },
    );
    const writes: unknown[] = [];
    const sync = (
      globalThis as unknown as {
        chrome: { storage: { sync: { set: (o: unknown) => unknown } } };
      }
    ).chrome.storage.sync;
    const set = sync.set;
    sync.set = (o: unknown) => {
      writes.push(o);
      return set(o);
    };
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(writes).toEqual([]);
    expect(s.local.licence).toEqual({ key: k, at: 4 });
  });

  it("the same key again from another device keeps this device's revocation result", async () => {
    const k = key({ sub: "x", exp: future() });
    const s = storages(
      {
        licence: { key: k, at: 1 },
        licenceCheck: { revoked: true, iat: 7, checkedAt: 9 },
      },
      { licence: { key: k, at: 2 } },
    );
    const T = createLicence(PUBLIC);
    T.reload();
    await ready(T);
    expect(s.local.licence).toEqual({ key: k, at: 2 });
    expect(s.local.licenceCheck).toEqual({
      revoked: true,
      iat: 7,
      checkedAt: 9,
    });
    expect(T.state.valid).toBe(false);
  });
});

describe("normalisation matches the licence server's", () => {
  it("look-alike letters are refused, never folded into the address they imitate", () => {
    expect(normEmail("ｋate@xn--schle-mva.de")).toBe("");
    expect(normEmail("ｋate@schüle.de")).toBe("");
    expect(normEmail("a@ｓchool.org")).toBe("");
    expect(normEmail("a@ﬁsch.de")).toBe("");
    expect(normDomain("ｓchool.org")).toBe("");
  });
  it("real IDN and ASCII addresses still match as before", () => {
    expect(normEmail("Lehrer@Schüle.de")).toBe("lehrer@xn--schle-mva.de");
    expect(normEmail(" Alex.Moyo@School.ORG ")).toBe("alex.moyo@school.org");
    expect(normDomain("schüle.de.")).toBe("xn--schle-mva.de");
    expect(normDomain("SCHOOL.org")).toBe("school.org");
  });
});
