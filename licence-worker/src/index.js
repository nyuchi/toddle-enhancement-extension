/**
 * nyuchi-licences — issues Toddle Enhancement Extension licence keys.
 *
 *   Buy Me a Coffee ──extra_purchase.created──▶ this Worker
 *     1. verify x-signature-sha256 against the raw body
 *     2. find the licence items in the order (by BMC extra id)
 *     3. mint a key per item, and verify it against the extension's public key
 *     4. record it in D1, keyed on the purchase — never on event_id, which is
 *        new on every retry and would mint a second key each time
 *     5. email it through Resend
 *
 * Failure policy: anything that means the customer did not get their key
 * returns a 5xx, so Buy Me a Coffee retries (up to four more times). A retry
 * finds the stored key and resends it; it never mints another. Anything that
 * is not ours to act on — a bad signature, an unrelated event, a non-licence
 * product — returns 4xx or 200 so it is not retried pointlessly.
 *
 * Environment (see wrangler.jsonc):
 *   DB                   D1 binding, schema in schema.sql
 *   LICENCE_PRIVATE_KEY  secret — Ed25519 seed, base64url
 *   BMC_WEBHOOK_SECRET   secret — the webhook's signing secret
 *   RESEND_API_KEY       secret
 *   LICENCE_PUBLIC_KEY   var — must equal LICENCE_PUBLIC_KEY in src/licence.js
 *   PRODUCTS             var — JSON map of BMC extra id → plan
 *   MAIL_FROM, MAIL_REPLY_TO
 */
import { licenceOrders, verifySignature } from "./bmc.js";
import { mint, verify } from "./licence.js";
import { licenceEmail } from "./email.js";

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health")
      return json({ ok: true });
    if (request.method === "POST" && url.pathname === "/webhooks/bmc")
      return handleBmc(request, env);
    return json({ error: "not found" }, 404);
  },
};

export async function handleBmc(request, env, deps = {}) {
  const send = deps.send || sendEmail;
  const raw = await request.text();

  if (
    !(await verifySignature(
      raw,
      request.headers.get("x-signature-sha256"),
      env.BMC_WEBHOOK_SECRET,
    ))
  ) {
    return json({ error: "bad signature" }, 401);
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "not json" }, 400);
  }

  const products = JSON.parse(env.PRODUCTS || "{}");

  if (event.type === "extra_purchase.refunded") {
    if (event.live_mode === false)
      return json({ test: true, type: event.type });
    const res = await env.DB.prepare(
      "UPDATE licences SET status = 'refunded', refunded_at = ?1 WHERE purchase_id = ?2",
    )
      .bind(Math.floor(Date.now() / 1000), String(event.data?.id))
      .run();
    return json({ refunded: res.meta?.changes ?? 0 });
  }

  if (event.type !== "extra_purchase.created")
    return json({ ignored: event.type });

  const orders = licenceOrders(event.data, products);
  if (!orders.length) return json({ ignored: "no licence items" });
  if (event.data?.status && event.data.status !== "succeeded") {
    return json({ ignored: `status ${event.data.status}` });
  }

  /* Dashboard test events carry made-up buyers. Mint and verify for real —
     that exercises the private key, the public key and the product map — but
     store nothing and email no one. The result shows in the delivery log. */
  if (event.live_mode === false) {
    const results = [];
    for (const order of orders) {
      const { key, payload } = await mint(order, env.LICENCE_PRIVATE_KEY);
      const check = await verify(key, env.LICENCE_PUBLIC_KEY);
      results.push({ plan: order.plan, sub: payload.sub, verified: check.ok });
    }
    return json({ test: true, results });
  }

  const results = [];
  for (const order of orders) {
    const existing = await env.DB.prepare(
      "SELECT licence_key, email, plan, expires_at, emailed_at FROM licences WHERE purchase_id = ?1 AND extra_id = ?2",
    )
      .bind(order.purchaseId, order.extraId)
      .first();

    let record = existing;
    if (!record) {
      const { key, payload } = await mint(order, env.LICENCE_PRIVATE_KEY);

      /* Never mail a key the extension would reject. If this fails, the
         private key in the secret does not match the public key the extension
         ships — a configuration fault, so fail loudly and let BMC retry after
         it is fixed. */
      const check = await verify(key, env.LICENCE_PUBLIC_KEY);
      if (!check.ok) {
        console.error("minted key failed self-check", check.reason);
        return json({ error: "key self-check failed" }, 500);
      }

      await env.DB.prepare(
        `INSERT INTO licences
           (purchase_id, extra_id, plan, email, purchase_email, seats, answer, licence_key, issued_at, expires_at, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'issued')
         ON CONFLICT (purchase_id, extra_id) DO NOTHING`,
      )
        .bind(
          order.purchaseId,
          order.extraId,
          order.plan,
          payload.sub,
          order.purchaseEmail,
          order.seats ?? null,
          order.answer || null,
          key,
          payload.iat,
          payload.exp,
        )
        .run();

      /* Re-read rather than trust our own insert: if two deliveries raced,
         the first write wins and both send that same key. */
      record = await env.DB.prepare(
        "SELECT licence_key, email, plan, expires_at, emailed_at FROM licences WHERE purchase_id = ?1 AND extra_id = ?2",
      )
        .bind(order.purchaseId, order.extraId)
        .first();
    }

    if (!record.emailed_at) {
      const mail = licenceEmail({
        key: record.licence_key,
        plan: record.plan,
        expires: new Date(record.expires_at * 1000),
      });
      const sent = await send(env, { to: record.email, ...mail });
      if (!sent.ok) {
        console.error("email failed", sent.status);
        return json({ error: "email failed" }, 502);
      }
      await env.DB.prepare(
        "UPDATE licences SET emailed_at = ?1 WHERE purchase_id = ?2 AND extra_id = ?3",
      )
        .bind(Math.floor(Date.now() / 1000), order.purchaseId, order.extraId)
        .run();
    }
    results.push({ plan: record.plan, emailed: true });
  }

  return json({ issued: results });
}

async function sendEmail(env, { to, subject, text, html }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [to],
      reply_to: env.MAIL_REPLY_TO,
      subject,
      text,
      html,
    }),
  });
  return { ok: res.ok, status: res.status };
}
