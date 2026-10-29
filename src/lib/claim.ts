/**
 * Claim links (0.12.0): how a licence reaches the extension without anyone
 * copying a key.
 *
 * The purchase email carries a one-time link to the licence server's claim
 * page, never the key. The page hands the link's token to this extension
 * (manifest `externally_connectable`, that page only; the background worker
 * checks who sent it), which opens the licence page with it. The licence
 * page then calls `redeemClaim`: one POST of the token to the licence
 * server, which answers with the key, once. The key goes into the same
 * `activate()` as a typed one (src/lib/licence.ts): checked on this machine,
 * stored here and in the Chrome account's synced storage.
 *
 * What the request carries: the token from the link, and nothing else. No
 * Toddle data, no email, no other key, no cookies. A person can also paste
 * the link itself into the licence page, if it was opened where the
 * extension is not installed.
 *
 * The extension's third outside connection, beside the feedback form and
 * the revocation list; test/closed-loop.test.mjs holds it to this.
 */

/** The licence server's origin: where the claim page lives (the only page
    that may message the extension) and the one address redeemClaim calls. */
export const CLAIM_ORIGIN = "https://licenses.nyuchi.com";
export const CLAIM_PAGE_PATH = "/claim";
export const CLAIM_REDEEM_URL = `${CLAIM_ORIGIN}/v1/claims/redeem`;

/** A token as the server makes it: 32 random bytes, base64url, 43
    characters. Nothing else is ever sent. */
export const CLAIM_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** The hash the background worker opens the licence page with. */
export const CLAIM_HASH = "#claim=";

/** The token in what a person pasted: the whole claim link, or the token
    alone. "" if there is none. Only a link to the claim page itself counts,
    so a look-alike host never has its fragment taken for a token. */
export function parseClaim(input: unknown): string {
  if (typeof input !== "string") return "";
  const s = input.trim();
  if (CLAIM_TOKEN.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return "";
  }
  if (url.origin !== CLAIM_ORIGIN || url.pathname !== CLAIM_PAGE_PATH)
    return "";
  const token = url.hash.replace(/^#/, "");
  return CLAIM_TOKEN.test(token) ? token : "";
}

/** The token the licence page was opened with (`#claim=<token>`), or "". */
export function claimFromHash(hash: unknown): string {
  if (typeof hash !== "string" || !hash.startsWith(CLAIM_HASH)) return "";
  const token = hash.slice(CLAIM_HASH.length);
  return CLAIM_TOKEN.test(token) ? token : "";
}

export type RedeemResult =
  | { ok: true; key: string; plan: string }
  | {
      ok: false;
      /** used | expired | superseded | inactive | unknown | school | offline | busy | error */
      reason: string;
      message: string;
    };

const MESSAGES = {
  used: "This link has already been used. If that was not you, write to support@nyuchi.com.",
  expired:
    "This link has expired. Open it again in Chrome and ask for a new one: it is sent to the address the licence is for.",
  superseded:
    "A newer link has been sent for this licence. Use the one in your most recent email.",
  inactive: "This licence is no longer active.",
  unknown: "That is not a link we sent. Check you copied all of it.",
  school:
    "This is a school licence. Whoever bought it sets it up for everyone through the Nyuchi console and Chrome policy, so there is nothing to add here.",
  offline:
    "The licence server could not be reached. Check the connection and try again.",
  busy: "Too many tries from this network. Wait a minute and try again.",
  error: "That did not work. Try again in a few minutes.",
} as const;
type Reason = keyof typeof MESSAGES;
const isReason = (s: unknown): s is Reason =>
  typeof s === "string" && Object.hasOwn(MESSAGES, s);

/** Ask the licence server for the key a claim link gives. Never throws.
    The link is used up only when the answer carries the key. */
export async function redeemClaim(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RedeemResult> {
  if (!CLAIM_TOKEN.test(token))
    return { ok: false, reason: "unknown", message: MESSAGES.unknown };
  let res: Response;
  try {
    res = await fetchImpl(CLAIM_REDEEM_URL, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
      /* text/plain makes this a "simple" request, so Chrome sends no CORS
         preflight. Cloudflare's managed rules challenge OPTIONS requests
         on nyuchi.com, which a preflight cannot pass. The server reads the
         body as JSON whatever its content type. */
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ token }),
    });
  } catch {
    return { ok: false, reason: "offline", message: MESSAGES.offline };
  }
  let body: { key?: unknown; plan?: unknown; state?: unknown; code?: unknown };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    body = {};
  }
  if (res.ok && typeof body.key === "string" && body.key)
    return {
      ok: true,
      key: body.key,
      plan: typeof body.plan === "string" ? body.plan : "",
    };
  const reason: Reason =
    body.code === "school_licence"
      ? "school"
      : isReason(body.state)
        ? body.state
        : res.status === 429
          ? "busy"
          : "error";
  return { ok: false, reason, message: MESSAGES[reason] };
}
