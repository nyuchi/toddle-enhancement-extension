# Architecture

How the Toddle Enhancement Extension is built: what runs where, how the
parts talk to each other, where the trust boundaries are, and what each
permission is for. For what each feature does, see the
[README](../README.md); for what is read from Toddle,
[data-schema.md](data-schema.md); for building and testing,
[development.md](development.md).

## Overview

A Chrome Manifest V3 extension. It runs on `https://web.toddleapp.com/*`
only, reads Toddle with the teacher's own session, and sends nothing from
Toddle anywhere. It writes to Toddle only when a teacher has turned on Edit
grades (off by default, lockable by policy) and confirms saving a column of
grades: then only the three requests Toddle's own gradebook sends, checked
field by field in `queries.js` (`allowedWrite`) and refused by `hook.js`
while the switch is off.

Code runs in four places:

1. **The service worker** (`build/background.js`, built from
   `src/background/`): opens the welcome page on install and applies a
   school's `modules` policy to the switches. On the update from 0.8.2 or
   earlier (when flags were hidden by default) it conceals flags for a
   teacher who never touched the switch; otherwise a teacher's flags choice
   carries over as it is. On any update it deletes what the licences of
   0.21 and earlier kept (`forget-licence.ts`). It makes no network
   request.
2. **Isolated-world content scripts** on Toddle's pages: the extension's
   own JavaScript world for the page. They share the DOM with Toddle but
   not JavaScript objects, can use `chrome.storage`, and never see Toddle's
   sign-in.
3. **The page-world (MAIN) bridge** on Toddle's pages: small scripts in
   Toddle's own JavaScript world, because only there can Toddle's sign-in,
   React props, canvas grid and store be reached. Any script on the page
   shares this world, so code here trusts nothing it did not capture itself
   before Toddle's scripts ran.
4. **The extension's own pages**: the toolbar menu, the About page and
   the welcome page, at `chrome-extension://<id>/build/src/pages/…`.

Everything lives in `src/` ([rebuild-plan.md](rebuild-plan.md), step 9),
in two clearly separate parts:

- `src/page-world/`: the page-world (MAIN) halves, plain JavaScript that
  ships as it is, and nothing else: the home page's, the student
  sidebar's, flags' and the Attendance dashboard's halves, the query channel and write block, the gradebook's canvas
  patch, and the query allow-list. They read Toddle's page and decide
  nothing ([#42](https://github.com/nyuchi/toddle-enhancement-extension/issues/42)).
  Keep this folder small: it is what the security review reads first.
- The rest of `src/`: TypeScript and React on Mzizi's components and
  Toddle's design tokens. The three extension pages; inside Toddle, the flags switch, the
  student sidebar with its teacher group, the gradebook, the home page's
  My classes and teacher names, and the Attendance dashboard's details;
  and everything of the isolated world at `document_start`
  (`src/content/start.ts`): the switch definitions every part shares
  (`src/lib/settings.ts`), the
  page halves' private channels and the switches carried into the page;
  and the background worker (`src/background/`).
  Vite+ builds it into `build/`, which is not in git.

What ships is `manifest.json`, `src/page-world/`, `icons/` and `build/`
(`INCLUDE` in `scripts/build.mjs`). Nothing else is packaged: no other
source and no test.

## Component map

In manifest order. "start" is `document_start`, before Toddle's own
scripts; "idle" is `document_idle`, after the page is drawn.

| File                                    | Runs in        | When  | Job                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------- | -------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/page-world/queries.js`             | MAIN, ISOLATED | start | Every query the extension may send, word for word, and `allowed()`, the gate that checks one before it is sent                                                                                                                                                                                                                                                                                                                                      |
| `src/page-world/hook.js`                | MAIN           | start | Wraps `fetch`: Toddle's endpoint and sign-in, kept in its closure; the query channel (`allowed()`, inert bodies), the write block; a copy of Toddle's answers by operation name for `gradebook-grid.js`, on a private handle                                                                                                                                                                                                                        |
| `src/page-world/gradebook-grid.js`      | MAIN           | start | The gradebook's canvas grid: the `DataEditor` patch and its index translation, the grade badge renderer, header labels from React keys, raw measurements; the cell transforms of `flags-page.js`; the student column's click, to `student-sidebar.js` through a private handle; its private port to the gradebook                                                                                                                                   |
| `src/page-world/flags-page.js`          | MAIN           | start | The canvas half of flags, and nothing else: while concealed (and until told: it fails closed), canvas cells are handed to the grid without their flag icons, but the revealed student's; told on a private port                                                                                                                                                                                                                                     |
| `src/page-world/courses-page.js`        | MAIN           | start | Home page, page half, no decisions: adds a fixed set of fields to Toddle's course list request, hands every answer to the course list service in `start.js` on its private port and hands Toddle what it is told (or, unanswered, its own answer with the fields taken out); asks Toddle's Apollo client to load the list again                                                                                                                     |
| `src/page-world/attendance-page.js`     | MAIN           | start | Attendance dashboard's page half, capture only: extends the Students tab's request; copies Toddle's dashboard answers, each avatar's student and the page's clock to `src/toddle/attendance` on its private port, while told it may                                                                                                                                                                                                                 |
| `src/page-world/student-sidebar.js`     | MAIN           | start | The sidebar's page half, no UI: who a click is about; what only the page holds (year and settings raw, by the names asked; chat), on only for the address it was told; marks one student's flags for a reveal                                                                                                                                                                                                                                       |
| `build/content/start.js`                | ISOLATED       | start | `src/content/start.ts`: conceals flags at once unless the page's copy says exactly shown, and hands `flags-page.js` its private port; hands every other page half its private port (`channels.ts`); installs `TEESettings` (`src/lib/settings.ts`); conceals flags at once where stored (`stored-flags.ts`); the home page's course list service (`src/toddle/home/service.ts`, `feed.ts`): who teaches each class, My classes, the kept first page |
| `src/page-world/queries.js`             | ISOLATED       | idle  | `TEEQueries` in the isolated world, before `build/content/toddle.js`: the rebuilt features' queries (the roster, `src/toddle/roster.js`, is built into `toddle.js`)                                                                                                                                                                                                                                                                                 |
| `build/content/toddle.js` + `flags.css` | ISOLATED       | idle  | The rebuilt features (`src/content/toddle.tsx`): flags (switch, concealing, the one reveal), the sidebar, the home page, the gradebook, the Attendance dashboard's details                                                                                                                                                                                                                                                                          |
| `build/background.js`                   | service worker | —     | `src/background/worker.ts`: opens the welcome page on install; applies the school's `modules` policy; on the update from 0.8.2 or earlier, conceals flags for a teacher who never touched the switch; on an update, deletes the old licence keys (`forget-licence.ts`). No network                                                                                                                                                                  |
| `build/src/pages/menu.html`             | extension page | —     | The toolbar menu (`action.default_popup`): switches, "Free and open source" with About and Support the project, version, help, feedback form                                                                                                                                                                                                                                                                                                        |
| `build/src/pages/options.html`          | extension page | —     | The About page (`options_page`): free and open source, the source and its licence, Support the project, help, refunds for licences bought before 0.22.0, and the Toddle compatibility card                                                                                                                                                                                                                                                          |
| `build/src/pages/welcome.html`          | extension page | —     | The welcome page: on install                                                                                                                                                                                                                                                                                                                                                                                                                        |

The extension pages import the same switch module (`src/lib/settings.ts`,
installed first by `src/pages/shared/install.ts`) as `start.js` does on
Toddle, so the menu and Toddle never disagree about a switch. The CSS file listed
with a content script (`build/content/flags.css`, copied from
`src/content/flags.css` by the build) is injected by Chrome before the page
is drawn, so concealed flags never flash.

In `src/`:

| Folder            | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/pages/`      | The three extension pages; `shared/` holds the switch rows, page layout and frame guard                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/content/`    | `toddle.tsx`, the isolated-world script for every rebuilt feature (`document_idle`), and its stylesheet; `start.ts`, what has to be in place at `document_start`                                                                                                                                                                                                                                                                                                         |
| `src/lms/`        | The LMS adapter (`adapter.ts`): where each kind of page a feature runs on is, and the hosts the manifest names; `toddle.ts` is Toddle's, `toddle.manifest.json` its hosts and content scripts (written into `manifest.json` by `scripts/manifest.mjs`), `adapters.json` every LMS the one extension supports, `data.ts` what an LMS answers (Toddle's from `src/toddle/roster.js`), `active.ts` which LMS a page is, by its address ([lms-adapters.md](lms-adapters.md)) |
| `src/features/`   | The feature registry (`registry.ts`, `define.ts`) and one folder per rebuilt feature (`flags/`, `student-sidebar/`, `gradebook/`)                                                                                                                                                                                                                                                                                                                                        |
| `src/toddle/`     | What depends on Toddle's internals: shape checks, icons, the clock, the gradebook's grid DOM and page-world channel, the flags' canvas channel (`flags/`), the home page's course list (`home/`: read, narrowed and answered from `document_start`), and the roster (`roster.js`, isolated world only)                                                                                                                                                                   |
| `src/runtime/`    | `mount.tsx`: one closed shadow root per feature; `shadow-css.ts`: styles made safe for a shadow root                                                                                                                                                                                                                                                                                                                                                                     |
| `src/components/` | Mzizi's primitives (`ui/`) and `SectionErrorBoundary`                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/tokens/`     | `toddle.css` maps Toddle's tokens onto Mzizi's names (inside Toddle); `mzizi-globals.css`, Mzizi with the Nyuchi brand, for the extension's pages                                                                                                                                                                                                                                                                                                                        |
| `src/lib/`        | Typed access to `chrome.*` and the shared scripts, a small store, local-only logging                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/page-world/` | The page-world halves, plain script, shipped as they are (the component map above); nothing else                                                                                                                                                                                                                                                                                                                                                                         |
| `src/background/` | The service worker, built into `build/background.js`                                                                                                                                                                                                                                                                                                                                                                                                                     |

## Data flow

```
 extension pages (menu, About, welcome)
        │ chrome.storage.local: teeSettings, gbxHideFlags
        ▼
 ISOLATED, start: start.js (switches, channels,
                  the home page's course list service) ═ private port ═► MAIN: courses-page.js
 ISOLATED, idle: toddle.js (roster) ── query + MessageChannel port ──► MAIN: hook.js
 ISOLATED, idle: toddle.js (gradebook) ═ private port ═► MAIN: gradebook-grid.js ─ private handle ─► hook.js ── fetch ──► Toddle GraphQL
                                                         ▲ cell transforms (private handle)
 ISOLATED, idle: toddle.js (flags) ═ private port (start.js) ═► MAIN: flags-page.js
 ISOLATED, idle: toddle.js (sidebar) ◄── private MessageChannel ──► MAIN: student-sidebar.js

 background.js: no network
 menu feedback form ── POST on Send ──► formspree.io
 About page / menu: a Toddle compatibility report ── POST, on Send report
                    or with the teacher's opt-in ──► formspree.io (the same form)
```

### Switches: storage to page

The extension pages write `teeSettings` and `gbxHideFlags` to
`chrome.storage.local`. Every decision is made in the extension's world,
from there: `shouldRun()` for each feature. The page world holds no switch state at all (since the trim;
until then it had `TEE_FEATURES`, a `localStorage` copy, `tee-settings`,
and a settings message with a per-load nonce). Each page half is told what
it needs on its own private channel: whether to extend a request, whether
to answer, whether the sidebar takes clicks on this page. So there is
nothing on Toddle's page a script could write or post to switch anything
on (`test/security.test.mjs`, finding 8). The old `tee-settings` copy is
cleared from Toddle's site storage at start.

The master switch (`enabled`) is checked before anything else
(`TEESettings.switchedOn`, `shouldRun`): off is off,
including for free features. A change takes effect on open Toddle tabs at
once, without a reload.

### Reading Toddle: the query channel

Toddle's web app talks to `…toddleapp.com/graphql` with the teacher's
session. `hook.js` wraps `window.fetch` at `document_start`, before
Toddle's scripts, and:

1. remembers the endpoint and the sign-in headers Toddle sends, inside its
   own closure (never on `window`, never in storage);
2. runs a query for the extension's other scripts only if `allowed()` in
   `queries.js` matches it exactly, with the right variables, to Toddle's
   own API host, checked again just before each send; the built-ins the
   gate uses are captured before any page script runs, so a page script
   cannot loosen it by replacing `String.prototype` or `URL`;
3. refuses any mutation sent through it: the extension cannot change
   Toddle.

It does nothing else: the gradebook's grid patch is its own file,
`gradebook-grid.js`, which takes `hook.js`'s private handle (the query
runner, and a copy of Toddle's answers by operation name) and removes it
from `window` before any page script runs. The gradebook asks on its own
private channel (below), through that handle. The roster
(`src/toddle/roster.js`, isolated world, in `build/content/toddle.js`) asks
on the window, and each of its questions carries a `MessageChannel` port: the
answer comes back on that port only, so no other listener on the page can
overhear it. What the channel uses to send and answer (`postMessage`, the
message event's fields, `Promise`'s `then`, `Response`'s `json`,
`JSON.stringify`) is taken when `hook.js` loads, and the request it sends is
built so that nothing a page script adds to `Object.prototype` can change
it (security review, finding 18).

Two of Toddle's own requests are also extended in flight
(`courses-page.js`: `getCoursesFeed`; `attendance-page.js`:
`getStudentTabsAllAttendanceDetails`): fields are added to the query and
removed from the answer before Toddle's app sees it. For the course list,
the page half only adds the fixed fields and hands the answer over; the
extension's world (`src/toddle/home/feed.ts`, in `build/content/start.js`
from `document_start`) reads it, narrows it for My classes, takes the
fields out and hands back what Toddle gets. If it does not answer in two
seconds, Toddle gets its own answer, the added fields taken out. On the Attendance
dashboard, Toddle's other answers (the Excusals tab's lists, the day's
bell schedule and rotation days) are read from a copy: the request goes as
Toddle sent it and Toddle gets the very answer that came back. Toddle's other requests
pass through untouched, and none is blocked.

### The gradebook

Toddle draws the gradebook body on a `<canvas>` (glide-data-grid); the
header is a DOM table. The README's [How it works](../README.md#how-it-works)
covers the patch in detail. In short:

1. `hook.js` hands `gradebook-grid.js` (privately, in the page world) a
   copy of Toddle's own `getGradebookAssignments` answers, and
   `gradebook-grid.js` passes them on, as they came; the gradebook reads
   the assessments out of them, in the order shown
   (`assignmentsFromPages` in `src/toddle/gradebook/bridge.ts`).
2. When a teacher expands a tool, the gradebook (`src/features/gradebook/`)
   asks for that assessment once (`getAssignmentBasicDetails`, through `hook.js`'s
   query channel), parses it into columns, and sends the cells, with the
   canvas's status colours (`CANVAS_STATUS`, `src/tokens/gradebook.ts`), to
   `gradebook-grid.js` (`GBX_SET_GRID`); and the students, by email, for
   the student column's click (`GBX_STUDENTS`).
3. `gradebook-grid.js` patches the grid's `DataEditor` render: it splices
   the extra columns in, answers `getCellContent` for them, and translates
   every index-based callback so Toddle's own columns keep working. It
   decides nothing about them: it draws what it is handed.
4. Whether the canvas took them is the gradebook's call
   (`src/toddle/gradebook/verify.ts`): `gradebook-grid.js` only measures
   when asked (`GBX_MEASURE`) and nudges the grid when told
   (`GBX_REDRAW`); the schedule and the verdict are in the isolated world.
   If the canvas will not take the columns, the gradebook shows the same
   data as a table under the toolbar.

The gradebook and `gradebook-grid.js` talk on a `MessageChannel` of their
own, as the sidebar and its page half do: `build/content/start.js`
(`src/content/channels.ts`; isolated world, `document_start`, listed after
the page halves) makes it and hands `gradebook-grid.js` its end in an event
dispatched synchronously, before any of Toddle's scripts run;
`gradebook-grid.js` takes the first port only. Nothing of the gradebook's goes on
the window, so a page script that comes later cannot hear its queries or
their answers, answer first, or paint columns into the grid. Everything the
gradebook hears is shape-checked (`src/toddle/gradebook/bridge.ts`).

The columns are free, with no locked controls (from 0.22.0): nothing is
asked of Toddle until a teacher expands an assessment, and an export (Excel
or CSV) is made only on a teacher's click.

**Cell colour is the submission status**, always, as everywhere in
Toddle's gradebook. A rubric level or grade whose grade scale has a colour
set in Toddle sits in a **badge** of that colour inside the cell: drawn on
the canvas by a custom cell renderer added beside Toddle's own (`BADGE` in
`gradebook-grid.js`, the one piece of drawing in the page world: the grid
calls it there), and as a `<span class="gbx-badge">` in the table. The colour
comes from Toddle (`GradeScaleValue.color`), is accepted only as
`#rgb`/`#rrggbb` (`gradeColour` in `src/features/gradebook/core.ts`), and
the badge's text is dark or white by contrast (`inkOn`). If Toddle refuses
the `color` field, the query is sent once more without it
(`GRADEBOOK_PLAIN`) and cells show plain text.

**No descriptor, rubric level, scale or colour is set in the code.** All
of them come from Toddle, per assessment.

### Student flags

Flag visibility has two states. **Shown** is the default: Toddle's own flag
icons and its student popover are exactly as Toddle draws them, and nothing
of the extension's acts on them (the switch in Toddle's header is the only
thing of ours there). **Concealed** is the teacher's choice, for a screen
shown to a class. The choice is `gbxHideFlags` in `chrome.storage.local`
(its long-standing key): `true` only once a teacher conceals flags; absent
means shown. Nothing is ever hidden or moved: Toddle's popover is where a
flag's links and attached documents are. Throughout, it fails closed: where
the extension cannot be sure, flags stay concealed.

- `build/content/toddle.js` (from `src/features/flags/`) mounts the switch
  ("Show student flags", pressed while shown) in Toddle's header, in a
  closed shadow root, and conceals the flags Toddle draws as ordinary DOM
  by a class on `<html>` (`tee-conceal-flags`) and the rules in
  `src/content/flags.css` (built into `build/content/flags.css`; the same rules as `concealing.ts`):
  `filter: grayscale(1) contrast(0) blur(8px)`, `opacity: 0.35`,
  `pointer-events: none` and `interactivity: inert`. Grayscale takes the hue
  out, `contrast(0)` flattens every pixel to one grey, the blur smears the
  shape and the count, the opacity makes it faint; a filter and opacity
  paint over the flag where it is, so nothing reflows.
  `interactivity: inert` (Chrome 135 and later) takes it out of reach of
  Tab, Enter and
  Space; on an older Chrome the flags feature sets the `inert` attribute on
  concealed flags itself. Never `display: none`. No `:hover`, `:focus` or
  click rule: nothing on the page uncovers a concealed flag. While flags are
  shown, the class, the stylesheet and every mark are gone.
- It mirrors the choice in force (`concealingNow`: the master switch off is
  "shown") to `localStorage` (`tee-blur-flags`, a name kept from when
  concealing was blurring) so `build/content/start.js` can act at
  `document_start`. Until it has read the stored choice it decides nothing.
- `build/content/start.js` (`src/content/start.ts`, isolated world,
  `document_start`) conceals at once unless that copy says exactly `"0"`
  (no copy, an old one, or storage refused: concealed, until the flags
  feature says otherwise a moment later). `stored-flags.ts` (in `start.js`), also at
  `document_start`, conceals at once where the stored choice is concealed,
  even with an out-of-date copy.
- A canvas cannot be covered, so the canvas half, `flags-page.js` (page
  world), registers a cell transform with `gradebook-grid.js` (through a private
  handle, removed from `window` before any page script runs) that returns
  a copy of each student cell with its flag icons emptied. Toddle's own
  objects are never changed. It decides nothing: it starts concealed, and
  is told the state, the reveal and when to repaint on a private
  `MessageChannel` that `start.js` hands it, in a synchronous event before
  Toddle's own scripts run (`src/toddle/flags/page-channel.ts`). Anything
  but exactly `hidden: false` conceals. The flags feature owns the repaint
  schedule (at once, then again while a just-mounted grid does not take
  it, for about six seconds). While flags are shown, the transform is not
  in the grid at all.
- Master switch off: nothing is concealed, nothing of ours is left, and the
  switch leaves the header.

**The one reveal.** While flags are concealed, the student sidebar's "Show
flags" (a person's click: `isTrusted`, in a closed shadow root) shows the
open student's flags, for them alone (`src/features/flags/reveal.ts`):

- in the panel;
- on Toddle's page: the sidebar's model sets a store shared, in the
  isolated world only, with the flags feature. The flags feature makes a
  fresh random token, adds one style rule that uncovers flags carrying that
  token (`data-tee-flags`), and asks the sidebar's page half, on its private
  port, to mark that student's flags with it. While the reveal lasts the
  page half watches the page itself and marks again before every paint, so
  a row React reuses for another student loses its mark at once. It marks a
  flag only when it can tie it to that student and no one else
  (`flagOwner`):
  - the props React keeps above the flag: the nearest person (`id` and
    `userType`, as Toddle's access point carries them), 15 levels up at
    most, with no more than one person under it; a member of staff, a
    malformed id or more people: unknown;
  - the flag's row: climbing from the flag (six levels at most, never out of
    Toddle's popover, and stopping at the first container with more than one
    thing in it), the first container that shows a person. It must show
    that one student, nobody it cannot tell (a photo whose props are out of
    reach, staff, an avatar with no label, a link with no id) and no other
    flag;
  - the two must agree: with props, the row may show no person, but never
    another; with no props, the row alone decides;
  - in Toddle's student popover: the popover's own props, else the very
    popover element that appeared right after the page half's own hover for
    "Open in Toddle" for that student (forgotten when the reveal ends). A
    name decides nothing.

  Anything else stays concealed.

- in the gradebook grid: the canvas half is told the student's id
  (`reveal`) on its private channel, and leaves that student's row as
  Toddle drew it, matched by the id on Toddle's own access point in the cell
  (`data.tooltip.props`), and nothing else.

The reveal ends when the panel closes, another student or a class view opens,
the sidebar is switched off, or flags are shown or concealed again
(`model.ts`); after such a change, only a new reveal counts. It is never
stored, and nothing on the page can start one: the store is out of the
page's reach, a script's click on the button is not trusted, nothing
listens for a message on the window, and a forged mark has no rule.

**The updates from hiding and blurring.** The same key once hid flags
altogether (Toddle's popover section included), then blurred them until
pointed at. A teacher's choice carries over: `gbxHideFlags` is kept and now
means "conceal", so nothing a teacher had covered shows on a shared screen
after an update. Up to 0.8.2 flags were also hidden by default, with nothing
stored; on the update from 0.8.2 or earlier, `background.js` stores
"conceal" for a teacher who never touched the switch. A new install, or an
update from a later version, stays shown. The flags feature removes the
oldest page copy, `gbx-hide-flags`, on Toddle's pages.

### The student sidebar

The sidebar is the extension's own, in its isolated world
(`src/features/student-sidebar`): React on Mzizi's Button and Badge, on
Toddle's tokens, in a closed shadow root that no script on Toddle's page can
read or click into, and no portal out of it. Whether it runs is the feature
registry's decision (`shouldRun`: the master switch, the sidebar's switch
and the page), read there from `chrome.storage`; the page half is only told
the answer.

**Not in Toddle's admin portal, for now.** School setup
(`/platform/school/<orgId>/…`) is not one of the sidebar's pages
(the `teaching` pages of `src/lms/toddle.ts`, which leave out
`ADMIN_PORTAL`): there Toddle's own student click, popover
and links work as Toddle made them. Toddle is a single-page app, so the
sidebar decides again whenever the address changes (a mutation observer, the
back button, and a once-a-second check): moving to School setup takes the
panel and its host down, and moving back brings the sidebar back, with no
reload. The extension tells the page half the very address it decided for
(`on`, with `path`), and the page half takes clicks only while the page is
on that address: after a move it takes nothing until told again, so it
never takes a click over there, whatever it was last told.

**A shell, and components in slots.** The panel's shell is the top bar and
its buttons, the student's header (photo, name, email, grade line), the
details and the contacts. It always draws, and reads nothing of today's
timetable or the flags. Those are components of their own
(`TodayTimetable.tsx`, `Flags.tsx`), each in its own slot (`Part`, around
Mzizi's `SectionErrorBoundary`), so an exception in one becomes that
component's own error state and the rest of the panel goes on. The top bar's
buttons give way only to a class or teacher view (`data-tee-view` set to
`class` or `staff`, and by nothing else).

**Views, and Back.** A class's row opens the class view; a staff member's
name anywhere in the panel (a class's teachers, the Now card, a block on
Today, the homeroom advisor, the primary teacher in All) opens the staff
view (`StaffView.tsx`). Each view opened from inside the panel goes on a
trail (`model.ts`), so Back, and Esc, return the way they came: student →
class → staff → Back → class → Back → student, the top bar saying where
Back goes ("← Back to Chemistry 1"). The staff view reads only what the
sidebar already loaded: their name, email, Display Title and designation,
a photo only where Toddle gave an `https://` one (a day's teachers, the
homeroom advisor), and, from a student, the student's classes they are on
and today's blocks they teach, the latter a timetable component in its own
slot. It links to no page of Toddle's: no staff-profile address is
confirmed. Where a row opens its class and also holds a teacher's name,
the class's button is stretched over the row and the name's button sits
above it: two buttons side by side, never one inside the other.

- **Today's timetable** (the Now card, the Today tab, the day's code in the
  header, a class view's block and room) asks for the student's day itself
  (`timetable.ts`), through the shared roster and query channel with the
  page's own session, only while it is shown. Answers are kept by student
  and date for as long as the tab is open (asked again after two minutes
  while shown, for fresh marks), so an answer that comes late for a student
  no longer shown is never drawn for another. It draws its own states:
  loading bars, the day's periods (the current one highlighted), "No classes
  today", "No timetable for this student" (when Toddle's answer can say so;
  today it cannot, see [data-schema.md](data-schema.md)),
  "Couldn't load timetable" with Retry (and a console note), and, with no
  programme in the address, that it is not shown on this page.
- **Flags** are asked for each time the panel opens, with the teacher's own
  session, so Toddle's server decides which of a student's flags this
  teacher may see, and the sidebar shows those and nothing more. Title,
  text, type, and a flag's links and documents when
  Toddle gives them (https only, in a new tab, `rel="noopener noreferrer"`;
  not asked for yet). While the teacher conceals flags they are concealed
  here as on the page, until "Show flags" (the one reveal, above). "Open in Toddle" asks the page half, after a person's click, to
  bring up Toddle's own popover for that student: it makes the hover Toddle
  opens it on, on Toddle's own photo for that student, and says when the
  photo is not on the page.
- **The student's email** sits under their name: a click copies it (a
  person's click only) and says "Copied"; the envelope beside it is a
  `mailto:` built by `mailtoHref`, with the same no-email-app fallback.

Its page half, `student-sidebar.js`, does what needs Toddle's page and draws
nothing. It takes over a plain click on a student (an avatar, a profile
link, the gradebook's student column, the attendance dashboard) and says
who, so one panel opens. A modified click (Cmd, Ctrl, Shift, middle) stays
Toddle's. A click is only taken over when the panel can offer the profile:
the extension says whether it can build a profile address on this page
(`programme`), and otherwise only a link that is itself a path on this site
to a student's profile is taken (and offered in its place); anything else
is left alone. It also reads what only the page holds: the academic year
from Toddle's own requests, the school's settings in Toddle's cache (raw,
by the names the extension asks for), whether Toddle's chat can open, the
Attendance dashboard's "Now" (a "Now:" line's attributes, as they are), the
page's clock (so the sidebar's "Now" is the dashboard's). (Since 0.12.0
not Toddle's icons: below.) What those values mean
is worked out in the extension's world: which timetable the school is on
and the fields' labels (`src/toddle/school.ts`), the class and block of a
"Now:" line, a Periods-tab row's block (from its cells' words) and the
year kept between pages (`src/features/student-sidebar/page.ts`). The
student's "Now" from what the dashboard loaded comes from the Attendance
dashboard's own channel in the extension's world
(`src/toddle/attendance/page-channel.ts` `nowFor`), never from this page
half; and it finds a dashboard row's avatar-and-name box itself
(`rowBox`, the same reading as `src/toddle/attendance/dashboard.ts`), to
take a click on it as it happens.

The two halves talk on a `MessageChannel` of their own. `build/content/start.js`
(`src/content/channels.ts`; isolated, `document_start`, listed after the page half) hands the page half
its end in an event dispatched synchronously, before Toddle's own scripts
run; nothing goes on the window, and a port offered later is never taken.
That keeps out scripts that come later, not one that was in the window first
(a same-origin opener can be:
[what the page world cannot promise](security-review.md#what-the-page-world-cannot-promise)).
So everything the page half says is checked again before use (`page.ts`),
because it shares Toddle's world.

Every icon the extension draws comes from Mzizi's icon set
(`src/lib/icons`, the registry's `mzizi-icons`, which re-exports Lucide):
the sidebar's (`src/toddle/icons.tsx` maps each button to one), the
gradebook toolbar's, the flag button's and the settings page's. Nothing is
hand-drawn, and nothing is read from the page; Lucide draws each in a
24-unit box with a 2px line and round ends and joins. Until 0.12.0 the page half borrowed
Toddle's webpack module loader to draw Toddle's icons live; that read of
Toddle's internals, and the page-world code behind it, is gone.

Data comes from the roster (`src/toddle/roster.js`, isolated world only), through the
same query channel, with these queries: `getStudentDetails`,
`getCourseDetailsBatch`, `getTimetableWidgetEnrolledPeriods(V3)`, `getStudentHomeroomAdvisors`,
`getStudentAlerts`, and `getCourseDetailsByIds` (a class's subjects and grades).
The timetable is optional: where it cannot be read, the Now card and the
Today tab say so themselves, and the header, the top bar's buttons, the
profile, classes, contacts and the profile link work as ever.
`getCourseDetailsByIds` is optional too, and its own request: its field names on
Toddle's GraphQL are not confirmed, so if Toddle refuses them only the class
view's Subject and Grade rows are missing, and it is not asked again on that
page.

Messaging a person uses Toddle's own chat: two of Toddle's own store actions
(`SET_MESSAGING_USER_ID`, `SET_GLOBAL_TRAY_RETRACTED_STATE`), dispatched by
the page half only when the sidebar asks on its port, after a person's click
(a synthetic click asks for nothing). A class's teacher group is email only,
and so are the groups at the top of Today and All (the primary teachers of
that tab's classes, each person once; Today's lives in today's timetable
slot, as it comes from today's classes). All of them are one picker
(`TeacherGroup.tsx`), with one Copy that acts on a person's click only.
A `mailto:` link that opens nothing (no email app set up) copies the
addresses and says so, under what was clicked or in the group's status line.

### The Attendance dashboard

`src/features/attendance-now` draws, under each student's name on the
Students tab, the year group and a second line, each in its own closed
shadow root, and a border round the current block's column. The second
line is "Now: class · teacher" while the student is in a class; outside one
it says where their day is, in the muted colour: "Next: Biology 2 at 11:30
am", "Before school · first class 8:00 am", "No more classes today · school
day ends 3:00 pm", "After school · school day ended 3:00 pm", or "No school
today" (a weekend, or a day the routine's rotation days, when Toddle
loaded them, list as off). It says nothing when the dashboard shows another day, or
while the day's blocks are not known. The lines stand in for Toddle's list
of classes, which stays on the page, hidden, its words on hover. They come
from what the dashboard loaded: the Students tab's own request (extended
with the grade's and the period's names), the block times in its header;
the primary teacher, from `getCourseDetailsBatch`.

`src/features/attendance-excusals` draws the Excusals tab, on every list
(New, Upcoming & Ongoing's two tables, Marked, Rejected):

- under the name, the Students tab's year-group line (`.tee-dash-grade`, by
  the same helper) instead of Toddle's course list, which stays, hidden,
  on hover;
- under the date, the excusal's type: "Whole day", "Multi-day", or
  "Periods · P1, P2, Adv" in timetable order, instead of Toddle's period
  line (hidden, not removed);
- a "Time out" column of its own after Duration (a header cell once per
  table, with Duration's classes, and a cell per row): "1 day", the school
  days from start to end ("2 days" from a Friday to a Monday), or the
  periods' times, back-to-back periods (10 minutes apart or less) merged,
  others listed apart, with the total ("8:00 – 10:50 am (2h 50m)").

A period's times come from the day's timetable (the Students tab's header
for its own day, else the bell schedule Toddle loaded,
`getCurriculumProgramPeriodSet`); only when the timetable does not have the
period are the excusal's own times shown, marked "~" (they were seen to be
wrong). Which excusal a row is: Toddle puts no id on the page, so a row is
matched by the name, the date (or range) and the reason it shows to the
excusals Toddle's answers held (`getOrganizationAttendanceExcusal`, one
list per table), and failing that by its place in its list
(`src/toddle/attendance/excusals-match.ts`). One `MutationObserver` reads
any row not read yet (`data-tee-ex`) or changed by Toddle, so switching
lists, searching, filtering, sorting, paging and scrolling a list of
thousands are followed; only rows whose content changed are drawn again, a
slice at a time. Each piece is text in a closed shadow root made by
`mountStatic` (`src/runtime/mount.tsx`): the same mode and shared
stylesheet as every other mount, without a React root per cell.

A row on the Students tab is a student's avatar beside their name: the
Students tab's own container, or, on another tab of the dashboard, the
nearest box in the avatar's table cell that holds the avatar and then the
student's name (`rowBox`, `src/toddle/attendance/dashboard.ts`). The
sidebar's page half finds rows the same way, to take a click on one as it
happens (`student-sidebar.js`, tested together), so the sidebar opens from
the rows the lines are drawn for. The sidebar still opens from an Excusals
row's avatar and name; a click on a student's flags there is left to
Toddle.

The page half, `attendance-page.js`, draws nothing and decides nothing: it
only captures. It extends the Students tab's request with the two names
and takes them out of the answer again; copies out of Toddle's answers
only the fields listed in [data-schema.md](data-schema.md), as plain
strings and booleans; reads the student id React holds above each avatar
and the page's clock; and hands all of it to the extension's world on a
private `MessageChannel`, handed over at `document_start` by `start.js`
(`channels.ts`) as the sidebar's is (the capture sent again only when its
version moved on). Everything those copies mean is worked out in the isolated world:
which day the Students tab shows, each student's class in each block and
their mark, the period labels and grades, the routine's days off
(`src/toddle/attendance/capture.ts`); the blocks in the dashboard's
headers, each row's class now and today's plan, the Excusals tab's header
blocks and the sidebar's "Now" (`page-channel.ts`, which reads the
dashboard's markup itself); dates, times and every line's words
(`excusals-data.ts`, `school-days.ts`, `time.ts`, the features). It is
told on its port whether to extend Toddle's request (until told, it does:
the dashboard's first request goes before the extension's world can say)
and what it may hand over about students (until told, nothing;
`src/features/attendance-now/switches.ts`, by `shouldRun()`): everything
it read only while the dashboard's details run (`answers`), and, while
only the sidebar runs, one student's own copy, asked for by id, for its
Now card (`now`). Nothing of it is
on `window`. Both the Now line and the name beside an avatar open the
sidebar.

### No licence

Every feature is free, and the code is open source under the Apache
License 2.0, from 0.22.0. The offline licence check (`src/lib/licence.ts`),
claim links (`src/lib/claim.ts`), the daily check for cancelled keys
(`src/background/revocations.ts`) and the reader of the signed-in Toddle
account (`src/page-world/viewer-page.js`, `src/content/viewer.ts`) were
removed then. On an update, the background worker deletes what they kept
(`src/background/forget-licence.ts`: `licence`, `licenceViewer` and
`licenceCheck` locally, `licence` in synced storage).

## Security model

The attackers considered, and the review that tested each defence, are in
[security-review.md](security-review.md). Reporting:
[SECURITY.md](../SECURITY.md).

### Worlds

Decisions and UI belong in the isolated world; the page world holds only
what has to read the page. Seven scripts still run in the page world
(`queries.js`, `hook.js`, `gradebook-grid.js`, `flags-page.js`,
`courses-page.js`, `attendance-page.js`, `student-sidebar.js`). The rebuild
moves every piece of UI and every decision out of it, leaving the fetch
hook, the query channel, React-prop reading and the grid patch.

Page-world code protects itself as far as a page allows: public objects
are frozen and non-writable; the query gate uses built-ins captured before
any page script runs, and so does the query channel; query answers travel
on transferred ports, and the sidebar's and the gradebook's on channels of
their own, handed over before Toddle's scripts run; message buttons act on
real clicks only; a run-once guard compares with `true`
exactly, so an element with the same `id` on Toddle's page (DOM clobbering)
cannot trip it.

### Closed shadow roots

Every rebuilt feature on a Toddle page renders into its own **closed**
shadow root (`src/runtime/mount.tsx`). A script on Toddle's page gets
`null` from `host.shadowRoot` and cannot reach in, and Toddle's CSS and
ours cannot leak across. Styles are adopted as a constructed stylesheet;
`shadow-css.ts` makes Tailwind's output safe inside a shadow root. Toddle's
live tokens still reach the components, because custom properties inherit
into a shadow root. Each feature sits in a `SectionErrorBoundary`: one that
throws shows a small error and leaves Toddle and the other features alone.
No React portal renders outside its shadow root. `test/security.test.mjs`
holds the source to `closed`, and `test/bundle.test.mjs` holds the built
bundle to one shadow-root mode, closed. Only the end-to-end suite's own
copy opens them, so its checks can look inside.

### Content security policy

The manifest has no `content_security_policy` key, so the extension pages
run under Chrome's strict MV3 default: scripts from the extension only, no
inline script, no `eval`. The built pages carry no inline script, and no
bundle uses `eval`, `new Function` or markup from strings
(`test/bundle.test.mjs`, `test/security.test.mjs`). Toddle sends no content
security policy of its own, which is why the page world is treated as
hostile.

### Nothing is reachable from the web

- No `web_accessible_resources`: no website can load, frame or probe an
  extension page.
- No `externally_connectable`: no site or other extension can message in
  (the entry for the licence server's claim page was removed in 0.22.0).
- **Frame guard.** The About and welcome pages also refuse to run inside a
  frame (`src/pages/shared/frame-guard.ts`).
- The background worker listens for no messages at all: its only
  listeners are `runtime.onInstalled`, `runtime.onStartup` and
  `storage.onChanged`.
- Every window-message listener checks `ev.source === window`, and
  `hook.js` reads the event through getters it captured at load.

### No nonces, no window messages

There are no per-load secrets any more. The flags nonce (`data-tee-fn`)
went with step 8, and the settings nonce (`data-tee-sn`) with the trim:
every page half talks to the extension's world on a private
`MessageChannel` handed over at `document_start` (`src/content/channels.ts`).
Nothing of the extension's goes on
the window, and nothing listens there but `hook.js`'s query channel, whose
questions each carry their own port.

### The home page's channel

The home page half (`courses-page.js`) and the course list service in
`start.js` (`src/toddle/home/service.ts`) talk on a `MessageChannel` with
no secret: `start.js` (`channels.ts`) keeps one end as an own, read-only
property of the isolated world's window, where the service takes it at
once, and hands the other to the page half in a `tee-home-port` event,
dispatched synchronously at `document_start`, before Toddle's own scripts
run. The page half takes the first port only and stops listening after the
first task; nothing goes on the window. What is said is plain: a request's
variables as text before it goes out (the answer: whether My classes is in
force, and perhaps the kept first page), Toddle's answer as text when it
comes back (the answer: the text Toddle gets), whether to touch the list at
all (the switches), and "load the list again". The home page features in
`build/content/toddle.js` read the service's state (`__TEE_HOME_SERVICE__`,
an own read-only property). A script already in the window before the
extension's could take the port as well; what comes from it is checked for
shape (`feed.ts` `readBefore`, `readAfter`), and the most it can do is show
the extension, or Toddle, a course list of its own.

### What the page world cannot promise

A nonce stops page scripts that are not listening, not one that is. A
script that listens to the window's messages from the start can read and
replay one; query answers cannot be overheard but can be forged by a
script that answers on the port first. None of this lets anything leave
the browser, write to Toddle, or reach the extension's pages or storage. The full, honest list is in
[security-review.md](security-review.md#what-the-page-world-cannot-promise).
The fix is the rebuild moving decisions and UI out of the page world, not
a stronger secret.

### A closed loop

One outside destination, carrying no Toddle data: the feedback form in the
toolbar menu (on Send, only what was typed plus the version). The
background worker makes no request, and nothing contacts the licence
server (from 0.22.0). A Toddle compatibility report goes to the same
feedback form, from the About page or the menu
(never a Toddle page, never the worker), only on the teacher's click or
opt-in, and holds masked page structure only
([Toddle compatibility](#toddle-compatibility)). Enforced by
`test/closed-loop.test.mjs` (permissions, URLs, listeners, queries, the
feedback form's fields), by `test/bundle.test.mjs` on what ships, and by
the end-to-end run, which records every request the browser makes. No file
sets `innerHTML` except to fixed SVG constants on an allow-list, and
Toddle's rich text is read in an inert document.

## Toddle compatibility

Toddle changes its page without notice, so each feature checks, at the
moment it relies on one of Toddle's contracts (`src/toddle/contract.ts`:
selectors, React key formats, GraphQL operations and fields, app state,
page hooks), that it is still there, and notes ok, missing or changed with
a masked shape (`src/toddle/compat/record.ts`, `mask.ts`) in
`chrome.storage.local` (`teeCompat`). The page world only measures (the
gradebook's header: `gradebook-grid.js` `labelHeader`, `GBX_COMPAT`); the
verdict, and whether a feature pauses, are the extension's world's
(`src/features/gradebook/compat.ts`). A paused feature draws nothing of
its own on Toddle's page until the contract is back. The About page shows
each feature green, amber or red, copies the report and sends it through
the feedback form (`src/pages/shared/compat.ts`, `CompatPanel.tsx`); the
menu has the one-line summary. Nothing probes Toddle from a server or CI:
every check runs in a teacher's own tab. Details and what a report holds:
[data-schema.md](data-schema.md#toddle-compatibility).

The extension wears Mzizi alone (owner, 11 December 2026: "We use Mzizi
now purely"): nothing reads Toddle's design tokens any more. Up to 0.33,
Toddle's CSS custom properties were adopted where they checked out
(`src/tokens/live.ts`, removed). The values drawn inside Toddle's own grid
and page, outside our shadow roots, where CSS variables cannot reach (the
gradebook's status colours on Toddle's canvas, its added header cells, the
Excel export, the Attendance dashboard's border), are Mzizi's too, as
fixed values: `MZIZI` in `src/tokens/gradebook.ts` and
`src/tokens/toddle-page.css`, each held to `mzizi-globals.css` by
`src/tokens/toddle.test.ts`. The flags button in Toddle's top bar is the
extension's standard icon button, not a copy of Toddle's. Grade-scale and
attendance-code colours stay Toddle's: they are a school's data, not a look.

## Permissions

| Permission                                     | Why                                                                                                                                                                                          |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                                      | `chrome.storage.local`: the switches, the flags choice, the school's modules, the Toddle compatibility record                                                                                |
| Host `https://web.toddleapp.com/*`             | To run the content scripts on Toddle's pages. Toddle's API is reached by Toddle's own page, with its own session, not by the worker                                                          |
| Optional host `https://classroom.google.com/*` | Google Classroom, only once a teacher turns it on (Settings, General, Learning platforms): its content script runs there                                                                     |
| `scripting`                                    | To register Classroom's content script while Chrome grants its site, and take it away when it is taken back (`src/background/lms-scripts.ts`). No install warning                            |
| `identity`                                     | The teacher's Google sign-in, for Classroom's read-only API, held by the worker alone (`src/background/classroom.ts`). No install warning; Google asks the teacher on their first Class list |

Nothing else. Opening a tab (`chrome.tabs.create`) and the options page
need no permission. There is no `tabs`, `cookies`, `webRequest`, or
optional permission, and Classroom's site is the one optional host. The
feedback form needs no host permission: the menu is an extension page and
Formspree answers cross-origin form posts. `test/closed-loop.test.mjs`
fails on any new permission.

## Settings and the feature registry

### What is stored

| Where                   | Key                 | Holds                                                                           | Written by                                         |
| ----------------------- | ------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------- |
| `chrome.storage.local`  | `teeSettings`       | The six switches                                                                | The menu and welcome page (`use-switches.ts`)      |
| `chrome.storage.local`  | `gbxHideFlags`      | `true` once a teacher conceals flags (once "hide", then "blur")                 | The header switch, the menu, the welcome page      |
| `chrome.storage.local`  | `teeCompat`         | The last Toddle compatibility check of each contract, masked                    | `src/toddle/compat/record.ts` (Toddle's pages)     |
| `chrome.storage.local`  | `teeCompatAuto`     | `true` once the teacher opts in to sending compatibility reports                | The About page                                     |
| `chrome.storage.local`  | `teeCompatSent`     | Which report went last (a fingerprint) and when                                 | The About page and the menu                        |
| `chrome.storage.local`  | `teeCompatSelf`     | When the automatic compatibility checks last ran                                | Any Toddle page (`src/toddle/compat/selfcheck.ts`) |
| Toddle's `localStorage` | `tee-blur-flags`    | `"1"` (concealed) or `"0"`, read by `start.js` at `document_start`; a kept name | `src/features/flags`                               |
| Toddle's `localStorage` | `tee-course-view`   | `MY_CLASSES` while the My classes filter is chosen                              | `src/features/my-classes`                          |
| Toddle's `localStorage` | `tee-academic-year` | The academic year Toddle is showing                                             | `src/features/student-sidebar`                     |

No student data is stored. What is read from Toddle stays in the tab's
memory until the tab is closed or reloaded, and is reused for at most 5
minutes (2 for a student's day) before it is asked for again.

### The switches

Defined once, with their defaults, in `src/lib/settings.ts` (`DEFAULTS`).
Everything is on unless switched off. Each main feature is a module with
a switch of its own; a feature that is one part of a module names it
(`module` in `src/features/registry.ts`), and `shouldRun()` turns every
part off while its module is off, whatever the part's own switch says.
A school can set any of them for every teacher through Chrome policy
(`modules`, `src/lib/school-modules.ts`): the background worker writes the
school's choices over the teacher's own, so the features follow
`teeSettings` alone, and the menu shows those switches locked.

| Switch                | Features (registry id)                                                                  | Code today                                                                |
| --------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `enabled`             | The master switch: all of them                                                          | Every feature checks it first                                             |
| `flagVisibility`      | `flags` (the module: concealing, top-bar switch, reveal)                                | `src/features/flags/`, `src/content/stored-flags.ts`, the sidebar's flags |
| `myClasses`           | `my-classes`                                                                            | `src/features/my-classes/`, `src/toddle/home/`, `courses-page.js`         |
| `sidebar`             | `student-sidebar`, `teacher-group`                                                      | `student-sidebar.js`, `src/toddle/roster.js`                              |
| `sidebarFamily`       | `student-sidebar`: the Family tab (a part of `sidebar`)                                 | `features/student-sidebar/`                                               |
| `sidebarTimetable`    | `student-sidebar`: the Now card, Timetable tab, a class's week (a part of `sidebar`)    | `features/student-sidebar/`                                               |
| `sidebarClassLists`   | `student-sidebar`: a teacher's class lists (a part of `sidebar`)                        | `features/student-sidebar/`                                               |
| `sidebarFlags`        | `student-sidebar`: the student's flags in the panel (a part of `sidebar`)               | `features/student-sidebar/`                                               |
| `teacherNames`        | `teacher-names`                                                                         | `src/features/teacher-names/`, `courses-page.js`                          |
| `teacherNamesHome`    | `teacher-names`: on the home page (a part of `teacherNames`)                            | `features/teacher-names/`                                                 |
| `teacherNamesProfile` | `teacher-names`: on student profiles (a part of `teacherNames`)                         | `features/teacher-names/`                                                 |
| `gradebook`           | The module: `gradebook-columns`, and every part below                                   | `src/features/gradebook/`, `gradebook-grid.js`, `hook.js`                 |
| `gradebookExport`     | `gradebook-export` (a part of `gradebook`)                                              | `src/features/gradebook/` (`gate.ts` `exportOn`)                          |
| `attendance`          | The module: every part below                                                            | `features/attendance-now/`, `attendance-page.js`                          |
| `attendanceStudents`  | `attendance-now`: the Students tab (a part of `attendance`)                             | `features/attendance-now/`, `attendance-page.js`                          |
| `attendanceExcusals`  | `attendance-excusals`: the Excusals tab (a part of `attendance`)                        | `features/attendance-excusals/`, `attendance-page.js`                     |
| `classroomExport`     | `classroom-export`: Google Classroom's grades export (its own module)                   | `src/lms/classroom-launch.tsx` (`classroomExportOn`)                      |
| `classroomAttendance` | `classroom-attendance`: Google Classroom attendance, to a Google Sheet (its own module) | `src/lms/classroom-attendance.tsx`, `src/background/attendance.ts`        |
| `gbxHideFlags`        | `flags`: shown or concealed, within the module (its own key)                            | `src/features/flags/`, `flags-page.js` (canvas), `flags.css`              |

Every switch is free: there are no tiers (from 0.22.0).

### The registry

`src/features/registry.ts` declares every feature once with
`defineFeature()` (`src/features/define.ts`): its id, title, the
switch that turns it off (and the module it is part of, if any), the Toddle pages it runs on, and the queries it
needs. `shouldRun()` is the one decision: master switch, then the
module it is part of, then the feature's own switch, then the page. It is the only decision: nothing in
`src/` decides whether a feature runs any more (the 0.8 code checked
`TEE_FEATURES` there until the trim); each page half is told. Tests hold the registry, the switches and the query allow-list
together; see
[development.md](development.md#adding-a-feature-and-its-switch).

## Build, test and release

In short: `scripts/lib/pages.mjs` builds `src/` (all but `src/page-world/`) into `build/` with Vite+
(`vite.config.ts` for the pages, `vite.content.config.ts` for
`build/content/toddle.js`); `scripts/build.mjs` packages the zip. Tests run
at three levels: node tests in `test/`, vitest in `src/**`, and an
end-to-end run in Chromium against a stand-in Toddle. Details:
[development.md](development.md). The repository is trunk-based: pull
requests go into `main`, and a merge there that bumps the version is
released (`release.yml`):
[RELEASING.md](../RELEASING.md).
