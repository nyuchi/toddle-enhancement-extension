/**
 * Buy Me a Coffee webhooks.
 *
 * Every request carries x-signature-sha256: the hex HMAC-SHA256 of the raw
 * request body, keyed with the webhook's signing secret. Verify it against the
 * body exactly as received — before parsing, since re-serialised JSON would
 * not hash the same — and reject anything that does not match. Without this
 * check, anyone who found the URL could mint licence keys by posting a fake
 * purchase.
 *
 * Reference: https://help.buymeacoffee.com/en/articles/15743173
 */

function hex(bytes) {
  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Constant-time string comparison, so timing reveals nothing about a near miss. */
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sign(rawBody, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)),
  );
}

export async function verifySignature(rawBody, signature, secret) {
  if (!secret) throw new Error("BMC_WEBHOOK_SECRET is not set");
  if (!signature) return false;
  return safeEqual(
    await sign(rawBody, secret),
    String(signature).trim().toLowerCase(),
  );
}

/**
 * Pull the licence orders out of an extra_purchase payload. One order per shop
 * item that is a licence product; anything else in the cart is ignored.
 *
 * @param {object} data   the webhook's `data`
 * @param {Record<string, "individual"|"org">} products  BMC extra id → plan
 */
export function licenceOrders(data, products) {
  const email = String(data?.supporter_email || "").trim();
  return (data?.extras || [])
    .filter((item) => products[String(item.id)])
    .map((item) => {
      const plan = products[String(item.id)];
      const answer = String((item.question_answers || [])[0] || "").trim();
      return {
        purchaseId: String(data.id),
        extraId: String(item.id),
        plan,
        /* Individual: the question asks which email to issue to, blank meaning
           the purchase email. Organisation: the answer names the school and a
           rough head-count, so it is recorded, never used as the address. */
        email: plan === "individual" && isEmail(answer) ? answer : email,
        purchaseEmail: email,
        answer,
        seats: plan === "org" ? seatsFrom(answer) : undefined,
      };
    });
}

function isEmail(s) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
}

/* "Riverside High, about 60 teachers" → 60. The seat count is informational
   (keys are checked offline and cannot enforce it), so a missing or absurd
   number falls back to 1 rather than failing the order. */
function seatsFrom(answer) {
  const n = Number((String(answer).match(/\d+/) || [])[0]);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : 1;
}
