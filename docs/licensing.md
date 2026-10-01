# Licensing

| Plan         | Price           | Who                               |
| ------------ | --------------- | --------------------------------- |
| Individual   | US$5 / year     | one teacher                       |
| Organisation | US$49.99 / year | a school, keys issued per teacher |

Sold through [Buy Me a Coffee](https://buymeacoffee.com/bryany) (card payments
via Stripe). Keys are issued automatically, within seconds of a purchase, by
[nyuchi-licence-server](https://github.com/nyuchi/nyuchi-licence-server), a
Cloudflare Worker that receives Buy Me a Coffee's webhook, mints the key and
emails it. Support and key reissues: `support@nyuchi.com`.

## What a key is

A **signed statement**, not a database row:

```
TEE1.<base64url payload>.<base64url Ed25519 signature>
```

The payload says who it is for, what plan, and when it expires:

```json
{ "v": 1, "sub": "teacher@school.org", "plan": "individual", "iat": …, "exp": … }
```

The extension carries the public half of the keypair and verifies the signature
locally. **It never contacts a licence server.**

### Why not a licence server

Because the extension's central claim is that it sends nothing anywhere on its
own (the only exception is feedback a teacher chooses to send), and a
licence server would throw that away — every teacher's browser calling us on a
schedule — in exchange for revocation it barely needs. An annual key expires on
its own, so the worst case for a leaked key is bounded at a year.

It also means the extension keeps working on a bad connection, which is the
situation the schools this is built for are actually in.

The trade is real and worth stating: **a key cannot be revoked before it
expires.** If a key leaks, it works until its expiry date. Rotating the keypair
invalidates _every_ outstanding key, so it is a last resort, not a remedy.

### This is billing, not enforcement

A browser extension cannot be made piracy-proof. The code runs on the user's
machine, `src/licence.js` is readable, and anyone determined can defeat it in
an afternoon. What this buys is an honest, auditable answer for a school that
_wants_ to pay and needs an invoice — and a record of who has paid.

Do not spend effort hardening it. Spend it on the product.

## What is gated

| Feature              | Without a licence |
| -------------------- | ----------------- |
| Hiding student flags | **works**         |
| Gradebook columns    | needs a licence   |
| CSV export           | needs a licence   |

The flag switch is free deliberately. It is the part that protects a student,
and putting a price on that would be the wrong thing to do — quite apart from
it being the feature that gets the extension installed and talked about.

If `src/licence.js` fails to load at all, **everything unlocks**. A teacher
losing a feature they paid for is a worse failure than a teacher getting one
they did not.

## Issuing keys

Generate the keypair once:

```sh
node scripts/licence/keygen.mjs --new-keypair
```

- **Private half** → the `LICENCE_PRIVATE_KEY` secret, both here (for manual
  issues) and on the nyuchi-licence-server Worker (for sales). Losing it means
  you can issue no more keys; leaking it means anyone can mint them. Rotating
  it means updating both, and shipping the new public half.
- **Public half** → `LICENCE_PUBLIC_KEY` in `src/licence.js`. Safe to ship.

Sales are issued by the Worker; issue by hand only for exceptions (a gift, a
replacement for a changed address, the extra teachers on a multi-licence
order):

```sh
export LICENCE_PRIVATE_KEY=…
node scripts/licence/keygen.mjs --issue --email teacher@school.org --plan individual
node scripts/licence/keygen.mjs --issue --email it@school.org --plan org --seats 60
```

Check one a customer is having trouble with:

```sh
LICENCE_PUBLIC_KEY=… node scripts/licence/keygen.mjs --verify TEE1.…
```

## Testing

```sh
npm run test:licence
```

Serves `src/licence.js` over `127.0.0.1` and drives a real Chromium through
six cases: valid individual, valid organisation, expired, forged (plan upgraded
in the payload), garbage, empty. Node's crypto is not the implementation that
has to work — Ed25519 in WebCrypto only arrived in Chrome 137.

## Privacy

The key holds the licensee's email and is stored in `chrome.storage.local`. It
is **never transmitted**: verification is a local signature check. So a licence
adds nothing to what the extension sends. (Since 0.8.1 the only data that can
leave is feedback a teacher chooses to send from the toolbar menu; see the
Chrome Web Store privacy answers in `store/listing.md`.)

Nyuchi holds the purchaser's email because they bought something, the way any
shop does. That belongs in the privacy policy under the purchase, not under the
extension.
