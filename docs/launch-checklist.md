# Launch checklist — what only you can do

Everything in this list needs a human with an account, a card, or a legal
opinion. Everything _not_ in this list is either already done or is mine to
build — this file only lists your side.

Work top to bottom. Section 1 blocks section 2; the rest can happen in
parallel.

---

## 1. Decide the distribution model first

This one decision changes several later steps, so make it before doing
anything else.

|              | Chrome Web Store                    | Self-hosted CRX                          |
| ------------ | ----------------------------------- | ---------------------------------------- |
| Who it suits | individual teachers, any school     | one school's IT pushing it to staff      |
| Install      | one click                           | Google Admin console force-install       |
| Updates      | automatic                           | automatic (Chrome polls every few hours) |
| Review queue | hours to days per release           | none                                     |
| Cost         | US$5 one-off developer registration | none                                     |
| Extension ID | assigned by Google                  | derived from your signing key            |

They produce **different extension IDs** and are separate installations —
never ask one person to run both.

**If you are selling this, the Web Store is the route.** Self-hosting has no
purchase flow and assumes the school already trusts you enough to give you a
policy slot.

- [ ] Decided: Web Store / self-hosted / both

---

## 2. Chrome Web Store

### 2a. Register (once, ~10 minutes)

- [ ] Go to the [developer dashboard](https://chrome.google.com/webstore/devconsole)
- [ ] Pay the **US$5 one-off** developer registration fee
- [ ] Register as **Nyuchi**, not a personal account — a listing cannot be
      transferred between accounts later without re-publishing under a new ID

### 2b. Create the listing (once, by hand)

The API can update an existing item but **cannot create one**, so the first
upload is manual. After that every release is automatic.

- [ ] Build the package: `npm run build` → `dist/toddle-enhancement-extension-<version>.zip`
- [ ] **＋ New item** → upload that zip
- [ ] Fill in the listing (draft copy is in `store/listing.md` — edit freely)
- [ ] Support email: `support@nyuchi.com`
- [ ] Support/homepage URL: `https://learning.nyuchi.com/toddle-enhancement-extension`
- [ ] Category: **Workflow & Planning** (not Education — that category is
      mostly student-facing content, and reviewers read it as a mismatch)

### 2c. Graphics

| Asset              | Size                | Status                                |
| ------------------ | ------------------- | ------------------------------------- |
| Icon               | 128×128             | ✅ `icons/icon128.png`                |
| Small promo tile   | 440×280             | ✅ `store/promo-small-440x280.png`    |
| Marquee promo tile | 1400×560            | ✅ `store/promo-marquee-1400x560.png` |
| Screenshots (1–5)  | 1280×800 or 640×400 | ❌ **you**                            |

**The screenshots have to be real, and I cannot take them** — I have no access
to a Toddle gradebook. A mocked-up one would also be the wrong thing to put in
a store listing.

When you capture them:

Two scripts do the mechanical parts, so the only judgement left is what to
grey out:

```sh
npm run build          # the package the store will receive
npm run shots          # opens Chrome with it loaded, captures at 1280x800
npm run shots:check    # size, format, alpha, file size
```

`npm run shots` unpacks the built zip and loads THAT, not `src/` — so a file
missing from the package shows up now rather than in review. It captures the
five shots in `store/src/shots.json` and writes JPEG, which cannot carry an
alpha channel at all. `store/screenshots/` is gitignored: even a test class can
carry a name, and those files go to the store, not to git.

- [ ] Use a **test or demo class**, not a live one
- [ ] Turn the flag switch **on** before capturing, so no student flag is
      visible in a public image
- [ ] Check every screenshot for student names, photos and email addresses —
      a store listing is public and permanent
- [ ] Export as **24-bit PNG or JPEG with no alpha channel** — the store
      rejects transparency
- [ ] Suggested set, in order: the gradebook with columns expanded; one
      assessment expanded via the chevron; the flag switch off vs on; the CSV
      export

### 2d. Privacy tab

Reviewers reject more submissions here than anywhere else. Answers that match
what the extension actually does:

- [ ] **Single purpose**: "Expands assessment rubrics in the Toddle gradebook
      into per-criterion columns, and lets a teacher hide student flags while
      screen-sharing."
- [ ] **`storage` justification**: "Remembers whether the user has turned the
      flag switch on. No other data is stored."
- [ ] **Host permission (`web.toddleapp.com`) justification**: "The extension
      only functions inside the Toddle gradebook, and reads gradebook data
      through Toddle's own API using the session the teacher is already
      signed in with."
- [ ] **Remote code**: **No**
- [ ] **Data collection**: tick **nothing** — it collects none of the
      categories listed
- [ ] Certify it complies with the developer programme policies

### 2e. Wire up automatic publishing

Once the listing exists, releases publish themselves. You need four secrets.

**Decided: upload by hand for the first release.** Automating the publish can
wait until the listing exists and the manual path is understood — a broken
publish pipeline against a listing that has never been through review is two
unknowns at once. Everything below is for later.

A note that matters more with manual upload than with CI: `npm run build` now
prints a **DO NOT UPLOAD** warning and records `"licenceKey": "placeholder"` in
`dist/build.json` while the placeholder key is still in `src/licence.js`. The
release workflow gates on that, but a hand-upload skips the workflow entirely,
so the build itself says it.

- [ ] In [Google Cloud](https://console.cloud.google.com), create a project
- [ ] Enable the **Chrome Web Store API** on it
- [ ] Create an **OAuth client ID**, application type **Desktop app**
- [ ] Generate a refresh token for that client, scoped to
      `https://www.googleapis.com/auth/chromewebstore`
- [ ] Add these as **repository secrets** (Settings → Secrets and variables →
      Actions):

| Secret              | Where it comes from              |
| ------------------- | -------------------------------- |
| `CWS_EXTENSION_ID`  | the item id in the dashboard URL |
| `CWS_CLIENT_ID`     | the OAuth client                 |
| `CWS_CLIENT_SECRET` | that client's secret             |
| `CWS_REFRESH_TOKEN` | the refresh token                |

- [ ] Optional: repository **variable** `CWS_PUBLISH_TARGET` = `trustedTesters`
      to publish to testers instead of everyone

Until these exist the release job skips the store step and still publishes the
GitHub release, so nothing breaks while you work through this.

---

## 3. Self-hosted channel — only if you chose it in section 1

- [ ] Generate the signing key:

  ```sh
  openssl genrsa -out toddle-enhancement-extension.pem 2048
  ```

- [ ] **Store it somewhere you will not lose it.** The extension ID is derived
      from this key. Lose it and every managed install has to be re-pushed
      under a new ID, by hand, by the school's IT.
- [ ] Add the whole PEM as the `CRX_PRIVATE_KEY` repository secret
- [ ] Turn on GitHub Pages: Settings → Pages → Source: **GitHub Actions**

> **Check this before relying on it:** publishing Pages from a **private**
> repository needs a paid plan (Pro, Team or Enterprise). On a free account,
> making this repo private turns the update host off — and with it, automatic
> updates for every managed install. See section 6.

---

## 4. Selling it

Decided, and built. See [licensing.md](licensing.md).

|                        |                                          |
| ---------------------- | ---------------------------------------- |
| Individual             | US$5 / year                              |
| Organisation           | US$49.99 / year, keys issued per teacher |
| Store                  | Buy Me a Coffee (shop items)             |
| Payments               | Card, via Buy Me a Coffee's Stripe       |
| Key delivery           | Automatic, nyuchi-licence-server         |
| Free without a licence | hiding student flags                     |
| Needs a licence        | gradebook columns, CSV export            |

What is left is yours:

- [ ] Generate the licence keypair: `node scripts/licence/keygen.mjs --new-keypair`
- [ ] Store the private half as the `LICENCE_PRIVATE_KEY` secret, somewhere you
      will not lose it
- [ ] Put the public half in `src/licence.js` (replace the placeholder that is
      committed) and release

  Until you do, merging to `main` deliberately cuts **no release**. The gate
  runs `npm run check:licence-key` and stands down with a warning in the run
  log rather than shipping a package that verifies keys nobody can mint. The
  run stays green; nothing goes out. The commit that replaces the key is what
  releases v0.7.0.

- [x] Shopify products created — **both as drafts, so nothing is purchasable
      yet.** Store is _Tukmart by Nyuchi_ (`tukmart.nyuchi.com`), which was
      empty. Individual `TEE-IND-1Y` at US$5.00, Organisation `TEE-ORG-1Y` at
      US$49.99, both marked as not requiring shipping so checkout does not ask a
      teacher for a delivery address for a licence key.
- [x] Storefront question settled: Shopify puts the **company** name on the
      receipt, not the storefront name, so Tukmart and Nyuchi Learning are just
      products under Nyuchi. Nothing to move.
- [x] ~~Connect Paynow, publish the Shopify products~~ — superseded: the
      licences sell as Buy Me a Coffee shop items (2026-09-30); the Shopify
      products are back in draft.
- [x] Capture the school name on an organisation order — the Buy Me a Coffee
      item asks for it, and the answer is stored with the licence.
- [x] How a key reaches the buyer — automatically:
      [nyuchi-licence-server](https://github.com/nyuchi/nyuchi-licence-server)
      takes Buy Me a Coffee's webhook, mints the key and emails it within
      seconds (2026-10-01).
- [ ] Decide what an organisation gets on sign-up — one key for the school, or
      one per teacher. The tooling supports both; per-teacher gives you a
      record of who is using it, one key gives you less admin.

One thing to weigh before launch: **US$5 a year is below the cost of
supporting it.** Payment fees on a $5 transaction are a meaningful percentage,
and a single support email costs more than the licence earns. That is a fine
trade if the individual tier exists to get the extension into staffrooms so
schools buy the $49.99 tier — but price it as marketing, not as revenue, and
make the organisation tier the one you actually sell.

## 5. Legal and support pages

- [ ] Read the privacy policy and terms now published on
      `learning.nyuchi.com`, and get them checked by someone qualified
      before publishing. I can write accurate descriptions of what the
      software does; I cannot give you legal advice, and a privacy policy for
      a product that touches children's education records is exactly the place
      not to take a chatbot's word for it.
- [ ] Confirm the data-protection position you want to claim. Schools will ask
      about **FERPA** (US), **UK GDPR / the DfE's guidance** (UK) and
      **GDPR** (EU). The strongest honest answer is that the extension is not
      a data processor at all — nothing leaves the browser — but you should
      decide whether you are prepared to sign a DPA when a school asks.
- [ ] Decide whether `support@nyuchi.com` is monitored by a person or routed
      into Intercom (see section 7)

---

## 6. Making this repository private

You mentioned rolling the repo back to private. Three things break when you
do, and all three are fixable — but decide before you flip it:

1. **Public download links stop working.** The learning site currently links to
   the GitHub releases page. Once private, that 404s for everyone. _Fix:_ point
   the download at the Web Store listing instead. Tell me when you flip it and
   I will change the links.
2. **"Source on GitHub" links stop working**, on the product page and in the
   README. Same fix.
3. **GitHub Pages may stop**, taking the self-hosted update manifest with it —
   see the note in section 3.

- [ ] Decided when to flip it
- [ ] Told me, so I can repoint the links in the same change

---

## 7. Intercom help centre

I can draft and publish these articles through Intercom; you need to do the
account-side setup.

- [ ] Confirm which Intercom workspace and help centre collection they belong in
- [ ] Confirm the public help centre URL, so it can go in the Web Store listing
      as the support URL and in the site footer
- [ ] Decide whether the Intercom messenger goes on the learning site (it is a
      third-party script, so it changes the Content-Security-Policy and the
      privacy policy — tell me and I will handle both properly rather than
      bolting it on)

Articles I would write first, in the order a confused teacher needs them:

1. Installing the extension
2. Hiding student flags before you share your screen
3. Reading the expanded gradebook columns
4. Exporting to CSV
5. "The toolbar has disappeared" — what to do when Toddle changes
6. What the extension can and cannot see (the one you will forward to IT)

---

## 8. Before the first release goes out

- [ ] **Load the built extension unpacked and use it against a real
      gradebook.** Nothing in CI can tell you whether it still works — it
      rides on Toddle's internal API, which has no published contract. This is
      the single most important item on this page.
- [ ] Remove any older copy of the extension first. Two copies share message
      tags and fight each other.
- [ ] Exercise the flag switch specifically, on the gradebook and on the
      Attendance and Class portfolio views
- [ ] Confirm the version in `manifest.json` is what you want released — the
      version is what cuts the release
