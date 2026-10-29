/* Claim links (src/lib/claim.ts): what counts as one, and the one request
   that redeems it. */
import { describe, expect, it, vi } from "vitest";

import {
  CLAIM_ORIGIN,
  CLAIM_REDEEM_URL,
  claimFromHash,
  parseClaim,
  redeemClaim,
} from "./claim";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
const LINK = `${CLAIM_ORIGIN}/claim#${TOKEN}`;

const answer = (status: number, body: unknown) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );

describe("parseClaim", () => {
  it("takes the whole link, or the token alone, trimmed", () => {
    expect(parseClaim(LINK)).toBe(TOKEN);
    expect(parseClaim(`  ${LINK}\n`)).toBe(TOKEN);
    expect(parseClaim(TOKEN)).toBe(TOKEN);
  });
  it("refuses anything that is not a link to the claim page", () => {
    for (const bad of [
      "",
      42,
      null,
      `https://licenses.nyuchi.com.evil.example/claim#${TOKEN}`,
      `https://evil.example/claim#${TOKEN}`,
      `http://licenses.nyuchi.com/claim#${TOKEN}`,
      `${CLAIM_ORIGIN}/other#${TOKEN}`,
      `${CLAIM_ORIGIN}/claim?t=${TOKEN}`,
      `${CLAIM_ORIGIN}/claim#${TOKEN}x`,
      `${CLAIM_ORIGIN}/claim#${TOKEN.slice(2)}`,
      "TEE1.abc.def",
      TOKEN.replace("A", "+"),
    ])
      expect(parseClaim(bad), String(bad)).toBe("");
  });
});

describe("claimFromHash", () => {
  it("reads #claim=<token> only", () => {
    expect(claimFromHash(`#claim=${TOKEN}`)).toBe(TOKEN);
    expect(claimFromHash(`#${TOKEN}`)).toBe("");
    expect(claimFromHash(`#claim=${TOKEN}&x`)).toBe("");
    expect(claimFromHash("")).toBe("");
    expect(claimFromHash(undefined)).toBe("");
  });
});

describe("redeemClaim", () => {
  it("sends one POST with the token and nothing else, and returns the key", async () => {
    const f = answer(200, { key: "TEE1.k.s", plan: "individual" });
    const r = await redeemClaim(TOKEN, f as unknown as typeof fetch);
    expect(r).toEqual({ ok: true, key: "TEE1.k.s", plan: "individual" });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(CLAIM_REDEEM_URL);
    expect(url).toBe("https://licenses.nyuchi.com/v1/claims/redeem");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    // A CORS-safelisted content type: no preflight, which Cloudflare's
    // managed rules would challenge.
    expect(init.headers).toEqual({
      "content-type": "text/plain;charset=UTF-8",
    });
    expect(JSON.parse(init.body as string)).toEqual({ token: TOKEN });
  });

  it("says why a link did not work, and never claims success without a key", async () => {
    const cases: [number, unknown, string][] = [
      [410, { state: "used" }, "used"],
      [410, { state: "expired" }, "expired"],
      [410, { state: "superseded" }, "superseded"],
      [409, { state: "inactive" }, "inactive"],
      [404, { state: "unknown" }, "unknown"],
      [409, { code: "school_licence", state: "ready" }, "school"],
      [429, { error: "too many requests" }, "busy"],
      [500, {}, "error"],
      [200, { plan: "individual" }, "error"],
    ];
    for (const [status, body, reason] of cases) {
      const r = await redeemClaim(
        TOKEN,
        answer(status, body) as unknown as typeof fetch,
      );
      expect(r.ok, reason).toBe(false);
      if (!r.ok) {
        expect(r.reason).toBe(reason);
        expect(r.message.length).toBeGreaterThan(10);
      }
    }
  });

  it("offline is said as such; a malformed token is never sent", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect((await redeemClaim(TOKEN, down as unknown as typeof fetch)).ok).toBe(
      false,
    );
    const f = answer(200, { key: "x" });
    const r = await redeemClaim("nope", f as unknown as typeof fetch);
    expect(r.ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});
