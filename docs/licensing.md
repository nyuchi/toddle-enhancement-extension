# Licensing

| Plan         | Price            | Who                                                 |
| ------------ | ---------------- | --------------------------------------------------- |
| Individual   | US$5 / year      | one teacher, bound to their email                   |
| Organisation | US$149.99 / year | a school: one key for everyone at its email domains |

An organisation licence is **one key per school**, bound to the school's email
domain or domains. Anyone signed in to Toddle with an address at one of those
domains is covered; the match is exact, so subdomains are not. A school with
more than one domain has them all on the same key. The seat number recorded on
an order (`--seats`) is for our records only and is not enforced.

**An organisation key is deployed by the school's IT admin, as Chrome policy,
and only that way.** IT sets the `licenceKey` policy for the extension in
Google Admin (or the Windows registry, or a macOS profile:
[enterprise-deploy.md](enterprise-deploy.md#licences-for-a-school)). Chrome
puts it in the extension's managed storage (`chrome.storage.managed`, schema
`managed_schema.json`), which only policy can write. The key is not handed to
teachers: the extension refuses an organisation key pasted into its licence
box ("This is a school licence…") and removes one stored by an earlier
version, from this browser and from the Chrome account's synced copy. An
individual key is pasted by its teacher, as before.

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
{ "v": 1, "sub": "teacher@school.org", "plan": "individual", "iat": …, "exp": …,
  "bind": { "email": "teacher@school.org" } }
```

`bind` ties the key to its holder: an individual key to an email
(`{ "email": … }`, normalised NFKC, lower case, ASCII only), an organisation key
to the school's email domains (`{ "domains": ["school.org", …] }`). The extension
compares it with the email of the account signed in to Toddle: an individual
key must match exactly, an organisation key must match the email's domain
exactly (any case; no subdomains). Until a Toddle page has been seen, the key
counts as valid but not yet confirmed. Keys without `bind` (issued before it)
keep working until they expire.

The extension carries the public half of the keypair and verifies the signature
locally. **Checking a key never contacts a server.**

### The key in use

`src/lib/licence.ts` decides which key counts (`effectiveKey`): a non-empty
`licenceKey` in `chrome.storage.managed` wins over a key typed here (or synced
from another device). Where managed storage is missing, empty or fails to read
(a browser no one manages), the typed key is used. The licence follows changes
to managed storage as they arrive (`chrome.storage.onChanged`, area
`managed`). A key from policy is checked exactly as a typed one is: signature,
expiry, `bind` and revocation. The licence and welcome pages show it as
**Provided by your school**, with the plan, who it is for and when it ends,
and never show the key or offer to replace or remove it. Anyone with access to
`chrome://policy` on a managed device can read it, which is acceptable because
it only works for the school's own domains.

### Revocation

Once a day, and only while there is a key (set by policy, or stored), the
background worker fetches
`https://licenses.nyuchi.com/v1/revocations`: a plain GET carrying nothing (no
key, no identifier, no cookies, no query string). The answer is

```json
{ "payload": "<base64url of JSON>", "sig": "<base64url Ed25519 signature>" }
```

where the signature is over the `payload` string as sent (as for keys), made
with the licence keypair, and the payload is
`{ "typ": "tee-revocations", "iat": <seconds>, "revoked": ["<SHA-256 hex of a key>", …] }`.
The extension keeps a list only if the signature checks out, `typ` is
`tee-revocations`, `iat` is no more than 30 days old and no more than 5 minutes
in the future, and it is newer than the list already kept. The key in use (the school's
key from policy included) stops working if its SHA-256 is on the list, and the
licence page says so.

The extension keeps only the result, never the list: `{ revoked, iat, checkedAt, sha }`,
`sha` being the SHA-256 of the key the result is about, so a result about one
key (a typed one) is never applied to another (the school's, newly set by
policy). A newly entered or newly set key is checked within minutes (at most
once every 5 minutes). If the server cannot be reached, or the list is bad, the last result stands.
That fails open, deliberately: a school's network outage must not lock out
teachers who have paid. Rotating the keypair still invalidates every
outstanding key, so it remains a last resort.

### This is billing, not enforcement

A browser extension cannot be made piracy-proof. The code runs on the user's
machine, `src/lib/licence.ts` is readable, and anyone determined can defeat it in
an afternoon. What this buys is an honest, auditable answer for a school that
_wants_ to pay and needs an invoice — and a record of who has paid.

Do not spend effort hardening it. Spend it on the product.

## What is gated

The `FREE` and `LICENSED` maps in `src/lib/licence.ts` decide; the feature
registry (`src/features/registry.ts`) records each feature's tier.

| Feature                      | Without a licence |
| ---------------------------- | ----------------- |
| Concealing student flags     | **works**         |
| My classes filter            | **works**         |
| Gradebook columns            | needs a licence   |
| Excel and CSV export         | needs a licence   |
| Student sidebar              | needs a licence   |
| Primary teacher names        | needs a licence   |
| Attendance dashboard details | needs a licence   |

The flag switch is free deliberately. It is the part that protects a student,
and putting a price on that would be the wrong thing to do — quite apart from
it being the feature that gets the extension installed and talked about.

If `src/lib/licence.ts` fails to load at all, every licensed feature stays
locked, in the gradebook toolbar (`src/features/gradebook/gate.ts`) and in Toddle's page (the
sidebar, teacher names, the Attendance dashboard details), and the free
features keep working. The page-world features stay off until the extension
says a licence is valid; how far that holds against a script in Toddle's own
page is set out in
[what the page world cannot promise](security-review.md#what-the-page-world-cannot-promise).

## Issuing keys

Generate the keypair once:

```sh
node scripts/licence/keygen.mjs --new-keypair
```

- **Private half** → the `LICENCE_PRIVATE_KEY` secret, both here (for manual
  issues) and on the nyuchi-licence-server Worker (for sales). Losing it means
  you can issue no more keys; leaking it means anyone can mint them. Rotating
  it means updating both, and shipping the new public half.
- **Public half** → `LICENCE_PUBLIC_KEY` in `src/lib/licence.ts`. Safe to ship.

Sales are issued by the Worker; issue by hand only for exceptions (a gift, a
replacement for a changed address, a school that adds a second domain):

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

Builds `build/content/start.js` (which installs `src/lib/licence.ts` as
`TEELicence`), serves it over `127.0.0.1` and drives a real Chromium through
six cases: valid individual, valid organisation, expired, forged (plan upgraded
in the payload), garbage, empty; then that an organisation key typed in is
refused and not stored, and that one from managed storage is the key in use.
Node's crypto is not the implementation that has to work — Ed25519 in
WebCrypto only arrived in Chrome 137. The end-to-end run (`npm run e2e`) sets
the school's key as real Chrome policy for its test build where it can write
`/etc/chromium/policies/managed` (CI makes it writable), and skips that part
elsewhere.

## Privacy

The key holds the licensee's email. An individual key is stored in
`chrome.storage.local`, and in `chrome.storage.sync`, so it follows the user's
own Chrome account to their other computers. A school's key is read from
`chrome.storage.managed`, where the school's own Chrome policy put it, and is
not copied anywhere. That is Chrome's sync, under the user's account. The
extension **never sends it** to Nyuchi or anyone else: verification is a
local signature check. So a licence adds nothing to what the extension
sends. (The only data that can leave is
feedback a teacher chooses to send from the toolbar menu; the daily
revocation check is a GET that carries nothing. See the Chrome Web Store
privacy answers in `store/listing.md`.)

Nyuchi holds the purchaser's email because they bought something, the way any
shop does. That belongs in the privacy policy under the purchase, not under the
extension.
