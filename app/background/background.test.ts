// @vitest-environment node
/**
 * The background worker's pure parts: the 0.8.2 flags migration's version
 * test (flags-default.ts) and the revocation list's checks
 * (revocations.ts). The worker as it ships, listeners and storage
 * included, is run in test/background.test.mjs and test/closed-loop.test.mjs.
 */
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { hidByDefault } from "./flags-default";
import { b64urlToBytes, checkList, sha256Hex } from "./revocations";

const b64u = (b: Uint8Array | string) => Buffer.from(b).toString("base64url");
const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    pub: b64u(publicKey.export({ type: "spki", format: "der" }).subarray(-32)),
    privateKey,
  };
};
const ours = pair();
const theirs = pair();
const signed = (payload: unknown, key = ours.privateKey) => {
  const p = b64u(JSON.stringify(payload));
  return { payload: p, sig: b64u(sign(null, Buffer.from(p), key)) };
};
const NOW = Date.now();
const now = () => Math.floor(NOW / 1000);
const HASH = "ab".repeat(32);

describe("the 0.8.2 flags migration", () => {
  it("0.8.2 and earlier, or anything unreadable, counts as hidden by default", () => {
    for (const v of ["0.8.2", "0.8.1", "0.7.1", "0.5.0", "0.8", "0.8.2.1"])
      expect(hidByDefault(v), v).toBe(true);
    for (const v of [undefined, "", "x.y", null, "1"])
      expect(hidByDefault(v), String(v)).toBe(true);
    for (const v of ["0.8.3", "0.8.14", "0.9.0", "1.0.0"])
      expect(hidByDefault(v), v).toBe(false);
  });
});

describe("the revocation list", () => {
  it("a genuine, recent list of hashes is taken", async () => {
    const list = await checkList(
      signed({ typ: "tee-revocations", iat: now() - 60, revoked: [HASH] }),
      NOW,
      0,
      ours.pub,
    );
    expect(list).toEqual({ iat: now() - 60, revoked: [HASH] });
  });

  it("anything else is not: the last result stands", async () => {
    const kept = now() - 3600;
    for (const json of [
      signed(
        { typ: "tee-revocations", iat: now(), revoked: [] },
        theirs.privateKey,
      ),
      signed({ typ: "something-else", iat: now(), revoked: [] }),
      signed({ typ: "tee-revocations", iat: now() - 31 * 86400, revoked: [] }),
      signed({ typ: "tee-revocations", iat: now() + 3600, revoked: [] }),
      signed({ typ: "tee-revocations", iat: now() - 7200, revoked: [] }),
      signed({ typ: "tee-revocations", iat: now() + 0.5, revoked: [] }),
      signed({ typ: "tee-revocations", iat: now(), revoked: ["not-a-hash"] }),
      signed({ typ: "tee-revocations", iat: now(), revoked: "x" }),
      { payload: 1, sig: 2 },
      { payload: "x".repeat(1000001), sig: "y" },
      null,
      "text",
    ])
      expect(await checkList(json, NOW, kept, ours.pub)).toBe(null);
  });

  it("within the clock skew is taken; a list no newer than the last is not", async () => {
    const ahead = now() + 120;
    const fresh = signed({ typ: "tee-revocations", iat: ahead, revoked: [] });
    expect(await checkList(fresh, NOW, now() - 3600, ours.pub)).toEqual({
      iat: ahead,
      revoked: [],
    });
    expect(await checkList(fresh, NOW, ahead, ours.pub)).toBe(null);
  });

  it("the key's hash is SHA-256, hex, as the licence server makes it", async () => {
    expect(await sha256Hex("TEE1.x.y")).toBe(
      createHash("sha256").update("TEE1.x.y").digest("hex"),
    );
    expect([...b64urlToBytes("_-8")]).toEqual([0xff, 0xef]);
  });

  it("the worker checks with the licences' own public key", () => {
    const key = (file: string, re: RegExp) =>
      re.exec(readFileSync(resolve(process.cwd(), file), "utf8"))?.[1];
    const worker = key(
      "app/background/worker.ts",
      /const LICENCE_PUBLIC_KEY = "([^"]+)";/,
    );
    expect(worker).toBeTruthy();
    expect(worker).toBe(
      key("src/licence.js", /var LICENCE_PUBLIC_KEY = "([^"]+)";/),
    );
  });
});
