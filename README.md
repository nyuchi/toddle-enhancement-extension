# Toddle Enhancement Extension

A Chrome extension for [Toddle](https://www.toddleapp.com). It adds the views
Toddle does not have, and one thing Toddle has no answer for at all:

- **Per-criterion columns** — expand an assessment tool into one column per
  standard, criterion or checklist item, with the whole class visible at once,
  instead of one icon per student and a side panel you open thirty times. One
  tool at a time, or all of an assessment's tools together.
- **Flag visibility** — one switch conceals student flags across Toddle, so a
  gradebook can go on a projector or into a screen share without putting a flag
  in front of the room. Flags are shown until a teacher conceals them; then
  only the student sidebar's Show flags shows one student's.
- **My classes** — a home-page filter for just the classes you teach.
- **Primary teachers** — the primary teacher at the end of every class's row
  on the home page, and beside each class on student profiles.
- **The student sidebar** — click a student anywhere on Toddle for their
  details in four tabs (Student, Family, Timetable, Teachers):
  grade, email, contacts (with clickable emails) and classes, in one panel
  docked to the side. Click a class for its teachers, room and the
  block it is in now, with a message button for each teacher. Email or copy
  the addresses of a whole group at once: a class's teachers, the homeroom
  advisors, the contacts. Open a teacher for their class lists: each of
  their classes and the students on it.
- **The Attendance dashboard** — under each student's name, their year group
  and the class they should be in right now, with its primary teacher; the
  current block's column outlined.
- **Excel export** — the gradebook table as you see it (a row per student, a
  column per criterion, in Toddle's status and grade-scale colours), with the
  long list on a second sheet; or a CSV of the long list:
  student × assessment × criterion × result × submission status.
- **A welcome page** — opened once, when the extension is installed: what it
  does, and your defaults for every switch.

Toddle's own grid is untouched. Nothing is written back; nothing leaves the
browser except a spreadsheet (Excel or CSV) you choose to save, or feedback you choose to send from
the menu.

**Free and open source.** Every feature is free for every teacher and every
school, with no licence and no key. The code is under the
[Apache License 2.0](LICENSE). Bought a licence before 0.22.0? Everything
stays on, and you can ask for a refund at
[support@nyuchi.com](mailto:support@nyuchi.com).

Built by [Nyuchi Web Services](https://www.nyuchi.com). Product page:
[learning.nyuchi.com/toddle-enhancement-extension](https://learning.nyuchi.com/toddle-enhancement-extension).

---

## Install

### From the Chrome Web Store or Firefox Add-ons (recommended)

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/ofliokikjmkkdkinbdnadbjjdmkjdjfi)
→ **Add to Chrome**. Chrome keeps it up to date. It works in any Chromium
browser that installs from the store: Chrome, Edge, Brave, Arc. Then open any
gradebook in Toddle: _Gradebook → Assessments_.

### From GitHub, without the store

Every version is also on this repository's
[Releases page](https://github.com/nyuchi/toddle-enhancement-extension/releases/latest).
Each release has three files:

| File                                            | For                                             |
| ----------------------------------------------- | ----------------------------------------------- |
| `toddle-enhancement-extension-<v>-unpacked.zip` | Chrome, Edge, Brave and other Chromium browsers |
| `toddle-enhancement-extension-<v>-firefox.zip`  | Firefox                                         |
| `toddle-enhancement-extension-<v>.zip`          | the Chrome Web Store upload (not for you)       |

**Chrome, Edge, Brave.** Download the `-unpacked.zip` and unzip it. Open
`chrome://extensions` (`edge://extensions` in Edge), turn on **Developer
mode**, click **Load unpacked** and choose the unzipped folder. It has the
store copy's extension ID, so a school's policy applies to it too. Remove the
store copy first, because two copies fight each other. A copy loaded this way
does not update itself: download the next release to update.

**Firefox.** Install it from
[Firefox Add-ons](https://addons.mozilla.org/firefox/addon/toddle-enhancement-extension/)
→ **Add to Firefox**; Firefox keeps it up to date (Firefox 140 or newer).
To try the `-firefox.zip` from a release instead, open
`about:debugging#/runtime/this-firefox` and click **Load Temporary
Add-on…**: Firefox removes it when it restarts.

### From the source

```sh
git clone https://github.com/nyuchi/toddle-enhancement-extension.git
cd toddle-enhancement-extension
npm ci
npm run build   # builds build/, and the three zips into dist/
```

Then load the `build/` folder unpacked, as above. Node 22 or later.

### Schools

Use a managed force-install so nobody needs Developer mode and updates arrive
on their own. See [docs/enterprise-deploy.md](docs/enterprise-deploy.md).

**What changed:** the [CHANGELOG](CHANGELOG.md), the
[Releases page](https://github.com/nyuchi/toddle-enhancement-extension/releases),
and Nyuchi's site,
[learning.nyuchi.com/toddle-enhancement-extension/releases](https://learning.nyuchi.com/toddle-enhancement-extension/releases).

## Contributing and support

Bug reports and ideas are welcome in
[Issues](https://github.com/nyuchi/toddle-enhancement-extension/issues), and
pull requests are welcome: start with [CONTRIBUTING.md](CONTRIBUTING.md).
Please never put a student's name, email, grade or a screenshot of real
Toddle data in an issue. Report security problems privately, as
[SECURITY.md](SECURITY.md) describes.

If the extension saves you time, you can
[support the project](https://buymeacoffee.com/bryany). It is free either way.

## Flag visibility

Toddle marks students with flags. They are useful — that is the point of them —
and they are exactly what you do not want on a projector, in a screen share
with a parent, in a lesson observation, or in a screenshot pasted into a
planning document.

The extension adds one switch, **Show student flags**, to the Toddle header
and to the menu on its toolbar icon. It has two states:

- **Shown** (the default). Toddle's flags and its student popover are
  exactly as Toddle draws them; the extension does nothing to them. The
  student sidebar shows a student's flags as usual.
- **Concealed** (switch it off before you share your screen). Every
  student flag across Toddle becomes a faint grey smudge: no colour, no
  readable title, icon or count, and nothing to point at. That covers the
  flag icons in lists, rows and the Standards gradebook's headers, the
  flags in Toddle's student popover, and the gradebook grid, which is drawn
  without its flag icons. Nothing on the page brings one back: not a
  pointer resting on it, not focus, not a click.

While flags are concealed, the one way to see them is the student sidebar's
**Show flags**, for the student open in it. It shows that student's flags in
the sidebar and in Toddle's own page — their popover, their flag icons, their
row in the gradebook grid — and no one else's. It lasts until you close the
sidebar, open another student, or switch flags on and off again. It is never
saved. Where the extension cannot tell for certain which student a flag
belongs to, that flag stays concealed.

The setting persists across navigation and browser sessions, so it is armed
before a lesson rather than remembered during one. A teacher who had flags
hidden or blurred by an earlier version has them concealed after the update,
and so does a teacher on 0.8.2 or earlier who never touched the switch (flags
were hidden by default then). A new install starts with flags shown.

**It conceals flags, not names.** Students stay identifiable to you — you are
still teaching, and a gradebook of anonymous rows is no use to anyone. It is
the flag that comes off the screen, because that is the piece of information
the room should not be reading.

**It never shows more than Toddle does.** Concealing only covers flags Toddle
already drew for you. The sidebar asks Toddle for a student's flags with your
own sign-in, so Toddle decides which flags you may see, and the sidebar shows
only those.

The gradebook body is a `<canvas>`, so a flag drawn there cannot be covered
with CSS. `src/page-world/flags-page.js` hands glide-data-grid the cell without its
flag before it is painted, as the flags feature tells it on a private
channel; `src/features/flags/` conceals the ones Toddle renders as ordinary
DOM everywhere else.

It is a lid, not a lock: it changes what is drawn on the screen, so it depends
on Toddle's own markup, and it does not stop anyone deliberately opening a
student's profile. Switch flags off before you share, and check the header
icon shows the flag with a slash.

## Controls

- **Expand all / Collapse all** — every expandable tool of every assessment in
  view, respecting the focus dropdown and the type filter.
- **A chevron per tool** — every expandable tool's own header cell carries a
  ›/‹ button that expands **that tool only**.
- **All tools of an assessment** — an assessment with two or more expandable
  tools also carries a »/« button in its header that opens or closes all of
  them.
- **Focus dropdown** — narrow to a single assessment. Each is labelled with its
  task type as Toddle words it.
- **Type filter** — two rows, as Toddle has two levels: the task type
  (Assessment, Learning experience, Quick task, Worksheet), and, for
  assessments only, Summative / Formative. It filters which tools get columns;
  it does not hide Toddle's own columns.
- **View: in grid / table** — in-grid is the default; table is the fallback, and
  can also be chosen deliberately.
- **Export Excel** — the default: `gradebook-expanded.xlsx`, every assessment
  in view (the one chosen and the filter chips), whatever is expanded on
  screen. Sheet **Table** is the table view with all of them expanded: Students, then each assessment · tool over its columns,
  each criterion's code with its full name under it, a row per student, every
  cell in its submission-status colour (a grade-scale level in its own colour);
  header bold and frozen with the student columns, a filter on the criteria.
  Sheet **Details** is the CSV's list. Every text is written as text, never a
  formula.
- **CSV**, beside it — `gradebook-expanded.csv`: student × assessment ×
  criterion × result × submission status.

### What each tool expands into

| Tool                   | Columns               | Cell shows                                                |
| ---------------------- | --------------------- | --------------------------------------------------------- |
| Standards-based rubric | one per standard      | the descriptor's abbreviation                             |
| Score-based rubric     | one per criterion     | the descriptor's score, label on hover                    |
| Rubric                 | one per criterion row | the level label, shortened to initials if long            |
| Single-point rubric    | one per standard      | chosen column, or the teacher's text                      |
| Checklist              | one per item          | ✓ / ✗ for yes-or-no options, else the option label        |
| Score                  | one                   | the score, e.g. `7/10`                                    |
| Comment                | one                   | the comment, truncated; full text on hover and in the CSV |
| Grade scale            | one                   | the grade's abbreviation or label                         |
| Learning goals         | one per goal          | the rating's abbreviation                                 |

Every one of those labels comes back from Toddle per assessment. **No scale,
descriptor set or abbreviation is defined in this extension** — a school using
"Exceeding / Meeting / Approaching" and a school using a 1–7 scale each see
their own wording, because both are simply read from Toddle. Tools the
extension cannot read are skipped and named in the toolbar note.

**Cell colour always means submission status** — late / not submitted / overdue /
pending, in the same colours as Toddle's own "Highlight cells" legend. The
descriptor is carried by the cell _text_ (NE / EM / DE / ME / MWD), never by the
background, so colour keeps one meaning across the whole gradebook.

## How it works

Toddle draws the gradebook body on a `<canvas>` (glide-data-grid) with
`headerHeight: 0` — the header you see is a real DOM `<table>`, the rows are
painted. The extension works with both halves.

**`src/page-world/hook.js`** runs in the page (MAIN world) at `document_start`. It:

- wraps `window.fetch` to remember the GraphQL endpoint and the auth headers the
  Toddle app is already sending, and hands `src/page-world/gradebook-grid.js` a copy of
  Toddle's `getGradebookAssignments` answers, which give the assessment list
  in the order the gradebook shows;
- acts as a query proxy, so the auth token never leaves the page's world;
- blocks write operations outright, so the extension cannot change a gradebook
  even by accident.

**`src/page-world/gradebook-grid.js`**, beside it, patches glide-data-grid's `DataEditor`. That is a shared `forwardRef` object,
so wrapping its `.render` persists across re-renders. The wrapper splices extra
columns into `columns` and answers `getCellContent` for them. Rows are matched
to students by reading the student column's `copyData`. Every index-based
callback (`onCellClicked`, `onCellsEdited`, `onGridSelectionChange`,
`getCellsForSelection`, `gridSelection`, `highlightRegions`, `onItemHovered`)
is translated between injected and original column indices, so clicking a cell
still opens the right student. What the columns and cells are, their
colours, and whether the canvas took them, are the gradebook's, in the
isolated world: this file only draws what it is handed and measures.

**The gradebook (`src/features/gradebook/`)** runs in the isolated world, each piece of its UI in a closed shadow root, and owns the gradebook's UI. It never sees the
auth token: it asks the page world (`gradebook-grid.js`, which relays to the
hook's query channel), on a private channel of their own, to run one
query per assessment.
That query (`getAssignmentBasicDetails`) returns the rubric's standards, the descriptor scale
and every student's ratings in a single request — so expanding an assessment
costs **one** API call, not one per student.

Matching `<th>` cells are inserted into Toddle's header table, the assessment's
`colSpan` widened, and the table width extended so the two halves scroll
together. If the grid patch fails for any reason the extension falls back to a
standalone table that uses Toddle's own metrics (44px rows, 220px frozen student
column, `#EBEBEB` borders).

## Beyond the gradebook

- **My classes** — the home page's course filter gains a third option beside
  All courses and My courses: only the classes you are a teacher of (any
  role), and only the courses that still have one. Remembered; a tag by the
  heading says when it is on. It appears wherever Toddle shows the filter's
  Courses section.
- **Primary teachers** — beside each class on the home page and on a student
  profile: the teacher ticked as Primary teacher in the class's settings (Staff
  members), not the first one listed. A class with none set shows none.
- **The student sidebar** — clicking a student opens one panel, the
  extension's own, docked to the right, until closed (×, Esc, or the same
  name). It is the same on every page: the dashboard, class attendance,
  class settings, the gradebook, homeroom, the class portfolio, and any link
  to a student's profile. Toddle's own small popover never opens while the
  sidebar is on (hovering opens nothing); a Cmd, Ctrl, Shift or middle click
  stays Toddle's. The top bar holds "Open full profile", a message button
  and ×. Below it: the photo beside the name, the grade and age, and today's
  daily code; then a full-width "Now" card: the attendance mark for the block
  happening now (or a dash) and where the student should be (block, class,
  room, timetabled teacher). Then the homeroom advisor, the school's Student
  Group and Room number, contacts with relationship, phones and email, the
  student's flags (concealed while the teacher conceals flags, with Show
  flags for this student), and the classes in two tabs: Today
  (today's timetable, in order) and All. Each thing appears once. The panel
  uses Toddle's own type, colour, spacing, button and tab tokens, so it
  follows Toddle's design. Clicking a class (or a teacher on the Periods tab)
  opens the class view: the block it is in now, the primary teacher, the
  parent course, the room, and every teacher with their email. Message
  buttons for a teacher, the student, their family channel and each family
  member open Toddle's own chat, as Toddle's popover does (email when
  Toddle's messaging is not there).
- **The Attendance dashboard's Students and Excusals tabs** — with its own
  switch on, the class list under each name on the Students tab becomes the
  student's year group ("Grade 12 · Class of 2027") and, when the dashboard
  shows today, a line about their day: the class they are in now with its
  primary teacher ("Now: Chemistry 1 · Ian Page"), or, outside a class, in
  a quieter grey, what comes next ("Next: Biology 2 at 11:30 am", "Before
  school · first class 8:00 am", "No more classes today · school day ends
  3:00 pm", "After school · school day ended 3:00 pm", "No school today").
  Toddle's list stays on hover. The block happening now gets a teal outline
  round its column. All of it follows the clock, minute by minute; for
  another day there is no line about the day. On the Excusals tab, on every
  list (New, Upcoming & Ongoing, Marked, Rejected): the same year-group line
  under each name in place of the course list; under the date, the
  excusal's type ("Whole day", "Multi-day", or "Periods · P1, P2, Adv" in
  timetable order); and a Time out column after Duration ("1 day", "3
  days" counting school days only, or the real times from the day's
  timetable, "8:00 – 10:50 am (2h 50m)", with a "~" where only the
  excusal's own times were there). The extension reads Toddle's own
  answers for this and adds nothing to its requests. On both tabs the name
  opens the sidebar.
- **The toolbar menu** — the version, and a switch for every
  feature, grouped by where it works on Toddle: across Toddle (flags, the
  sidebar), the home page (My classes, teacher names), the gradebook (its
  toolbar: columns, table view, export) and the Attendance dashboard (the
  details under each name). Each takes effect on open Toddle tabs at once;
  the master switch beats them all. Every switch belongs to a feature in
  `src/features/registry.ts`, and its test holds the two together.
- **The welcome page** — opens once, on install (the background worker, `src/background/`). The same
  switches as the menu, saved to the same keys.
- **The About page** (the options page) — that the extension is free and
  open source, where the source is, how to support it, and the Toddle
  compatibility record.

All of these read Toddle through `src/toddle/roster.js`, the one place that answers
"this student's classes" and "these classes' teachers", cached for a few
minutes.

## A closed loop

The extension reads from Toddle for the teacher at the screen and sends
nothing from Toddle anywhere else. There is exactly one outside
service, Formspree, with two forms on it. The opt-in **Stay in touch**
sign-up (the welcome page and the settings page) posts to its own form
(`https://formspree.io/f/mwlognpj`) only when the person ticks the consent
box and presses Sign up, with only their email, whether they teach or
deploy it for a school, which updates they chose (the extension, Nyuchi
Learning, Nyuchi Pass), the consent and the version. The feedback form in the toolbar menu posts to Nyuchi
Learning's Formspree form (`https://formspree.io/f/xdekjwvj`, the same one
learning.nyuchi.com/feedback uses) only when the person presses Send, and
carries only what they typed — topic, message, and an email if they gave
one — plus the extension's version number. No Toddle data, no tab address.
Toddle compatibility reports, sent only when a person presses Send report
or switches on sending them automatically, go the same way and carry no
student data. Up to 0.21 there was also a licence server
(licenses.nyuchi.com); from 0.22.0 the extension has no licence and never
contacts it. That is enforced, not just intended:

- The manifest asks for `storage` and Toddle's site — nothing more. No
  loosened CSP, and no `externally_connectable`: no web page can message
  the extension. The feedback form needs no
  host permission: the menu is an extension page, and Formspree answers
  cross-origin form posts (CORS) for it like any site's.
- One background script, the worker built from `src/background/` into
  `build/background.js`: it opens the welcome page when the extension is
  first installed, deletes what the licences of 0.21 and earlier stored
  (on the update), and applies a school's module policy. No network at
  all, no message listeners, and it can open only the extension's own
  pages. The tests hold it to exactly that. No extension page is reachable
  from a web page.
- The two Formspree addresses are written once each, in
  `src/pages/menu/feedback.ts`, and nowhere else, and one function there
  makes the extension's only request; nothing that runs in a Toddle page
  refers to them. Tests
  pin the exact fields it sends, run it against a stand-in form, and the
  end-to-end suite checks the POST as it leaves the browser.
- Every query the extension sends is listed word for word in
  `src/page-world/queries.js`. The query channel in the page runs a query only if it
  matches one of them exactly, with variables of the right shape, and only to
  Toddle's own API host. A script in the page that asks for anything else is
  refused.
- `test/closed-loop.test.mjs` fails on any new permission, network call,
  outside URL, message listener that hears other frames, widened query, or
  extra field on the feedback form; the end-to-end run records every request
  the browser makes and fails if any goes anywhere but Toddle, except the one
  feedback post from the toolbar menu.

## Security and privacy

- Runs on `web.toddleapp.com` only, with two permissions: `storage` and
  Toddle's site.
- Reads Toddle with the teacher's own session, through an exact-match list of
  read-only queries (`src/page-world/queries.js`); sends to Toddle's API only,
  re-checked before every request.
- Writes to Toddle only with Edit grades on (off by default, lockable by
  policy) and only after the teacher confirms a column of grades: the three
  requests Toddle's own gradebook sends, checked field by field.
- Sees only what the signed-in teacher can already see in Toddle. Student
  flags are fetched only when a student's sidebar opens, with the teacher's
  own sign-in, so Toddle decides which flags come back.
- Stores no student data and no account data. Settings stay in the browser;
  what it reads from Toddle is held in memory for a few minutes at most.
- One outside connection, carrying nothing from Toddle: the feedback form
  (and Toddle compatibility reports), sent only when a person presses Send,
  with only what they typed, the version number and, for a report, which
  parts of Toddle's page changed (every id masked).
- Open source under the Apache License 2.0, so anyone can check all of
  this in the code.
- The code that runs in Toddle's page keeps its query answers on private
  channels, checks with built-ins captured before Toddle's scripts run, and
  accepts setting and flag changes only from the extension itself.
- The limit: any script running in Toddle's page already has the teacher's
  access to Toddle, with or without the extension; the extension adds nothing
  such a script could use.
- Policy and reporting: [SECURITY.md](SECURITY.md). The adversarial
  reviews and their regression tests: [docs/security-review.md](docs/security-review.md).
  Worlds, shadow roots, nonces and permissions, in one place:
  [docs/architecture.md](docs/architecture.md#security-model).

## Known fragility

This rides on Toddle's internal, undocumented GraphQL API and on
glide-data-grid's internals. GraphQL introspection is disabled on Toddle's API,
so the query was reverse-engineered from the app's own requests rather than from
a published schema. Roughly in order of likelihood:

1. **`AssessmentGradebookDataGrid__container`** — the class the toolbar anchors
   to. If Toddle renames the component, the toolbar does not appear.
   _Fix: `GRID` in `src/toddle/gradebook/dom.ts`._
2. **glide-data-grid internals** — the `forwardRef` shape and the
   `getCellContent` / `columns` prop names. A major version bump needs the
   wrapper revisited. On any error the extension falls back to table view.
3. **Column id format** — `<assignmentId>__evaluationStatus__<toolId>_<TOOL_TYPE>`
   is how columns are matched to assessments and tools, and the React key
   Toddle gives each header cell is how the expand buttons find their cells
   (`labelHeader` in `src/page-world/gradebook-grid.js`).
4. **Other Toddle markup** — the home page's course feed
   (`course-feed-table-class-<id>`, `getCoursesFeed`), the student popover
   (`BasicAccessPoint__*`, the "Show profile details for" label) and the
   profile's class list (`studentProfile-classes-*`), the Attendance
   dashboard (`StudentsAttendanceDetailsTable__avatarWithSubtextContainer`,
   `getStudentTabsAllAttendanceDetails`, block times in the column headers,
   the `id`/`userType` props React keeps above an avatar) and Toddle's
   messaging (its store's two chat actions). The stand-in pages in
   `e2e/toddle.mjs` copy exactly these; when Toddle changes one, change it
   there too.
   The extension now checks each of these as it relies on them, in the
   teacher's own tab, and the About page's **Toddle compatibility** card
   shows which feature still works with Toddle's page as it is; **Copy report**
   or **Send report** gives us the masked new format (no student data). See
   docs/data-schema.md, "Toddle compatibility".

5. **Query field names** — `standardRubricCriterias`,
   `standardRubricDescriptors`, `toolResponsesV2`, `assessmentType`. A schema
   change shows "Unavailable" in the affected column. _Fix: DevTools → Network →
   graphql while opening a rubric, and copy the current field names._
6. **`getGradebookAssignments`** operation name — if renamed, the assessment list
   never arrives and the toolbar stays inert.
7. **Toddle's flag and header markup** — the `StudentAlerts__*` class
   prefixes the flag switch conceals (`src/features/flags/concealing.ts`,
   `src/content/flags.css`), and the header it sits in (`src/features/flags/header.ts`).
   If Toddle renames them, a surface may show flags again, or the switch may
   not appear in the header; the menu's switch still works. The canvas half
   (`src/page-world/flags-page.js`) does not depend on them. Showing one student's
   flags on the page (the sidebar's Show flags) also reads the `id` and
   `userType` React keeps above a student's photo or in Toddle's popover
   (`src/page-world/student-sidebar.js`); where that changes, flags stay concealed.

Tested against Toddle WEB release v2.164.8.

Nothing about a particular school is baked in. Rubric levels, descriptors,
standards and their codes are whatever a school has configured in Toddle — the
extension reads them per assessment and renders what it finds, shortening long
level names to initials for the cell and keeping the full wording on hover.

## Development

```sh
npm ci              # once: Vite+, React and the test tools
npm test            # builds src/, manifest checks, syntax, node tests, then the vitest tests
npx vp check        # format, lint and type check (the org's Vite+ check)
npm run lint        # lint, with any warning a failure
npm run e2e         # the built extension in Chromium, on a stand-in Toddle
npm run build       # → dist/toddle-enhancement-extension-<version>.zip
```

`npm ci` also turns on a pre-commit hook (`.githooks/`): the lint and the
static security tests run before each commit,
with Semgrep too when it is installed. `.vscode/extensions.json` recommends
the linters, Semgrep and SonarQube for IDE. Both are described in
[docs/development.md](docs/development.md#the-pre-commit-hook).

Three layers of tests:

- **Node tests** (`test/*.test.mjs`, node's test runner): the rules
  (gradebook expansion, the roster, settings, query rewrites),
  the closed loop above as tests, a regression test per security finding,
  and checks on the built bundles that ship.
- **Unit tests in `src/`** (vitest): the feature registry, the shadow-root
  mount, the tokens, the menu model, the flags feature.
- **End to end** (`npm run e2e`, `e2e/`): the built extension loaded into Chromium
  and driven like a teacher would, on stand-in Toddle pages served at
  Toddle's real addresses with made-up students (`e2e/toddle.mjs`). It saves screenshots to `e2e/artifacts/` and records every request.
  Run `npx playwright install chromium` once first.

React, Radix and Mzizi's components are bundled into `build/` by Vite+. The
packaging (`scripts/build.mjs`, with the ZIP writer and CRX3 signer in
`scripts/lib/`) needs only Node. Playwright is a dev dependency for the
end-to-end run. Full details, including loading it unpacked and adding a
feature and its switch: [docs/development.md](docs/development.md).

**Releasing.** Development is trunk-based on `main`. A pull request that
raises the version in `manifest.json`, with its notes in `CHANGELOG.md`, is a
release: once it merges, CI tags it, attaches the three zips to a GitHub
release and publishes it to the Chrome Web Store. See
[RELEASING.md](RELEASING.md).

CI runs the tests, the lint and the end-to-end run on every pull request,
and the release runs them again before anything is published. What CI
cannot tell you is whether Toddle itself has changed, so every PR build is
also attached to the run as an artifact: load it unpacked against a real
Toddle before approving.

## Files

```
manifest.json               MV3 manifest, scoped to web.toddleapp.com
src/                        the whole extension: the page-world halves (src/page-world/) and the rest, TypeScript and React
src/page-world/             the page-world (MAIN) halves, plain script, shipped as they are; they read Toddle and decide nothing:
  hook.js                   page world: fetch hook, query proxy, the guarded grade writes
  gradebook-grid.js         page world: the gradebook's canvas grid patch, header labels, measurements
  queries.js                every query the extension may send, and the gate
  flags-page.js             page world: hands the canvas grid its cells without flag icons, as told on a private port
  courses-page.js           page world: hands Toddle's course list to the extension and back; no decisions
  attendance-page.js        page world: captures what the Attendance dashboard loaded, for src/toddle/attendance
  student-sidebar.js        page world: the student sidebar, one panel everywhere
src/background/             service worker: the welcome page, the 0.8.2 flags update, deleting what 0.21's licences kept, school modules
src/pages/                  the toolbar menu, About page and welcome page; shared/ for what they share
src/content/toddle.tsx      the rebuilt features on Toddle's pages (isolated world, document_idle)
src/content/start.ts        what has to be in place at document_start (isolated world): flags concealed, every page half's
                            private port (channels.ts), stored flags (stored-flags.ts)
src/content/flags.css       the flag-concealing rules, injected before the page is drawn
src/lib/settings.ts         the feature switches, defined once
src/features/               the feature registry; flags/: the header switch (closed shadow root), concealing, the one reveal;
                            gradebook/: toolbar, table view, expand toggles, export (closed shadow roots)
src/toddle/gradebook/       the gradebook's patch of Toddle's header DOM, its messages to gradebook-grid.js, and verify.ts
src/toddle/home/            the home page's course list, read and narrowed (feed.ts), from document_start (service.ts)
src/toddle/roster.js        a student's classes, classes' teachers (isolated world)
src/toddle/flags/           the flags feature's private channel to the canvas half (flags-page.js)
src/runtime/                one closed shadow root per feature, and shadow-safe CSS
src/tokens/                 Mzizi's tokens, and the few values drawn in Toddle's own grid
build/                      src/ (all but src/page-world/), built by Vite+ (not committed)
vite.config.ts              the pages' build, and the format and lint settings
vite.content.config.ts      the builds of build/content/toddle.js and (mode start) build/content/start.js
vite.worker.config.ts       the build of build/background.js, the service worker (unminified)
test/                       node tests: rules, closed loop, security, the shipped bundles
e2e/                        end-to-end: runner, harness, one file per feature, stand-in Toddle
scripts/build.mjs           build src/, then package → zip, and → signed crx + update.xml when a key is set
scripts/lib/pages.mjs       the Vite+ builds, with an allow-listed environment (no secrets)
scripts/validate.mjs        the manifest checks that keep Chrome from rejecting an upload
scripts/check-version.mjs   PR guard: changelog notes into staging; a version bump into main
scripts/publish-cws.mjs     Chrome Web Store upload + publish
scripts/lib/zip.mjs         deterministic ZIP writer
scripts/lib/crx.mjs         CRX3 signer and extension-ID derivation
docs/                       technical, school and launch documentation; index in docs/README.md
store/                      Chrome Web Store listing copy and promo tiles
SECURITY.md                 security policy: supported versions, reporting, the model
LICENSE, NOTICE             Apache License 2.0, and the copyright and trademark notice
RELEASING.md                how a change becomes a release
```

Every document, with what it is for: [docs/README.md](docs/README.md).

## Licence

Open source under the [Apache License 2.0](LICENSE). Copyright © 2026
Nyuchi Web Services; see [NOTICE](NOTICE). The licence covers the code; it
gives no right to use the Nyuchi names or the extension's icons as
trademarks. Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
