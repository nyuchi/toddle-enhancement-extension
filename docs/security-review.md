# Security reviews

Two adversarial reviews of the extension, with their findings, fixes and
regression tests: the first, of 1 October 2026, below; the second, of 6
October 2026, on the rebuild's first steps,
[further down](#review-of-6-october-2026-084-the-rebuilds-first-steps),
with the reviews of the student sidebar's fixes and of the rebuilt
gradebook ([step 5](#step-5-the-gradebook-6-october-2026)) after it.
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

| #   | Severity                                 | Finding                                                                                                                                                                                                                                                      | Fix (0.8.2)                                                                                                                                                                                                                                                                                                                                                                                           | Regression test                                                                                                                                                          |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | High                                     | **Stored XSS in the gradebook.** `stripHtml()` in `content.js` parsed Toddle's rich text (rubric descriptor labels, single-point rubric responses, remark messages) by setting `innerHTML` on a detached element; an `<img onerror>` in that text still ran. | Rich text is read with `DOMParser` into an inert document (`GBXCore.textFromHtml`). No file sets `innerHTML` except to four fixed SVG string constants.                                                                                                                                                                                                                                               | `test/security.test.mjs`: "finding 1: no file writes markup it did not write itself (innerHTML allowlist)", "finding 1: Toddle's rich text is read in an inert document" |
| 2   | High                                     | **CSV formula injection.** A cell starting `=`, `+`, `-`, `@`, tab or return was exported as is; a spreadsheet would run it (e.g. `=HYPERLINK(…)`).                                                                                                          | `GBXCore.csvCell` prefixes `'` to such a cell before quoting.                                                                                                                                                                                                                                                                                                                                         | "finding 2: a CSV cell never starts a formula"                                                                                                                           |
| 3   | Medium                                   | **Toddle's sign-in could reach a foreign host.** `hook.js` kept the first GraphQL address as the caller's object (possibly a fake `Request` whose `toString` changed later) and did not re-check it before sending Toddle's headers.                         | The address is normalised once to a plain string (from a string or a real `Request` only), checked, and stored as that string; it is checked again immediately before every send. The same normalisation in the other `fetch` wrappers.                                                                                                                                                               | "finding 3: an address that lies about itself is never Toddle's API"; closed-loop "the hook refuses before it sends, and checks the gate on every query"                 |
| 4   | Low                                      | **The query gate depended on mutable built-ins.** After a page replaced `RegExp.prototype.test` (or `Array.prototype.join`), `isToddleGraphql` and `isId` accepted anything.                                                                                 | `queries.js` captures what it uses before any page script runs and checks ids, dates, hosts and paths by hand; query texts are built by plain concatenation.                                                                                                                                                                                                                                          | "finding 4: the gate holds after a page replaces the built-ins it uses"                                                                                                  |
| 5   | Low                                      | **mailto: injection.** `isEmail` allowed `? & % = , ;`, so `mum@x?bcc=attacker` silently added a recipient.                                                                                                                                                  | A strict address pattern; every `mailto:` is built by `mailtoHref`, with the local part encoded.                                                                                                                                                                                                                                                                                                      | "finding 5: an address cannot add recipients or headers to a mailto: link"                                                                                               |
| 6   | Low                                      | **Forged or overheard query answers.** Answers were broadcast on the window with their id: a page listener could read every answer, or answer first with forged data that the roster cached.                                                                 | Each question carries a `MessageChannel` port; `hook.js` answers on that port only, and the asker accepts answers only there.                                                                                                                                                                                                                                                                         | "finding 6: query answers travel on a private channel only"; e2e "a page script hears none of the extension's query answers"                                             |
| 7   | Low                                      | **The roster's cache was writable from the page.** `TEE_ROSTER.rememberClass` was public, so a page could plant a class with a fake primary teacher and email.                                                                                               | Removed from the public API.                                                                                                                                                                                                                                                                                                                                                                          | "finding 7: the page cannot plant a class in the roster's cache"                                                                                                         |
| 8   | Low (business)                           | **Licensed features switched on from the page.** The page-world feature check trusted the `tee-settings` mirror in `localStorage` and any `TEE_SETTINGS` window message.                                                                                     | The mirror can only turn features off; a feature is on only after the extension's isolated-world bridge says so on this page load, in a message carrying a per-load secret it took from the page before any page script ran.                                                                                                                                                                          | "finding 8: the page cannot switch a licensed feature on"; e2e "a page script cannot switch on a licensed feature (forged mirror and message), nor show the flags"       |
| 9   | Low                                      | **The licence page was web-accessible**, so a site could frame it (clickjacking) or load it to detect the extension.                                                                                                                                         | No `web_accessible_resources`; the gradebook toolbar asks the background worker, which accepts the request only from the extension itself and opens the licence page. The licence and welcome pages refuse to run inside a frame; removing a licence asks for confirmation.                                                                                                                           | Closed-loop "no extension page is reachable from a web page", "background.js opens the licence page only when this extension asks"; "finding 9: …refuse to be framed…"   |
| 10  | Info                                     | **A pre-defined `window.TEEQueries` was kept silently.**                                                                                                                                                                                                     | If one exists before ours, it is marked untrusted and the query channel stays shut; every page-world file captures the gate once, at load.                                                                                                                                                                                                                                                            | "finding 10: a TEEQueries defined before ours is not trusted", "finding 10 (POC-7): an impostor that also pre-defines the marker as false is still distrusted"           |
| 11  | Info                                     | **Writable grid hooks; flags shown from the page.** `__GBX_CELL_TRANSFORMS` and `__GBX_RERENDER` were writable globals, and any page script could post the message that shows hidden student flags.                                                          | The grid handle is passed privately and removed before any page script runs; the flag message carried a per-load secret known only to the extension (since rebuild step 8, no message on the window at all: a private channel, below).                                                                                                                                                                | "finding 11: a page script cannot show the concealed flags"                                                                                                              |
| —   | Hardening                                | Message buttons could be "clicked" by a script.                                                                                                                                                                                                              | They act only on trusted (real) clicks.                                                                                                                                                                                                                                                                                                                                                               | "the message buttons act on a person's click only"                                                                                                                       |
| 12  | Info (verification, not a vulnerability) | Toddle's own Timetable tab was captured sending `filterByViewerClassAccess: false` on an admin account; the extension sends the same in `getTimetableWidgetEnrolledPeriods`.                                                                                 | Kept exactly as Toddle sends it, pinned in the allowlist (any other value is refused). **Closed by an owner decision (14 October 2026):** the extension shows a student's full day by design, so a teacher sees what the student is doing all day, not only in their own classes. This is the extension's product decision only; it says nothing about Toddle's own access rules, which are Toddle's. | Closed-loop "the day queries: … both timetable models" (the value is pinned)                                                                                             |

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
pages rebuilt in React (`src/pages`), the first rebuilt feature on Toddle's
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
`gradebook-grid.js`, `queries.js`, `student-sidebar.js`,
`courses-page.js`, `attendance-page.js`, `flags-page.js`, `viewer-page.js`;
the trim, [#42](https://github.com/nyuchi/toddle-enhancement-extension/issues/42),
is taking every decision out of them; `roster.js` left the page world in it), because that is the
only place Toddle's data and React state can be read. Any script on Toddle's
page shares that world. So, stated plainly:

- **No per-load secrets are left (findings 8 and 11).** Both lived on the
  window, where a script listening from the start could read and replay
  them. Since step 8 (flags) and the trim (the settings), every page half
  is told on a private channel, and the page world holds no switch state
  at all: nothing a listening script can replay switches a feature on or
  shows a concealed flag. A script that took a page half's port first
  could still give the licence check another account's email, in its own
  browser only; it gains no student data by it, running on Toddle's page
  with the teacher's session.
- **Query answers (finding 6) cannot be overheard, but the roster's can be
  forged** by a page script that answers on the transferred port first: the
  sidebar could be shown a wrong class list. The same holds for the primary
  teacher on the Attendance dashboard's "Now:" line, which comes through
  the query channel (`getCourseDetailsBatch`): shown as text, shape-checked. The
  gradebook's queries and answers travel on its own channel (finding 17)
  and cannot be, except by a script that was in the window first (below).
  CSV cells stay neutralised (finding 2); the Excel export writes every
  text as an inline string and never a formula.
- **The trusted-click check on message buttons** stops scripted clicks on our
  buttons; a page script can dispatch to Toddle's store itself in any case.
- **"Before any page script runs" means before Toddle's own scripts.** A
  same-origin opener can reach into a popup it opens on Toddle before the
  popup loads (Chrome keeps the popup's first window and its built-ins), so
  it can be there first: replace the built-ins the page-world code captures,
  listen for the sidebar's private channel, and play its page half. The
  sidebar checks everything it hears again (`page.ts`, `src/toddle/shape.ts`),
  so the most that buys is opening the panel for an id under a name it chose
  (as any page script could with the gradebook's open message, from 0.8
  until the trim took it off the window), or
  skewing what the panel shows. Found on 6 October
  2026 in the step 4 review, and confirmed in Chromium. The same holds for
  the gradebook's channel (finding 17): such a script could play `gradebook-grid.js`
  and show the gradebook figures of its own. The gradebook reads what it
  hears as data (`src/toddle/gradebook/bridge.ts`); nothing it hears unlocks
  a licensed feature or makes the extension ask Toddle for anything. The
  Attendance dashboard's private channel (step 7) is handed over the same
  way, and has the same limit: a script there first could take the page
  half's port and tell the extension's world rows of its own. They are
  shape-checked (`src/toddle/attendance/page-channel.ts`) and drawn as
  text, and a row is only drawn where its avatar's label matches, so the
  most it buys is a wrong year group or class under a name.

- **Concealing student flags is a screen, not a lock.** The extension never
  hides Toddle's flags or its student popover; a teacher can choose to
  conceal them, for a screen shown to a class. What concealing does: every
  flag Toddle draws becomes a faint grey smudge
  (`grayscale(1) contrast(0) blur(8px)`, `opacity: 0.35`), so someone
  watching the screen cannot read
  its colour, title, icon or, in practice, its count, and nothing they or
  the teacher's pointer do on the page brings it back. What it does not do:
  the flags are still on the page and in Toddle's data, so a page script
  can read them (as it could read Toddle directly) or take the class off
  `<html>`; and a smudge still shows that a student has a flag, and roughly
  where. Someone at the teacher's keyboard can open the student sidebar's
  Show flags, Toddle's own student profile, or the browser's developer
  tools. It depends on Toddle's markup: a flag component Toddle renames is
  shown until the extension learns its new name. It replaced blurring, which
  still showed a flag's colour and shape and cleared under a resting
  pointer (flag visibility review, 6 October 2026).
- **"Open in Toddle"** (the sidebar's flags) asks the page half, on the
  private port and after a person's click, to make the hover Toddle opens
  its own student popover on, on Toddle's own photo for that student
  (numeric id only). A page script could make that hover itself; nothing
  new is reachable.
- **The home page's private channel keeps out scripts that come later, not
  one that was there first.** `build/content/start.js`
  (`src/content/channels.ts`; first `src/settings-bridge.js`) hands the home
  page half (`courses-page.js`) its end of a `MessageChannel` in an event
  dispatched at `document_start`, before Toddle's own scripts run; nothing
  is posted on the window, and the page half takes the first port only and
  stops listening after the first task. (The first version of the rebuilt
  home page posted its port on the window at `document_idle`, where any
  page listener could take it; found in the step 6 review, 6 October 2026.)
  A script that was in the window before the extension's (a same-origin
  opener can be; so can a test harness's init script, and the end-to-end
  run pins that it is) is handed the port too. Since the page-half trim it
  talks to the course list service (`src/toddle/home/service.ts`), which
  decides everything, and it could play either end: tell the service a
  course list of its own (checked for shape in `feed.ts`), or, holding the
  page half's end, hand Toddle a course list of its own. The most that
  buys: a wrong teacher's name, shown as text, the "My classes" option
  offered or withdrawn wrongly, a list narrowed wrongly, or a reload of
  the list that never comes; all of which a script on Toddle's page could
  do by wrapping `fetch` itself. Whether either feature runs is never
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
  the extension's world: the registry's pages leave it out, and the sidebar
  decides again on every change of address. The page half is told `on` for
  one address only and checks that address on every click, hover and
  gradebook message, so after any move it takes nothing until told again,
  and it never takes Toddle's click there, even before the extension has
  spoken. (Until the page-half trim it also tested the admin-portal
  address itself.)
- **Links from Toddle's data** (a flag's links and documents, not asked for
  yet) only ever become `https:` links, through one function
  (`logic.ts` `safeLink`), opening in a new tab with
  `rel="noopener noreferrer"`. Nothing from Toddle is rendered as markup.
- **The header's email** is copied only on a person's click, and its
  envelope is a `mailto:` built by `mailtoHref`, like every other.
- **The update** keeps a teacher's old "hide flags" choice, then "blur",
  now as "conceal", so an overnight update never shows on a projector what
  a teacher had covered (sidebar-fixes review, 6 October 2026; flag
  visibility review, the same day). A teacher on 0.8.2 or earlier who never
  touched the switch (flags hidden by default then) is given "conceal" by
  the background worker on the update (finding 26). It removes nothing.

### Flag visibility, 6 October 2026

Blurring flags (until pointed at) left a flag's colour readable on a
projector, and anything on the page that rested a pointer on a flag, focused
it or clicked it cleared it, as did an eye in Toddle's popover. Flags are now
shown, untouched, or concealed; and while concealed, the only way to see one
student's is the student sidebar's Show flags. The rule throughout: a reveal
fails closed, and anything ambiguous stays concealed. Each point holds and is
pinned in `test/flags-reveal.test.mjs` (the page half, run in jsdom),
`test/security.test.mjs`, `test/student-sidebar.test.mjs`,
`test/closed-loop.test.mjs`, `src/features/flags/*.test.ts`,
`src/features/student-sidebar/Sidebar.test.tsx` or the end-to-end run:

- **No colour, nothing to point at or reach.** Concealed flags carry
  `grayscale(1) contrast(0) blur(8px)`, `opacity: 0.35`,
  `pointer-events: none` and `interactivity: inert`, with no `:hover`,
  `:focus` or click rule, in both copies of the rules (`src/flags.css`,
  `concealing.ts`). The end-to-end run reads the computed style, and rests
  a pointer on, focuses and clicks a concealed flag, which stays concealed
  and cannot take focus.
- **A page script cannot start a reveal.** The reveal lives in the
  extension's isolated world (`src/features/flags/reveal.ts`), set only by
  the sidebar's model after a click whose `isTrusted` is true, on a button
  in a closed shadow root; never stored. The rule that uncovers flags is for
  a fresh random token per reveal, made in the isolated world. A scripted
  click on Show flags (the end-to-end build opens the shadow root), a forged
  `data-tee-flags` mark, and a flags message on the window (with or
  without a nonce: since step 8 nothing listens for one) reveal nothing.
- **No new channel.** The page half is asked to mark one student's flags on
  the sidebar's existing private `MessageChannel` (a `flags` message, a
  numeric id and a 32-hex token, checked); the grid hears the student's id on
  the canvas half's own private channel (since step 8; before it, in the
  nonce-checked flags message). No `window.postMessage`, no window message
  listener. The page half's only write to Toddle's page is that
  one attribute, with that token, on Toddle's own flag elements.
- **For that student only.** A flag is marked only when the page half can
  tie it to that one student (`flagOwner`): the nearest person in the props
  React keeps above it, 15 levels up at most, with no more than one person
  under it; and its own row, which must not show another student, a person
  it cannot tell, or another flag. A popover's flags only in the very
  popover element that appeared for "Open in Toddle" for that student. The
  grid matches only the id on Toddle's own access point in the cell.
- **It ends.** When the panel closes, another student or a class view
  opens, the sidebar is switched off, or flags are shown or concealed again;
  a reveal from before the change is never taken up again.
- **Never more than Toddle shows.** Concealing only covers what Toddle drew;
  a reveal only uncovers it, or, in the grid, leaves Toddle's own icons in
  its own cell. The sidebar's flags come from `getStudentAlerts`, asked with
  the teacher's own session and the active-only filter, so Toddle's server
  decides which flags come back, and the sidebar shows those as they come.

The flags change was then reviewed again, independently, with a
proof-of-concept that ran the real page half in jsdom (cases A to D below).
Every finding is fixed:

| #   | Severity | Finding                                                                                                                                                                                                                                                                       | Fix                                                                                                                                                                                                                                                                                                     | Regression test                                                                                                                                     |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 21  | Medium   | **Props from far above decided whose a flag was.** The props walk went 40 levels up, so a component about the sidebar's student (a selected-student page or provider) claimed every flag under it, even one whose own row showed another student (case C).                    | 15 levels at most, as for an avatar; a component with more than one person under it is unknown; and the flag's own row must agree: it may show no person, but never another student or a person that cannot be told.                                                                                    | `flags-reveal.test.mjs` "C: …"; `student-sidebar.test.mjs` "a flag's student from its props"                                                        |
| 22  | Medium   | **The row scan counted only the students it recognised.** A neighbour's row with only a name (case A), or a photo whose props were out of reach (case B), counted as nobody, so the scan climbed on to the sidebar's student further up.                                      | Every photo, avatar or profile link it cannot tell (no props in reach, staff, no label, no id) is unknown, and the flag stays concealed; so does a container holding another flag; and the scan stops at the first container with more than one thing in it.                                            | `flags-reveal.test.mjs` "A: …", "B: …", "two students in one row, or another flag in the same container"                                            |
| 23  | Low      | **A popover known by its name.** Two students with the same name: a popover for the other one was taken for the one "Open in Toddle" opened (case D).                                                                                                                         | The very popover element that appears right after the page half's own hover, and no other; forgotten when the reveal ends. A name decides nothing.                                                                                                                                                      | `flags-reveal.test.mjs` "D: …", "the popover Open in Toddle brought up…"                                                                            |
| 24  | Medium   | **Marks outlived the student.** A row React reuses for another student (sorting, paging, a list that scrolls) kept its mark until the extension's next look, 150 ms later or more.                                                                                            | While a reveal lasts, the page half watches the page itself (children, text, and `class`, `aria-label`, `href`, `title`, `src`) and marks again in the observer, before the next paint; it stops watching when the reveal ends.                                                                         | `flags-reveal.test.mjs` "a row React reuses for another student loses its mark before it is drawn"                                                  |
| 25  | Medium   | **A flash of colour at load for a teacher updating.** At `document_start` the page world concealed only when the page's copy said `"1"`; a teacher updating from 0.8.2 had no such copy, so flags showed until the extension read the stored choice.                          | It fails closed: concealed unless the copy says exactly `"0"` (a fresh install is told "shown" a moment later); and `settings-bridge.js` (now `src/content/stored-flags.ts`, in `start.js`) conceals at once, at `document_start`, where the stored choice is concealed, even with an out-of-date copy. | `security.test.mjs` "flags are concealed at document_start unless the page's copy says exactly shown"                                               |
| 26  | Medium   | **0.8.2's hidden-by-default flags shown by the update.** Up to 0.8.2 flags were hidden by default, with nothing stored; since then nothing stored means shown, so a teacher who never touched the switch would have had flags shown on a projector after an overnight update. | On the update from 0.8.2 or earlier, with nothing stored, `background.js` stores "concealed". A choice a teacher made stands; a new install, or an update from a later version, stays shown.                                                                                                            | `closed-loop.test.mjs` "the update from 0.8.2 or earlier conceals flags…"; e2e "the update from 0.8.2…"                                             |
| 27  | Low      | **Concealed flags could still be reached with the keyboard.** Tab, Enter and Space could reach a concealed flag, and Toddle could open a tooltip or detail for it outside the filter.                                                                                         | `interactivity: inert` on concealed flags (Chrome 135 and later, checked in Chromium); on an older Chrome the flags feature sets the `inert` attribute on concealed flags, and takes it off when they are shown or revealed.                                                                            | `concealing.test.ts`; e2e "concealed flags are inert: out of reach of Tab, Enter and Space"                                                         |
| 28  | Low      | **A fast double toggle brought a reveal back.** Shown and concealed again before the sidebar had ended its reveal took the old reveal up again.                                                                                                                               | After flags are shown or concealed, a reveal counts only once the reveal itself changes again.                                                                                                                                                                                                          | vitest `flags/index.test.ts` "a reveal counts while concealed, and a fast shown-and-concealed-again never brings it back"                           |
| 29  | Low      | **The master switch off still concealed at load.** The page's copy kept the teacher's choice, so with the extension off flags were concealed until the extension had read its storage.                                                                                        | The copy is what is in force (`concealingNow`): with the master switch off it says shown, and nothing of ours is left (the concealing stylesheet goes too when flags are shown).                                                                                                                        | vitest `flags/index.test.ts` "the master switch off: nothing of ours…", "concealed: the class, the rules and the copy; shown again: every one gone" |
| —   | Info     | A filter in the sidebar's flags parser dropped fields the query never asks for, and its test fed it those fields: it proved nothing.                                                                                                                                          | Removed; the documents say what holds: the query asks with the teacher's own session and the active-only filter, and Toddle's server decides which flags come back.                                                                                                                                     | —                                                                                                                                                   |

What it cannot promise: a page script that is in the page can still read the
flags, take the class off `<html>`, or, while a teacher shows one student's
flags, copy that reveal's token onto another flag; and one that listens to the
window learns which student's flags the grid shows. None of that is more
than it could already do with Toddle's own page and data.

The re-review of 6 October 2026 found four more ways a reveal could still
uncover a student it was not for, and three small gaps; each is fixed,
with a test in `test/flags-reveal.test.mjs` that fails without the fix:

- **A flag's props alone no longer decide it.** A component about the
  sidebar's student, above a list, could have its props taken for every
  flag in the list whose own row showed no one. The flag's own row must
  now show that student.
- **A row is not a list.** Climbing from a flag in a row with only a name
  as text, or a cell with only the flag, could reach the list and find the
  sidebar's student in another row. Where the container the climb reaches
  has another child like the one it came from (a list, not a row), the
  owner is unknown.
- **The popover this half opened must name the hovered student.** Another
  student's popover, appearing first after the hover, was taken for it.
  Now a new popover is taken only if its name is the hovered photo's name
  ("Moyo, Alex" and "Alex Moyo" alike, but never "Kim, Lee" for "Lee, Kim",
  nor a name that differs only in punctuation); with no name to read, none
  is.
- **A tab restored on an update's first start** could read the flags
  choice before the background worker's 0.8.2 migration had written it,
  and show flags. Nothing stored now counts as concealed until the worker
  has set this install's default (`teeFlagsDefault`), in the same write as
  the migration.
- **Chrome before 135:** the `inert` fallback now follows the reveal's
  marks as they change, not only when Toddle adds an element.
- **The e2e run** now writes every failed check as an annotation on the CI
  run, so a failure there can be read without the job's log.

### Step 5, the gradebook, 6 October 2026

An adversarial review of the rebuilt gradebook (`src/features/gradebook/`,
`src/toddle/gradebook/`) and what it changed in `src/page-world/hook.js`, as an
attacker with a script on Toddle's page. The gradebook's UI was already
sound: every piece in a closed shadow root, every text from Toddle rendered
as text, the licence page opened only on a person's own click
(`isTrusted`), the licence check failing closed when `licence.js` is
missing or throws, and every query from the allow-list in `queries.js`.
The findings were in what it inherited from 0.8, and in one rule:

| #   | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                            | Fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Regression test                                                                                                                                                                                 |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 17  | Medium   | **The gradebook still talked to the page world on the window**, as 0.8 did. Any script on Toddle's page, arriving at any time, could hear its messages, take the port each query carried and answer first (wrong figures in the columns and the CSV), report a grid of its own, or paint columns into Toddle's canvas without a licence (`GBX_SET_GRID`).                                          | A private `MessageChannel`, as the sidebar's: `src/gradebook-bridge.js` (isolated world, `document_start`) hands `hook.js` its end in a synchronous event before any of Toddle's scripts run; `hook.js` takes the first port only and stops listening after the first task. Pings, columns, reports, queries and answers all go on it. On the window, `hook.js` now hears only `roster.js`'s queries. The gradebook's end refuses anything that is not a real `MessagePort`. | "finding 17: the gradebook's channel to hook.js is private, handed over before Toddle's own scripts run" (static and at run time); e2e "a page script listening on the window hears none of it" |
| 18  | Medium   | **The query channel used built-ins looked up at send time.** A page script that came later and put a `toJSON` on `Object.prototype` changed the body `hook.js` sent with Toddle's sign-in, past the read-only check (into a mutation); a getter there set the request's options; a replaced `MessagePort.prototype.postMessage` or `MessageEvent.prototype.ports` read or redirected every answer. | What the channel uses (`postMessage`, `close`, the event's `data`, `ports`, `source` and `origin`, `Promise.prototype.then`, `Response.prototype.json`, `JSON.stringify`) is taken when `hook.js` loads, before any page script. The body is built from the checked strings and a prototype-free copy of the checked variables; the request's options have no prototype.                                                                                                     | "finding 18: a page script that replaces built-ins after the hook loaded can neither change what it sends nor read or forge its answers" (at run time, in a realm of its own)                   |
| 19  | Low      | **Columns outlived the licence.** Columns opened with a licence stayed open and drawn, in the grid and the table, after it lapsed or the Toddle account changed to one it does not cover.                                                                                                                                                                                                          | Licensed columns fail closed: on every change of licence, and on every draw, no licence means nothing open and no assessment picked. Nothing opens again by itself.                                                                                                                                                                                                                                                                                                          | "finding 19: a licence that lapses closes the gradebook's columns"; vitest "a licence that lapses closes what it opened"                                                                        |
| 20  | Low      | **CSV cells after a space.** A cell was made plain text only when its first character began a formula; one that began with a space, a non-breaking space, another control character or a byte-order mark before `=`, or with a full-width `＝ ＋ － ＠`, was exported as is, and some spreadsheets run those.                                                                                      | `csvCell` makes such a cell plain text too (`FORMULA` in `core.ts`); a line break first is treated like a tab or return.                                                                                                                                                                                                                                                                                                                                                     | "finding 2: a CSV cell never starts a formula" (now runs the rule); vitest `core.test.ts`                                                                                                       |
| —   | Info     | The toolbar's licence button still said "Hiding student flags stays free" after flags became blurred; a descriptor with no abbreviation and no label of its own showed "?" even where its grade scale level had a name.                                                                                                                                                                            | "Blurring student flags stays free" (since flag visibility, "Concealing student flags stays free"); the grade scale level's name from Toddle before "?".                                                                                                                                                                                                                                                                                                                     | —                                                                                                                                                                                               |

Also verified sound: descriptors, rubric levels, grade scales and their
colours all come from Toddle's answer per assessment, none from the code
(a colour only as `#rgb`/`#rrggbb`, its text dark or white by contrast); the
submission-status colours are tokens and never a grade; the export's download
link (Excel or CSV) lives in the toolbar's closed shadow root; header cells and tooltips
are text, their tooltips kept in a `WeakMap`, not on Toddle's page; and the
shared stylesheet cache in `runtime/mount.tsx` holds only the extension's
own CSS. The gradebook still writes nothing to Toddle: `hook.js` refuses
mutations and runs only the allow-list's queries, word for word.

### Staff view, class details and primary-teacher groups, 6 October 2026

Checked with the change; each is pinned in `test/security.test.mjs`:

- **One new query, `getCourseDetailsByIds`** (a class's subjects and grades), on
  the allow-list word for word, ids only, at most one batch, and never
  part of a class's fields: its field names are not confirmed on Toddle,
  and a refusal costs only its own rows. It asks for no student and no
  email.
- **The staff view adds no channel and no link of its own.** It reads only
  what the sidebar already loaded; its email is `mailtoHref`'s, its message
  button the existing one (a person's click only), and a photo is loaded
  only from an `https:` address Toddle gave, with no referrer. It links to
  no Toddle page: no staff-profile address is confirmed.
- **The primary-teacher groups** in Today and All are the class group's
  own picker: email only, one Copy, on a person's click only.

Its review (6 October 2026) found nothing high or medium; the lows, fixed
with it:

- **A class id read from `Object.prototype`.** The class queries' check
  counted the variables' own keys but read each id without checking it was
  their own, so a page script that set `Object.prototype.c0` could pass
  other variables (Toddle refuses them: the query text was still exact).
  Each id is now read from the variables' own keys only. This was in
  `getCourseDetailsBatch` before the change.
- **A photo address is parsed, not only prefix-checked:** `https:`, a host,
  no user or password, at most 2,000 characters, in the page half and
  again in the extension's world.
- **A group's Email is offered only while its link stays under 1,800
  characters,** where mail apps start cutting the To line without a word;
  past it, Copy emails takes everyone.
- **A staff view a page script opened for someone the sidebar does not
  know** shows the name it was given, but no Message beside it.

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
  query channel, which runs only the allow-list's own `getCourseDetailsBatch`.
- **The Now line and the name open the sidebar through its page half,** which
  takes a click on the dashboard's lines only inside that row's
  avatar-and-name box, and for a student only. As before, a page script can
  change the host's class attribute (and, until the trim, could post the
  gradebook's open message), and open the sidebar for a class or student of its choosing, which
  `page.ts` checks again; nothing new is reachable. (The merge with the
  rebuilt sidebar had stopped these clicks opening it at all: fixed, with
  the end-to-end checks.)
- **Nothing about a student while the switch is off.** The page half
  answers the extension's world with no rows unless the dashboard's switch,
  the master switch and the licence say so; the extension's world decides
  again with `shouldRun()`, failing closed. (Since the page-half trim it is
  told so on its port; while only the sidebar runs it hands over one
  student's own copy, asked for by id, and nothing else.)

### The Excusals tab's details and the day's line, 6 October 2026

A review of what the Excusals tab's details (`src/features/attendance-excusals`,
`src/toddle/attendance/excusals-*.ts`, `school-days.ts`, `time.ts`) and the
Students tab's line outside a class added, as an attacker on Toddle's page.
The closed loop holds: no new request, no new field in any request, no new
destination. Each point below has a regression test.

- **Read, never changed.** The page half reads three more of Toddle's own
  answers on the dashboard (`getOrganizationAttendanceExcusal`,
  `getCurriculumProgramPeriodSet`, `getRoutineRotationDays`), from a copy:
  their requests go as Toddle sent them (the body is only parsed for the
  operation names and variables), and Toddle gets the very response that
  came back. When Toddle batches them with the Students tab's request, that
  request is extended as before and the others are read the same way. The
  grade's name, which the excusal names by id only, is taken from the
  Students tab's answer rather than asked for. ("the Excusals tab: the
  dashboard extends only the Students tab's request; every other answer is
  read only"; `attendance-page.test.mjs`.)
- **Only the fields it uses, as plain values.** Each excusal is copied
  field by field into plain objects (own properties only, by the check
  taken at `document_start`); the student's courses, flags, attendance
  code, its creator and the conversation are never copied. The lists are
  built without `push` or an index set, so a setter a page script put on
  `Array.prototype` or `Object.prototype` is handed none of it ("the
  Excusals readers hand nothing to a setter …").
- **Handed over privately, only while on.** The data goes on the same
  private `MessageChannel` as the rows, only when the extension's world
  asks, only while the Attendance dashboard's switch, the master switch and
  the licence say so, and again only when it changed (a version). The
  extension's world shape-checks every field before use
  (`excusals-data.ts`: ids by pattern, numbers in range, text capped,
  unknown types dropped).
- **Text only, in closed shadow roots.** Every line and cell is text set
  with `textContent` inside a closed shadow root made by the one mount
  (`mountStatic`, sharing `mountFeature`'s single `attachShadow`); no
  `innerHTML` or similar anywhere in the feature or its adapter ("the
  Excusals tab's details: text only, in the one mount, …"). The "Time out"
  header and cells are the extension's own elements with Duration's class
  names copied; nothing of Toddle's is removed: its course line and period
  line are hidden by an attribute and shown again when the feature goes
  off, which also takes off every cell, line and marker it added
  (`index.test.ts`, e2e).
- **The day's line is worked out in the extension's world.** The page half
  passes the day's blocks with the student's class in each (as it passed
  the class now) and the rotation days it read; what the line says is
  decided in `src/features/attendance-now/lines.ts`, and nothing is said
  for another day or while the blocks are not known.
- **Flags stay Toddle's.** A click on a student's flags inside a
  dashboard row's avatar-and-name box (the Excusals tab has them there) is
  left to Toddle and no longer opens the sidebar; concealing is unchanged
  (a concealed flag still takes no click).
- **The honest limit, unchanged.** A page script can still edit the rows'
  text so that a row matches another excusal from the same answers; it
  sees only what Toddle already gave the page.

### Rebuild step 8 and the page-half trim, 6 October 2026

What moved out of the page world, and what that changes. Tracked in
[#42](https://github.com/nyuchi/toddle-enhancement-extension/issues/42).

**Step 8, the flags' canvas half.** `src/page-world/flags-page.js` made the flags
nonce, set the `<html>` class, read the page's copy of the choice, kept the
repaint schedule and listened on the window for a message carrying the
nonce (finding 11's fix). Now:

- It holds the canvas transform alone (a student cell's flag icons
  emptied, a revealed student's row left as Toddle drew it), registered
  through the grid's private handle (`gradebook-grid.js` since the split
  of `hook.js`) as before.
- It is told the state, the reveal and when to repaint on a private
  `MessageChannel` that `build/content/start.js` (isolated world,
  `document_start`) hands it in a synchronous event before any of Toddle's
  scripts run; the first port only, the listener gone after the first task.
  Nothing listens on the window and nothing is posted there: the nonce, its
  `data-tee-fn` attribute and the window message are gone, and so is the
  revealed student's id, which the window message used to carry for any
  listening script to read.
- It fails closed: concealed from its first line, before it is told
  anything; anything but exactly `hidden: false` conceals; a reveal is a
  digits-only Toddle id or none. While flags are shown, its transform is
  not in the grid at all.
- The `<html>` class at `document_start` is set by `start.js` from the
  page's copy (concealed unless it says exactly `"0"`, as before);
  the settings bridge still conceals at once where the stored choice is
  concealed.
- The limit is the one every private channel has: a script that was in the
  window before the extension (a same-origin opener) could take the port
  first and tell the canvas half to show a canvas's flags. It could as
  easily draw them itself; nothing it says reaches the extension's world.

Regression tests: `security.test.mjs` "finding 11: a page script cannot
show the concealed flags", "flags are concealed at document_start unless the
page's copy says exactly shown", "a page script cannot reveal a student's
concealed flags" (all now run `flags-page.js` against its port);
`src/toddle/flags/page-channel.test.ts` (the canvas half, the channel and
the repaint schedule); `bundle.test.mjs` (`start.js` uses no chrome API and
posts nothing); e2e "a page script's message shows no flag icons, and the
page holds no flags secret or handle", and the gradebook grid shown,
concealed and revealed.

**The background worker.** `src/background.js` is now TypeScript in
`src/background/` (`worker.ts`; the pure parts in `revocations.ts` and
`flags-default.ts`), built unminified into `build/background.js`. Nothing
it does changed: the same three listeners, messages only from this
extension (`sender.id`), the one `GET` of the signed revocation list with
nothing in it, the same signature, type and age rules, only the result
kept. The flags keys come from `src/features/flags/concealing.ts` instead
of a copy. The closed-loop checks now read the built worker as it ships
(`closed-loop.test.mjs`, `background.test.mjs`), and `bundle.test.mjs`
counts two fetches in what ships, deliberately: the feedback form's and
the worker's, neither on Toddle's pages. Before, the worker sat outside
`build/` and that test did not see it.

**The isolated world's own scripts move into `app/`.** `src/licence.js`,
`src/settings.js`, `src/settings-bridge.js`, `src/sidebar-bridge.js`,
`src/gradebook-bridge.js` and `src/flags.css` never ran in the page world;
they are now TypeScript in `app/` (`src/lib/licence.ts`,
`src/lib/settings.ts`, `src/content/settings-bridge.ts` (since split into
`viewer.ts` and `stored-flags.ts`),
`src/content/channels.ts`, `src/content/flags.css`), built into
`build/content/start.js`, still the isolated world at `document_start`,
still after every page half in the manifest. What did not change, and is
tested again:

- every page half's channel is made and handed over the same way, in a
  synchronous event before Toddle's own scripts run, this world's end kept
  as an own read-only property (`security.test.mjs`, `assertHandedOver`,
  for the home page, the sidebar, the Attendance dashboard and the
  gradebook; `src/content/start.test.ts` runs it);
- the settings nonce was taken off `<html>` at once and removed, and a
  `TEE_VIEWER` message without it changed nothing (finding 8); since the
  next part of the trim there is no nonce and no window message at all:
  the signed-in email is asked for on a private channel (`viewer.ts`,
  below);
- `TEESettings` and `TEELicence` are now defined read-only on the isolated
  world's window (they were plain assignments), as own properties, so an
  element of Toddle's page with either id (a named property on the
  window's prototype) cannot stand in for them (`install.test.ts`,
  with a real element in jsdom);
- the licence check is the same code, typed: signature, expiry, who it is
  for, revocation, failing closed (`src/lib/licence.test.ts`, and
  `npm run test:licence` in a real Chromium against the built `start.js`);
  the release gate reads the public key from `src/lib/licence.ts`
  (`scripts/check-licence-key.mjs`);
- `start.js`'s chrome APIs are storage and the licence's one message to
  the background worker; on the window it posted only the settings message,
  and since the next part of the trim nothing at all (`bundle.test.mjs`).

**`hook.js` split: the query channel and the grid patch.** `src/page-world/hook.js`
held the fetch hook, the query channel, the write block and the
gradebook's canvas patch in one closure. Now:

- `src/page-world/hook.js` is the query channel and the write block alone: Toddle's
  endpoint and sign-in kept in its closure, `allowed()` checked on every
  query, the body built from checked strings and an inert copy of the
  variables, mutations refused, answers on the asker's port only. Nothing
  about them changed (findings 3, 4, 6, 18 run against it as before).
- `src/page-world/gradebook-grid.js` is the canvas grid. It takes `hook.js`'s private
  handle (the query runner, and a copy of Toddle's answers by operation
  name) and deletes it from `window` in its first lines, before any page
  script runs; the gradebook's port moved with it (finding 17, now
  asserted on `gradebook-grid.js`, and `hook.js` no longer listens for a
  port at all). It takes the handle as hook.js takes the gate: once, at
  load.
- What moved out of the page world: reading Toddle's assessment list
  (the raw answers go to the gradebook, `assignmentsFromPages`), learning
  the students by email from the gradebook's own queries (the gradebook
  sends them, `GBX_STUDENTS`, digits-only ids), the canvas status colours
  (`CANVAS_STATUS`, sent with the columns), and whether the canvas took the
  columns, with its schedule of checks and nudges (`verify.ts`; the page
  world only measures and redraws when asked). The page world no longer
  hands over a verdict (`GBX_GRID_APPLIED` is gone); a script that took the
  gradebook's port first could still feed it made-up measurements, as it
  could forge any of the page world's data before, which changes only
  whether the columns show in the canvas or in the table. An answer that
  holds no assessment list (an error) is ignored, so the list a teacher
  has stays.
- What stays, because only the page world can do it: the `DataEditor`
  render patch and its index translation, the grade badge renderer (the
  grid calls it there; the one piece of drawing left in the page world),
  the header labels from React keys, and the measurements.

Regression tests: `security.test.mjs` findings 6, 17 and 18 (run-time:
both files in one page-world realm), `hook.test.mjs` (the student cell),
`src/toddle/gradebook/verify.test.ts` and `dom.test.ts` (the verdict, the
schedule, the students, the assessments as data), e2e: every gradebook
check (columns in the canvas, the table fallback, the CSV, the student
column's click).

**The student sidebar's page half.** `src/page-world/student-sidebar.js` no longer
judges addresses or reads meanings:

- The admin-portal rule and the profile-address rule are the extension's
  (`registry.ts`, `logic.ts`). It tells the page half `on` for one address
  (`path`) and whether a profile address can be built there
  (`programme`); the page half takes clicks only while the page is on that
  very address, so after any move it is off (Toddle's own behaviour) until
  told again. Off is the fail-safe: a missed message leaves Toddle as it
  is. Outside a programme, only a link that is itself a same-site path to
  a student's profile is taken over, as before.
- School settings, icon names and a "Now:" line's attributes cross as raw
  strings, built with own properties only, and are read in the extension's
  world (`src/toddle/school.ts`, `page.ts` `lineAt`), capped and
  shape-checked there. The names the page half reads by are the
  extension's, accepted only as plain words (at most 20 settings, four
  names per icon).
- The academic year is said by the page half (`year`, digits only) as soon
  as Toddle's request carries one, panel open or not, and kept in Toddle's
  site storage by the extension's world; read back only as an id. The page
  half sends a context only once the extension has said which settings to
  read, so an early one can never arrive empty and wipe what the sidebar
  knows; and it reads Toddle's cache every few seconds until a field label
  is found (`hold`), then every minute, as before.

Regression tests: `student-sidebar.test.mjs` "the sidebar is on only for
the address the extension decided it for", "a profile link is a path on
this site…", "only the icons asked for, by plain export names";
"the year Toddle asks for is said at once…", "the school's settings are
read every few seconds until a label is found…"; `security.test.mjs` "the
admin portal is never the sidebar's…", "nothing on
the page decides whether the sidebar is on"; vitest `school.test.ts`,
`page.test.ts`, and `logic.test.ts` "the page half and the sidebar agree on
every address".

**The gradebook's student column, off the window.** A click on a
student in the gradebook's canvas reached the sidebar's page half as a
`TEE_OPEN_STUDENT` window message, which any page script could post to
open the sidebar for an id and name of its choosing, and `gradebook-grid.js`
asked `TEE_FEATURES` whether the sidebar was on. Now `gradebook-grid.js`
offers a private handle (`__TEE_STUDENT_CLICKS__`) that
`student-sidebar.js` takes and removes from `window` in the same
`document_start` pass, before any page script runs; through it the grid
asks the sidebar's own `sidebarOn()` (the extension's decision, for this
address) and opens it for a digits-only id. Nothing about it goes on the
window, and the sidebar's page half listens for no window message at all.
Tests: `security.test.mjs` ("a page script that comes later cannot make
either half of the sidebar say anything", the admin portal test); e2e "a
page script's old open message opens no sidebar, and no private handle is
left on the page's window", and the grid's own click.

**The home page's half, and the roster.** `src/page-world/courses-page.js` read
Toddle's course list, decided My classes, kept the first page and asked
the page world's copy of the roster; it used `TEE_FEATURES`. Now it adds a
fixed set of fields to Toddle's `getCoursesFeed` request, hands the answer
(as text) to the course list service in `build/content/start.js` on its
private port, and hands Toddle the text it is told; it asks Toddle's Apollo
client to load the list again when told. Everything else is
`src/toddle/home/feed.ts` and `service.ts`, in the isolated world from
`document_start`, so Toddle's first list never waits for `document_idle`.
`src/roster.js` is now `src/toddle/roster.js`, in the isolated world only.

- Nothing new on the window, and nothing new to Toddle: the page half's
  only requests are Toddle's own, extended as before (`closed-loop.test.mjs`
  lists every `fetch` line); the roster asks through the same query
  channel and allow-list as before.
- Fails safe: no port, or the switches off, and Toddle's request goes as
  Toddle made it; no answer in time (1.5 s before the request, two seconds
  after the answer), and Toddle gets its own answer with the added fields
  taken out (`strip`), so its cache always sees the shape it asked for.
- Decided in the extension's world only: the service answers nothing until
  it has read the switches from storage (so a first list is never narrowed
  for a teacher who switched My classes off), and narrows an answer by its
  own decision, not by anything the page half says it asked for. Each
  question's id is in the message literal: a setter a page script put on
  `Object.prototype` cannot take it.
- Everything the page half says is read for shape before use
  (`readBefore`, `readAfter`); a script that took the port first could at
  most show the extension, or Toddle, a course list of its own, as it
  could by wrapping `fetch` itself. The service's state reaches the home
  page features as an own read-only property of the isolated world's
  window, never an element of Toddle's page with that id.
- `TEE_ROSTER` is gone from the page world, so no page script can call it
  (e2e "there is no roster in Toddle's page to call").

Regression tests: `courses-page.test.mjs` (the thin half, its port, the
fallbacks, "no business logic is left"), `src/toddle/home/feed.test.ts`,
`service.test.ts` (both halves on a real channel), `security.test.mjs` (the
home channel, the kept first page), e2e home page and closed-loop checks.

**The Attendance dashboard's page half captures only.**
`src/page-world/attendance-page.js` worked out each row's class now and today's plan,
the sidebar's "Now" (a private handle on `window`), the marks and their
colours, the day the tab shows and the routine's days off, and read the
switches and licence from `TEE_FEATURES`. All of that is now in the
isolated world (`src/toddle/attendance/capture.ts`, `page-channel.ts`,
`src/features/attendance-now/switches.ts`). What changes:

- Nothing of it is on `window` any more: the `__TEE_ATTENDANCE_PRIVATE__`
  handle and `TEE_BLOCKS` are gone (the sidebar's page half reads a
  dashboard row itself, to take a click; its "Now" comes from the
  isolated attendance channel, checked by `page.ts` as before).
- It no longer reads `TEE_FEATURES` (the page world's switch and licence
  mirror). It is told on its private port what it may hand over, by
  `shouldRun()`, licence included: everything it read (the rows, every
  student, the Excusals tab) only while the dashboard's details run
  (`answers`); one student's own copy, asked for by id, while the sidebar
  runs (`now`: its Now card), and nothing else of anyone; anything but
  exactly `true` is no, and until told, nothing. And whether to extend
  Toddle's request (`extend`; until told, it does, as before). The sidebar
  decides on the path as Toddle's router reads it (`pagePath`,
  percent-decoded), so an encoded admin-portal address never opens `now`.
- It hands over plain copies, field by field, own properties only (a
  value a page script put on `Object.prototype` is never read as
  Toddle's), and the isolated world checks every one for shape before
  anything is worked out from it (`parseCapture`, `parseAvatars`), and
  checks what it works out again before it is drawn (`parseRows`,
  `parseExcusals`).

Regression tests: `security.test.mjs` "A2: no page script can ask the
dashboard about a student" (nothing on `window` but the run-once guard),
"A3", "the dashboard's page-world half draws nothing, and says nothing
about a student while the feature is off"; `attendance-page.test.mjs`
(the capture, the port, `answers` and `extend`); vitest `capture.test.ts`,
`rows.test.ts`, `switches.test.ts`; the end-to-end attendance checks.

**No switch state and no nonce in the page world.** `src/page-settings.js`
was `TEE_FEATURES` (a feature's switches and licence, from a
`localStorage` copy that could only switch off and a settings message
carrying a per-load nonce, `data-tee-sn`) and read the signed-in email,
which it posted on the window with that nonce (finding 8's design). Every
page half that read `TEE_FEATURES` is now told on its own channel (the
grid's student clicks, the home page, the dashboard), so it is gone, with
the copy (cleared from Toddle's site storage at start), the settings
message, the nonce and every window message of the extension's. What is
left is `src/page-world/viewer-page.js`: when the extension asks on a private channel
("viewer?", from `src/content/viewer.ts`, every two seconds until it has an
address, 30 times at most), it answers with the address it can read from
Toddle's store. The licence keeps only a plain, normalised address. Tests:
`security.test.mjs` finding 8 (no switch state, no nonce, no window
message anywhere in `src/` or `start.js`; the viewer's channel handed over
like every other), `src/content/start.test.ts` (the real page half on a real
channel; the asking schedule), `bundle.test.mjs`; e2e: a forged mirror and
settings message switch nothing on.

**Step 9: one source tree, the page world kept apart.** `app/` moved
into `src/` (`git mv`, no code changed), and the page-world halves into
`src/page-world/`. Only that folder ships from source (`INCLUDE` in
`scripts/build.mjs`: `src/page-world`, with `build/`, `icons/` and the
manifest), so no TypeScript source and no test reaches the package; the
manifest's page-world scripts all start with `src/page-world/`. The
security tests read it by that path (`security.test.mjs`,
`closed-loop.test.mjs`), Tailwind does not scan it, and the extension's
pages build into `build/src/pages/`. Checked: the packaged zip holds
`manifest.json`, `icons/`, `build/` and the eight files of
`src/page-world/`, and nothing else (and, from 13 October 2026,
`managed_schema.json`).

### A school's licence key by Chrome policy, 13 October 2026

The extension now reads managed storage (`chrome.storage.managed`), declared
by `storage.managed_schema` in the manifest (`managed_schema.json`, one string
property, `licenceKey`). No permission is added: managed storage comes with
`storage`. Only Chrome policy can write that area, so nothing on Toddle's page
and nothing a teacher does can set or change it; the extension only reads it
(`src/lib/licence.ts` `readManagedKey`, in the pages, `start.js` and the
background worker, whose allowed APIs `closed-loop.test.mjs` and
`bundle.test.mjs` now list it in). A key from policy goes through the same
checks as a typed one (signature, expiry, `bind`, revocation) and is never
written to local or synced storage, and the pages never render it. An
organisation key is accepted only from policy: typed, it is refused and not
stored; stored by an earlier version, it is removed. The revocation result
now names the key it is about (`sha`, its SHA-256), so a result for a typed
key is never applied to the school's key, or the other way round. Residual:
anyone with access to `chrome://policy` on a managed device can read the
key. Accepted, because an organisation key only works for accounts at the
school's own domains.

### Toddle compatibility checks and reports, 29 October 2026 (0.12.0)

The extension now checks Toddle's page structure as features rely on it,
keeps the result (`teeCompat`), shows it on the licence page and can send
it through the feedback form. Reviewed against the threat model:

- **A report leaking student data.** Everything kept or sent is a shape,
  made by one pure function (`src/toddle/compat/mask.ts`): digits, UUIDs,
  emails and hash-like runs are masked; a word survives only if it is in a
  fixed structural vocabulary (or camelCase made only of such words, or one
  of Toddle's capitalised enum words); anything with a space is `<text>`;
  numbers survive only as small whole counts. Shapes from the page world
  are masked again in the extension's world (`record.ts` `cleanShape`),
  and again when read back from storage. `mask.test.ts` tries names,
  emails, marks, comments, ids, names run into words, URLs with ids and
  markup; the end-to-end run checks a report from the stand-in page holds
  none of its students' names, emails or ids, or its assessments' ids or
  titles. Residual: a structural word is kept, so a student whose name is
  also such a word ("Grade", "Table") in a place a key is read would show
  as that word, without saying it is a name. Accepted: keys and class names
  are Toddle's code, not its data.
- **A new outside connection.** None: a report goes through the existing
  feedback form (`src/pages/menu/feedback.ts` `sendFeedback`, the one
  Formspree URL), under its own topic, from the licence page or the menu
  only. Nothing on a Toddle page and nothing in the background worker
  refers to it (`test/closed-loop.test.mjs`, unchanged for those). The
  closed-loop allow-list gained one line: `src/pages/shared/compat.ts`
  passes a `fetchImpl` through to `sendFeedback` (as `ClaimCard.tsx`
  does), and the end-to-end network record allows the feedback POST from
  the licence page as well as the menu. No permission, host or address was
  added.
- **Sending without the teacher's say.** Automatic reports are off unless
  the teacher switches them on (`teeCompatAuto` exactly `true`); then one
  goes per change in what is not ok, at most once an hour, claimed before
  it is sent so two pages opening do not both send it. Manual Send report
  is a person's click.
- **A page script forging checks.** One that was in Toddle's window first
  could take the gradebook's port and say `GBX_COMPAT` (or change the
  header's keys): the most it can do is make the gradebook pause, or a
  report say "changed", for that teacher in that browser. The ids it can
  name are fixed (`contract.ts`); what it says is bounded and masked; it
  cannot make anything be sent. The same page script could already break
  the gradebook outright.
- **Toddle's live styling (`src/tokens/live.ts`).** Toddle's CSS custom
  properties are adopted only when each parses as a colour, a size in a
  sane range, a weight or a shadow, by anchored patterns that admit no `;`,
  `{`, `}`, `<`, `url(` or `var(`; the one rule of ours is built from those
  values alone, as text. A value that does not check out leaves our own in
  place. A page script could set Toddle's variables before (as it could
  before 0.12.0) and change how our tools look on that page, nothing more.
- **Less page-world surface.** The sidebar no longer borrows Toddle's
  webpack loader or reads Toddle's icon module: that code
  (`iconShape`, `findIconExports`, the `icons?` message) is removed from
  `student-sidebar.js`, and `src/toddle/shape.ts` with it.
- **The gradebook header's tolerant labels.** When a header cell's React
  key is not in the known format, `gradebook-grid.js` looks for the id in
  the cell's props, a few levels up, and takes only a value that is exactly
  an assignment id Toddle's own list holds, or a tool column id in the
  grid's own format: no guessing from position or text
  (`test/hook.test.mjs`).

### Release 0.16.0, 2 November 2026

A security review of everything 0.16.0 changed (`git diff v0.15.0 v0.16.0`):
the module and part switches, the school's `modules` policy and the
background worker's new storage listener, the menu and welcome page locks,
the Mzizi Card, the Flag visibility module, the Attendance dashboard's
`answers` switch and the gradebook header width. No finding.

What was checked and held:

- **The school's policy cannot unlock anything.** `modules` is read only
  from `chrome.storage.managed`, which only the browser's administrator
  writes. `schoolModules()` keeps known switch names with true or false
  only, and never `enabled`. The licence is kept apart from `teeSettings`,
  and `shouldRun()` checks it after every switch, so a module set to on by a
  school or a teacher still needs a licence.
- **The worker's storage listener.** It acts on the managed `modules` and
  the local `teeSettings` only, and only re-applies the administrator's
  policy. Nothing on Toddle's page can write `chrome.storage`: the page
  world, Toddle's DOM and `postMessage` cannot reach it, and the content
  scripts write the flags key and the compatibility record only.
- **The new module check can only refuse.** `module` in `shouldRun()`
  adds `=== false` refusals before the licence check. The export's switch
  (`exportOn`) sits in front of `licensed("export")`, not in its place.
- **The Attendance dashboard's `answers`.** Now either tab's details; both
  are decided by `shouldRun()` with the attendance licence, which fails
  closed (no licence state: "none"; not ready: "unknown"). It governs what
  the page half hands to the isolated world, copies of Toddle's own
  answers; nothing goes from the isolated world into the page world.
- **Flag visibility.** Flags are left to Toddle only when `flagVisibility`
  is false, which only the teacher's own extension pages or the school's
  policy can set. On by default.
- **No new sinks or connections.** No `dangerouslySetInnerHTML`,
  `innerHTML`, `eval`, `fetch`, `postMessage` or message listener was
  added; the manifest changed its version only (no new permission, host or
  `externally_connectable` entry).

### Release 0.17.0, 21 November 2026

A security review of everything 0.17.0 changes against `main` (0.16.0):
`git diff origin/main...HEAD`, 17 files. The only shipped source change is
`src/page-world/gradebook-grid.js` (the scroll keeper and the flag-icon
click); the rest is the Firefox package (`scripts/lib/firefox.mjs`,
`scripts/build.mjs`), the release check (`scripts/check-version.mjs`,
`scripts/lib/changelog.mjs`), docs, tests and the version. Done by Claude
Code (an AI assistant) at the owner's request, by reading the diff and the
code around it, running the checks below, and holding the result to this
document's threat model. It is not an independent or third-party audit, and
it was not run against a real Toddle. One finding, fixed; one observation.

Method and results:

- **Manifest and packaging.** `manifest.json` changed its version only:
  `permissions` is still `["storage"]`, `host_permissions` still
  `https://web.toddleapp.com/*`, `externally_connectable` unchanged. The
  Chrome package is built from the same allowlist (`INCLUDE` in
  `scripts/build.mjs`); no test, e2e fixture or key is packaged.
- **Dependencies and build.** `package.json` and `package-lock.json` change
  the version only: no dependency was added, removed or bumped, and no
  script fetches or runs anything new. `npm audit --omit=dev` and
  `npm audit`: 0 vulnerabilities.
- **New sinks and connections.** The added lines contain no `innerHTML`,
  `outerHTML`, `insertAdjacentHTML`, `eval`, `Function`, `fetch`,
  `XMLHttpRequest`, `postMessage`, message listener, `chrome.*` call or
  storage access. The extension's three outside destinations (the feedback
  form, the revocation list, the claim redemption) are unchanged and still
  held by `test/closed-loop.test.mjs`. No secret or key pattern appears in
  the diff.
- **Gradebook scroll keeper** (`keepScroll`, `gradebook-grid.js`). Four
  passive, capturing window listeners (`wheel`, `keydown`, `touchmove`,
  `pointerdown`) only set a flag; none reads the event (no key or pointer
  data). It reads and sets `scrollTop` and `scrollLeft` on the grid's
  scrollers for at most 600 ms per call (an older loop stops when a newer
  one starts). No data leaves it.
- **Flag-icon click** (`drawWithIcons`, `onFlagIcon`). While Toddle draws a
  student cell that has flags, `ctx.drawImage` and the sprite manager's
  `drawSprite` are wrapped for that one call and restored in `finally`;
  only numbers (x, y, width, height, relative to the cell) are kept, in
  `ICONS`, a null-prototype object keyed by row: no student data, no image,
  no name. `onFlagIcon` reads `ev.localEventX` and `localEventY` and only
  when both are numbers; its one effect is to pass a click or hover to
  Toddle's own handler instead of opening the sidebar. Concealed flags are
  not drawn, so nothing is noted for them and a click there is the
  sidebar's (e2e: "flags concealed: a click where a flag icon would be
  opens the sidebar, not Toddle's flags"). A script in Toddle's page can
  already call Toddle's own handlers, so this gives it nothing it did not
  have, and `test/security.test.mjs` (finding 11: a page script cannot
  reveal concealed flags) still holds.
- **Firefox manifest** (`scripts/lib/firefox.mjs`). Derived from the Chrome
  manifest by deleting `externally_connectable`, `key`,
  `storage.managed_schema` and `options_page`, and adding the event page,
  `options_ui` and `browser_specific_settings.gecko`. Permissions, host
  permissions and content scripts are asserted equal to Chrome's
  (`test/firefox.test.mjs`). Dropping `externally_connectable` removes the
  claim page's channel on Firefox. The worker's `onMessageExternal`
  listener stays and still refuses any sender whose origin is not
  `https://licenses.nyuchi.com` and whose page is not `/claim`, so another
  Firefox add-on cannot use it.

Finding (low, fixed): **the Firefox data declaration understated what the
feedback form can send.** `data_collection_permissions.optional` named
`technicalAndInteraction` only, but the feedback form sends the teacher's
typed message and, if given, their email address to Formspree. Not
exploitable, and the form sends only when a teacher presses Send, but
Mozilla asks for the truth. Fixed: `personalCommunications` and
`personallyIdentifyingInfo` are declared as optional, with a test in
`test/firefox.test.mjs`. The one-time claim token a teacher pastes (a POST
to the licence server) is not declared as a category: left to the owner to
decide when listing on addons.mozilla.org.

Observation (informational, no change): the flag-icon positions in `ICONS`
are noted when Toddle draws a cell and replaced when it draws that row
again. A change of the flag switch repaints the grid (`flags-page.js` asks
for it through the private handle), so a stale position lasts at most a
frame, and a script in the page can already call Toddle's handlers. Clearing
`ICONS` when the flag switch changes would close that frame as well; not done
in this release, so the reviewed and tested behaviour is what ships.

### Release 0.22.0, 2 December 2026

The licences are removed and the extension is open source (Apache-2.0;
issue #160). Reviewed against 0.21.0 with the security-review process
(`git diff origin/main..claude/open-source`, 91 files). No findings. Done by
Claude Code (an AI assistant) at the owner's request, by reading the diff and
the code around it and holding it to this document's threat model; not an
independent or third-party audit.

- **Two new read-only queries, for the teacher view's class lists.**
  `getStaffCourses` (a staff member's active classes: id, title, course) and
  `getCourseStudents` (one class's students: id, name, school email). Both go
  through `queries.js`'s allow-list, word for word with one numeric id, on the
  teacher's own Toddle session; `test/security.test.mjs` checks that altered
  text, extra variables and non-ids are refused. Neither asks for contacts,
  flags, grades or results. Both are sent only on a person's click (Show class
  lists, then opening a class) and kept in the tab's memory for five minutes.
  Nothing leaves the browser: Email opens the teacher's own mail app through
  `groupMailto`, and Copy emails needs a trusted click. Toddle decides what the
  signed-in teacher may see.
- **Smaller surface.** `externally_connectable`, the background worker's
  `onMessage` and `onMessageExternal` listeners, the page-world viewer
  channel (`tee-viewer-port`, `viewer-page.js`) and the worker's only
  `fetch` are gone. The worker has three listeners and makes no network
  request; `test/closed-loop.test.mjs` holds it to that and checks that
  nothing shipped names licenses.nyuchi.com.
- **The isTrusted checks that went.** In the gradebook, a person's own
  click (isTrusted) was required only to open the licence page. Loading an
  assessment and the export never depended on it, and their controls sit in
  closed shadow roots that Toddle's page cannot reach; queries still pass
  `queries.js`'s allow-list with the teacher's own Toddle session.
- **Less data.** `src/background/forget-licence.ts` deletes, on update, every
  key the licence code stored (`licence`, `licenceViewer`, `licenceCheck`
  locally; `licence` in synced storage), checked against the removed
  module's keys. A school's managed policy is not the extension's to write.
- **Links.** The About, menu and welcome pages link only to fixed addresses
  (`src/pages/menu/links.ts`) with `rel="noopener noreferrer"`. No new
  `innerHTML`, `dangerouslySetInnerHTML` or `eval`. Permissions unchanged.
- **Release workflow.** The placeholder-licence-key gate is replaced by
  `publishable=true`; triggers are unchanged (`push` to main and
  `workflow_dispatch`).

### Release 0.35.0, 14 December 2026

Toddle's API gateway began refusing the extension's queries by their
operation names (`tee…`, `gbx…`). Reviewed against v0.34.0:

- **Operation names.** Every query now carries the name Toddle's own app
  uses for the same question. The query texts are unchanged, and
  `queries.js` still allows only those texts, word for word, with their
  variables' shapes and no mutation. No `WATCH` hook in `hook.js` listens on
  any of the new names, and the extension's requests still go out through
  the fetch captured at load, so Toddle's own code neither sees nor answers
  them.
- **The probe.** When a query's fetch rejects with a `TypeError`, `hook.js`
  sends one `query { __typename }`: no operation name, no variables, to the
  endpoint already checked by `isToddleGraphql`, with the headers already
  kept, through the same inert options as every query. It reads only
  `response.ok`, and is sent at most once per 30 seconds however many
  queries fail. A page script that changed `TypeError.prototype.name` can
  only change which reason is reported (blocked, offline or the raw
  error), never what is sent.
- **Reasons.** `reason.ts` classifies errors into six fixed reasons, and the
  sidebar shows only fixed sentences: no text from Toddle's answer reaches
  the page.

Found: nothing to fix. Tested: `test/security.test.mjs` covers the probe
(blocked and offline, the probe's body, endpoint and sign-in).

### Release 0.36.0, 14 December 2026

Reviewed against v0.35.0: two new runtime contracts in
`src/toddle/contract.ts`, `sidebar.page-hook.query-channel` and
`gradebook.page-hook.query-channel`. They are recorded through
`noteContract`, which cleans every shape again (`mask.ts`); the only shape
written is `{ blocked: true }`. The sidebar hears each answer through a
callback that receives a reason from `reason.ts`'s fixed list, never
Toddle's text. Nothing new is sent: the record is read by the extension's
own pages and leaves the browser only as before (Send report, or the
opt-in). The end-to-end stand-in's refusal of `tee*` and `gbx*` names is
test code.

Found: nothing to fix.

### Release 0.37.0, 14 December 2026

Reviewed against v0.36.0: `src/toddle/compat/selfcheck.ts` runs on Toddle's
pages in the isolated world. It asks the roster for `getStudentDetails`
(`{ id: "0" }`) and `getCourseDetailsBatch` (`{ c0: "0" }`): texts and
variable shapes the gate already allows, through the same channel and
`hook.js`'s checks of host and method. Id `0` names no record, so no
student's data is asked for; the answer is discarded, and only whether
Toddle answered is recorded, as `ok` or `changed { blocked: true }`. It
runs at most every six hours (`teeCompatSelf`, a timestamp). Its storage
calls use the promise API, so the content script's chrome APIs stay
storage and the version (`test/bundle.test.mjs`). `flags.dom.alerts` is
now checked: `document.querySelector` on the concealed selectors, once
per page address, no read of the flags' content.

Found: nothing to fix.

### Release 0.39.0, 14 December 2026

Reviewed against v0.38.0. The first release that can change Toddle, so the
review asked one question: can anything but a teacher's confirmed grades
reach Toddle as a write?

- **The gate.** `queries.js` `allowedWrite` accepts three operations only
  (`handleAssessmentToolResponse`, `createIBPYPElementRatings`,
  `deleteMultipleIBPYPElementRatings`), each matched to its text word for
  word. Every variable is checked by name and shape: ids are digits only,
  scores are short decimals, tool and element types come from fixed lists,
  `subjectiveResponse` must be empty, `studentAssessmentEvaluationId` must
  be Toddle's constant, extra keys are refused, and a request carries at
  most 200 ratings. `test/security.test.mjs` sends nine refused shapes.
- **The switch.** `hook.js` refuses every write unless the isolated world
  has turned writing on through the private port; the switch is
  `gradebookEdit`, off by default and lockable by policy. A page script
  cannot reach the port, so it can neither turn writing on nor ask for a
  write (`writes: never through the window channel`). Turning the switch off turns writing
  off at once.
- **The order of checks.** writes-off, then the gate, then headers and
  endpoint, then Toddle's GraphQL host, then the request
  (`test/closed-loop.test.mjs` asserts the order).
- **What is read to write.** The staff id comes from Toddle's own
  `userInfo` entry, `id` and `user_type` only; the token in that entry is
  never read. Course ids come from the page address, term from Toddle's
  own assignment list; a locked term opens read-only.
- **The teacher decides.** Nothing is written until a summary of every
  change is confirmed; Undo writes back the previous values, through the
  same gate.

Not verified live: checklist and single-point rubric writes (allowed by
type; the mock class has neither). Score-based rubric and learning-goal
columns stay read-only.

Found: nothing to fix.

### Release 0.40.0, 15 December 2026

Reviewed against v0.39.0. Edit grades moves into the gradebook's cells and
the sidebar (issue 214); the review asked whether that opens any new way to
write, or any new way for the page to steer the extension.

- **Writes.** Unchanged: the same gate, switch and order of checks as
  0.39.0, and nothing is sent until the teacher confirms the summary in
  the sidebar. Picking a level or typing a score in a cell only changes
  the extension's own state.
- **What the page world now says.** A cell click carries the cell's box
  (`bounds` from the grid, four numbers). `gradebook-grid.js` keeps only
  finite numbers of a cell's size; `bridge.ts` `cellBox` checks them again
  and drops anything else, and the box only places the editor on screen.
- **The new message.** `GBX_CELL_MOVE` comes from the isolated world on
  the private port (never the window) with a direction of 1 or -1; the
  page world answers with the next row's cell as a click. It reads the
  row's student key only, as a click does.
- **Drawing a change not saved.** `withPending` paints from the
  extension's own state; the page world keeps a pending cell's own colour
  instead of Toddle's status there, and draws nothing else differently.

Found: nothing to fix.

### Release 0.39.8, 26 December 2026

Reviewed against v0.39.7. Edit grades takes score-based rubrics, and Save
reads Toddle's grades again before it writes (issue 210).

- **Writes.** The gate is unchanged. `allowedWrite` already took
  `SCORE_BASED_RUBRIC` as a tool response type; a score-based rubric sends
  that one request and no rating. The switch, the order of checks and the
  teacher's confirmed summary are as in 0.40.0.
- **The read before a save.** It is the gradebook query the extension
  already asks, through the same channel. If it fails, or any grade the
  save would change differs from what the column was read with, nothing
  is sent.

Not verified live: a score-based rubric save on real Toddle. Learning-goal
columns stay read-only.

Found: nothing to fix.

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
