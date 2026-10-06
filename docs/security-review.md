# Security reviews

Two adversarial reviews of the extension, with their findings, fixes and
regression tests: the first, of 1 October 2026, below; the second, of 6
October 2026, on the rebuild's first steps,
[further down](#review-of-6-october-2026-084-the-rebuilds-first-steps).
The security model they test is set out in
[architecture.md](architecture.md#security-model); the policy and how to
report a vulnerability are in [SECURITY.md](../SECURITY.md).

**1 October 2026.** An adversarial review of the extension at commit `ff8ece3` (0.8.2 in
development), with proofs of concept that drove the real extension in Chromium
and the page-world code in a VM. Every vulnerability below (1 to 11, and the hardening row) is fixed in **0.8.2**; row 12 is a verification note, not a vulnerability.

## Scope and threat model

Everything the extension ships: the content scripts in both worlds, the
background worker, the toolbar menu, the licence and welcome pages, and the
manifest.

The attackers considered:

1. **A malicious third-party script in Toddle's page**: an analytics or support
   widget gone bad, an injected script. It runs with Toddle's origin, after the
   extension's own document-start scripts, and can read and write the DOM,
   `localStorage`, post window messages, and replace JavaScript built-ins.
2. **A malicious website** the teacher visits in another tab, which may try to
   frame or probe the extension's pages.
3. **Another extension** installed in the same browser.
4. **A compromised or crafted Toddle API response**: text from Toddle (rubric
   labels, comments, names) that contains markup or spreadsheet formulas.

Not in scope: Toddle's own security, and an attacker who already controls the
teacher's computer.

## Method

Reading every file for trust boundaries (window messages, `localStorage`,
`fetch` wrappers, the query gate, every place text from Toddle reaches the
DOM or a file), then writing a proof of concept for each suspected weakness:
browser-driven for the gradebook XSS and the sign-in token, VM-driven for the
page-world logic.

## Findings

| #   | Severity                                 | Finding                                                                                                                                                                                                                                                      | Fix (0.8.2)                                                                                                                                                                                                                                                                 | Regression test                                                                                                                                                          |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | High                                     | **Stored XSS in the gradebook.** `stripHtml()` in `content.js` parsed Toddle's rich text (rubric descriptor labels, single-point rubric responses, remark messages) by setting `innerHTML` on a detached element; an `<img onerror>` in that text still ran. | Rich text is read with `DOMParser` into an inert document (`GBXCore.textFromHtml`). No file sets `innerHTML` except to four fixed SVG string constants.                                                                                                                     | `test/security.test.mjs`: "finding 1: no file writes markup it did not write itself (innerHTML allowlist)", "finding 1: Toddle's rich text is read in an inert document" |
| 2   | High                                     | **CSV formula injection.** A cell starting `=`, `+`, `-`, `@`, tab or return was exported as is; a spreadsheet would run it (e.g. `=HYPERLINK(…)`).                                                                                                          | `GBXCore.csvCell` prefixes `'` to such a cell before quoting.                                                                                                                                                                                                               | "finding 2: a CSV cell never starts a formula"                                                                                                                           |
| 3   | Medium                                   | **Toddle's sign-in could reach a foreign host.** `hook.js` kept the first GraphQL address as the caller's object (possibly a fake `Request` whose `toString` changed later) and did not re-check it before sending Toddle's headers.                         | The address is normalised once to a plain string (from a string or a real `Request` only), checked, and stored as that string; it is checked again immediately before every send. The same normalisation in the other `fetch` wrappers.                                     | "finding 3: an address that lies about itself is never Toddle's API"; closed-loop "the hook refuses before it sends, and checks the gate on every query"                 |
| 4   | Low                                      | **The query gate depended on mutable built-ins.** After a page replaced `RegExp.prototype.test` (or `Array.prototype.join`), `isToddleGraphql` and `isId` accepted anything.                                                                                 | `queries.js` captures what it uses before any page script runs and checks ids, dates, hosts and paths by hand; query texts are built by plain concatenation.                                                                                                                | "finding 4: the gate holds after a page replaces the built-ins it uses"                                                                                                  |
| 5   | Low                                      | **mailto: injection.** `isEmail` allowed `? & % = , ;`, so `mum@x?bcc=attacker` silently added a recipient.                                                                                                                                                  | A strict address pattern; every `mailto:` is built by `mailtoHref`, with the local part encoded.                                                                                                                                                                            | "finding 5: an address cannot add recipients or headers to a mailto: link"                                                                                               |
| 6   | Low                                      | **Forged or overheard query answers.** Answers were broadcast on the window with their id: a page listener could read every answer, or answer first with forged data that the roster cached.                                                                 | Each question carries a `MessageChannel` port; `hook.js` answers on that port only, and the asker accepts answers only there.                                                                                                                                               | "finding 6: query answers travel on a private channel only"; e2e "a page script hears none of the extension's query answers"                                             |
| 7   | Low                                      | **The roster's cache was writable from the page.** `TEE_ROSTER.rememberClass` was public, so a page could plant a class with a fake primary teacher and email.                                                                                               | Removed from the public API.                                                                                                                                                                                                                                                | "finding 7: the page cannot plant a class in the roster's cache"                                                                                                         |
| 8   | Low (business)                           | **Licensed features switched on from the page.** The page-world feature check trusted the `tee-settings` mirror in `localStorage` and any `TEE_SETTINGS` window message.                                                                                     | The mirror can only turn features off; a feature is on only after the extension's isolated-world bridge says so on this page load, in a message carrying a per-load secret it took from the page before any page script ran.                                                | "finding 8: the page cannot switch a licensed feature on"; e2e "a page script cannot switch on a licensed feature (forged mirror and message), nor show the flags"       |
| 9   | Low                                      | **The licence page was web-accessible**, so a site could frame it (clickjacking) or load it to detect the extension.                                                                                                                                         | No `web_accessible_resources`; the gradebook toolbar asks the background worker, which accepts the request only from the extension itself and opens the licence page. The licence and welcome pages refuse to run inside a frame; removing a licence asks for confirmation. | Closed-loop "no extension page is reachable from a web page", "background.js opens the licence page only when this extension asks"; "finding 9: …refuse to be framed…"   |
| 10  | Info                                     | **A pre-defined `window.TEEQueries` was kept silently.**                                                                                                                                                                                                     | If one exists before ours, it is marked untrusted and the query channel stays shut; every page-world file captures the gate once, at load.                                                                                                                                  | "finding 10: a TEEQueries defined before ours is not trusted", "finding 10 (POC-7): an impostor that also pre-defines the marker as false is still distrusted"           |
| 11  | Info                                     | **Writable grid hooks; flags shown from the page.** `__GBX_CELL_TRANSFORMS` and `__GBX_RERENDER` were writable globals, and any page script could post the message that shows hidden student flags.                                                          | The grid handle is passed privately and removed before any page script runs; the flag message carries a per-load secret known only to the extension.                                                                                                                        | "finding 11: a page script cannot show the hidden flags"                                                                                                                 |
| —   | Hardening                                | Message buttons could be "clicked" by a script.                                                                                                                                                                                                              | They act only on trusted (real) clicks.                                                                                                                                                                                                                                     | "the message buttons act on a person's click only"                                                                                                                       |
| 12  | Info (verification, not a vulnerability) | Toddle's own Timetable tab was captured sending `filterByViewerClassAccess: false` on an admin account; the extension sends the same in `teeStudentDay`.                                                                                                     | Kept exactly as Toddle sends it, pinned in the allowlist (any other value is refused). Not yet confirmed on a teacher account: that needs a live teacher login, which the review did not have.                                                                              | Closed-loop "the day queries: … both timetable models" (the value is pinned)                                                                                             |

## Since the review (still 0.8.2)

- **POC-7**, a bypass of finding 10's first fix, found when the review's proofs
  of concept were run again: fixed as described in row 10, with its own test.
- **Licences are now bound to a person or a school** and **revoked keys are
  checked against a signed list** (see [SECURITY.md](../SECURITY.md)). The
  revocation list is a second outside connection, from the background worker
  only, carrying nothing; `test/closed-loop.test.mjs` allows exactly that one
  `GET` from `background.js` and fails if any other file refers to it;
  `test/licence.test.mjs` checks the request, the signature, the type and age
  rules, that only the result is stored, and that a bad or unreachable list leaves the last result.

## Review of 6 October 2026 (0.8.4, the rebuild's first steps)

A second adversarial review, of everything new since: the extension's own
pages rebuilt in React (`app/pages`), the first rebuilt feature on Toddle's
pages (the flags switch, `build/content/toddle.js`, in a closed shadow root),
the build that makes them, and the new switches. It also re-read the
page-world code against the claims these documents make.

| #   | Severity | Finding                                                                                                                                                                                                                              | Fix                                                                                                                                                                                                                                      | Regression test                                                                                |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 13  | Medium   | **The flags secret on request.** The rebuilt flags code answered a page message ("hello") by sending its state, with the per-load secret in it, so any page script could get the secret whenever it liked.                           | No hello and no reply: the page half always starts first and is told on every change.                                                                                                                                                    | "nothing on the page can make the extension send the flags secret on demand"                   |
| 14  | Medium   | **The signing key reached third-party build code.** Packaging now builds the pages first, and that build (Vite+, Tailwind, their native binaries, every plugin) inherited the release job's environment, `CRX_PRIVATE_KEY` included. | The page build gets an allow-list of variables (`PATH`, `HOME` and the like): no secret, and none added later.                                                                                                                           | `test/build-env.test.mjs`                                                                      |
| 15  | Low      | **DOM clobbering.** The rebuilt script runs after the page is drawn; an element `id="__TEE_TODDLE__"` on Toddle's page made its run-once guard true, and no rebuilt feature started.                                                 | Every run-once guard compares with `true` exactly; every test hook must be a function.                                                                                                                                                   | "run-once guards cannot be tripped by an element on Toddle's page"                             |
| 16  | Low      | **What ships was not scanned.** The tests read the source; the bundles that ship (React, Radix and the rest included) were not checked.                                                                                              | `test/bundle.test.mjs` reads `build/`: no `eval`, cookie, IndexedDB or other channel; one `fetch` in everything (the feedback form, never on Toddle's pages); every address a known one; one shadow root mode, closed; no inline script. | `test/bundle.test.mjs`; app/ also held to the forbidden-API list; no portals on Toddle's pages |
| —   | Info     | Unused dependency (`zod`), a wrong comment in the end-to-end runner, and wording here and in the architecture that claimed more than the page world can hold (below).                                                                | Removed, corrected.                                                                                                                                                                                                                      | —                                                                                              |

Also verified sound: the shipped package (no test files, the real licence key,
shadow roots closed), the manifest (storage and Toddle only, nothing
web-accessible), the built pages (no inline script, the extension's own files
only), the network (two outside requests, as before), and the lockfile (the npm
registry only, every package with an integrity hash).

### What the page world cannot promise

Eight scripts still run in Toddle's own page (the "MAIN world": `hook.js`,
`queries.js`, `roster.js`, `student-sidebar.js`, `courses-page.js`,
`attendance-page.js`, `flags-page.js`, `page-settings.js`), because that is the
only place Toddle's data and React state can be read. Any script on Toddle's
page shares that world. So, stated plainly:

- **The per-load secrets (findings 8 and 11) stop scripts that are not
  listening.** A page script that listens to the window's messages from the
  start can read a message that carries one, and replay it: switch a licensed
  feature on in its own browser, give the licence check another account's
  email, or clear the flags it blurred. It gains no student data by it: it runs on
  Toddle's page with the teacher's session and could read Toddle directly.
- **Query answers (finding 6) cannot be overheard, but can be forged** by a
  page script that answers on the transferred port first: the gradebook could
  be shown wrong figures. CSV cells stay neutralised (finding 2). The same
  holds for the primary teacher on the Attendance dashboard's "Now:" line,
  which comes through the query channel (`teeClassTeachers`): shown as
  text, shape-checked.
- **The trusted-click check on message buttons** stops scripted clicks on our
  buttons; a page script can dispatch to Toddle's store itself in any case.
- **"Before any page script runs" means before Toddle's own scripts.** A
  same-origin opener can reach into a popup it opens on Toddle before the
  popup loads (Chrome keeps the popup's first window and its built-ins), so
  it can be there first: replace the built-ins the page-world code captures,
  listen for the sidebar's private channel, and play its page half. The
  sidebar checks everything it hears again (`page.ts`, `app/toddle/shape.ts`),
  so the most that buys is opening the panel for an id under a name it chose
  (as any page script can with the gradebook's open message, as in 0.8), or
  skewing what the panel shows. Found on 6 October
  2026 in the step 4 review, and confirmed in Chromium. The Attendance
  dashboard's private channel (step 7) is handed over the same way, and has
  the same limit: a script there first could take the page half's port and
  tell the extension's world rows of its own. They are shape-checked
  (`app/toddle/attendance/page-channel.ts`) and drawn as text, and a row is
  only drawn where its avatar's label matches, so the most it buys is a
  wrong year group or class under a name.

- **Blurring student flags is a screen, not a lock.** Since the sidebar
  fixes of 6 October 2026 the extension never hides Toddle's flags or its
  student popover; a teacher can choose to blur them, for a screen shown to
  a class. A blur is only what is seen: the flags are on the page, a page
  script can read them (as it could read Toddle directly) or take the blur
  off. That is no change from hiding, which a page script could also undo.
  For someone watching the screen it is weaker than hiding: a blurred flag
  still shows that a student has flags, how many, and their colour and
  shape. A pointer must rest on a flag for 0.4 seconds to clear it, and the
  sidebar clears one flag at a time, so moving across the screen shows none
  (step 4 sidebar-fixes review, 6 October 2026).
- **"Open in Toddle"** (the sidebar's flags) asks the page half, on the
  private port and after a person's click, to make the hover Toddle opens
  its own student popover on, on Toddle's own photo for that student
  (numeric id only). A page script could make that hover itself; nothing
  new is reachable.
- **The home page's private channel keeps out scripts that come later, not
  one that was there first.** `src/settings-bridge.js` hands the home page
  half (`courses-page.js`) its end of a `MessageChannel` in an event
  dispatched at `document_start`, before Toddle's own scripts run; nothing
  is posted on the window, and the page half takes the first port only and
  stops listening after the first task. (The first version of the rebuilt
  home page posted its port on the window at `document_idle`, where any
  page listener could take it; found in the step 6 review, 6 October 2026.)
  A script that was in the window before the extension's (a same-origin
  opener can be; so can a test harness's init script, and the end-to-end
  run pins that it is) is handed the port too. It could then tell the
  extension's world a wrong state, or take the extension's requests in the
  page half's place. The most that buys: a wrong teacher's name, shown as
  text (the state is checked for shape in `app/toddle/home/page-half.ts`),
  the "My classes" option offered or withdrawn wrongly, or a profile's
  names and a reload of the list that never come. The class ids it hears
  are on Toddle's page already. Whether either feature runs is never
  decided from the page.

None of this lets anything leave the browser, write to Toddle, or reach the
extension's pages, licence key or storage directly. The rebuild
([rebuild-plan.md](rebuild-plan.md)) moves every decision and every piece of
UI out of the page world into the extension's isolated world, leaving there
only what has to read the page; that, not a stronger secret, is the fix.

### Sidebar fixes, 6 October 2026

Reviewed adversarially with the change; each holds and is pinned in
`test/security.test.mjs`, `test/closed-loop.test.mjs` or the end-to-end run:

- **The admin portal** (School setup, `/platform/school/…`) is decided in
  both worlds: the registry's pages leave it out, the sidebar decides again
  on every change of address, and the page half checks the address itself
  on every click, hover and gradebook message, so it never takes Toddle's
  click there, even before the extension has spoken.
- **Links from Toddle's data** (a flag's links and documents, not asked for
  yet) only ever become `https:` links, through one function
  (`logic.ts` `safeLink`), opening in a new tab with
  `rel="noopener noreferrer"`. Nothing from Toddle is rendered as markup.
- **The header's email** is copied only on a person's click, and its
  envelope is a `mailto:` built by `mailtoHref`, like every other.
- **The update** keeps a teacher's old "hide flags" choice, now as "blur",
  so an overnight update never shows on a projector what a teacher had
  hidden (sidebar-fixes review, 6 October 2026). The background worker is
  unchanged: it removes nothing.

### Attendance dashboard (rebuild step 7), 6 October 2026

An adversarial review of the rebuilt Attendance dashboard (its lines in the
extension's world, `attendance-page.js` without UI), as an attacker on
Toddle's page, and of the Excusals tab added with it. Every finding is fixed
on the branch, before any release, with a regression test in
`test/security.test.mjs`:

| #   | Severity | Finding                                                                                                                                                                                                                                                                                         | Fix                                                                                                                                                                                                                                                                                                        | Regression test                                                                                                                                                     |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Low      | **The rows went out on the window.** The extension's question carried its port in a window message, so any page script heard it, held the port, and could answer first with rows of its own; and the page half answered any page script that asked (each row's name, year group and class now). | One private `MessageChannel`, handed to the page half by a synchronous event at `document_start` (`sidebar-bridge.js`), the first port only, the listener gone after the first task, as the sidebar's. Nothing goes on the window; the page half talks with the `postMessage` it took at `document_start`. | "A1: the dashboard's rows go on a private channel, handed over before Toddle's own scripts run"; e2e "a page script cannot ask the page-world half about a student" |
| A2  | Low      | **`TEE_ATTENDANCE_NOW` was public.** Any page script could ask it, for any student id, the block, class and attendance mark the dashboard had loaded, whatever the switches said.                                                                                                               | A private handle (`__TEE_ATTENDANCE_PRIVATE__`), which the sidebar's page half (injected next, also before any page script) takes and removes from `window`. Only `TEE_BLOCKS`, pure functions over text, stays public.                                                                                    | "A2: no page script can ask the dashboard about a student"                                                                                                          |
| A3  | Low      | **Plain objects for what was read.** A page script with a setter on `Object.prototype` for a student's id was handed that student as it was stored; a value it put there was read as a student or a period.                                                                                     | Every map the page half keeps has no prototype; the Excusals reader reads own properties only, by a check taken at `document_start`.                                                                                                                                                                       | "A3: a page script's Object.prototype is never handed a student, nor read as one"                                                                                   |
| A4  | Info     | **The dashboard's rules could be kept off the page.** They were added once, unless an element with their id was there: one on Toddle's page (DOM clobbering, or a page script) kept Toddle's line from being hidden and the border from showing.                                                | The extension keeps its own `<style>` element and puts it back if it is taken off; the id is no longer looked up.                                                                                                                                                                                          | "A4: an element of Toddle's page with the rules' id does not keep them off"; `dashboard.test.ts`                                                                    |

Also reviewed, and holding:

- **The Excusals tab reads, never changes.** Its request is not known yet,
  so nothing is added to it: on the dashboard, Toddle's other answers are
  read from a copy for a student's year group (own properties, numeric ids,
  text only), the request goes as Toddle sent it, and Toddle gets the very
  answer that came back ("the Excusals tab: the dashboard extends only the
  Students tab's request"; `attendance-page.test.mjs`). Rows there are found
  by a student's avatar beside their name in a table cell; nothing of
  Toddle's is hidden on that tab, and a member of staff's avatar gets no
  lines (the page half says it is no student).
- **Everything from Toddle is text.** The lines are React text in closed
  shadow roots; Toddle's own line is only ever hidden by an attribute, never
  removed; hover text and the Now line's class and block are attributes on
  the extension's host. Class ids are digits only before they reach the
  query channel, which runs only the allow-list's own `teeClassTeachers`.
- **The Now line and the name open the sidebar through its page half,** which
  takes a click on the dashboard's lines only inside that row's
  avatar-and-name box, and for a student only. As before, a page script can
  change the host's class attribute, or post the gradebook's open message,
  and open the sidebar for a class or student of its choosing, which
  `page.ts` checks again; nothing new is reachable. (The merge with the
  rebuilt sidebar had stopped these clicks opening it at all: fixed, with
  the end-to-end checks.)
- **Nothing about a student while the switch is off.** The page half
  answers the extension's world with no rows unless the dashboard's switch,
  the master switch and the licence say so; the extension's world decides
  again with `shouldRun()`, failing closed.

## Affected released versions

From the repository history (release tags `v0.5.0` to `v0.8.1`):

| Finding                                                                | Introduced in                            | Released versions affected                                             |
| ---------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| 1. Gradebook XSS via `stripHtml`                                       | 0.6.0 (28 September 2026)                | 0.6.0, 0.7.0, 0.7.1, 0.8.0, 0.8.1                                      |
| 2. CSV formula injection                                               | 0.6.0                                    | 0.6.0, 0.7.0, 0.7.1, 0.8.0, 0.8.1                                      |
| 3. Endpoint kept as the caller's object, not re-checked                | 0.5.0 (Toddle's host checked from 0.8.0) | 0.5.0 to 0.8.1                                                         |
| 4. Gate relies on mutable built-ins                                    | 0.8.0                                    | 0.8.0, 0.8.1                                                           |
| 5. mailto: injection                                                   | 0.8.0                                    | 0.8.0, 0.8.1                                                           |
| 6. Query answers broadcast on the window                               | 0.5.0                                    | 0.5.0 to 0.8.1 (the roster cache that could be poisoned: 0.8.0, 0.8.1) |
| 7. `rememberClass` public                                              | 0.8.0                                    | 0.8.0, 0.8.1                                                           |
| 8. Licensed features from `localStorage` or an unauthenticated message | 0.8.0                                    | 0.8.0, 0.8.1                                                           |
| 9. Licence page web-accessible                                         | 0.7.0                                    | 0.7.0, 0.7.1, 0.8.0, 0.8.1                                             |
| 10. A pre-defined `TEEQueries` kept                                    | 0.8.0                                    | 0.8.0, 0.8.1                                                           |
| 11. Writable grid hooks; flags shown by any page message               | 0.6.0                                    | 0.6.0 to 0.8.1                                                         |

0.8.2 fixes all of them. Anyone on an earlier version should update.

## Tested and held

Attempted during the review, and found to hold (each is covered by an existing
or new test):

- Running a query outside the allowlist, or a mutation, through the page-world
  channel: refused.
- Changing a listed query's text by a character, or adding a variable: refused.
- Making the extension send to any host but Toddle's API: impossible; the
  e2e network recorder fails the run on any request outside Toddle.
- Reading the licence key from the page: it is in the extension's own storage,
  not reachable from the page.
- Reaching the feedback form from Toddle's page: no code injected into Toddle
  refers to it.
- Message listeners hearing other windows or frames: all check `ev.source`.
- Opening an extension page from a website: none is web-accessible.
