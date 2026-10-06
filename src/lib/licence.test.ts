// @vitest-environment node
/**
 * Licences (licence.ts): who a key is for (bind), verifying a key against
 * the public key, with the licence server's own keys, and the licence's
 * state from what is stored. The revocation list the background worker
 * fetches is tested with the worker.
 */
import { readFileSync } from "node:fs";
import { generateKeyPairSync, sign } from "node:crypto";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FREE,
  LICENSED,
  LICENCE_PUBLIC_KEY,
  bindStatus,
  createLicence,
  maskEmail,
  mismatchMessage,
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
    /* full-width forms normalise to ASCII */
    expect(normEmail("ａlex@school.org")).toBe("alex@school.org");
    /* a key whose own email is not plain ASCII matches nothing */
    expect(bindStatus({ email: "аlex@school.org" }, "alex@school.org")).toBe(
      "mismatch",
    );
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
};

const b64u = (b: Uint8Array | string) => Buffer.from(b).toString("base64url");
const pair = generateKeyPairSync("ed25519");
const PUBLIC = b64u(
  pair.publicKey.export({ type: "spki", format: "der" }).subarray(-32),
);
function key(payload: object, privateKey = pair.privateKey) {
  const body = b64u(JSON.stringify(payload));
  return `TEE1.${body}.${b64u(sign(null, Buffer.from(body), privateKey))}`;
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
