# Architecture

How the Toddle Enhancement Extension is built: what runs where, how the
parts talk to each other, and where the trust boundaries are. For what each
feature does, see the [README](../README.md); for what is read from Toddle,
[toddle-data-fields.md](toddle-data-fields.md).

## The pieces, and where each runs

A Chrome MV3 extension. Everything that touches Toddle runs on
`https://web.toddleapp.com/*` only, in one of two worlds:

- **MAIN** (the page's own JavaScript world) is needed to reach what only
  the page holds: Toddle's sign-in on its own requests, React's props, the
  gradebook's canvas grid, Toddle's store. Any script on the page can see and
  tamper with this world, so code here trusts nothing it did not capture
  itself before Toddle's scripts ran.
- **ISOLATED** (the extension's own world for the page) shares the DOM but
  not JavaScript objects. It can use `chrome.storage`; it never sees Toddle's
  sign-in.

| File                      | World     | Runs at | Job                                                                                                                               |
| ------------------------- | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `src/queries.js`          | both      | start   | Every query the extension may send, and `allowed()`, the gate that checks one before it is sent                                   |
| `src/hook.js`             | MAIN      | start   | Wraps `fetch`: the query channel, the write block, the gradebook grid patch                                                       |
| `src/flags-page.js`       | MAIN      | start   | Empties flags out of canvas cells before they are painted                                                                         |
| `src/page-settings.js`    | MAIN      | start   | `TEE_FEATURES`: is a feature switched on, and licensed, for this page                                                             |
| `src/roster.js`           | MAIN      | start   | A student's classes and a class's teachers, through the query channel; cached briefly                                             |
| `src/courses-page.js`     | MAIN      | start   | Home page: My classes filter, teacher names                                                                                       |
| `src/attendance-page.js`  | MAIN      | start   | Attendance dashboard: year group, class now, block                                                                                |
| `src/student-sidebar.js`  | MAIN      | start   | The student sidebar: one panel on every page                                                                                      |
| `src/settings.js`         | ISOLATED  | start   | The switches and their defaults, defined once                                                                                     |
| `src/licence.js`          | ISOLATED  | start   | Offline licence check (Ed25519)                                                                                                   |
| `src/settings-bridge.js`  | ISOLATED  | start   | Carries switches and licence state into the page                                                                                  |
| `src/gradebook-core.js`   | ISOLATED  | idle    | Pure rules for the gradebook (what is open, filters, CSV cells, grade colours), tested in node                                    |
| `src/content.js`          | ISOLATED  | idle    | The gradebook toolbar, columns, table view and CSV                                                                                |
| `build/content/toddle.js` | ISOLATED  | idle    | The rebuilt features (`app/content/toddle.tsx`): the flags switch in Toddle's header (React, closed shadow root); DOM flag hiding |
| `src/background.js`       | worker    | —       | Opens the welcome and licence pages; the daily cancelled-key check                                                                |
| `app/pages/menu.html`     | extension | —       | The toolbar menu: switches, licence state, feedback (React, built to `build/`)                                                    |
| `app/pages/options.html`  | extension | —       | The licence page (React, built to `build/`)                                                                                       |
| `app/pages/welcome.html`  | extension | —       | The welcome page: on install, and after a licence is activated (React, built to `build/`)                                         |

Permissions: `storage`, and the Toddle host. Nothing else.

## How the parts talk

```
 extension pages ── chrome.storage ──► settings-bridge.js (ISOLATED)
                                              │  window.postMessage, with a nonce
                                              ▼
                                   page-settings.js (MAIN) ──► features read TEE_FEATURES
 content.js (ISOLATED) ── window.postMessage ──► hook.js (MAIN) ── fetch ──► Toddle GraphQL
          ▲                                          │
          └──────────── answers, on a private channel┘
```

### Switches and licence: storage → page

The toolbar menu writes `teeSettings` (and flags' own `gbxHideFlags`) to
`chrome.storage.local`. `settings-bridge.js` reads them, checks the licence,
and hands the result to the page world with a per-load nonce; the page
world keeps a copy in `localStorage` (`tee-settings`) so a feature can decide
before the bridge has spoken. A page script can write that copy, so the copy
can only ever switch things **off**: a licensed feature is on only when the
authenticated message says so (test: "a page script cannot switch on a
licensed feature").

The master switch (`enabled`) is checked before anything else
(`TEESettings.switchedOn`, `TEE_FEATURES.on`): off is off, including for
free features.

### Reading Toddle: the query channel

Toddle's web app talks to `…toddleapp.com/graphql` with the teacher's
session. `hook.js` wraps `window.fetch` at `document_start`, before Toddle's
scripts, and:

1. remembers the endpoint and the sign-in headers Toddle sends, inside its
   own closure (never on `window`, never in storage);
2. runs a query for the extension's other scripts only if `allowed()` in
   `queries.js` matches it exactly, with the right variables, to Toddle's own
   API host; the built-ins the gate uses are captured before any page script
   runs, so a page script cannot loosen it by replacing `String.prototype` or
   `URL`;
3. refuses Toddle's write operations made through it: the extension cannot
   change Toddle.

Answers go back on a private channel, not on `window` for any listener.

Two of Toddle's own requests are also extended in flight
(`courses-page.js`: `getCoursesFeed`; `attendance-page.js`:
`getStudentTabsAllAttendanceDetails`): fields are added to the query and
removed from the answer before Toddle's app sees it. Toddle's own requests
are otherwise passed through untouched, and none is blocked.

### The gradebook

Toddle draws the gradebook body on a `<canvas>` (glide-data-grid); the header
is a DOM table. The README's [How it works](../README.md#how-it-works)
covers the patch in detail. In short:

1. `hook.js` captures Toddle's own `getGradebookAssignments` answer: the
   assessments, in the order shown.
2. When a teacher expands a tool, `content.js` asks for that assessment once
   (`gbxAssessment`), parses it into columns, and sends the cells to
   `hook.js` (`GBX_SET_GRID`).
3. `hook.js` patches the grid's `DataEditor` render: it splices the extra
   columns in, answers `getCellContent` for them, and translates every
   index-based callback so Toddle's own columns keep working.
4. If the canvas will not take the columns, `content.js` shows the same data
   as a table under the toolbar.

**Cell colour is the submission status**, always, as everywhere in Toddle's
gradebook. A rubric level or grade whose grade scale has a colour set in
Toddle sits in a **badge** of that colour inside the cell: drawn on the canvas
by a custom cell renderer added beside Toddle's own (`BADGE` in `hook.js`),
and as a `<span class="gbx-badge">` in the table. The colour comes from
Toddle (`GradeScaleValue.color`), is accepted only as `#rgb`/`#rrggbb`
(`GBXCore.gradeColour`), and the badge's text is dark or white by contrast
(`GBXCore.inkOn`). No level, descriptor or colour is defined in the
extension. If Toddle refuses the `color` field, the query is sent once more
without it (`GRADEBOOK_PLAIN`) and cells show plain text.

### The student sidebar

Its icons are Toddle's own, drawn live: Toddle's webpack runtime runs the
callback of a chunk pushed onto its chunk list with its module loader; the
sidebar finds the module that exports Toddle's icons by reading the module
factories' source (no other module is run), calls an icon for its element
tree, and keeps only SVG drawing elements and attributes with literal values
(`iconShape`), which it then creates itself. Nothing from the page is parsed
as markup. Without the module, the sidebar's own glyphs stand.

`student-sidebar.js` takes over a plain click on a student (an avatar, a
profile link, the gradebook's student column, the attendance dashboard) and
opens one panel. A modified click (Cmd, Ctrl, Shift, middle) stays Toddle's.
A click is only taken over when the panel can actually open: otherwise the
link is left alone, so a school whose set-up cannot be read still reaches the
profile.

Data comes from `roster.js` (`teeStudentRoster`, `teeClassTeachers`) and the
sidebar's own day, homeroom and flags queries. The timetable is optional:
where it cannot be read, the profile, classes, contacts and the profile link
still work.

Messaging a person uses Toddle's own chat: two of Toddle's own store actions
(`SET_MESSAGING_USER_ID`, `SET_GLOBAL_TRAY_RETRACTED_STATE`), only on a
person's click (`chatFromClick` refuses synthetic events). A class's teacher
group is email only. A `mailto:` link that opens nothing (no email app set up)
copies the addresses and says so.

### Licences

Checked offline in the browser: an Ed25519 signature over the licence
(person or organisation, domains, expiry) against a public key built into the
extension, and the signed-in Toddle account's email against the licence. The
private key never exists in this repository or its CI. Once a day, while a key
is stored, the background worker fetches Nyuchi's signed list of cancelled
keys (no key, no identifier in the request). See
[licensing.md](licensing.md).

## Security model

- **Closed loop.** Two outside destinations, both carrying no Toddle data:
  the feedback form (on Send) and the cancelled-key list (a GET). Enforced by
  `test/closed-loop.test.mjs` (permissions, URLs, listeners, queries, the
  feedback form's fields) and by the end-to-end run, which records every
  request the browser makes.
- **No markup from data.** No file sets `innerHTML` except to fixed SVG
  constants on an allowlist (`test/security.test.mjs`). Toddle's rich text is
  read in an inert document.
- **The page is hostile.** MAIN-world code captures its built-ins first,
  answers queries on transferred ports (no page listener can overhear them),
  and accepts settings only with the bridge's per-load secret. That secret
  stops page scripts that are not listening, not one that is: what the page
  world can and cannot promise is set out in
  [security-review.md](security-review.md#what-the-page-world-cannot-promise).
  The rebuild moves decisions and UI out of it.
- **What ships is checked as it ships.** `test/bundle.test.mjs` reads the
  built bundles (React and every package included), not only the source.
- The latest review and its regression tests:
  [security-review.md](security-review.md). Reporting:
  [SECURITY.md](../SECURITY.md).

## Tests

| Command       | What it runs                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`    | Manifest checks, syntax, unit tests (`test/*.test.mjs`), the closed-loop and security guardrails, and every query against the schema rules Toddle has enforced |
| `npm run e2e` | The built extension in Chromium, driven on a stand-in Toddle (`e2e/toddle.mjs`), with the network recorded                                                     |

The stand-in pages copy exactly the Toddle markup, props and answers the
extension relies on. When Toddle changes one, change it there first, see the
end-to-end run fail, then fix the extension. Locally,
`CHROMIUM_PATH=/path/to/chromium npm run e2e` runs against a browser already
installed.

## Releasing

Pull requests merge into `staging` with their changelog notes. A scheduled
check paces patches to the Chrome Web Store's review: when work is lined up,
the last patch is 48 hours old and the store is free, it tags `staging` as the
next patch, builds it with the tag's version, attaches it to an official
GitHub release (not a pre-release) and stages it in the store. Maintainers are told to test it once it is
approved, and publish it. A minor is released from `main` and published. See
[RELEASING.md](../RELEASING.md).
