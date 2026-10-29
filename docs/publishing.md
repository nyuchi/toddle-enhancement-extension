# Publishing the extension

What was done, in order, to get the first version onto the Chrome Web Store,
and where each thing lives.

> **Done, and kept for the record.** The extension is live in the store
> (item `ofliokikjmkkdkinbdnadbjjdmkjdjfi`); 0.7.1 was the first published
> version. Releases now go through `staging` and `main` automatically:
> see [RELEASING.md](../RELEASING.md). This page is still the reference for
> the listing, the privacy answers and screenshots, and for starting again
> from nothing (a new listing or a new licence keypair).

Step 1 blocks everything after it. The rest is mostly waiting on other people.

---

## Where everything is

| What                                        | Where                                                               |
| ------------------------------------------- | ------------------------------------------------------------------- |
| Listing copy (name, descriptions, category) | `store/listing.md`                                                  |
| Promo tiles, ready to upload                | `store/promo-small-440x280.jpg`, `store/promo-marquee-1400x560.jpg` |
| Icon                                        | `icons/icon128.png`                                                 |
| Screenshot capture script                   | `npm run shots` → `store/src/capture.mjs`                           |
| Screenshot validator                        | `npm run shots:check` → `store/src/check-shots.mjs`                 |
| Screenshots you capture                     | `store/screenshots/` (gitignored — see below)                       |
| Privacy-tab answers                         | `store/listing.md`, "Privacy tab answers"                           |
| Licence key tooling                         | `scripts/licence/keygen.mjs`                                        |
| Built package                               | `dist/toddle-enhancement-extension-<version>.zip`                   |
| Everything only you can do                  | `docs/launch-checklist.md`                                          |

`store/screenshots/` is deliberately not in git: even a test class carries a
name, and those files go to Google, not to a repository.

---

## 1. Generate the licence keypair — before anything else

```sh
node scripts/licence/keygen.mjs --new-keypair
```

**Nothing else should happen until this is done.** If you publish a package
built on the placeholder key, every licence you later sell is rejected on every
machine that installed it, and the fix costs a full store review cycle.

The build already refuses to let this happen quietly. `npm run build` prints a
**DO NOT UPLOAD** banner and records `"licenceKey": "placeholder"` in
`dist/build.json` while the placeholder is still in place. If you see that
banner, stop.

- **Private half** → the `LICENCE_PRIVATE_KEY` repository secret, **and**
  somewhere you will not lose it. Lose it and no licence can ever be reissued,
  for anyone, ever.
- **Public half** → replaces the placeholder in `src/lib/licence.ts`.

Verify before moving on:

```sh
node scripts/check-licence-key.mjs   # must exit 0
npm run build                        # must NOT print the banner
```

## 2. Bump the version and merge

In the same commit that replaces the key, set `manifest.json` to **`0.7.1`**.

`v0.7.0` is already tagged, so leaving the version alone means the release job
sees an existing tag and does nothing. The version in `manifest.json` is what
cuts a release.

That merge produces a real release rather than a prerelease, and the store step
will attempt to publish — harmlessly skipping until the `CWS_*` secrets exist,
which is fine, because this first upload is by hand.

## 3. Register as a developer — US$5, about ten minutes

[Developer dashboard](https://chrome.google.com/webstore/devconsole)

**Register as Nyuchi, not your personal Google account.** A listing cannot be
moved between accounts later without republishing under a new extension ID,
which orphans every install you have by then.

## 4. Use it against a real gradebook

The most important item here, and the one nothing automated can do for you.

```sh
npm run build
```

Then unzip `dist/*.zip` and load that folder unpacked in Chrome
(`chrome://extensions` → Developer mode → Load unpacked), and use it on a real
class. Loading the repository folder itself also works once `npm run build`
has written `build/`: the extension's own pages and the script that runs on
Toddle, built from `src/` by Vite+ (see [development.md](development.md)).

This extension reads an interface Toddle does not publish and does not
guarantee. CI can tell you the package is well-formed; only a real gradebook
tells you it works. Remove any older copy of the extension first — two copies
share message tags and fight each other.

Exercise the flag switch specifically, and check the Attendance and Class
portfolio views, not just the gradebook.

## 5. Screenshots

```sh
npm run build        # the exact package the store will receive
npm run shots        # opens Chrome with it loaded, captures at 1280x800
npm run shots:check  # size, format, alpha, file size
```

`npm run shots` unpacks the built zip and loads _that_, not `src/` — so a file
missing from the package shows up now rather than in review.

Rules that matter more than they sound:

- Use a **test or demo class**, never a live one.
- Turn the flag switch **on** before capturing, so no student flag is in a
  public image.
- Grey out student names and the school name afterwards. A store listing is
  public and permanent.
- The store takes 1280×800 or 640×400 exactly, with no alpha channel.
  `shots:check` reads the file headers and tells you before Google does.

Good set, in order: the gradebook with columns expanded; one assessment expanded
via the chevron; the flag switch off versus on; the Excel export.

## 6. Create the listing

The Chrome Web Store API can update an existing item but **cannot create one**,
so this first upload is manual. Every release after it can be automatic.

**+ New item** → upload `dist/toddle-enhancement-extension-0.7.1.zip`.

Then fill in the listing from `store/listing.md`:

- **Category: Workflow & Planning.** Not Education — reviewers read Education as
  student-facing content and flag the mismatch.
- Support email: `support@nyuchi.com`
- Homepage / support URL:
  `https://learning.nyuchi.com/toddle-enhancement-extension`
- Privacy policy URL: `https://learning.nyuchi.com/legal/privacy`

## 7. The privacy tab

**More submissions are rejected here than anywhere else.** The answers are
written out in `store/listing.md` ("Privacy tab answers") and they match what the code
actually does:

- **Single purpose** — one sentence, already drafted
- **`storage` justification** — remembers the switch preferences and the licence key, nothing else
- **Background worker** — opens the extension's own welcome and licence
  pages, once a day, while a licence key is stored, fetches the signed
  list of revoked keys (a plain GET carrying nothing), and, from 0.12.0,
  opens the licence page with a claim link's token when the licence
  server's claim page (the one `externally_connectable` match) hands one over
- **Host permission** (`web.toddleapp.com`) — why it needs exactly that and
  nothing more
- **Remote code: No**
- **Data collection: tick "Personally identifiable information" and "Personal
  communications" only**, for the optional feedback form (an email only if
  typed, and the message). Nothing else; wording in `store/listing.md`. A
  Toddle compatibility report (0.12.0) goes through the same form, only on
  the teacher's click or opt-in, and holds masked page structure only: no
  new category, but say so in the disclosure text (it is in `store/listing.md`).

Then certify compliance and submit. Review takes hours to days.

## 8. Once it is live

- [x] Add `CWS_EXTENSION_ID` (the item id from the dashboard URL) as a
      repository variable. The release notes start pointing teachers at the store
      with a one-click install link as soon as it exists.
- [x] Automate future publishes (Chrome Web Store API v2, a service account,
      no stored keys): follow "Configuring the Chrome Web Store channel" in
      `RELEASING.md`.
- [ ] Repoint the learning site's download link from GitHub releases to the
      store listing.
- [x] Write a `0.7.1` section in `CHANGELOG.md`. Release notes are read from it;
      without one, the release gets a generic one-line body, which is what
      happened to v0.7.0.

---

## If something goes wrong

**Rejected for the privacy tab.** Almost always the host-permission
justification or a data-collection box ticked that should not be. Re-read the
privacy answers in `store/listing.md`.

**Rejected for screenshots.** Run `npm run shots:check` — it catches wrong
dimensions and alpha channels, the two most common causes.

**The release job did not cut a release.** On `main`: check `manifest.json`
was bumped and that the version has no GitHub release yet; the job log says
which. A staging patch is cut by the schedule, not by a merge: see
[RELEASING.md](../RELEASING.md).

**The release cut but was marked prerelease.** The licence key is still the
placeholder. Go back to step 1.
