# Security policy

## Supported versions

| Version         | Supported                                                                                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0.8.2 and later | Yes                                                                                                                         |
| Before 0.8.2    | No. Please update: 0.5.0 to 0.8.1 contain findings fixed in 0.8.2 (see [docs/security-review.md](docs/security-review.md)). |

Chrome updates the extension automatically from the Chrome Web Store. A school
that deploys a pinned version (see [docs/enterprise-deploy.md](docs/enterprise-deploy.md))
should move to the current one.

## Reporting a vulnerability

Email **<security@nyuchi.com>** with the subject **"Security"**. Please include:

- the extension version (toolbar menu, or `chrome://extensions`);
- what an attacker could do, and from where (a script in Toddle's page, another
  website, another extension, a crafted Toddle response);
- the steps or a proof of concept that shows it;
- whether you have told anyone else, and any disclosure date you have in mind.

Please do not include real student data in a report.

What we do:

- acknowledge the report within **3 working days**;
- confirm or rule it out, and tell you which, within **10 working days**;
- ship a fix to the Chrome Web Store within **7 days** for a critical or high
  finding, **30 days** for medium, and in the next release for low; and tell
  you when it is out;
- credit you in the release notes and the review document, if you wish.

There is no bug bounty.

Good-faith research is welcome. If you act in good faith, avoid harm to
students, schools and Toddle, use only your own account and test data, and give
us reasonable time to fix before you publish, we will not pursue or support any
action against you for that research.

Toddle itself is not ours: a vulnerability in Toddle should go to Toddle.

## Security model, in brief

**Where it runs.** On `https://web.toddleapp.com/*` only. The manifest asks for
two things: `storage`, and host access to Toddle's site. There are no other
permissions and no `web_accessible_resources`, and Chrome's default
extension content security policy is not loosened. `externally_connectable`
names one page and no extension: the licence server's claim page
(`https://licenses.nyuchi.com/claim*`, 0.12.0 and later).

**The background worker** does five things and nothing else: it opens the
extension's own pages (the welcome page once, on install, and again when a
licence is activated; the licence page when the extension's own gradebook
toolbar asks), acting only on messages from the extension itself; and, at
most once a day and only while a licence key is stored, it fetches the
signed list of revoked licence keys (below); and when the claim page hands
it a claim link's token (checked: that page's origin and path, and the
token's exact shape) it opens the extension's own licence page with it,
and answers `{ok}` and nothing else.

**A closed loop.** The extension reads from Toddle and sends nothing anywhere
else.

- It reads Toddle only through one channel (`src/page-world/hook.js`), with the session the
  teacher is already signed in with, and only the read-only GraphQL queries
  listed in `src/page-world/queries.js`, matched word for word, with variables of the
  exact expected shape. Anything else, including any mutation, is refused.
- Every request goes to Toddle's own API host, checked again immediately before
  each send.
- It never writes to Toddle.
- There are three outside connections, and nothing from Toddle goes to any:
  - **A claim link** (0.12.0 and later): licence emails carry a one-time
    link, never a key. When a person opens it and clicks **Add it to
    Chrome**, the licence page sends the link's token, and nothing else, in
    one `POST` to `https://licenses.nyuchi.com/v1/claims/redeem` (no
    cookies, no referrer), and activates the key that comes back exactly as
    a typed one. The link works once, for 72 hours; the server keeps only
    its hash.
  - **The feedback form** in the toolbar menu, which sends only when a person
    presses Send, and only what they typed plus the version number.
  - **The revocation list**: at most once a day, and only while a licence key
    is stored, the background worker sends a plain `GET` to
    `https://licenses.nyuchi.com/v1/revocations`. The request carries nothing:
    no key, no identifier, no cookies (`credentials: "omit"`), no query string,
    no referrer. As with any request, Nyuchi's host (Cloudflare) sees the
    browser's IP address. The answer is a list of SHA-256 hashes of revoked
    keys, signed with the licence key pair; it is kept only if the signature
    checks out, it says what it is (`typ`), it is no more than 30 days old and
    not from the future (5 minutes' allowance), and it is newer than the one
    already kept. If the server cannot be reached, or the list is bad, the last
    good result stands. This fails open on purpose: a school's network outage
    never locks teachers out of a licence they paid for.

**What is stored.** In `chrome.storage.local`: the switch settings; the
licence key, if one was entered (checked by a local signature check, never
sent to Nyuchi; also kept in `chrome.storage.sync`, which Chrome carries to the
teacher's other computers on the same Chrome account, unless policy turns sync
off); the email of the Toddle account last seen, to check who a licence is
for; and the result of the last revocation check: `{revoked, iat, checkedAt, sha}` (whether the key in use is revoked, the date of the list, when it was checked, and the SHA-256 of the key it is about), never the list itself. A school's licence key set by Chrome policy is read from `chrome.storage.managed` and not copied anywhere; an organisation key is accepted only that way. In Toddle's own `localStorage`: a mirror of the switch settings, the
flags choice, whether the My classes filter is chosen, and the academic year
Toddle is showing. No student data is
stored anywhere. Student and class data read from Toddle is held in the tab's
memory only, reused for at most 5 minutes, and is gone when the tab is closed
or reloaded. A student's day is kept for the tab, by student and date, shown
again while a fresh copy is asked for (every 2 minutes while it is on
screen). The sidebar asks Toddle for a student's flags each time it opens,
and drops them when it closes.

**Concealing flags changes what is seen, not what is read or kept.** The
extension never hides Toddle's own flags or its student popover, except in
the gradebook grid, which is drawn without flag icons while flags are
concealed. A teacher can choose to conceal flags for a shared screen: each
becomes a faint grey smudge, with no colour, and no words, icon or count
that can be read from across a room, and nothing a pointer, focus or click
does on the page brings it back. A smudge still shows that a student has a
flag. The one way to see a student's flags while they are concealed is the
student sidebar's Show flags, a person's click, for the student open in it,
until the sidebar closes or moves on; it is never saved. The flags are still
on the page and in Toddle's data, so concealing does not protect them from
anyone at the keyboard, or from a script in Toddle's page.

**The code that runs in Toddle's page.** Part of the extension must run in
Toddle's own page (the "page world"), where Toddle's scripts also run. That
code is protected as far as a page allows:

- its public objects are frozen and non-writable;
- answers to its queries travel on a private `MessageChannel`, never broadcast,
  so no other script can read them; a script already listening in the page
  can still answer the roster's in their place (below);
- the sidebar, the gradebook and the home page each talk to their part in
  the page on a `MessageChannel` of their own, handed over before any of
  Toddle's scripts run, never on the window, so a script that comes later
  can neither hear them nor answer for them; a script that was in the page
  before them can still take one (below);
- what the query channel uses to send and answer is taken before any page
  script runs, so a page that later replaces `JSON`, `Promise`,
  `MessagePort` or `Object.prototype` methods cannot change what is sent to
  Toddle or read what comes back;
- the query gate uses built-ins captured before any page script runs, and
  hand-written checks, so a page that replaces `RegExp`, `String` or `Array`
  methods cannot widen it;
- messages that change which licensed features run carry a per-page-load
  secret, which stops scripts that are not listening for it; a script
  already listening in the page can read it (below). Student flags on
  Toddle's canvas grid are told on a private channel instead, handed over
  before Toddle's own scripts run, so nothing about them goes on the window;
- message buttons act on real clicks only;
- Toddle's rich text is read as text in an inert document, never as markup, and
  CSV exports cannot start a spreadsheet formula, and an Excel export holds
  no formula at all (every text is an inline string).

**Who a licence is for.** A key can name who it is for (`bind`): an
individual key the buyer's email, an organisation key the school's email
domains. Where it does, that is compared
with the email of the account signed in to Toddle, which the page-world code
reads from Toddle's own page and hands to the extension's isolated world on
a private channel when asked; only a plain address is kept. A licence for another
account leaves the licensed features off and says so. Until a Toddle page has
been seen the licence counts as valid but not yet confirmed. Keys without
`bind` (issued before it, or by a tool that does not add it) work for any
account until they expire. A script in Toddle's page could
make the extension believe another account is signed in, but only in that
browser: it could unlock nothing anyone else uses, and lock only itself out.

**The honest limit.** Any script running in Toddle's page has the signed-in
teacher's access to Toddle whether or not the extension is installed, because
it runs with Toddle's own origin and session. Toddle does not send a content
security policy. The extension cannot make Toddle's page safer than Toddle
makes it; what it does is make sure it adds nothing such a script could use
that it did not already have, and that it widens no access.

In particular, a script that is already listening in Toddle's page when the
extension starts can:

- answer one of the extension's queries before Toddle does, so the extension
  shows that script's data instead of Toddle's (the roster's, asked on the
  window; for the sidebar's and the gradebook's own channels, only a script
  that was in the window before the extension started);
- take the home page's private channel, which the extension hands its page
  code before Toddle's own scripts run (a script that comes later cannot),
  and so show a wrong teacher's name, as text, offer "My classes" where it
  should not, or hand Toddle a course list of its own (as it could by
  wrapping Toddle's requests itself).

It cannot read the extension's query answers, reach its storage or settings
pages, or send anything anywhere it could not already reach. The fix is moving
the remaining logic out of the page world, which the rebuild is doing
([what the page world cannot promise](docs/security-review.md#what-the-page-world-cannot-promise)).

## How this is tested

- **Closed-loop tests** (`test/closed-loop.test.mjs`): permissions and host
  access; no `web_accessible_resources`; the background worker's exact APIs and
  listeners; no network or storage side doors (`XMLHttpRequest`, `WebSocket`,
  `sendBeacon`, `eval`, cookies, IndexedDB…); every `fetch` in the code listed
  and reviewed; every URL Toddle's or Nyuchi's; the feedback form's exact
  fields; every message listener checks its source; every query text pinned
  word for word and its variables shape-checked; only Toddle's two chat actions
  ever dispatched to Toddle's store.
- **Security regression tests** (`test/security.test.mjs`): one or more per
  finding of the review below, each failing on the code as it was before the
  fix.
- **End-to-end** (`npm run e2e`): the real extension in Chromium against a
  stand-in Toddle; a network recorder fails the run on any request outside
  Toddle; page-script attacks (forged queries, overheard answers, forged
  settings, forged flag messages) are attempted and must fail.
- **Built bundles** (`test/bundle.test.mjs`): the code that ships, React and
  every package included, read as built: no `eval`, one `fetch`, known
  addresses only, closed shadow roots, no inline script.
- **Release gating**: CI runs `npm test`, the lint (warnings fail) and the
  e2e run on every pull request
  (`.github/workflows/ci.yml`); the release workflow runs both again and stops
  before anything is published if either fails
  (`.github/workflows/release.yml`, [RELEASING.md](RELEASING.md)).

The adversarial reviews (1 and 6 October 2026):
[docs/security-review.md](docs/security-review.md). The security model in
detail (worlds, closed shadow roots, nonces, permissions):
[docs/architecture.md](docs/architecture.md#security-model).
