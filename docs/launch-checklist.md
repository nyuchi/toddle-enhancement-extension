# Launch checklist — what only you can do

Everything in this list needs a human with an account, a card, or a legal
opinion. Everything _not_ in this list is either already done or is mine to
build — this file lists your side, plus the few things I owe you so the
whole launch reads as one list.

Where things stand on **2 October 2026**: the extension is live on the Chrome
Web Store, 0.8.2 is in review, the licence server is deployed, and the launch
content is in draft. What is left is a short sequence, then housekeeping.
Since then, releases have moved to the staging flow (patches as GitHub
releases only, a minor from `main` to the store): see
[RELEASING.md](../RELEASING.md).

---

## Now → launch

In order. Each step waits for the one before it.

| #   | Step                                   | You                                                      | Me (Claude)                                                             |
| --- | -------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | 0.8.2 approved in the Chrome Web Store | Click **Publish** in the dashboard (releases are staged) | —                                                                       |
| 2   | Legal pages go live                    | Merge learning PR #54 once 0.8.2 is live                 | Keep the PR green and current until then                                |
| 3   | Help centre                            | Read the drafts; say go                                  | Finish the Intercom article drafts, then publish them                   |
| 4   | Blog                                   | Read the drafts; say go                                  | Publish the Sanity posts                                                |
| 5   | Social                                 | Approve the drafts                                       | Schedule the Buffer/Postiz posts                                        |
| 6   | Store listing screenshots              | Upload them in the store dashboard                       | Capture fresh masked 0.8.2 screenshots for the store, Sanity and social |

Screenshot capture (step 6) is happening now and does not have to wait — only
the store upload does, so the listing never shows a version teachers cannot
install yet.

## Outstanding, not blocking launch

Yours:

- [x] Decide what an organisation gets: **one key per school email domain.**
      Anyone signed in to Toddle at that domain is covered (exact match, no
      subdomains); a school can have more than one domain on its key; the
      seat number is informational and not enforced. See
      [section 3](#3-selling-it).
- [ ] Delete three stale remote branches: `claude/menu-brand-feedback`,
      `claude/onboarding`, `claude/store-frames` (or tell me to)

Mine:

- [x] Add a manual "publish an existing release to the store"
      `workflow_dispatch` to the release workflow: done, the
      `republish_store` option (RELEASING.md, "Retrying the store step").
- [ ] Update console-rs for the licence API: it no longer returns keys (they
      are stored only as hashes), and there is a new send endpoint.
- [ ] Fix the `observability.issue_detection` warning in the licence
      server's `wrangler.jsonc`.

---

## 1. Distribution — decided: the Chrome Web Store

- [x] **Chrome Web Store**, extension id `ofliokikjmkkdkinbdnadbjjdmkjdjfi`.
      The self-hosted CRX channel was not taken up (see [Done](#done)).

## 2. Chrome Web Store

### 2a–2b. Register and create the listing — done

- [x] Developer account registered as Nyuchi
- [x] Listing created by hand; category **Workflow & Planning**, support
      email `support@nyuchi.com`, homepage
      `https://learning.nyuchi.com/toddle-enhancement-extension`
- [x] **0.7.1** was the first published version
- [x] **0.8.1** was submitted and then cancelled: the security review's
      findings are fixed in 0.8.2, so it was not worth a review cycle
- [ ] **0.8.2** uploaded by hand and **in review now** → step 1 above

### 2c. Graphics

| Asset              | Size                | Status                                |
| ------------------ | ------------------- | ------------------------------------- |
| Icon               | 128×128             | ✅ `icons/icon128.png`                |
| Small promo tile   | 440×280             | ✅ `store/promo-small-440x280.jpg`    |
| Marquee promo tile | 1400×560            | ✅ `store/promo-marquee-1400x560.jpg` |
| Screenshots (1–5)  | 1280×800 or 640×400 | 🔄 fresh 0.8.2 set being captured     |

The 0.8.2 set has to show the new student sidebar, the Now card and the class
view, so the earlier shots are out of date. The mechanics have not changed:

```sh
npm run build          # the package the store will receive
npm run shots          # opens Chrome with it loaded, captures at 1280x800
npm run shots:check    # size, format, alpha, file size
```

`store/screenshots/` is gitignored: even a test class can carry a name, and
those files go to the store, not to git. Before any of them goes up:

- [ ] Use a **test or demo class**, not a live one
- [ ] Flags concealed (Show student flags off), so no student flag is visible in a public image
- [ ] Every image checked for student names, photos and email addresses — a
      store listing is public and permanent
- [ ] **24-bit PNG or JPEG with no alpha channel** — the store rejects
      transparency

### 2d. Privacy tab — done

- [x] Single purpose, `storage` and host-permission justifications, remote
      code **No**, data collection, policy certification. Re-check the data
      answers whenever what the extension sends changes — as of 0.8.2 that
      is the optional feedback form and, while a licence key is stored, one
      plain daily GET of the signed revocation list; from 0.12.0 also one
      POST of a claim link's token when a teacher opens the link from their
      licence email, and `externally_connectable` for the claim page (see
      the README's "A closed loop"). Since 0.12.0 a Toddle compatibility
      report also goes through the feedback form, only on the teacher's click
      or opt-in, with masked page structure and no personal data: the
      disclosure text in `store/listing.md` says so; re-paste it on the
      0.12.0 submission.

### 2e. Automatic publishing — done

- [x] Chrome Web Store API v2, signed in as a service account through
      Workload Identity Federation — no key or refresh token stored. The
      repository variables are set, with `CWS_PUBLISH_TARGET=staged`, so a
      version that passes review waits for you to press Publish. See
      `RELEASING.md`.
- [x] A failed store upload can be retried: Release → Run workflow with
      `republish_store`.
- [x] Patches are official GitHub releases, cut on each merge into
      `staging` (`staging-version.yml`). They do not go to the store; the
      minor from `main` does.

---

## 3. Selling it

Decided, built and deployed. See [licensing.md](licensing.md).

|                        |                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| Individual             | US$5 / year, key bound to the buyer's email                                                                   |
| Organisation           | US$149.99 / year, one key bound to the school's domain(s)                                                     |
| Store                  | Buy Me a Coffee (shop items)                                                                                  |
| Payments               | Card, via Buy Me a Coffee's Stripe                                                                            |
| Key delivery           | Automatic, nyuchi-licence-server (`licenses.nyuchi.com`)                                                      |
| Free without a licence | concealing student flags, My classes filter                                                                   |
| Needs a licence        | gradebook columns, Excel and CSV export, student sidebar, primary teacher names, Attendance dashboard details |

- [x] Licence keypair generated; the private half is the
      `LICENCE_PRIVATE_KEY` secret, the real public key is in
      `src/lib/licence.ts`
- [x] Buy Me a Coffee shop items at US$5 and US$149.99; the organisation item
      asks for the school name, which is stored with the licence
- [x] Keys reach the buyer automatically:
      [nyuchi-licence-server](https://github.com/nyuchi/nyuchi-licence-server)
      takes Buy Me a Coffee's webhook, mints the key and emails it within a
      minute
- [x] Licence server hardened and deployed (2 October 2026, `dca6f8f`):
  - security review fixes;
  - keys stored only as hashes;
  - keys bound to the buyer's email (individual) or the school's domain
    (organisation);
  - organisation orders from free-mail addresses held for an admin to check;
  - a price check on every order;
  - refunds recorded;
  - the signed `/v1/revocations` list, which 0.8.2 checks once a day.
- [x] D1 migrations 0002–0004 applied, after a backup
- [x] One key per organisation, bound to the school's email domain(s) —
      decided, see "Outstanding" above

One thing to weigh before launch: **US$5 a year is below the cost of
supporting it.** Payment fees on a $5 transaction are a meaningful percentage,
and a single support email costs more than the licence earns. That is a fine
trade if the individual tier exists to get the extension into staffrooms so
schools buy the US$149.99 tier — but price it as marketing, not as revenue, and
make the organisation tier the one you actually sell.

## 4. Legal and support pages

- [x] Written, on the learning site in **PR #54**: privacy, cookies, data
      handling, student privacy (FERPA/COPPA), vulnerability disclosure,
      notice, accessibility, security, and terms (under Zimbabwe law), with a
      DPA offered on request
- [x] Reviewed by you on 2 October 2026 — fine as written
- [x] Contacts: privacy `privacy@nyuchi.com`, support `support@nyuchi.com`
- [ ] Merge PR #54 once 0.8.2 is approved and live → step 2 above

---

## 5. Making this repository private

Still your call. Two things break when you do, both fixable — tell me when you
flip it and I will change the links in the same change:

1. **"Source on GitHub" links stop working**, on the product page and in the
   README.
2. **Release-page links stop working.** Install already goes through the Web
   Store, so this only affects anything that still points at GitHub releases.

- [ ] Decided when to flip it
- [ ] Told me, so I can repoint the links

---

## 6. Intercom help centre

- [ ] Articles drafted (in progress) → published at step 3 above
- [ ] Confirm the public help centre URL, so it can go in the Web Store
      listing and the site footer
- [ ] Decide whether the Intercom messenger goes on the learning site (it is a
      third-party script, so it changes the Content-Security-Policy and the
      privacy policy — tell me and I will handle both properly rather than
      bolting it on)

Articles, in the order a confused teacher needs them:

1. Installing the extension
2. Concealing student flags before you share your screen
3. Reading the expanded gradebook columns
4. Exporting the gradebook to Excel (or CSV)
5. "The toolbar has disappeared" — what to do when Toddle changes
6. What the extension can and cannot see (the one you will forward to IT)

---

## 7. Before every release

- [ ] **Load the built extension unpacked and use it against a real
      gradebook.** Nothing in CI can tell you whether it still works — it
      rides on Toddle's internal API, which has no published contract. This is
      the single most important item on this page.
- [ ] Remove any older copy of the extension first. Two copies share message
      tags and fight each other.
- [ ] Conceal flags (Show student flags off) and check the gradebook, the
      student sidebar (and its Show flags, for one student only), and the
      Attendance and Class portfolio views
- [ ] For a staging patch: after the merge, run **Staging release** on
      `staging`, then load the release's zip unpacked and test it.
- [ ] For a minor into `main`: confirm `manifest.json` holds the next
      minor and `CHANGELOG.md` its section. A merge that leaves the version
      unchanged releases nothing.

---

## Done

Kept short, for the record:

- **Self-hosted CRX channel** — offered as an alternative to the store and not
  taken up. The release workflow still builds a signed CRX and Pages update
  host if `CRX_PRIVATE_KEY` is ever set; nothing depends on it.
- **Shopify** — products were created as drafts on Tukmart by Nyuchi
  (`TEE-IND-1Y`, `TEE-ORG-1Y`), then superseded by Buy Me a Coffee shop items
  on 30 September 2026. They stay in draft; Paynow was never connected.
- **Placeholder licence key** — the release gate held back the store until the
  real public key replaced it. It has; 0.7.0 was the last prerelease cut on
  the placeholder.
- **First manual upload** — 0.7.1, by hand, which is how the listing was
  created.
