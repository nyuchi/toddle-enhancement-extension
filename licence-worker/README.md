# nyuchi-licences

Issues Toddle Enhancement Extension licence keys automatically when someone
buys one on Buy Me a Coffee.

```text
Buy Me a Coffee ──extra_purchase.created──▶ nyuchi-licences (Cloudflare Worker)
                                              ├─ checks the webhook signature
                                              ├─ mints the key, checks it verifies
                                              ├─ records it in D1 (nyuchi-licences)
                                              └─ emails it through Resend
```

A key minted here is byte-for-byte the same format as one from
`scripts/licence/keygen.mjs`, and the tests prove it in both directions.

## What is already done

- The D1 database `nyuchi-licences` exists in the Nyuchi Web Services account,
  with the schema from `schema.sql` applied. Its id is in `wrangler.jsonc`.
- `notifications.nyuchi.com` is verified in Resend, so mail can go out from
  `licences@notifications.nyuchi.com`, with replies to `support@nyuchi.com`.
- The Buy Me a Coffee products are mapped in `wrangler.jsonc` (`PRODUCTS`):
  `581737` → individual, `581738` → org.

## Setting it up — once

Run these in your own terminal, from this folder. Three of them ask you to
paste a secret. Paste it at the prompt, never on the command line, so it does
not land in your shell history.

1. **Sign in to Cloudflare.**

   ```sh
   cd ~/GitHub/nyuchi/toddle-enhancement-extension/licence-worker
   npx wrangler login
   ```

2. **The licence private key**, the same one you stored as the GitHub secret:

   ```sh
   npx wrangler secret put LICENCE_PRIVATE_KEY
   ```

3. **A Resend API key.** In Resend, create a key with _sending access_ only,
   restricted to `notifications.nyuchi.com`, then:

   ```sh
   npx wrangler secret put RESEND_API_KEY
   ```

4. **Deploy.**

   ```sh
   npx wrangler deploy
   ```

   It prints the Worker's address, for example
   `https://nyuchi-licences.<your-subdomain>.workers.dev`. Check it is alive:
   `/health` should return `{"ok":true}`.

5. **Create the webhook in Buy Me a Coffee.** Go to Integrations → Webhooks →
   Create, then enter:
   - **Name:** Licence keys
   - **Endpoint URL:** `https://nyuchi-licences.<your-subdomain>.workers.dev/webhooks/bmc`
   - **Events:** _Extra purchased_ and _Extra refunded_

6. **The webhook's signing secret.** Buy Me a Coffee shows it on the webhook's
   details page:

   ```sh
   npx wrangler secret put BMC_WEBHOOK_SECRET
   ```

   Until this is set, every delivery is refused, so nothing can be issued by
   mistake in between.

7. **Send a test event.** On the webhook's page, click _Send test event_ →
   _Extra purchased_. Test events mint a real key and check it against the
   extension's public key, but store nothing and email nobody. The response
   in _Event deliveries_ should read `"verified": true`. If it says `false`,
   the private key in step 2 is not the one the extension was built with.
   Nothing will be sent until that is fixed.

## How it behaves

- **Retries are safe.** Each delivery attempt gets a new `event_id`, so orders
  are recorded against the purchase (`data.id`) and the item (`extras[].id`)
  instead. A retry finds the key it already minted and never makes a second.
- **Email failures are retried.** If Resend does not accept the email, the
  Worker answers 5xx and Buy Me a Coffee tries again, up to four more times,
  resending the same key. Buy Me a Coffee turns a webhook off after 10 failures
  in a row and emails you when it does.
- **Individual licences** go to the address the buyer typed in answer to the
  product question, if it is an email address. Otherwise they go to the
  address that paid.
- **Organisation licences** go to the address that paid. The answer, which
  names the school and roughly how many teachers, is recorded, and a number
  in it becomes the key's seat count.
- **Refunds** mark the licence `refunded` in D1. The key itself keeps working
  until it expires, because keys are checked offline. The refund policy says
  so.

## Looking a key up

For "I lost my key" emails:

```sh
npx wrangler d1 execute nyuchi-licences --remote \
  --command "SELECT plan, licence_key, expires_at, status FROM licences WHERE email = 'teacher@school.org'"
```

## Tests

```sh
npm run test:worker     # from the repository root; also part of npm test
```

The tests use a throwaway keypair. They cover the key format against
`keygen.mjs` in both directions, signature rejection, a live purchase, retries,
email failure then recovery, test events, a mismatched private key, refunds,
and ignored events.
