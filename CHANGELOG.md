# Changelog

All notable changes to the Toddle Enhancement Extension.

Releases follow the org versioning policy
([nyuchi/.github#80](https://github.com/nyuchi/.github/issues/80)).
Development is trunk-based on `main`: a pull request that raises the version
in `manifest.json` adds its notes under that version, and merging it is the
release. CI tags it, attaches the zips to a GitHub release and publishes it
to the Chrome Web Store. Up to 0.21, pull requests went into `staging` and
patches were tagged there. Earlier versions are not renumbered. See
[RELEASING.md](RELEASING.md).

The `v0.8.3` tag was cut before the 0.8.3 pull request merged and holds the
0.8.2 code; that pull request's fixes are in the notes below, for the next
patch.

## 0.39.10

### Changed

- Update Radix UI and the Vite+ build toolchain to current compatible stable
  releases, including the matching Vite core alias and React plugin. This
  is an unpacked test patch, not a browser-store release.

### Security

- Dependency-only update. No manifest permissions, host access, data
  collection, or grade-writing behavior changed.

## 0.39.9

### Changed

- The reload notice now uses a dedicated component. An open tab still
  waits for you to press Reload, so you can finish entering grades first.

### Security

- Reviewed the reload notice and its click handler. The notice reads no
  grades or student details and sends no data. No permissions changed.

## 0.39.8

### Added

- **Edit grades: score-based rubrics.** With Edit grades on, a score-based
  rubric's criteria can now be set like the other rubrics, from the column
  editor or the cell itself, each level shown by its score. Only the level
  is saved, as Toddle's one tool response; no standard's rating is written
  for it. Until now these columns were read-only. Issue 210, rebuilt on
  main's Edit grades from PR 211 as the owner chose on 26 December 2026.
  A patch: for testing, not the stores.

### Changed

- **Edit grades checks Toddle before it saves.** Save now reads the
  assessment from Toddle again first. If any grade it would change was
  changed in Toddle since the column was opened, or Toddle cannot be read,
  nothing is saved: the column shows Toddle's grades and says why, and
  the teacher saves again after checking. Undo is checked the same way.

### Security

Reviewed against v0.39.7. No new permission, host, request or Google scope.
The write gate (`queries.js` `allowedWrite`) is unchanged: it already took
`SCORE_BASED_RUBRIC` as a tool response type, and a score-based rubric
sends only that one request. The check before a save is one more read of
the same gradebook query the extension already asks. Edit grades stays off
until a teacher turns it on.

## 0.39.7

### Added

- **Google Classroom: take attendance, saved to a Google Sheet.** On a
  class page, **Take attendance** lists the class's students by name,
  each Present unless the teacher picks Absent, Late or Excused, with a
  running count. **Save to Google Sheets** adds a row per student (date,
  time, student, mark) to the class's own spreadsheet in the teacher's
  Drive, "Attendance: " and the class's name, made on the first Save;
  every later Save goes under the rows before it. **Open the sheet** opens
  it. Its own switch: Settings and the toolbar menu, Google Classroom,
  Attendance (school policy `classroomAttendance`). This is step 8 of the
  Classroom plan (#200), as the owner chose on 26 December 2026. A patch:
  for testing, not the stores.

### Security

- One new Google scope, `drive.file`, asked for on a teacher's first Save
  only: it reaches only the files the extension creates. Google lists it as
  non-sensitive. The worker, and only the worker, writes, with the
  teacher's own sign-in, to one fixed address on the Sheets API; a page
  never names a spreadsheet (the worker keeps each class's id in
  `teeClassroomSheets`), and values go in as typed, so a name is never read
  as a formula. No new Chrome permission.

## 0.39.6

### Added

- **Google Classroom: a switch for the grades export.** Settings and the
  toolbar menu have a Google Classroom section with one switch, Grades
  export. Off takes Export Excel and CSV off every Classroom class page at
  once, with no reload; on brings them back. A school can set it for
  every teacher through Chrome policy (`classroomExport` in
  `managed_schema.json`). Until now the export followed only the master
  switch, because the gradebook's switches are Toddle's. A patch: for
  testing, not the stores.

### Security

- No new permission and no new Google scope. The switch is one more
  boolean in `teeSettings` and in the managed policy's `modules`.

## 0.39.5

### Added

- **Google Classroom: My classes.** On every Classroom page, **My
  classes** opens the extension's sidebar on the teacher's own class
  lists: each class they teach, by name and section, and its students
  when it is opened. It is the sidebar's Class lists, as on Toddle, and
  follows the sidebar's Class lists switch. With 0.39.4's grades export,
  this finishes the Classroom adapter's first release (#200, step 7). A
  patch: for testing, not the stores.

### Fixed

- **Class lists: more room between a class and its Open button.** In the
  sidebar's Class lists, on Toddle and Classroom alike, the class and its
  Open button were 4px apart, under Mzizi's 9px floor between controls;
  they are 12px apart now.

### Security

Reviewed against v0.39.4. No new Google scope, permission or host. The
worker takes one new question from the extension's own Classroom script:
the classes a teacher teaches, `courses?teacherId={id}&courseStates=ACTIVE`
on `https://classroom.googleapis.com/v1/`, with the id checked to be
Classroom's, asked with the class list's two read-only scopes and cut to
ids, names, sections and addresses, as the teacher's own classes already
were. The teacher's own id comes from Classroom's answer for "me".

## 0.39.4

### Added

- **Google Classroom: export a class's grades (Excel and CSV).** On a
  Classroom class page, next to Class list, **Export Excel** and **CSV**
  save the class's returned grades: one row per student, by name, and one
  column per piece of published coursework, headed by its title and what
  it is out of. Only a grade returned to the student is exported, never a
  draft. The file is written in the teacher's browser with the same writer
  as Toddle's export (`src/lms/classroom-grades.ts`). It has no switch of
  its own yet (the gradebook switches in Settings are Toddle's): it is on
  while the extension is on. Part of 0.40's Classroom work (#200).
  A patch: for testing, not the stores.

### Security

Reviewed against v0.39.3. One new Google scope, read only:
`classroom.coursework.students.readonly`, for a class's published
coursework and its students' submissions. It is asked for only when a
teacher first exports a class (incremental sign-in): the class list still
asks for the two scopes it did. The worker takes two new questions from
the extension's own Classroom script, each built from a fixed address on
`https://classroom.googleapis.com/v1/` and a class id checked to be
Classroom's: `courses/{id}/courseWork` (published only) and
`courses/{id}/courseWork/-/studentSubmissions`. Each answer is cut down to
ids, titles, points and the returned grade before it leaves the worker,
and kept nowhere. No change to `manifest.json` but its version: no new
permission or host. The download link lives in the extension's closed
shadow root, as Toddle's does. The CSV keeps a cell a spreadsheet would
run as a formula as text.

## 0.39.3

### Changed

- **Dependency updates.** Development and build updates from Dependabot,
  grouped into one release: `@types/react` 19.3.4, `@types/node` 26.6.12,
  `jsdom` 31.3.0, `playwright` 1.66.1, `tw-animate-css` 1.5.0, and the
  org's shared `next-version` action and dependency-review workflow
  (actions group). `lucide-react`, the icon set bundled into the
  extension, moves from 1.90.0 to 1.95.0. Nothing a teacher sees changes.
  jsdom 31.3.0 moved an internal module that one test helper reached
  into, so `src/features/home/test-env.ts` now loads it from its new path.
  A patch: for testing, not the stores.

### Security

Reviewed against v0.39.2: no change to `manifest.json` but its version,
and no change to `src/` but one test helper's import path. No new permission, host, address or request.
`lucide-react` is the one bundled package that changes.

## 0.39.2

### Changed

- **Build tools updated to Vite+ 1.10.0.** Development only: the build,
  test and lint toolchain moves from vite-plus 1.8.0 to 1.10.0, with its
  matching Vite core (8.4.2000) and Vitest 5.1.2. Dependabot's update
  (PR 220) failed because the `vite` override in `package.json` still
  pointed at the old core; the override now matches, and `vite-plus` is
  pinned to an exact version so the two cannot drift apart again. Nothing
  a teacher sees changes. A patch: for testing, not the stores.

### Security

Reviewed against v0.39.1: no change to `manifest.json` but its version,
and no change to `src/`. No new permission, host, address or request.
Development dependencies only (`vite-plus`, its Vite core and Vitest);
nothing new is bundled into the extension.

## 0.39.1

### Added

- **Export a class graded by scores only.** In a class with no rubric or
  checklist to expand, Export Excel and Export CSV now download the score,
  grade and total columns as Toddle's gradebook shows them: one row per
  student, with their email or student ID and one column per score
  (`gradebook-scores.xlsx`, `gradebook-scores.csv`). Before, Export said
  there was nothing to export there (issue 225).
- **Google Classroom, in the same extension (opt-in).** Settings, General,
  Learning platforms now has a Turn on button for Google Classroom. Chrome
  asks before the extension may run on classroom.google.com; nothing runs
  there until a teacher turns it on, and nothing changes on Toddle. On a
  Classroom class page, a Class list button opens the extension's sidebar
  on that class's students and teachers. The first time, Google asks the
  teacher to sign in and to let the extension read their classes and
  rosters. Until the extension's Google sign-in is set up, the button says
  so instead.

### Changed

- **Edit grades in the gradebook cell itself (issue 214).** With Edit
  grades on, a click on a cell of an expanded assessment opens a small
  editor right on that cell: the column's levels in a list under it, or a
  number box for a score. Enter keeps the value and goes to the student
  below (Shift+Enter, above), 1 to 9 pick a level by its place, and Escape
  puts the cell back. A change shows in the gradebook at once, in its own
  colour, until it is saved or discarded.
- **The column's controls live in the sidebar.** The same click opens an
  Edit grades view in the extension's sidebar, in place of the panel of
  its own at the top right: what changed, Save with its summary to
  confirm, Discard, and Undo after a save. Every student's grade can still
  be set there too, from the keyboard. With the sidebar switched off, the
  view opens on its own as before.
- **Dependencies.** Bundled: `radix-ui` 1.8.1 → 1.8.4 and
  `tailwind-merge` 3.7.1 → 3.7.3. For development only: `@types/chrome`
  0.3.8 → 0.3.10, `@types/node` 26.6.7 → 26.6.11, `@types/react` 19.3.1 →
  19.3.3, `@vitejs/plugin-react` 6.1.2 → 6.3.1 and `playwright` 1.65.1 →
  1.65.2. Nothing a teacher sees changes. These fold in #206 and
  Dependabot's #216 to #219; `vite-plus` 1.9.0 (#220) is left out, as its
  build fails.

### Fixed

- **The gradebook no longer pauses because of how a class is graded**
  (issue #225). A class whose assessments are marked with a score or a
  grade only shows score and total columns in Toddle's gradebook, and no
  rubric or checklist column. The compatibility check read that as Toddle
  having changed its gradebook, and paused gradebook columns and export
  for the whole class. Now a missing rubric or checklist column never
  pauses anything: only the expand controls for those columns are left
  out, and the toolbar, the table view and export carry on. When Toddle's
  own list of assessments has no tool to expand, a header without tool
  columns counts as working. When it lists one and the column is missing,
  the Settings panel shows amber and the report says what the columns look
  like now. The gradebook still pauses only when Toddle's assessment
  headers give no id at all, since nothing of the extension can sit on
  them then.

This release also carries Edit grades from 0.39.0, which stays off until a
teacher turns it on.

### Security

Reviewed against v0.39.0 (`git diff v0.39.0`). The gradebook fix and the
score export are read side only. The
compatibility change is in how the gradebook judges what it already saw of
Toddle's header and grid; the report carries the same masked shapes as
before, plus a count of tool columns expected. The score export reads the
text Toddle's own grid shows in its score, grade and total cells, once,
when the teacher presses Export in a class with no tool results. It is
asked for and answered on the gradebook's private channel, never on the
window, bounded (200 columns, 1000 rows, 200 characters a cell), kept only
for the file the teacher downloads, and never sent anywhere. Nothing is
written to Toddle. Neither adds a permission, host, request or dependency.

Edit grades in the cell (issue 214), off until a teacher turns Edit grades
on: the write path is unchanged. Nothing is sent to Toddle until the teacher confirms the summary, through the same three
requests and the same gate. The page world now also tells the gradebook
where a clicked cell is on screen (four numbers, checked as numbers of a
cell's size before use) and answers a new message, `GBX_CELL_MOVE`, with
the cell above or below as if it had been clicked; neither carries
anything but the column's key, a student's key and those numbers. A change
not yet saved is drawn in the grid from the extension's own state only.

Google Classroom (opt-in): two new permissions,
`scripting` and `identity`, neither of which shows an install warning, and
one optional host, `https://classroom.google.com/*`, which Chrome asks the
teacher for only when they press Turn on. The background worker now has
one message listener: it answers only the extension's own content script
on classroom.google.com, and only a fixed set of read-only questions whose
ids must be Classroom's (digits), asked on
`https://classroom.googleapis.com/v1/` with the teacher's token, which no
page or content script sees. Answers are cut to ids, names, a class's
section and its Classroom address, and kept nowhere. The worker still makes
no request on install, update or startup. The Toddle content scripts are
unchanged and carry none of the Classroom code. `test/closed-loop.test.mjs`,
`test/bundle.test.mjs` and `test/background.test.mjs` hold each of these.

## 0.39.0

### Added

- **Edit grades, off until a teacher turns it on.** A new switch under the
  gradebook, Edit grades, lets the extension save grades to Toddle. It is
  off on every install and a school can lock it off by policy
  (`gradebookEdit`). Saving goes through a guarded channel (issue #208).
- **Fill a column of grades, then save once.** With Edit grades on, open
  one assessment in the expanded gradebook and click a cell in its column:
  a panel lists every student. Rubric, standards-based rubric,
  single-point and checklist columns offer that column's own levels, as
  Toddle shows them; score columns take a number out of the maximum. Enter
  and the arrow keys move down the column, changed rows are marked with the
  old value struck through, and Save shows what will change and writes
  nothing until the teacher confirms. Undo writes back what was there. A
  locked term opens read-only. Learning-goal columns and score-based
  rubrics are read-only for now.

### Security

Reviewed against v0.38.0 (`git diff v0.38.0`). Until now the extension only
read from Toddle. With Edit grades on, it can send three requests, the same
three Toddle's own gradebook sends when a teacher grades: a rubric or
checklist level, a score or standard rating, and clearing a rating. The page
hook refuses anything else: each request must match one of those three texts
word for word, and every field is checked by name and shape (ids are digits
only, a list holds at most 200), so no other change to Toddle can be sent.
With the switch off, the hook sends no write at all, and a page script
cannot ask for one: only the extension's private channel can. The teacher's
staff id is read from Toddle's own `userInfo` entry; the sign-in token kept
in the same entry is never read. No new permission, host or dependency.

## 0.38.0

### Changed

- **The store listing says what the extension does now.** The summary in
  the Chrome Web Store and Firefox Add-ons names the student sidebar and
  Excel and CSV export, not only rubric columns and flags. The listing copy
  in `store/listing.md` leads with what a teacher gets, adds the home page,
  Attendance dashboard and school rollout, and says it runs in Firefox and
  Edge as well as Chrome.

### Security

Reviewed against v0.37.0 (`git diff v0.37.0`): no code change. In
`manifest.json` only the `description` string and the version change: no
new permission, host, address or request. No new dependency.

## 0.37.0

### Added

- **Compatibility checks that run by themselves.** On any Toddle page, at
  most every six hours, the extension checks that Toddle still answers the
  questions the student sidebar and the Attendance dashboard's "Now" line
  depend on, so their rows in Settings show Working (or Paused) without
  anyone opening them first. The flags switch's row is checked whenever a
  page shows student flags.
- **Settings says when a row will be checked.** A feature not checked yet
  says how it will be, such as "checked by itself on your next Toddle
  page" or "checked when a gradebook opens", instead of "last checked
  never".

### Security

Reviewed against v0.36.0 (`git diff v0.36.0`): no new permission or host,
and `manifest.json` is unchanged but for its version. The automatic checks
send two queries the extension already sends, word for word, through the
same allow-list, about a record that does not exist (id `0`): no student is
asked about, and nothing from the answer is kept but whether Toddle
answered. They run at most every six hours; when they last ran is kept in
the extension's own storage (`teeCompatSelf`). The flags check reads only
whether a flag is on the page. No new dependency.

## 0.36.0

### Added

- **The compatibility report shows when Toddle refuses the extension.** The
  student sidebar and the gradebook each have a new check: green while
  Toddle answers the extension's queries, red when Toddle refuses them (as
  it did from 14 December 2026). The sidebar records it on every answer,
  so the Settings page and the toolbar menu show the problem without
  anyone having to report it.

### Security

Reviewed against v0.35.0 (`git diff v0.35.0`): no new permission, host,
address or request, and `manifest.json` is unchanged but for its version.
The two new compatibility checks keep only `ok`, or `changed` with the
shape `{ blocked: true }`, in the extension's own storage, like every other
check: no name, id, mark or text from Toddle. A report still leaves the
browser only when the teacher sends one or has opted in. The stand-in
Toddle used by the end-to-end tests is test code, not shipped. No new
dependency.

## 0.35.0

### Fixed

- **The student sidebar loads again.** Toddle's servers began refusing the
  extension's requests by their names, so the sidebar could show only
  "Couldn't load timetable" and "Could not load this student's details",
  and the gradebook's criterion columns could not load either. Each request
  now goes by the name Toddle's own app gives the same question (for
  example `getStudentDetails`, `getEnrolledPeriodsV3`, `getStaffCourses`).
- **"Not found", with the reason.** When something cannot be loaded, the
  sidebar now says what is missing and why: Toddle refused the extension's
  request, Toddle could not be reached, the page has not finished signing
  in, or Toddle has no record of it (archived or deleted). Toddle refusing
  a request is told apart from a network failure by asking Toddle the
  smallest possible question (`{ __typename }`) once.

### Security

Reviewed against v0.34.0 (`git diff v0.34.0`): no new permission or host,
and `manifest.json` is unchanged but for its version. The query texts are
unchanged; only their operation names are Toddle's own, and the gate still
allows only the extension's own texts, word for word, with no mutation.
One new request: after a query fails without an answer, one unnamed,
read-only `query { __typename }` to the same Toddle endpoint, already
checked, with the same sign-in; it carries no variables, reads only
whether Toddle answered, and is sent at most once every 30 seconds. The
sidebar's new messages are fixed sentences: nothing Toddle answers is
shown or written into the page. No new dependency.

## 0.34.0

### Changed

- **Ready for more than one learning platform.** Inside, the extension is
  now one shared core with a small adapter for each learning platform, so
  the same extension can later run on Google Classroom too, with one
  install for a school on both. On Toddle, everything works as before: the
  gradebook, attendance, the student sidebar, flags and the home page's
  class list. Google Classroom is not part of this release.
- **One look, Mzizi's, everywhere.** The extension no longer copies
  Toddle's colours. Inside Toddle's own grid it now uses Mzizi's colours
  too: the gradebook's submission colours (late submissions are now blue,
  not submitted red, overdue amber, pending grey), its added header cells
  and the Excel export, and the border round the Attendance dashboard's
  current block. Grade-scale and attendance-code colours stay the ones your
  school set in Toddle.
- **The flags button in Toddle's top bar** is now the extension's standard
  round icon button.
- **A Learning platforms tab in Settings** (General) lists where the
  extension works and whether Chrome lets it run there. Today that is
  Toddle.

### Security

Reviewed against v0.33.0 (`git diff v0.33.0`): no new permission, host,
address or request, and `manifest.json` is unchanged but for its version.
The Learning platforms tab asks Chrome only whether the extension already
has its hosts (`chrome.permissions.contains`), and asks for nothing. The
extension no longer reads Toddle's CSS custom properties at runtime, which
removes one thing it read from Toddle's page; the Toddle compatibility
report loses its "look" entry and its check of Toddle's top-bar button.
No page HTML is written from Toddle's data. No new dependency at runtime.

## 0.33.0

### Changed

- **Every icon is now Mzizi's.** The extension's icons come from Mzizi's
  icon set (Lucide) instead of hand-drawn copies: the settings sidebar,
  the student sidebar and its tabs, the gradebook toolbar, the flag button
  in Toddle's top bar, and the small ticks, arrows and spinners. They are
  drawn with a 2px line and rounded ends and corners, so they read softer
  than the thin 1.5px copies did. The flag button shows a struck-through
  flag while flags are hidden.
- **Icons on the tabs.** Every tab on the settings page and on the
  welcome page's defaults now has an icon beside its word (General,
  Features and About), so a tab is easier to find again.
- **Bigger icons in the settings sidebar.** The icon beside each page is
  now 20px (Mzizi's medium size), up from 16px, with a little more room
  before the name. The rows keep their height.

### Security

Reviewed against v0.32.0 (`git diff v0.32.0`): one new runtime
dependency, `lucide-react` (ISC licence, from the npm registry), which
Mzizi's icon registry builds on; it draws static SVG from fixed shapes,
makes no request and reads nothing from the page. No new permission,
host, address or request. The registry's icon module is vendored with its
source path and sha256; its two local changes only remove colour
literals. No page HTML is written from Toddle's data.

## 0.32.0

### Changed

- **A tighter settings sidebar.** The rail on the settings page now follows
  shadcn's sidebar-07 at its density: a smaller head with the mark, a
  "Settings" label, and one 32px row with an icon for each page (General,
  Features, Toddle compatibility, About), close together. On a touch
  screen each row stays at least 45px tall, Mzizi's floor for touch. The
  line beside the rail is the theme's border colour, not black.

### Security

Reviewed against v0.31.0 (`git diff v0.31.0`): no new permission, host,
address or request. The change is markup, classes and four inline SVG
icons drawn from fixed paths; no page HTML is written from Toddle's data.

## 0.31.0

### Changed

- **Settings open in a dashboard layout.** The settings page now has a
  fixed rail on the left: the extension's mark and name at the top, one
  item for each page (General, Features, Toddle compatibility, About) and
  the version at the foot. The page you pick fills the pane beside it, and
  the rail stays in place while you scroll. On a narrow window the rail
  folds away behind a button at the top (#185). The toolbar menu is
  unchanged.

### Security

Reviewed against v0.30.0 (`git diff v0.30.0`): no new permission, host,
address or request. The layout is Mzizi's sidebar, with its sheet and
tooltip, vendored from the registry; the one change that matters here is
that the sidebar keeps its open or folded state only while the page is
open, with no cookie. No page HTML is written from Toddle's data.

## 0.30.0

### Added

- **A class's list, one click from its gradebook.** The gradebook toolbar
  has a **Class list** button: it opens the sidebar on the class you are
  grading, on its Students tab. Pressed again, it closes. Before, a
  teacher's class list was five steps away, through a student and a
  teacher (#184). The button shows while the sidebar and its Class lists
  part are on.

### Security

Reviewed against v0.29.0 (`git diff v0.29.0`): no new permission, host,
address or request. The class is read from Toddle's own address (digits
only), and its list comes from the same request the sidebar already makes
(`teeClassStudents`), asked only on the button's press. No page HTML is
written from Toddle's data.

## 0.29.0

### Fixed

- **Toddle tabs that were open during an update ask for a reload.** When
  the extension was updated, a Toddle tab already open kept a toolbar that
  did nothing until the page was reloaded (#186). From the next update on,
  that tab hides the extension's tools and shows one line instead:
  "Toddle Enhancement was updated: reload this page to finish.", with a
  Reload button. The page is never reloaded for you, so unsaved grades or
  comments stay where they are. Concealed student flags stay concealed.

### Changed

- **Chrome 111 or later.** The extension already needed it to work; the
  store now says so, so an older Chrome cannot install a build that half
  works.

### Security

Reviewed against v0.28.0 (`git diff v0.28.0`): no new permission, host,
address or request. The tab checks only its own extension id, and the
Reload button reloads only the page it is on, when pressed. Nothing is
read from Toddle and no page HTML is written.

## 0.28.0

### Added

- **A teacher's name opens their view,** the same as their avatar does. On
  a course's Staff members tab, the name opened nothing before.
- **A teacher's view fills in from their own record.** Opened from a page
  that only gives their name (a course's Staff members tab, for one), it
  said "No email"; it now shows their email, photo, title and subjects.

### Changed

- **A teacher's view has the student view's shape:** the same header
  ("Staff · Head of Science", as a student's "Student · Grade 12"), then
  tabs. Educator (a card with their title, role and subjects), Teaches
  (what they teach the student, when opened from one) and Class lists.

### Security

Reviewed against v0.27.0 (`git diff v0.27.0`): no new permission, host or
address. One new request, `teeStaffProfile`, asks Toddle for a staff
member's own record when their view opens: name, school email, photo,
title, role and subjects (no other contact). It runs only with its own
text and one numeric id (test/security.test.mjs), and is described in
docs/data-schema.md. A photo is kept only when it is an `https://` address.
A name's click opens the same avatar Toddle's page already offers beside
it. No page HTML is written from Toddle's data.

## 0.27.0

### Fixed

- **Grades show in expanded columns.** At a school that shows the student
  ID under each name instead of the email, every expanded cell was blank.
  Each row now matches its student by email, student ID or Toddle's own id,
  whichever the gradebook shows (#172).
- **Class lists load.** Every class list said "Toddle did not give this
  class's students": Toddle changed how it answers for a class's students,
  and the question now asks it the way it answers (#172).
- **Expanded headers line up with their columns.** The headers drifted
  further right with every column, up to a few hundred pixels across a
  wide gradebook; each now sits over its own column (#172).
- **The tool row stays one line.** Where Toddle writes a tool's name
  straight into its header cell, two cells stacked in one column and the
  row doubled in height.
- **A class's course shows.** The class view never named the course a
  class belongs to; it does now.

### Changed

- **The gradebook toolbar is one row** on a laptop instead of three, so the
  grades start higher. Expand all and the assessment picker stay in place;
  on a narrow screen the rest slides sideways, with no scrollbar drawn.
- **A class opens in tabs:** Class (room, course, primary teacher,
  subjects and grades), Timetable, Teachers and Students (its class list),
  one at a time instead of one long scroll.
- **A teacher's class lists open folded,** one row per class; a class's
  students load when you open it.
- **A staff member's title and role sit under their name.** The separate
  Staff card that repeated who they are is gone.

### Security

Reviewed against v0.26.0 (`git diff v0.26.0`): no new permission, host,
request or address. The class-list question asks Toddle for the same
fields as before (each student's name and school email) in the shape
Toddle now requires; matching a grade to its row reads the student's id
from the gradebook already on the page. No page HTML is written from
Toddle's data.

## 0.26.0

### Changed

- **"Nyuchi Pass updates" in the Stay in touch sign-up** (#176). CampusPass
  is now Nyuchi Pass, so the topic's label follows the new name. Anyone
  already signed up stays signed up: the topic's id is unchanged.

### Security

- A label's text changes and nothing else: no new request, no new
  permission, and the sign-up sends the same fields to the same address.

## 0.25.0

### Added

- **Icons on the sidebar's tabs** (#171). Student, Family, Timetable and
  Teachers, and a teacher's Teaches this student and Class lists, each
  carry an icon above the word, so a tab is known at a glance. The word
  still names the tab; the icon is hidden from screen readers.

### Fixed

- **The sidebar's tabs, for screen readers and the keyboard** (#171). The
  tab row is named after the person ("Moyo, Alex: sections"), and the
  shown panel is reached by Tab after its tab, with a focus ring round it,
  as the WAI-ARIA tabs pattern asks when a panel starts with text.
- **The gradebook's column toggles** (#172). A toggle now acts when it is
  pressed, not when the click finishes: Toddle re-draws its header cells,
  and a toggle re-drawn between the press and the release lost the click.
- **Expand all, and an assessment's »** (#172). They opened only the tools
  Toddle's header listed before the assessment's data came; a tool the
  data showed (a second rubric, learning goals) stayed shut, and the
  toggles then disagreed with what was drawn. Every tool it has now opens.
- **Export without expanding** (#172). Excel and CSV hold every assessment
  in view (the one chosen and the filter chips), whatever is expanded on
  screen; an assessment not loaded yet is asked for first.

- **"Not marked" in the timetable.** On a class row in Today, the words
  "Not marked" ran under the class's teachers icon. The row's code column
  now takes the width of what it holds, so the words and their circle sit
  clear of the icon.
- **Icon buttons, one standard.** Every icon button the extension draws in
  Toddle is 36px, round, with a 20px icon: 8px of space all round, where
  the 28px buttons left about 3px. The flags switch in Toddle's top bar
  keeps Toddle's own size for that bar. The sidebar's buttons with words
  are one 32px height.
- **Spacing, throughout.** Every surface was measured against Mzizi's
  floors and brought up to them: 12px between neighbouring controls (the
  sidebar's top bar, the email line, the teachers group, the gradebook's
  toolbar and filter chips, the settings menu on a phone), every control
  hit in 24px at least (names, addresses and Back in the sidebar, the
  dashboard's Now lines, the gradebook's column toggles, the menu's links,
  the sign-up's boxes), and 16px inside every card (the Now card, the
  teachers group, the welcome page's tiles, the menu's cards and footer,
  the feedback form, the compatibility card).

### Security

- No new request and nothing new sent anywhere. The export asks Toddle for
  the assessments in view that are not loaded yet, with the same read-only
  `gbxAssessment` request a toggle makes (`docs/data-schema.md`); the file
  is made in the browser as before. The rest is layout.
  The end-to-end tests gain a spacing audit (`e2e/spacing.mjs`) that
  measures every surface, so a control that shrinks under the floor or
  text that runs into a button fails the run.

## 0.24.0

### Added

- **Stay in touch.** An opt-in email sign-up, on the welcome page and in
  Settings, About: choose any of Toddle Enhancement Extension updates,
  Nyuchi Learning news and Nyuchi CampusPass updates. Nothing is sent unless you
  type your email, tick the consent box and press Sign up; then only that
  email, whether you teach or deploy it for a school, the updates you
  chose, your consent and the version go, to Nyuchi's sign-up form (processed by Formspree). Nothing
  from Toddle. Every email lets you unsubscribe.

### Security

- One more outside address, the sign-up's own Formspree form, written
  once beside the feedback form's in `src/pages/menu/feedback.ts`; one
  function there still makes the extension's only request, and the tests
  pin the sign-up's fields and that nothing goes without the consent.

## 0.23.0

### Added

- **This week, in the Timetable tab.** Under today's blocks, the student's
  week, Monday to Sunday: each day with its blocks, times, classes and
  rooms, today marked; a class opens from its name. Asked of Toddle only
  once the tab is opened (one request a week, `teeStudentWeek`: the same
  timetable fields as the day's, no marks).
- **Finer switches.** The student sidebar's parts each have a switch of
  their own: the Family tab, Timetable (the Now card, today, this week and
  a class's room and times), Class lists, and Flags in the sidebar. So do
  primary teacher names, on the home page and on student profiles. Each
  is in the toolbar menu under its module, and a school can set any of
  them for every teacher through Chrome policy (`managed_schema.json`).
  A part switched off is not drawn, and nothing is asked of Toddle for it.
- **A class's room and timetable.** A class opened from a student shows
  the room it meets in and each time it meets this week, even when it is
  not on today.

### Changed

- **Class lists show their students.** A teacher's Class lists are a list
  of their classes with the students on each, open as soon as the tab is:
  no Show button, and no click per class (each can still be folded away).
  The sidebar widens while they are shown, each student's name and email
  on one line.
- **A settings page, on Mzizi's standard layout.** A sidebar of pages
  (General, Features, Toddle compatibility, About), each split into tabs,
  so nothing needs a long scroll: Features has a tab per area of Toddle
  with every switch and its parts; General has the master switch and what
  your school set. The toolbar menu opens it (Settings), at the
  compatibility record from its compatibility line.
- **Lighter on the network, and quicker to open.** The sidebar asks Toddle
  only for what is on screen, as before, and now a moment early for what
  you are about to open: resting the pointer on a student (or tabbing to
  them) asks for their roster only, so the panel opens without waiting;
  resting on the Timetable or Class lists tab asks for that tab's data.
  Never more than the click would, each at most once in a while, nothing
  while the sidebar is off.
- **One radius per kind of surface.** Cards, containers and tab lists use
  Mzizi's card radius; tabs and nav items inside them its inner radius.
  The settings and welcome pages' tab lists are no longer a pill, which
  on a phone drew a blob.
- **Every switch in one place.** Each module and part is defined once
  (`src/lib/modules.ts`) and drawn from there by the menu, the welcome
  page and the settings page, so they always agree; a test holds every
  switch, and every switch a feature reads, to a place in it. The welcome
  page's defaults now list every switch, in the same tabs, where they
  listed five.
- **The welcome page says everything it does.** "What it does on Toddle"
  fills its card: every feature as a tile, the sidebar's timetable, class
  lists and group email and the Attendance dashboard included, where it
  had listed six and left half the card empty.
- **A staff member's details under the tabs.** Their Title and role now
  sit in the first tab, so the tabs come straight after the header.
- **Mzizi's look, further.** Each section is a card on Mzizi's surface
  ladder (the panel on the base, sections and the top bar on the surface,
  grouped boxes on a container); buttons, icon buttons and badges are
  fully round, as Mzizi draws them; icons are larger (20px) and in the
  text colour, easier to see; more room above the tabs.

- **Dependencies.** `tailwind-merge` 3.7.0 → 3.7.1 (bundled); and, for
  development only, `@types/chrome` 0.3.6 → 0.3.8, `@types/node` 26.6.5 →
  26.6.7 and `@types/react` 19.3.0 → 19.3.1. Nothing a teacher sees changes.
  The lockfile's own licence field now reads Apache-2.0, as `package.json`
  has since 0.22.0.
- **Faster releases.** CI runs on pull requests and the merge queue (no
  longer twice per PR commit), and the release no longer re-runs the tests
  and the end-to-end run on a commit the queue has already passed.

### Fixed

- **Homeroom advisors in the sidebar.** The heading sat in the Student
  tab's label column, which pushed each advisor's name and email to the
  right. Homeroom advisors are now a section of their own: the heading
  above, and each advisor at full width under it, with Email all and Copy
  emails when there is more than one.

### Security

- No change to what the extension reads, stores or sends. `tailwind-merge`
  is a patch release of the class-name helper the components use; the
  type packages are not shipped. `npm audit` reports no vulnerabilities.

## 0.22.0

### Added

- **Tabs in the student sidebar.** A student opens under four tabs instead
  of one long scroll: **Student** (details and flags), **Family** (contacts
  and family accounts), **Timetable** (today's blocks) and **Teachers**
  (every class with its teachers). The header and the Now card stay above
  them, the tab bar stays in view, and the tab chosen is kept for the next
  student while the page is open. Arrows, Home and End move between tabs.
  Going back to a student opens the tab holding what was open before. A
  teacher opened from a student has **Teaches this student** and **Class
  lists**.
- **Class lists in the teacher view.** Open a teacher in the student
  sidebar (from a class's teachers, the Now card, Today or the homeroom
  advisor) and **Show class lists** lists their active classes. Open a class
  for the students on it, with their school emails, and **Email** or **Copy
  emails** for the whole class. Nothing is asked of Toddle until a teacher
  clicks: one request for the classes, and one per class opened. Two new
  read-only queries (`teeStaffClasses`, `teeClassStudents`), each on its own:
  their fields are not yet confirmed on Toddle, so if Toddle refuses one the
  section says so and the rest of the sidebar is unchanged.
- **Email all and Copy emails for homeroom advisors, contacts and family
  accounts**, like the teacher groups have: one email to everyone in the
  list, or all their addresses on the clipboard, each address once. Shown
  when a list has two or more addresses.
- **A clean Firefox validation: no errors, warnings or notices.** Firefox
  140 or newer (Firefox for Android 142), the first versions that read the
  add-on's data collection declaration; Firefox ESR 140 is still covered.
  And no `innerHTML` anywhere in what ships: React DOM's two writes (a
  `<script>` trick and `dangerouslySetInnerHTML`, neither used here) are
  taken out at build and throw instead (`scripts/lib/no-inner-html.mjs`).
- **Firefox on addons.mozilla.org, from the release.** A `firefox` job in
  the release workflow submits each version's Firefox zip, with its source,
  to the listed channel. It needs the add-on listed once by hand and the
  `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` secrets; until then it fails, saying
  so, without holding back the GitHub release or the Chrome Web Store.
- **Install from GitHub.** The README and each release's notes now say how to
  install from the release files: the `-unpacked.zip` in Chrome, Edge and
  Brave, the `-firefox.zip` as a temporary add-on in Firefox, or a build
  from the source.

### Changed

- **Mzizi's look inside Toddle.** The sidebar, the gradebook toolbar and the
  other parts drawn on Toddle's pages now use Mzizi's tokens, spacing floor
  and type (the Nyuchi Learning brand), not Toddle's colours; Toddle's own
  values are no longer adopted. The toolbar menu, settings and welcome
  pages move to the same Learning brand. Owner decision, 2 December 2026.
- **Primary teacher names at the end of the row.** On the home page the
  name sits at the end of the class's row, before Toddle's arrow, in the
  text colour at 14px, instead of small and grey beside the class name.
- **Mzizi's checkbox** in the teacher groups, in place of the browser's own,
  from Mzizi's registry (`src/components/ui/checkbox.tsx`).

- **Free and open source.** Every feature is free for every teacher and every
  school: the gradebook columns and their Excel and CSV export, the student
  sidebar, primary teacher names and the Attendance dashboard details join
  concealing student flags and My classes. There is no licence, no key and no
  claim link. The code is now under the Apache License 2.0 (`LICENSE`,
  `NOTICE`); it was "all rights reserved" before. Owner decision, 2 December
  2026 ([#160](https://github.com/nyuchi/toddle-enhancement-extension/issues/160)).
- **The licence page is now the About page.** It says the extension is free
  and open source, links to the source and to supporting the project, thanks
  anyone who bought a licence and offers them a refund on request
  ([support@nyuchi.com](mailto:support@nyuchi.com)), and keeps the Toddle compatibility card. The toolbar
  menu's licence box becomes one line, "Free and open source", with About and
  Support the project. The welcome page loses its licence form and plans.
- **Gradebook:** no locked controls and no "Columns need a licence" button.
- **School policy:** `modules` still sets modules on or off for every
  teacher. `licenceKey` is gone from the policy schema; a school that set it
  can remove it, and a key left there does nothing.

### Removed

- The "Licence: the signed-in Toddle account" row of the Toddle
  compatibility record, and the page check behind it
  (`src/toddle/compat/page-checks.ts`). The query channel's own check moves
  to the gradebook's rows (`gradebook.page-hook.requests`).
- The licence check (`src/lib/licence.ts`), claim links (`src/lib/claim.ts`),
  the daily check for cancelled keys (`src/background/revocations.ts`), the
  bridge that read which Toddle account was signed in
  (`src/page-world/viewer-page.js`, `src/content/viewer.ts`), the licence,
  claim and plans components, the `externally_connectable` entry for the
  licence server's claim page, and the licence key build checks and scripts.
  The licence server itself is unchanged; the extension no longer uses it.

### Security

- **One fewer outside connection.** The extension never contacts
  licenses.nyuchi.com any more: no daily download of the cancelled-key list
  and no claim-link exchange. Its only outside destination is the feedback
  form (and the opt-in Toddle compatibility reports), as before. The
  background worker now makes no network request at all.
- **Less data kept.** The update deletes the licence key (here and in Chrome's
  synced storage), the result of the last cancelled-key check, and the email
  of the Toddle account last seen, which was kept only to check who a licence
  was for (`src/background/forget-licence.ts`). The extension no longer reads
  which account is signed in to Toddle.
- **A smaller surface.** No web page can message the extension: the
  `externally_connectable` entry, the background worker's message listeners
  and the page-world viewer channel are removed. Tests hold the worker to
  three listeners and no network, and check that nothing shipped names the
  licence server.
- **Reviewed before release.** See docs/security-review.md, "Release 0.22.0".

## 0.21.0

### Changed

- **Vite+ 1.8.** The build and test toolchain moves from vite-plus 1.4.0 to 1.8.0
  (a dev dependency). The `vite` alias and the `vitest` override are pinned to the
  versions vite-plus 1.8.0 requires (`@voidzero-dev/vite-plus-core` 8.3.8001 and
  vitest 5.1.1); the old alias made `vp build` stop with "Expected
  @voidzero-dev/vite-plus-core", which failed the check and e2e jobs on the
  Dependabot bump. No change to the extension's behaviour.

### Security

- Build-time dependency change only (vite-plus 1.4.0 to 1.8.0, lockfile refreshed;
  `npm audit` reports none). The extension's permissions, network use and data
  handling are unchanged.

## 0.20.0

### Changed

- **Playwright 1.65.** The end-to-end test runner moves from Playwright 1.64.1
  to 1.65.1 (a dev dependency). No change to the extension's behaviour.

### Security

- Build-time dependency change only (Playwright 1.64.1 to 1.65.1, lockfile
  refreshed). The extension's permissions, network use and data handling are
  unchanged.

## 0.19.0

### Changed

- **jsdom 31.** The test environment moves from jsdom 30.1.3 to 31.0.1 (a dev
  dependency). One test now replaces jsdom's own `adoptedStyleSheets` instead of
  filling it in only when missing. No change to the extension's behaviour.

### Security

- Build-time dependency change only (jsdom 30.1.3 to 31.0.1, lockfile
  refreshed). The extension's permissions, network use and data handling are
  unchanged.

## 0.18.0

### Changed

- **TypeScript 6.** The build toolchain moves from TypeScript 7.0.2 back to the
  latest 6.x (6.0.3), until Astro and typescript-eslint support TS 7. No change
  to the extension's behaviour.

### Security

- Build-time dependency change only (TypeScript 7.0.2 to 6.0.3, lockfile
  refreshed). The extension's permissions, network use and data handling are
  unchanged.

## 0.17.0

### Fixed

- **A student's flags in the gradebook open Toddle's own popup again.**
  With the student sidebar on, a click anywhere on a student in the
  gradebook opened the sidebar, the flag icons beside the name included, so
  Toddle's flag popup could not be reached. A click (or hover) on the flag
  icons is now Toddle's, as without the extension; the rest of the student
  cell still opens the sidebar. Concealed flags are not drawn, so a click
  where they would be stays the sidebar's.
- **The gradebook keeps its place.** Showing a student's flags, or opening
  the sidebar from a student in the gradebook, could throw the grid back to
  its top and left, so a teacher scrolled down to a student lost them. The
  grid's scroll (and the page's) is now kept through everything the
  extension does to the grid; a teacher's own scrolling always wins
  ([#134](https://github.com/nyuchi/toddle-enhancement-extension/issues/134)).

### Added

- **Firefox.** Every build now also makes a Firefox package
  (`dist/…-firefox.zip`, attached to every GitHub release): the same
  extension, with the manifest Firefox needs (`scripts/lib/firefox.mjs`).
  On Firefox a licence claim link is pasted into the licence page, since
  Firefox cannot let the licence site hand it over. How to publish it on
  addons.mozilla.org, and how schools set it up: `docs/firefox.md`.

- **Every release says what changed for security.** Release notes now
  have a Security section: what that release's security review found, and
  what changed for the safety of the data the extension touches. 0.16.0's
  is added below. The release check (`scripts/check-version.mjs`) refuses a
  release to `main` whose notes have no Security section, and
  `RELEASING.md` makes a security review of the release's changes a step
  of every release.

### Changed

- **`main` (0.16.0) is merged back into `staging`.** The 0.16.0 changelog
  heading and version now match `main`.

### Security

- **Reviewed before release; one small thing fixed.** Every change in
  0.17.0 had a security review (`docs/security-review.md`), done with Claude
  Code, an AI assistant, at the owner's request: not an independent audit,
  and not run against a live Toddle. It found no way for Toddle's page,
  another website or another extension to reach student data, reveal
  concealed flags, or unlock a licensed feature. No known vulnerabilities in
  any of the extension's building blocks (`npm audit`: none).
- **Nothing new leaves your browser, and nothing new is asked for.** The
  Chrome extension asks for the same single permission and the same single
  website (Toddle) as 0.16.0, and makes no new network requests. The only
  program code that changes in the extension is the gradebook's: it notes
  where Toddle draws each flag icon (positions only, never names or flags)
  and keeps the scroll place. Neither stores or sends anything.
- **Concealed flags stay concealed.** Flags that are concealed are not
  drawn, so the new click on a flag icon has nothing to open for them; a
  click there is still the sidebar's.
- **Firefox.** The Firefox package asks for the same permission and website
  as Chrome's. On Firefox, the only difference in what the extension can
  receive is that the licence site's claim page cannot hand a link to it;
  you paste the link instead. Another add-on still cannot use that channel.
  The review found that the Firefox package's data declaration left out the
  email address and message you may type into the feedback form (sent only
  when you press Send); it now lists them.

## 0.16.0

### Added

- **Every main feature is now a module you can switch on or off.** In the
  toolbar menu each feature has its own card: Flag visibility, the student
  sidebar, My classes, teacher names, the gradebook tools and the
  Attendance dashboard details. A module's settings sit inside its card:
  **Show student flags** under Flag visibility, **Export** (the Excel and
  CSV buttons) under the gradebook tools, and the **Students tab** and
  **Excusals tab** under Attendance details. Switch a module off and its
  settings go with it; your choices are kept for when you switch it back
  on. Everything starts switched on, as before.
- **Flag visibility can be left to Toddle.** Toddle is adding flag
  visibility of its own. Switch the Flag visibility module off and the
  extension leaves student flags entirely to Toddle: nothing concealed, no
  flags switch in Toddle's top bar, no Show flags in the sidebar.
- **Schools can choose modules for every teacher.** A school's IT can switch
  any module on or off for all its teachers, in the same Chrome policy as
  the school's licence. Those modules show locked in the menu, "Set by your
  school"; the rest stay your own choice.

### Fixed

- **Expanded columns line up all the way to the right.** After 0.15.0 the
  labels over expanded columns could still drift off the further right you
  scrolled on a wide gradebook. The header now ends exactly where the
  columns below it end.

### Security

- **Reviewed before release; nothing found.** Every change in 0.16.0 had a
  security review before it shipped. It found no way for Toddle's page,
  another website or another extension to change your switches, unlock a
  licensed feature, or reach student data.
- **What a school's policy can and cannot do.** The new school setting is
  read only from Chrome's managed policy, which only your school's IT can
  set. It can switch modules on or off; it cannot unlock anything that
  needs a licence, and it cannot switch the extension itself off for you.
- **Nothing new leaves your browser.** No new permissions, no new
  websites, no new network requests. The extension still reads Toddle only
  in your own browser and sends nothing about you or your students
  anywhere.

## 0.15.0

### Fixed

- **Expanded columns line up with their headers again.** After 0.14.0
  brought the expand buttons back, the labels over expanded columns sat a
  little narrower than the columns below them, so they drifted further off
  the further right you went, and there were no lines between them. The
  header now widens with the columns you open, each label sits over its
  own column, and the lines between columns are back. Collapsing leaves
  Toddle's header exactly as it was.

### Changed

- **Compatibility reports are easier to read and reach us reliably.** A
  report you send now starts with one plain sentence saying what works and
  what Toddle changed, and it is no longer caught by our spam filter. It
  still carries nothing about you or your students.

## 0.14.0

### Fixed

- **The gradebook's expand buttons are back.** Toddle recently changed how
  it builds the gradebook's column headers, and the extension lost track of
  them: the small › button that opens one tool (a rubric, a checklist,
  learning goals or standards) and the » button that opens a whole
  assessment were gone, and after **Expand all** the header no longer lined
  up with the columns below it. The extension now finds Toddle's header
  again, so you can expand a single standard or a single assessment, and
  the column labels sit over the right columns.

### Behind the scenes

- Updated the libraries the extension is built with (React, Radix UI and
  the test tools) to their latest versions.
- Staging's version files now follow the release teachers have, instead of
  an old 0.8.2; Dependabot's weekly updates no longer need a changelog note
  to pass CI; `main` (0.12.0 and 0.13.0) was merged back into `staging`.

## 0.13.0

What teachers notice: licence claim links work. In 0.12.0, opening the link
from a licence email and clicking **Add it to Chrome** said "The licence
server could not be reached", and the licence was not added. Nothing else
changes, and a licence already added keeps working.

### Fixed

- **Claim links redeem again.** Chrome sent a CORS preflight (an `OPTIONS`
  request) before the redeem, and Cloudflare's managed rules on nyuchi.com
  challenge every `OPTIONS` request, which a preflight cannot pass. The
  redeem now sends its `{token}` body as `text/plain`, which needs no
  preflight. Nothing else about the request changed, and the licence server
  already reads the body the same way.

## 0.12.0

What teachers notice: the gradebook's table view now exports to Excel, as a
workbook that opens looking like the table on screen, with every comment in
full; CSV is still one click away. Licence emails carry a link instead of a
key: open it in Chrome, click **Add it to Chrome**, and the extension is
licensed, with nothing to copy or paste. A school can now set its licence
for every teacher through Chrome policy, and a school licence key can no
longer be typed in, so **a school whose teachers pasted its key needs IT to
set the policy before this update, or the licensed features stop**. The
extension now notices when Toddle changes its page, says which feature is
affected on the licence page, and pauses that feature cleanly instead of
breaking it; a teacher can send a report with one click, or opt in to
sending them automatically, and a report carries no student data. Its look
and icons are now its own, so a Toddle redesign no longer changes them. The
rest is cleanup: tighter CI, tidier tests and docs, and unused code removed.
The security fix shipped in 0.11.0 is included.

### Added

- **Toddle compatibility: the extension tells you when Toddle changed.**
  Toddle changes its pages without notice, and a feature that relies on
  something Toddle changed used to stop working without a word. Now each
  feature checks, in your own Toddle tab as you use it, that it still finds
  what it relies on (the gradebook's header keys and grid, the home page's
  course list, the Attendance dashboard's rows, the signed-in account,
  Toddle's styling). The licence page has a **Toddle compatibility** card:
  each feature green (working), amber (working, Toddle changed something)
  or red (paused: Toddle changed), and when it was last checked; the
  toolbar menu shows the same in one line. A feature whose contract broke
  pauses cleanly instead of showing anything half-drawn. **Copy report**
  copies a report of what changed in Toddle's page structure, masked (a
  key's format such as `<digits>__evaluationStatus__<digits>_RUBRIC`, field
  names, counts), never student data: no names, emails, marks, comments,
  ids or free text. **Send report** sends it to us through the same
  feedback form as Send feedback, and **Automatically send compatibility
  reports** (off unless you switch it on) sends one by itself when
  something changes, at most once an hour. No new permission and no new
  address. Nothing probes Toddle from our servers: every check is in your
  own session. Every contract is listed in `src/toddle/contract.ts` and
  docs/data-schema.md ("Toddle compatibility").
- **Export the gradebook to Excel.** The gradebook toolbar's export now
  saves `gradebook-expanded.xlsx`, a workbook that opens as the table you
  see: a row per student, a column per criterion with each assessment and
  tool over its columns, every cell in its submission-status or grade-scale
  colour, the headers frozen with the student names and a filter on every
  column. A comment is written in full, wrapped, with its row tall enough
  to read it; the table on screen still clips it. A second sheet, **Details**,
  lists every result on its own row for
  filtering or pivoting. **Export Excel** is the default button; **CSV**
  beside it still saves the same `gradebook-expanded.csv` as before. Both
  need a licence, as the CSV did. Every text is written as text, so nothing
  from Toddle can run as a formula. The workbook is written by a small
  writer in the extension (`src/lib/xlsx.ts`), with no new dependency and
  no remote code; the table view and the file are drawn from one function
  (`tableGrid` in `model.ts`), so they cannot drift apart. The licence's
  feature for it is now `export` (was `csv`).
- **Claim links: no licence key to copy.** Licence emails now carry a
  one-time link instead of the key (nyuchi-licence-server). Open it in
  Chrome and click **Add it to Chrome**: the licence server's claim page
  hands the link to the extension, the licence page fetches the key from
  the server once and activates it as a typed key is activated, and Chrome's
  sync takes it to your other computers. A link opened somewhere else can be
  pasted into the licence page's new **Add your licence** card. The link
  works once, for 72 hours. The manifest's `externally_connectable` names
  that one page (`https://licenses.nyuchi.com/claim*`) and no extension; the
  background worker checks the sender's origin and path and the token's
  shape, and only opens the licence page. Keys from earlier emails can still
  be pasted.
- **A school's licence, set centrally by IT.** The school's IT admin sets the
  organisation key as Chrome policy for the extension (Google Admin: **Policy
  for extensions**, `{ "licenceKey": { "Value": "TEE1…" } }`; or the Windows
  registry or a macOS profile), and every teacher on a managed browser is
  licensed without seeing or pasting it. The extension declares a
  managed-storage schema (`managed_schema.json`) and reads
  `chrome.storage.managed`; a key from policy wins over a typed one and is
  checked the same way (signature, expiry, the Toddle account's domain, the
  revocation list). The licence and welcome pages say **Provided by your
  school** and never show the key or offer to replace or remove it. See
  docs/enterprise-deploy.md.
- **`npm run clean`, and after every merge.** `scripts/clean.mjs` removes
  build output, test artifacts, Vite's caches, finished Claude Code
  worktrees and local branches already in `main` or `staging`, touching only
  what Git ignores. It runs after a `git pull` that merges
  (`.githooks/post-merge`) and after Claude Code merges a pull request
  (`.claude/settings.json`). The same script is in `learning` and
  `nyuchi-licence-server`. See docs/development.md.

### Changed

- **Dependencies brought up to date.** React and React DOM 19.3.1 (together:
  React refuses to run with the two at different versions), Radix UI 1.8.1,
  and for development and CI only Playwright 1.64.1, `@types/chrome` 0.3.6
  and `@types/node` 26.6.5. The workflows move to `actions/checkout` v7,
  `actions/setup-node` v7, `actions/upload-artifact` v7, the Pages actions v5
  and the org's shared workflows v0.3.0. Nothing changes for teachers.

- **The gradebook's expand arrows: more tolerant of Toddle's header keys,
  and reported when not.** The arrows find their header cells by the React key Toddle gives
  each one (an assignment's id, a tool's column id). When a key is not in
  that format, the extension now also looks in the cell's props for a value
  that is exactly an assignment id from Toddle's own list, or a tool column
  id in the grid's own format; never a guess from position or text. When
  neither gives the ids, the gradebook pauses and the compatibility report
  says what the keys look like now.
- **Toddle's live styling is optional.** The extension's own design tokens
  (the values sampled from Toddle, so nothing looks different) are now the
  source of truth. Toddle's own CSS variables are adopted one by one, only
  when each is there and parses as a colour, a size in a sane range, a
  weight or a shadow (`src/tokens/live.ts`); one that does not keeps ours,
  silently, and the compatibility card says so.
- **The student sidebar draws its own icons.** It no longer reads Toddle's
  icon module (borrowing Toddle's webpack loader): its buttons use Mzizi's
  icon set (Lucide's shapes) at Toddle's stroke and sizes (28×28 buttons,
  16 and 20px glyphs), so a change to Toddle's icons can no longer leave a
  button blank.
- **RELEASING.md: the back-merge after each release, and where releases
  stand.** It explains why a pull request straight from `staging` into
  `main` conflicts now: `main` has the squashed 0.9.0, 0.10.0 and 0.11.0
  releases, and `staging` has none of them. The back-merge now restores
  `package.json` and `package-lock.json` as well as `manifest.json`. It
  says to check that `main` holds nothing `staging` lacks before
  `git merge -s ours`, and how a hotfix to `main` is numbered (the next
  minor, as 0.11.0 was). It also records that `staging` ships as 0.11.x
  patches while the owner decides when 0.12.0 goes to `main`, and its
  examples now use the current versions.

- **The student sidebar is a little wider.** It opens at 440px instead
  of 400px, so a student's day, class and room fit with less wrapping. It
  still never grows past the window.

- **The student sidebar's timetable is the student's whole day, by
  decision.** A teacher sees every class the student has today, not only
  their own, so the sidebar gives a true picture of what the student is
  doing. This was always how it worked; docs/security-review.md (item 12)
  and docs/data-schema.md now record it as the extension's decision.
- **Organisation keys are accepted only from the school's Chrome policy.**
  Typed or pasted into the licence box, an organisation key is refused
  ("This is a school licence. Your school's IT admin sets it up in Google
  Admin, so it can't be entered here.") and not stored; one stored by an
  earlier version is removed, from this browser and from the Chrome
  account's synced copy. **A school whose teachers pasted the key before
  needs IT to set the policy, or the licensed features stop on this
  update.** Individual keys work as before. The revocation result now names
  the key it is about (`sha`), so a result about one key is never applied to
  another.
- **CI is locked down further** (#72). Every job asks for its own
  permissions and nothing more (`contents: write` only where a tag or
  release is made); checkouts keep no credential in `.git/config`, and the
  release's tag push gets its token on that step alone; third-party actions
  are pinned to full commit SHAs with the version beside them; Dependabot
  (`.github/dependabot.yml`) proposes action and npm updates weekly.
- **`npm test` syntax-checks `src/page-world/flags-page.js`** (#73), as it
  does every other page-world script.
- **RELEASING.md says what the workflows do** (#73). Patches are tagged on
  every merge into `staging`, not by hand; the docs, the changelog's
  introduction and the version guard's messages now say so. RELEASING.md
  adds the step after each release: merge `main` back into `staging`.
- **The end-to-end suite is one file per feature** (#74). `e2e/run.mjs`
  was 7,200 lines; it is now the runner, and the checks are in
  `e2e/pages.mjs`, `licences.mjs`, `flags.mjs`, `home.mjs`, `sidebar.mjs`,
  `attendance.mjs`, `gradebook.mjs` and `network.mjs`, with what they
  share (the clock, `check()`, the test build, the browser and its
  network record) in `e2e/harness.mjs`. The same 351 checks, with the same
  names, run in the same order; `npm run e2e` is still the one command.
- **RELEASING.md says how a release is actually made** (#73). The release
  pull request comes from a release branch, not from `staging`; CI's
  audit, dependency review and both version checks are listed; a patch
  built on the placeholder licence key is a pre-release; a major can be
  released from either workflow. The back-merge of `main` into `staging`
  now has its commands, keeps `staging`'s version, uses `-s ours` the first
  time, and says what blocks it today: `staging` requires a linear history
  and the repository allows no merge commits, which an owner has to
  change. docs/ no longer name the promo tiles as `.png` (they are `.jpg`).

### Removed

- **Reading Toddle's icon module.** The page half's icon code
  (`iconShape`, `findIconExports`, the `icons?` message) and
  `src/toddle/shape.ts` are gone with it.
- **Code nothing used** (#73): Mzizi's component harness
  (`src/lib/harness`), the unused Tooltip primitive, the announcement
  scripts, an unused Chrome Web Store environment helper, and the Shopify
  product images, their renderer and the Shopify policy copy (the shop is
  superseded by Buy Me a Coffee). Nothing that ships changes.

### Security

- **CodeQL findings fixed.** The gradebook's fallback that turns rich text
  into plain text strips nested tags until none are left, then decodes
  entities once. Every `message` listener checks the sender's origin in a
  form the scanner recognises (the page world keeps its tamper-proof check
  as well). The build tooling moves to vite-plus 1.4.0 and jsdom 30.1.3
  (undici 8.12.3), so `npm audit` is clean.

## 0.11.0

A security fix: a licence key that was revoked or refunded can no longer be
made to work again by editing it. Nothing else changes for teachers, and
every key that works today keeps working.

This release carries only that fix, on top of 0.10.0. It is numbered 0.11.0
because the org's versioning policy allows only the next minor version into
`main`. 0.10.1 is a staging patch, released on GitHub only and never sent to
the Chrome Web Store, and its other changes are not in this release; they
arrive in 0.12.0.

### Fixed

- **Security: a revoked licence key could be made to work again.** The
  extension decided whether a key was revoked by hashing the key exactly as
  typed, but it also accepted other spellings of the same key: `==` added
  to the end, the unused bits of the signature's last character changed,
  or whitespace inside it. Each still passed the signature check yet had a
  different hash, so it was missing from the revocation list. A key must
  now be in exactly the form the licence server issues (`TEE1.`, a
  base64url body, a 64-byte signature in 86 characters, no padding, no
  stray bits, no whitespace inside; only leading and trailing whitespace
  is ignored), and any other spelling is refused, never rewritten. The
  revocation check hashes that form, which is the same hash as before for
  every key the server has issued, so the server's list needs no change. A
  key already stored in a tampered spelling stops working on the next
  load.
- **Security: only a licence is accepted as a licence.** The same key
  signs licence keys and the revocation list, and key checking did not
  look at what had been signed. A key is now refused unless its payload
  has `v: 1` and a whole-second expiry, and carries no `typ` other than a
  licence's, so the revocation list (`typ: "tee-revocations"`) can never
  pass as a key. Keys issued so far have no `typ` and keep working.

## 0.10.0

What teachers notice: student flags in the sidebar read properly, with
headings, lists, quotes and tables formatted as they were written, and a
licence for a school whose web address uses letters outside English (such
as `schüle.de`) is recognised. A flag with one very long heading line can
no longer freeze the Toddle tab. The rest makes the extension safer to
build: dependency checks and code scanning on every change.

### Added

- **Dependency checks in CI.** Every build runs `npm audit` on the
  packages that ship (`--omit=dev`) and fails on a known high or critical
  vulnerability; every pull request also runs the organisation's dependency
  review, which fails on a new or changed dependency, runtime or
  development, with one.
- **A pre-commit hook.** `npm ci` turns on `.githooks/` in the clone
  (`core.hooksPath`). Before each commit it runs the lint, as CI does, and
  the static security tests (`security`, `closed-loop` and `bundle`),
  in a few seconds; with Semgrep installed it scans the staged files too.
  See docs/development.md.
- **Editor recommendations.** `.vscode/extensions.json` recommends the
  linters the repository uses (Oxc for Vite+'s lint and format,
  EditorConfig, markdownlint), Semgrep and SonarQube for IDE. Nothing in
  `.vscode/` is packaged.

### Changed

- **A flag's text is drawn by Mzizi's `markdown-renderer`.** The sidebar's
  own Markdown reader (`flagTextBlocks`, `FlagText`'s `List` and `Inlines`)
  is replaced by the Mzizi component, installed from
  `api.mzizi.dev/v1/ui/markdown-renderer` (registry v4.8.0, contract
  `ui/markdown-renderer` 1.1.0) into `src/components/ui/` and `src/lib/`.
  It reads the text into a typed tree and draws elements, so nothing in a
  flag is ever HTML on Toddle's page. Rich text an editor stored as HTML is
  read without a DOM. Links stay https-only, with a host and no
  credentials; any other link keeps its words. The behaviours the sidebar
  had (nested lists, numbered lists keeping their numbers, `<ol start>`,
  links with a space refused) went into Mzizi first
  (mzizi-dev/mzizi-registry#465, #468). Headings are now real headings
  (h4 to h6, under the sidebar's own), and quotes, code blocks, tables and
  rules are drawn too.

### Fixed

- **The sidebar's tests read the day at noon.** Two of them (Today's
  teachers, and a teacher's blocks today) used a timetable running to
  23:59 and failed when run in the last minute of the day, as on the
  release pull request. They now fix the clock (Date only) for every test
  in `Sidebar.test.tsx`.
- **The end-to-end check after another student opens waits for their
  panel.** It read the page's flag markers and the panel's concealed list
  once, as soon as the name changed, and on a slow runner failed with every
  flag already concealed. It now waits up to 4 seconds for both.
- **A flag's text can no longer freeze the Toddle tab.** A line starting
  `#` (a heading) followed by a long run of spaces took the sidebar's
  Markdown reader time that grew with the square of the line's length:
  about 40 seconds for 160,000 characters, with the tab unresponsive. The
  heading is now read in one pass, with the same result for every line
  (checked against the old reading on two million generated lines). The
  fix is made in this copy of Mzizi's `markdown-parse` and is to be made in
  the registry too.
- **Code scanning's findings in the build scripts and tests.** CodeQL now
  scans the extension's code (it scanned only the workflows). What it
  found was in the tooling, none of it in what ships: the release-notes
  and version scripts escape every special character of a version before
  matching it, not only dots; the manifest check accepts Toddle's hosts
  only as hosts (not `toddleapp.com` anywhere in a pattern); and the
  tests' address allow-lists end Toddle's host where a host ends, so
  `toddleapp.com.example.org` is no longer counted as Toddle's.
- **A licence matches a Toddle account on an internationalised domain.**
  Keys for school domains like `schüle.de` are bound to their punycode form
  (`xn--schle-mva.de`), as DNS spells them; the licence server issues them
  that way once nyuchi/nyuchi-licence-server#27 is live. The extension
  compares the signed-in address in the same form, converted the way the
  server converts it, so `lehrer@schüle.de` matches a key bound to
  `lehrer@xn--schle-mva.de`. Addresses with a non-ASCII part before the `@`
  still match nothing, as before. Full-width and other look-alike letters
  (`ｋate@…`, `a@ｓchool.org`) are now refused, as the server refuses them,
  instead of being folded into the address they imitate
  ([nyuchi/data-infra#85](https://github.com/nyuchi/data-infra/issues/85)).

- **Release notes link to the Chrome Web Store listing.** The release
  workflow read the store's extension ID only from secrets, where it isn't
  kept, so the 0.9.0 notes had no store link. It now reads the repository
  variable, as the store step does.

## 0.9.0

Bugs found on live Toddle, fixes for schools the extension had only been used
in one of, and the switches to turn any of it off. Everything since 0.8.2, in
one release.

### Changed

- **The licence revocation list comes from `licenses.nyuchi.com`.** The
  licence server moved to its new address, so the daily check for revoked
  keys asks `https://licenses.nyuchi.com/v1/revocations`. The old address,
  `licences.nyuchi.dev`, still answers for versions already installed;
  networks that filter outbound traffic should allow both until every device
  is updated.
- **Every merge into staging releases its own patch.** The Staging release
  workflow used to be run by hand after each merge; it now runs on every push
  to staging, and can still be run by hand.
- **The toolbar menu has room to breathe, and the welcome and licence pages
  use the window.** The menu was a fixed 340px with tight rows; it is 400px
  wide now, on Mzizi's spacing, with more space round each switch and group,
  and past Chrome's 600px it scrolls inside itself with its footer kept in
  view. The welcome and licence pages sat in one narrow column; they now use
  Mzizi's wide container, with the welcome page's switches in two columns and
  the licence page's key beside what is free, one column on a narrow window.
- **The extension's own pages wear the Nyuchi brand.** The menu, the welcome
  page and the licence page are on Mzizi's tokens with the Nyuchi overlay
  (Nyuchi gold for actions and switches that are on), light or dark with the
  system. What the extension draws inside Toddle keeps Toddle's look.

- **Release notes are on Nyuchi's site.** The version in the toolbar menu
  opens that version's notes at
  learning.nyuchi.com/toddle-enhancement-extension/releases, not GitHub; the
  source and its test builds stay private.
- **The extension is proprietary.** It was under the MIT licence, which let
  anyone copy and reuse its code. From this version it is all rights
  reserved: it may be installed and used under Nyuchi's terms, and read to
  check what it does, but not copied, changed or reused elsewhere without
  Nyuchi's written permission.
- **Student flags are shown, or concealed, and nothing in between.** The
  flags switch is now **"Show student flags"**, on unless you switch it
  off. On, Toddle's flags and its student popover are exactly as Toddle
  shows them: the extension does nothing to them. Off, for when your
  screen is shown to a class, every flag across Toddle is concealed: a
  faint grey smudge, with no colour, and no title, icon or count anyone can
  read from across the room. Blurred flags still showed their colour;
  concealed ones do not. Nothing on the page brings a flag back any more:
  not resting your pointer on it, not clicking it, and there is no eye in
  Toddle's popover. The one way to see them is **Show flags** in the
  student sidebar: it shows that student's flags in the sidebar, in their
  Toddle popover, beside their photo in a list and in their gradebook row,
  and no one else's, until you close the sidebar, open another student, or
  switch flags on and off again. It is never saved. A flag the extension
  cannot tell for certain is theirs stays concealed. If you had flags hidden or
  blurred, they are concealed after this update, so nothing shows on a
  shared screen that you had covered; and if you are updating from 0.8.2,
  where flags were hidden by default, and never touched the switch, they are
  concealed too. A new install starts with flags shown. While a page loads,
  flags stay concealed until the extension has read your choice, so a flag
  never flashes up. Concealed flags can't be reached with the keyboard
  either. The extension never shows a flag
  Toddle would not show you: the sidebar asks Toddle with your own sign-in.
- **My classes switches on and off at once.** Unticking it used to leave the
  old list on screen with no sign anything was happening, sometimes for
  seconds, while the whole course list was asked of Toddle again. The list
  Toddle sent moments ago is now used again, so the change shows at once,
  and when Toddle does have to be asked, a "Loading all courses…" (or
  "Loading your classes…") tag says so by the heading until the list comes.
- **The data schema is `docs/data-schema.md`** (it was
  `docs/toddle-data-fields.md`): every piece of Toddle data the extension
  reads, keeps and sends.
- **Toddle's own student flags are back, and the sidebar no longer breaks
  without a timetable.** The extension stopped hiding Toddle's flag icons
  and the flags in Toddle's student popover, where their links and
  documents are. In the sidebar, flags are their own part, with "Open in
  Toddle" to bring up Toddle's popover. Today's timetable is its own part
  too: it shows loading bars, today's periods, "No classes today", or
  "Couldn't load timetable" with a Retry button, and the sidebar's buttons,
  details and contacts never wait on it or go missing with it. The student's email now
  sits under their name: click it to copy, or the envelope to write. In
  School setup (Toddle's admin portal) the sidebar steps aside for now, so
  a click on a student does what Toddle does; it comes back when you move
  to a class, without a reload.
- **The toolbar menu is rebuilt, and looks like Toddle.** Same switches,
  licence, version link, Help and feedback form, now built from Mzizi's
  components on Toddle's own colours: Toddle's teal switches, its type
  colours and its focus ring, in light and dark. It is the first part of
  the rebuild to ship ([rebuild plan](docs/rebuild-plan.md)). It fits
  Chrome's menu without scrolling, licensed or not. Two descriptions are
  shorter so it does.
- **The licence and welcome pages are rebuilt the same way**, in Toddle's
  look, light and dark, with the same licence form on both.
- **The sidebar's icons are Toddle's own.** Teachers looked for the icons they
  know from Toddle and could not find ours. The sidebar now draws Toddle's
  own icons (close, profile, message, email, copy, a class's teachers, show
  and hide flags), live from Toddle's icon module on the page: the
  extension ships none of Toddle's artwork, and only the icons' SVG shapes
  are used, nothing else from the page. Where the module cannot be found,
  the sidebar keeps its own icons.
- **The flags switch in Toddle's top bar is rebuilt**, the first part of the
  rebuild that runs inside Toddle's own page: React in a closed shadow root
  that no script on Toddle's page can reach, in Toddle's look, with
  Toddle's focus ring. It had no end-to-end checks before; it has six now.
- **The student sidebar and a class's teacher group are rebuilt**, the
  largest part of the extension and the next step of the rebuild. They look
  and work as before, but no longer run in Toddle's own page: the panel is
  React, in a closed shadow root that no script on Toddle's page can read
  or click into, and whether it runs is decided in the extension, not in
  the page. What only Toddle's page holds (who was clicked, Toddle's chat
  and icons, the academic year) is read by a small part with no UI, which
  talks to the sidebar on a private channel set up before any of Toddle's
  scripts run. Same data, same queries to Toddle, nothing new sent anywhere.
- **The gradebook tools are rebuilt the same way.** The toolbar, the table
  view, the expand toggles in Toddle's header and the tooltip are React on
  Mzizi's components in Toddle's look, each in a closed shadow root that no
  script on Toddle's page can read or click. Same columns, filters, badges
  and CSV. The licence page now opens from a gradebook control only on a
  person's own click, and the CSV's download link never touches Toddle's
  page. Five more end-to-end checks: the table view, the tooltip, the CSV,
  and the CSV without a licence.
- **My classes and the teacher names on the home page are rebuilt** the same
  way. The My classes option in Toddle's course filter, the tag by "Courses
  and classes", and each class's primary teacher (on the home page and a
  student's profile) are drawn in closed shadow roots that no script on
  Toddle's page can reach into, on Toddle's colours. Whether they show is
  decided from the extension's own switches and licence, never from
  Toddle's page: nothing shows until the switches have been read, and
  teacher names stay off until the licence says yes. My classes answers a
  person's clicks only. What still has to run in Toddle's page (reading its
  course list as it loads) tells the extension on a private channel, handed
  over before Toddle's own scripts run, so no script that comes later can
  overhear it or answer in its place. A script that was in the page before
  them (a same-origin opener can be) could still make a name wrong, never
  more: what comes from the page is checked, and shown as text. Same
  behaviour as before, with new end-to-end checks.
- **The Attendance dashboard's details are rebuilt the same way.** The year
  group and "Now: class · teacher" under each name, and the border round the
  current block, look and behave as before, and the Now line still opens
  the sidebar on that class (now from the keyboard too). Each line is drawn
  in its own closed shadow root, in Toddle's text colours; the border is
  Toddle's own teal. What still runs in Toddle's page only reads it, and
  draws nothing: no script on the page can read the lines. Six new
  end-to-end checks.
- **The Attendance dashboard's Excusals tab says how long each student is
  out.** On every list (New, Upcoming & Ongoing with both its tables,
  Marked, Rejected): under each name, the student's year group ("Grade 11 ·
  Class of 2028") instead of the list of courses, which stays on hover;
  under the date, the excusal's type ("Whole day", "Multi-day", or
  "Periods · P1, P2, Adv" in timetable order); and a new Time out column
  after Duration: "1 day", the number of school days ("2 days" from a
  Friday to a Monday), or the real times from the day's timetable, with
  back-to-back periods joined and the total ("8:00 – 10:50 am (2h 50m)").
  Where the timetable does not have a period, the excusal's own time is
  shown with a "~". It follows the lists as Toddle switches, searches,
  sorts and pages them, including the long Marked list. The extension only
  reads what Toddle already loads for the tab; it adds nothing to Toddle's
  requests. The grade shows best after the Students tab has been opened.
  Clicking the name still opens the student sidebar, and a student's flags
  there open Toddle's own popover again.
- **The line under a name on the Students tab never just disappears.**
  Outside a class it now says where the student's day is, in a quieter
  grey: "Next: Biology 2 at 11:30 am", "Before school · first class
  8:00 am", "No more classes today · school day ends 3:00 pm", "After
  school · school day ended 3:00 pm", or "No school today" on a weekend or
  a day that is not a school day. It moves on minute by minute, like the
  Now line; for another date on the dashboard there is still no such line.
- **The dashboard's details are harder to tamper with.** A security review
  of the rebuilt details found that another script on Toddle's page could
  listen in on, or answer, the extension's questions about the dashboard's
  rows, and could ask it about any student. Those questions now go on a
  private channel set up before Toddle's own scripts run, and nothing on
  the page can ask about a student any more. Three smaller fixes go with
  it; the details are in the security review.
- **The sidebar's unclear buttons now say what they do.** Beside Contacts,
  the family's message button reads "Message the family": it opens the
  student's family channel, which a bare icon did not say. A block not yet
  marked shows the words "Not marked" beside Toddle's empty circle, which
  alone meant nothing to most teachers. The top bar names what the panel
  shows ("Student details", "Class", "Teacher") instead of an empty strip.
- **The sidebar's icon buttons look like Toddle's student popover.** Each is
  now the box Toddle draws around its popover's profile button: 28px square,
  a thin 1px border, 4px corners, a 16px icon, and on hover a slightly darker
  surface and border. The profile button uses the same icon as Toddle's
  popover, and keyboard focus shows Toddle's own focus ring.

- **Student flags are shown by default.** Until now the extension hid them the
  moment it was installed. A teacher who has not yet been told the switch
  exists does not read missing information as protection — they read it as the
  extension having broken Toddle, which costs more trust than the default
  bought. Concealing them is now the deliberate act, and the welcome page explains the
  switch. A teacher who had already chosen to hide them keeps that choice.
- **A person's message button sits on their name line** rather than floating
  in the middle of their name, title and email.
- **Concealed flags on the gradebook's grid: nothing a web page can
  undo.** The small part of the extension that keeps flag icons off
  Toddle's gradebook grid now only does that, and takes its instructions
  on a private line from the rest of the extension, not on the page where
  any script can listen. No other script on Toddle's page can show your
  concealed flags there, or see whose flags the sidebar is showing. Flags
  still start concealed while a page loads, until the extension has read
  your choice. (Rebuild step 8.)
- **Behind the scenes: the background worker is rebuilt.** The small part
  of the extension that opens the welcome and licence pages and checks,
  once a day, whether a licence key has been cancelled is now written in
  the same checked TypeScript as the rest. It does exactly what it did,
  and still sends nothing about you, your school or Toddle.
- **The student sidebar's part inside Toddle's page does less.** It only
  reads what Toddle's page holds; deciding where the sidebar runs, what
  the school's settings mean and which of Toddle's icons to use now
  happens in the extension's own, protected part. Nothing changes in what
  you see.

- **Behind the scenes: the licence check and the switches are one module
  each, everywhere.** The toolbar menu, the licence and welcome pages and
  Toddle's pages now run the very same code for your licence and your
  switches, set up before Toddle's own page starts. Nothing you see
  changes. (The rebuild's trim of `src/`.)

- **Behind the scenes: the gradebook's grid patch is its own file.** The
  part of the extension that holds your Toddle sign-in now does only that:
  it runs the extension's read-only questions and refuses anything that
  would change Toddle. Drawing the extra columns into the gradebook is a
  separate part, and deciding what to draw happens away from Toddle's page.
  Nothing you see changes.
- **Behind the scenes: the home page's course list is read by the
  extension, not in Toddle's page.** My classes and the primary teacher
  names work as before. The part of the extension that runs inside
  Toddle's own page now only passes Toddle's course list along; reading
  it, narrowing it to your classes and remembering the first page all
  happen in the extension's own, separate part of the browser. If that
  part is ever slow to answer, Toddle shows its own list as it would
  without the extension. (The rebuild's trim of `src/`.)
- **Behind the scenes: the Attendance dashboard's details are worked out
  in the extension.** The small part that has to run inside Toddle's page
  on the dashboard now only copies what Toddle loaded and hands it over
  privately; which class a student is in now, their day and the Excusals
  tab's times are all worked out in the extension's own world. Nothing
  you see changes. (The rebuild's trim of `src/`.)

- **Behind the scenes: a test of the sidebar's page half waits for its
  messages** instead of a fixed few milliseconds, so a slow test machine
  no longer fails it.

- **The gradebook's student names open the sidebar privately.** A click on
  a student in the gradebook still opens the sidebar for them, but no
  other script on Toddle's page can now open the sidebar by pretending to
  be that click.

- **Behind the scenes: nothing of the extension's switches lives on
  Toddle's page any more.** The part that used to keep a copy of your
  switches in Toddle's page is gone; each part is told what it needs
  privately. The old copy is cleared from Toddle's site storage. The one
  page-side job left there is reading which Toddle account is signed in,
  for your licence.

- **Behind the scenes: the rebuild is in one place.** The rebuilt
  extension moved from `app/` into `src/`, beside the small page-world
  scripts, which now sit apart in `src/page-world/`. The extension's own
  pages are built into `build/src/pages/`. Nothing you see changes.

### Added

- **A way to buy, and to upgrade.** The welcome page and the licence page show
  both plans: Individual, US$5 a year, for one teacher's email; Organisation,
  US$149.99 a year, for the school's email domain. Each has its own checkout,
  and the key arrives by email. An individual licence holder sees the upgrade
  to their school instead, with the code that takes US$7 off the organisation
  licence. The school's key then replaces theirs on every computer. With an
  organisation licence there is nothing to buy. The toolbar menu's "See plans"
  and "Upgrade" open the licence page.
- **Click a teacher's name to see who they are.** Anywhere in the student
  sidebar (a class's teachers, the Now card, today's classes, the homeroom
  advisor, the primary teacher in All), a staff member's name now opens
  their own page in the sidebar: their photo where Toddle has one, their
  title and role, their email (click to copy, or the envelope to write) and
  a button to message them in Toddle. Opened from a student, it also shows
  what they teach that student: the classes (with Primary marked), each of
  which opens, and today's lessons together. Back takes you back the way
  you came, one step at a time.
- **More about a class.** A class now says its course every time, and its
  subjects and grades where Toddle gives them.
- **Email the primary teachers of all of a student's classes at once.** At
  the top of the Today and All tabs, "Primary teachers of today's classes"
  and "Primary teachers of all classes" open a list of those teachers, each
  once with the classes they teach, all ticked: Email writes to everyone
  ticked, Copy emails copies their addresses.
- **A switch for every feature, grouped by where it works.** The toolbar
  menu now has a switch for the gradebook tools (columns, table view and
  CSV), which until now only the master switch could turn off, and one for
  the Attendance dashboard's details, which until now went with the
  teacher-names switch. The switches are grouped by where they work on
  Toddle (across Toddle, home page, gradebook, Attendance dashboard), and a
  "Licence" badge marks the ones a licence unlocks. A teacher who had
  switched teacher names off keeps the dashboard details off too. The
  welcome page offers the same switches.
- **Every patch is an official GitHub release, and only GitHub.** After a
  pull request merges into `staging`, a patch (0.8.4, 0.8.5, …) is tagged by
  hand, built with its version, given notes from this changelog, and
  released on GitHub with its zip ready to load unpacked: an official
  release, not a pre-release, and the latest. Patches no longer go to the
  Chrome Web Store, whose review is too slow for their pace; the store gets
  the minor released from `main`. The six-hourly store check and the
  "Publish staged release" workflow are gone. Pull requests into `staging`
  add their notes under Unreleased instead of bumping the version; CI holds
  them to it.
- **What's new, from the menu.** The version in the toolbar menu opens that
  version's release notes on GitHub, which come from this changelog. CI fails
  a pull request without a changelog note.
- **An on/off switch for the whole extension**, in the toolbar menu. Off means
  off: no columns, no CSV export, no sidebar, no teacher names, no My classes,
  no flag hiding, and no button of ours in Toddle's header. A switch labelled
  "off" that still rewrote the page would be one nobody could trust.
- **An on/off switch for the My classes filter**, beside the flags switch.
- **A class's teachers, beside every class.** In the student sidebar's class
  list (both the Today and All tabs), an icon opens that class's teachers in
  place, each with a checkbox and all ticked to begin with. **Email** writes
  one email to everyone ticked, and **Copy emails** puts their addresses on
  the clipboard. It is email only: Toddle's chat opens one person at a time,
  and there is no group in it to open.
- **Grade scale colours in the gradebook.** In an expanded rubric or grade
  column, a level whose grade scale has a colour set in Toddle now sits in a
  badge of that colour. The cell around it keeps the submission status
  colour, as everywhere in Toddle's gradebook, so the two never share one
  signal. The colour is the school's, read from Toddle with the level; the
  extension defines none. Where a level has no colour, or Toddle does not
  return one, the cell shows the level as before.
- **The rebuild has begun** ([plan](docs/rebuild-plan.md)), with its
  foundation in `app/`: TypeScript, React and Tailwind on Vite+; Toddle's
  design tokens under Mzizi's names; Mzizi's components, harness and error
  boundary; a local-only log for "Copy diagnostics" that never keeps
  student data; one feature registry that decides whether each feature runs;
  and a closed shadow-root mount per feature. Mzizi's Button gains Toddle
  sizes (36px, 32px, and a 28px icon button, with Toddle's corners) for controls inside
  Toddle pages. Nothing of it ships yet: the extension is unchanged.
- **Technical docs** in `docs/`: [architecture](docs/architecture.md), and
  [every piece of Toddle data the extension reads](docs/data-schema.md),
  for schools and for Toddle, and the [rebuild plan](docs/rebuild-plan.md):
  Toddle's tokens, Mzizi's architecture and components, one patch at a time.
  Brought up to date with the code for review: an [index](docs/README.md);
  a [development guide](docs/development.md) (build, tests, CI, loading
  unpacked, adding a feature and its switch); the architecture's component
  map, security model, permissions and settings; the rebuild's status and
  next steps; and the release flow through `staging` in
  [RELEASING.md](RELEASING.md).
- **Tooltips on every icon in the sidebar.** They used to rely on the
  browser's own, which appear only after a second's hover, unstyled, and
  never on keyboard focus — three unlabelled glyphs at the top of the panel.
  Now they appear quickly on hover and at once on keyboard focus, in Toddle's
  style.

### Fixed

- **Text and icons the right size again, in every view.** Toddle sets its
  page's root font size to 10px, and the extension's sizes were in rem, which
  follows the page root even inside the extension's own shadow roots. So on
  Toddle everything the extension drew came out at 62.5% of its size: 7.5px
  text and 10px icons. The sizes are now in pixels and match Toddle's own
  text.
- **The Excusals tab's "Time out" column has its header over it.** Toddle's
  header cells centre their text unless an inner box lays it out. The header
  is now built the way Toddle builds Duration's, so it lines up with its
  values.
- **A flag's text is drawn from its Markdown.** It was drawn as one string,
  so everything a teacher typed on separate lines ran together as one long
  paragraph. It now keeps paragraphs, line breaks, headings, lists, bold,
  italic, code and links (https only). It is drawn as elements, never as
  HTML on Toddle's page. Text that comes as rich text is read as Markdown
  first.
- **A licence follows the Chrome account and survives updates.** The key
  was kept on the device only, so a licence entered on one computer did not
  reach another signed in to the same Chrome account. It is now also kept in
  Chrome's synced storage. The newest key wins on every device, and removing
  the licence on one device removes it on all of them. Keys entered before
  this change are copied up the first time the extension runs. Who the key
  is for, and the revocation check, stay per device. Each release now also
  has a `-unpacked.zip`, carrying the store's public key, so an unpacked copy
  shares the store's extension ID, and with it the synced licence. Loading
  it the first time replaces an older unpacked copy's ID, so a licence
  entered there is entered once more.
- **The flags switch in Toddle's top bar matches Toddle's own icons.** It
  was a fixed 28px with a 20px icon, smaller than Toddle's header buttons
  and hard to see, and easy to miss with a click. It now measures Toddle's
  own help button on the page and takes its size, its icon size and the
  colour its icon is drawn in, and sits above its neighbours so a click
  always reaches it.
- **Patch releases come with their zip.** Releases on this repository are
  immutable once published, and patches were published first and had their
  zip attached after, which GitHub refused: v0.8.3 and v0.8.4 have no zip
  and stayed marked beta. Each patch is now published once, with its zip,
  notes and title in it.
- **"My classes" stays on at schools with long course lists.** Toddle sends
  the home page's courses in pages of 20. A first page without one of the
  teacher's classes switched the filter off and removed its option, though
  their class was further down. Now only a whole read of the unfiltered list,
  with none of theirs in it, does.
- **A double period gets two teacher groups of its own.** The same class twice
  on one day shared one group: the same element id twice, and ticking a
  teacher off in one changed the other unseen. Each Today slot now has its
  own.
- **Picking one assessment in the gradebook toolbar needs a licence, like
  the columns toggle beside it.** Unlicensed, it opens the licence page and
  asks Toddle for nothing. Before, it loaded that assessment's columns.
- **Licensed features stay locked if the licence code fails to load.** The
  gradebook used to unlock instead; it now matches the rest of the
  extension. Free features keep working.
- **Security review of 6 October** ([security-review.md](docs/security-review.md#review-of-6-october-2026-084-the-rebuilds-first-steps)):
  the rebuilt flags code no longer sends its per-load secret on request; the
  release job's signing key no longer reaches third-party build code; an
  element on Toddle's page can no longer stop the rebuilt features from
  starting; the bundles that ship are now checked as they ship. What the
  page world can and cannot promise is now written down plainly.
- **The gradebook's security review** ([security-review.md](docs/security-review.md#step-5-the-gradebook-6-october-2026)):
  the gradebook now talks to the part of the extension in Toddle's page on a
  private line of its own, so no other script on the page can listen in,
  show you figures of its own in the columns or the CSV, or add columns to
  your gradebook. The way the extension asks Toddle for data can no longer
  be changed by another script on the page. If your licence lapses, or you
  sign in to Toddle with an account it does not cover, columns it opened
  now close. A CSV cell that starts with a space before `=` (or with a
  full-width `＝`) can no longer run as a formula in a spreadsheet.
- **Zero lint and type warnings, and a warning now fails the build.** Among
  the 380 cleared: unhandled promises (a licence check that fails for any
  reason other than the key now says so instead of "checking" for ever)
  and dead code.
- **The welcome page no longer says flags are hidden by default.** Flags
  have been shown by default since this release; the welcome page now says
  so, and that switching them off hides them across Toddle.
- **Help in the menu opens the help centre.** It opened the product page on
  learning.nyuchi.com; it now opens [How to use the Toddle Enhancement
  Extension](https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension)
  in Nyuchi's help centre.
- **A notice no longer covers the panel.** "No email app opened" floated over
  the bottom of the sidebar, hiding the teacher group's status. It now
  appears where you clicked: in the group's own status line, or just under
  the email address.

- **Email links that did nothing.** A `mailto:` link opens whatever the
  computer has set up for email. Where nothing is (a Chromebook, or Gmail in a
  tab that was never made Chrome's email handler) Chrome does nothing at all,
  and the link looked broken. Every email link in the sidebar now watches for
  an email app or a compose tab to open; if none does within a moment, the
  addresses are copied and the panel says so: "No email app opened, so the
  address is copied. Paste into a new email."

- **The master switch reaches the gradebook.** Found in review: with
  "Extension on" off, the gradebook toolbar, columns and CSV still ran, and
  Toddle's home page and attendance requests were still extended. Off now
  removes everything of ours from the gradebook, and Toddle's own requests go
  out exactly as Toddle made them while the features that use them are off.
- **My classes stays filtered past the first page.** A later page of the home
  page's classes, or a search, with none of your classes came back whole and
  turned the option off. Once a school is known to have one of your classes,
  every page is filtered. The option is also hidden while its switch, or the
  extension, is off.
- **My classes no longer empties the home page.** The choice is remembered per
  browser, not per school, so switching to a school where you are on no class
  left the filter applied, matching nothing, and the page blank. The filter now
  narrows a list and never empties one, and — as Toddle does with its own "My
  courses" — the option only appears where you are assigned to a class.
- **The student profile is reachable again outside `/platform/<n>`.** In the
  admin portal the sidebar took over a click on a student's name and then
  offered no way onward: it builds the "Open full profile" address from the
  page's own path, which only works under `/platform/<n>`, so the button was
  never rendered and the teacher was left clicking a name that did nothing. The
  sidebar now falls back to the address the click already carried (a path on
  Toddle, never an absolute one), and refuses to take over a click it cannot
  serve. This is what made the extension look broken at a school whose
  timetable it could not read: one unavailable data source was taking out an
  unrelated way of getting around.

- **One Primary teacher per class, or none.** The sidebar's class view marked
  every teacher Primary when Toddle linked more than one of them to the class
  (ELA, with two teachers, showed the pill on both). Now at most one teacher
  is marked. It is the class's primary teacher when Toddle names exactly one,
  or else the timetabled teacher for the block when that is exactly one of
  them. Otherwise nobody is marked. Everyone is still listed, once each. The
  class list's line in the student view names the same teacher, or no one.
- **Long emails no longer break mid-word.** In the sidebar (homeroom advisor,
  teachers, contacts), an email or phone number stays on one line. When it
  is too long, it ends in an ellipsis and the whole address is in its
  tooltip. `amara.duarte@school.example` no longer breaks as
  "…school.exam / ple". The 120px label column is unchanged.
- **The licence copy says what happens.** The licence key card, on the
  licence page and the welcome page, said "nothing is sent anywhere". Since
  0.8.2 a daily signed check for cancelled keys has run, so it now says: "It
  is checked on this machine. The key itself never leaves it." The welcome
  page's "closed loop" note, the enterprise deployment guide and the store
  listing now mention that check too, and that it carries no key and no data.

## 0.8.2

Found while taking the store screenshots on live Toddle.

### Added

- **The student sidebar from anywhere on Toddle.** Any student avatar
  (Toddle's "Show profile details for…"), any link to a student's profile,
  the gradebook's student column and the avatars in the class portfolio's student list open the sidebar for that student. A
  plain click opens it; a Cmd, Ctrl, Shift or middle click keeps Toddle's own
  behaviour (the profile, a new tab); a row's checkboxes, attendance codes,
  buttons and menus are never intercepted.
- **One sidebar everywhere.** The docked Toddle popover is gone: on every
  page (dashboard, class attendance, class settings, gradebook, homeroom,
  portfolio) a click opens the extension's own panel at once, with no
  "Loading…" wait. Toddle's popover never appears while the sidebar is on;
  its hover and click never reach Toddle's trigger. Who the student is comes
  from React's props on the avatar. Nothing of the popover is lost: the
  student's and the family channel's message buttons, the profile link and
  the flags (behind the eye) are all in the panel.
- **The panel in Toddle's design.** Toddle's own design tokens (its CSS
  variables, each with a fallback in one place): its type scale (16/14/12),
  colours, spacing scale (4–24px), 32px icon buttons with one 20px glyph,
  outline buttons, tabs with a 4px underline, tags and cards. A 48px top
  bar (Back on the left in the class view; profile, message and × on the
  right); the 64px photo beside the name, grade and today's code, centred;
  a full-width Now card; sections 24px below a divider, 16px under each
  heading, rows 12px apart; label and value rows in a 120px label column
  that never wraps; people rows with their message button centred on them;
  class rows with the code at the right and the current one highlighted
  across the panel. 400px wide (never under 360px); a long name ends in an
  ellipsis, the full name on hover.
- **The student sidebar on the Attendance dashboard, on every tab.** Toddle
  shows no student popover there (admins use it to chase absences), so the
  sidebar did nothing: clicking an avatar opened nothing, and on the Students
  tab the name went to the full profile. Now a student's avatar (and, on the
  Students tab, their name) opens the extension's own sidebar, docked right,
  with the same content everywhere: the name, the year group's
  grade, "Open full profile", then photo, email, student ID, enrolment,
  contacts and classes. Esc, × or the same student closes it; another
  student switches it; focus moves into it and back. It shows no flags (it
  asks Toddle for none). The same panel stands in on any page where a click
  brings no popover. Who the student is comes from React's props on the
  avatar; nothing new is asked of Toddle beyond the roster query already
  used. With the sidebar off, Toddle behaves as it always has.
- **The class view.** A class in the sidebar, the "Now:" line on the
  dashboard, or a teacher on the dashboard's Periods tab opens it: the class,
  its block and time ("Now", "Next" or "Today" by the clock, for a class on
  today's timetable), the room (from the student's timetable) and the parent
  course when it has another name, and every teacher on the class once, the
  primary teacher first and marked Primary, each with their display title,
  email and message button. Back (or Esc) returns to the student. The roster's class
  query now also reads staff emails; still read-only and allowlisted, pinned
  word for word in the closed-loop tests. Students' emails are not part of
  it.
- **The student's day: where they are now, and today's classes.** Beside
  the student's photo, a "Now" card, always there: during a block, its
  attendance code drawn exactly as Toddle draws it (a circle in the code's
  attendance category's colour, as Toddle colours it, the code in white, its name on hover) or "Not marked yet", and where that is (block and times, class, room, the teacher
  timetabled for it); before or between blocks, what is next and today's
  codes so far; after the last, "School day over" with today's codes
  counted (a chip per code and its count: attendance is by code, not
  category); "No classes today"; or "Timetable not available". The day's own
  (homeroom) attendance code sits in the header. The sidebar's Classes
  become two tabs: **Today** (first: the class now on top, then what is to
  come, then what is over, muted; each with block, times, room, teacher and
  its period's attendance code at the right; "No classes today" when there
  are none) and **All** (every class with its primary teacher). Arrow keys, Home and End move between
  the tabs; the choice is kept while the page is open. Any class opens the
  class view. All of it comes from one new allowlisted, read-only query per
  student, `teeStudentDay`: that student's marks and timetable slots for
  today, as Toddle's own profile Timetable tab asks for them, in the
  academic year Toddle is showing (learnt from Toddle's own requests; not
  known yet, nothing rather than a guess). Schools on Toddle's newer
  timetable (its `Toddle2.0Timetable` setting, read from Toddle's own
  cache) get `teeStudentDayV3` instead. Both texts and their variables (one
  day, numeric ids, Toddle's own flags) are pinned in the closed-loop tests.
- **More about the student, each thing once.** One photo, larger, in the
  header (initials when there is none), with the year group's grade and the
  student's age ("Grade 11 · Age 16 · Class of 2028"; the date of birth
  itself is never shown); nothing appears twice. The homeroom advisor, with email and message button
  (`teeStudentHomeroom`, its own small query: it needs the academic year).
  The school's Student Group and Room number from the profile's additional
  fields, found by their labels in the school's settings (Toddle's own
  cache); the other additional fields, which may hold phone numbers or ids,
  are never shown. Contacts now come from the profile's contact
  information: name, relationship, phones (tap to call) and email; a family
  account no contact stands for is listed under Family accounts. The roster
  query reads these fields too (pinned in the closed-loop tests).
- **Student flags in the extension's own panel, only when asked for.** A
  Flags section with the same eye button as Toddle's popover; flags are
  fetched (`teeStudentAlerts`, read-only, allowlisted) only when someone
  shows them, or when flags are shown everywhere, and are forgotten when the
  sidebar closes.
- **Staff Display Titles.** Under every teacher's name in the sidebar (the
  Now card, Today, the class view, the homeroom advisor): their Display
  Title (displayRole; the generic designation, such as "Teacher", only when
  there is none); on the dashboard's "Now:"
  line, on hover.
- **Message buttons, opening Toddle's own chat:** for each teacher, for the
  student (in the extension's own panel; Toddle's popover has its own), for
  the student's family channel, and for each family member. They do exactly
  what Toddle's popover's message menu does (two actions on Toddle's own
  store, only on a click), so Toddle's chat applies the school's messaging
  rules. Where Toddle's messaging is not found, a teacher's, student's or
  family member's button falls back to email.
- **The dashboard's Students tab, at a glance.** With primary teacher names
  on, the list of classes under each student's name becomes their year group
  ("Grade 12 · Class of 2027") and, when the dashboard shows today, the class
  they are in right now with its primary teacher ("Now: Chemistry 1 · Ian
  Page"). Toddle's own line is kept, on hover. The block happening now gets a
  2px teal outline round its column (not a fill, so the attendance colours
  read as before), header to last row, moving on by itself every minute. It
  reads the tab's own request (`getStudentTabsAllAttendanceDetails`), asking
  in it for two names Toddle leaves out (the grade's name, a period's label)
  and taking them out of the answer again; block times are read from the
  column headers.

### Licences

- **A licence is for a person or a school.** New keys say who they are for:
  an individual key, the buyer's email; an organisation key, the school's
  email domains. The extension checks this against the account signed in to
  Toddle (read from Toddle's own page; no new request). For another account,
  the licensed features stay off and the licence page and menu say so
  ("This licence is for a…@school.org; you're signed in to Toddle as another
  account."). Until Toddle has been opened, a licence counts as valid but not
  yet confirmed. Keys issued before keep working until they expire.
- **Revoked keys stop working.** Once a day, only while a key is stored, the
  extension fetches Nyuchi's signed list of revoked keys
  (`https://licences.nyuchi.dev/v1/revocations`, a plain GET carrying
  nothing: no key, no email, no cookies). A key on the list stops working and
  the licence page says so, with a way to contact support. If the list cannot
  be fetched, the last result stands. Only the result is stored (`{revoked, iat, checkedAt}`), never the list. This is the extension's second
  outside connection, beside the feedback form.

### Security

From the adversarial review of 1 October 2026 ([docs/security-review.md](docs/security-review.md);
policy in [SECURITY.md](SECURITY.md)). Every finding is fixed, each with a
regression test in `test/security.test.mjs`.

- **Rich text from Toddle could run as code in the gradebook** (0.6.0 to
  0.8.1). It is now read as text in an inert document; no file writes markup
  it did not write itself.
- **A CSV export could carry a spreadsheet formula** (0.6.0 to 0.8.1). A cell
  that would start one is now made plain text.
- **Toddle's sign-in is sent only to Toddle's API,** checked on the exact
  address string immediately before every request.
- **The list of allowed queries can no longer be widened** by a page
  replacing JavaScript's built-in functions.
- **Email links cannot add hidden recipients;** addresses are checked
  strictly and encoded.
- **Query answers travel on a private channel,** so no other script in the
  page can read them or answer in their place; the roster's cache is no
  longer writable from the page.
- **Licensed features and hidden flags cannot be switched on from the page;**
  only the extension itself can, with a secret shared once per page load.
- **The licence page is no longer reachable from any website** (no framing,
  no probing); it opens from the extension itself. The licence and welcome
  pages refuse to run in a frame, and removing a licence asks first.
- **A look-alike query list defined before the extension's is not trusted,**
  even when its maker also defines the "untrusted" marker itself;
  the gradebook's grid hooks are private; message buttons act on real clicks
  only.

### Fixed

- **My classes sometimes did not change on Apply.** Switching between All
  courses, My courses and My classes now always takes effect on Apply, with
  exactly one option shown chosen and the filter closed, and without
  reloading the page (Toddle's own list is asked for again).
- **A gradebook cell's tooltip followed the pointer below the grid.** Toddle's
  canvas runs on past the last row, and hovering that empty space showed the
  last-hovered column's tooltip. Only a real cell shows one now.
- **Two profile buttons beside some students' names.** Toddle shows its own
  "Open user profile" button for some students; the extension's "Open full
  profile" icon now appears only for students where Toddle shows none.
- **The menu's switches slid into place every time it opened.** They took a
  moment to read your settings and animated on from off. They now appear in
  their saved state at once and animate only when you flip one; the same on
  the welcome page.

## 0.8.1

### Added

- **Send feedback from the toolbar menu.** "Send feedback" now opens a short
  form in the menu itself (topic, message, and an email only if you want a
  reply) instead of a website tab. It goes to the same Formspree form as
  learning.nyuchi.com/feedback, only when you press Send, and carries only
  what you typed plus the extension's version number: nothing from Toddle,
  not the tab you are on, not your licence key. This is the extension's one
  connection outside Toddle; it needs no new permission, and the closed-loop
  tests and the end-to-end run each fail if it sends anything more or goes
  anywhere else.

- **A welcome page, on first install.** Adding the extension to Chrome now
  opens a page that says what it does on Toddle, what is free and what needs a
  licence, and that it is a closed loop. On the same page a teacher can set
  their defaults (show student flags, the student sidebar, primary teacher
  names), saved at once to the same place the toolbar menu saves them, and
  paste a licence key. Activating there unlocks the licensed switches on the
  spot. It opens once, on install: not on updates, not on a reload. The
  licence page stays as it was, in the toolbar menu, for anyone who upgrades
  later; the two pages share one licence form (`src/licence-form.js`).
- **One background script, `src/background.js`,** whose only job is opening
  the welcome page on install. Chrome lets only a background worker see an
  install. It touches three APIs (`runtime.onInstalled`, `runtime.getURL`,
  `tabs.create`), opens only the extension's own page, and does nothing else;
  the closed-loop tests fail if it ever does more. No new permission.

### Changed

- **The toolbar menu wears Nyuchi Learning's brand, and is accessible.** It
  now matches the licence page (Noto Serif headings, Noto Sans text, the
  same colours, light or dark with your system; the tokens live in one
  shared file, `src/brand.css`). It meets WCAG 2.2 AA: every text colour has
  at least 4.5:1 contrast, and each switch's edge at least 3:1 whether it is
  on or off; every control shows a focus ring and is reached by Tab in
  reading order; each switch has its own name and description; switches
  that need a licence say "Locked: needs a licence" rather than just
  looking grey; and motion stops when the system asks for reduced motion.
  Inside Toddle the extension still uses Toddle's own colours.

### Release

- **Publishing to the Chrome Web Store moved to its API v2.** v1.1, which
  the release used, stops working on 15 October 2026. The release now signs
  in as a Google service account through GitHub's own identity token
  (Workload Identity Federation), so no key or refresh token is stored in
  GitHub; a refresh token still works as a fallback. It uploads, waits for
  the store to process the package, then submits it for review, and any
  rejection fails the release with the store's message. Set-up is in
  RELEASING.md; until it is done the release skips the store and says what
  is missing.

### Fixed

- **The gradebook's expand toggles lay over the column labels.** On Toddle's
  real header a tool's cell is only about 16px tall, and the toggle was
  pinned to its corner, so it rode over the cell's border and covered
  "Rubric" or "Learning goals". The toggles are now smaller and sit inside
  their cell, beside the label, as part of the cell's own layout. The
  end-to-end stand-in header now has Toddle's real proportions, and a check
  fails if any toggle leaves its cell or covers its label. A tool's toggle
  sits on the left of its label: Toddle shows its own column menu (⋮) on the
  right of the cell on hover, and covered the toggle there.
- **Expanded columns were empty at schools that show student IDs.** Toddle's
  grid shows either a student's email or their student ID under the name,
  depending on a school setting. The extension matched rows by email only,
  so where IDs are shown every expanded cell came up blank. It now matches
  by either.
- **A student without an email was left out** of the expanded columns and
  the CSV altogether. They are now included, keyed by student ID.
- **The student sidebar listed several grades for one student.** It used a
  field that, for a student with no year group set, returns every grade in
  their school division (Grades 9–12 at a high school). It now shows the
  student's own grade from their year group, with the year group itself
  ("Grade 12 · Class of 2027"), and nothing when the school has not set one.
- **"Open full profile" is an icon beside the student's name**, to the left
  of Toddle's messaging button and styled like it, instead of a link in a
  bar above the popover.
- **Student flags could stay on a gradebook that loaded slowly.** Hiding them
  repaints the grid, and a grid that had only just mounted could miss that
  one repaint. It now retries until the grid takes it.

## 0.8.0

The home page's course list, made about your own classes.

### Added

- **My classes.** The filter's Courses section gains a third option beside All
  courses and My courses: only the classes you teach, and only the courses
  that still have one of them. Toddle's "My courses" goes by the courses you
  are mapped to; "My classes" goes by the class's own teachers, so a section
  you teach in someone else's course shows up, and the other sections of your
  course do not. It counts every teacher on the class, not only the primary
  one. The choice is remembered, and a "My classes" tag beside the
  heading says when it is on. It appears wherever Toddle shows the Courses
  section of the filter.
- **The primary teacher beside every class** — on the home page's course list
  and in a student's profile, under Classes. It is the teacher ticked as
  Primary teacher in the class's settings (Staff members), not just the first
  teacher listed; a class with a primary teacher per subject shows each of
  them, and a class with none set shows nothing rather than a guess. On a
  profile it shows for every class the student is in, including ones you
  cannot open yourself.

- **The student sidebar.** Clicking a student's name — anywhere Toddle shows
  its student popover — opens that popover as a sidebar docked to the right,
  and it stays until you close it (×, Esc, or the same name again). Hovering
  no longer pops it up. Below Toddle's own content it adds the student's
  photo, grade, email and student ID; their contacts, with each email a
  clickable mail link; and their classes with each primary teacher. "Open
  full profile" goes to the full profile page.
- **A shared roster** (`src/roster.js`): one place every feature asks for a
  student's classes and each class's primary and other teachers. Cached, so
  asking twice fetches once.

- **A menu on the extension's toolbar icon**: the version, your licence, and
  switches for showing student flags, the student sidebar and primary teacher
  names. A switch takes effect on open Toddle tabs at once.

### Changed

- **Student flags are hidden by default.** A new install, or a teacher who
  never touched the switch, starts with flags hidden; showing them is the
  deliberate choice. Anyone who had chosen to show them keeps that. The switch
  stays in Toddle's top bar and is also in the toolbar menu.
- **What a licence covers:** hiding student flags and My classes are free; the
  gradebook columns, CSV export, student sidebar and primary teacher names
  need a licence.

### Fixed

- **The gradebook expands one assessment tool at a time.** Each expandable
  tool now has its own toggle in its own header cell, and opens only that
  tool; an assignment with two or more tools also has an "all tools" toggle
  in its header. Before, one toggle opened every tool of the assignment.
- **Toggles fired on the wrong assignment** — sometimes nothing happened,
  sometimes several opened at once. The controls were matched to header
  cells by counting, and Toddle's header has cells that are not
  assignments. They are now matched by the id Toddle itself gives each
  header cell, and every click reads its target from the button at the
  moment it is clicked.
- **The type filter has two levels, as Toddle does.** First the task type —
  Assessment, Learning experience, Quick task, Worksheet — then, for
  assessments only, Summative and Formative. Each task is labelled as Toddle
  labels it (Summative assessment, Formative assessment, Learning
  experience, Quick task, Worksheet) in the assessment list and the CSV.
- **Student flags showed in the student popover** even with flags hidden. They
  are hidden there too now, with an eye button in that section to show one
  student's flags there only, while they stay hidden everywhere else.
- **The student sidebar closed when the pointer left it.** It now stays open
  until you close it.

### Security

- **A closed loop, enforced by tests.** The query channel in the page now
  runs only the extension's own three queries, word for word and with
  variables of the expected shape (`src/queries.js`), and only to Toddle's
  own API host; anything else, from any script, is refused. The roster no
  longer answers messages. `test/closed-loop.test.mjs` fails on any new
  permission, network call, outside URL, open message listener or widened
  query.
- **End-to-end tests in CI.** The built extension is loaded into Chromium and
  driven on stand-in Toddle pages with made-up students (`npm run e2e`): the
  gradebook toggles and filter, My classes, teacher names, the sidebar, flags,
  the toolbar menu, licensed and unlicensed. Every request the browser makes
  is recorded, and the run fails if any goes anywhere but Toddle. CI runs it on
  every PR, and the release runs it before publishing.

### How it works

Everything comes from the teachers Toddle already holds for each class. On the
home page the extension adds them to the course list request Toddle makes
anyway, takes what it needs, and hands Toddle back exactly the shape it asked
for. On a student profile it asks Toddle, once per page, for the teachers of
the classes listed, through the same read-only channel the gradebook columns
use. Nothing is stored and nothing goes anywhere but Toddle.

## 0.7.1

The first version on the Chrome Web Store.

### Changed

- **The licence public key is the production key.** 0.7.0 shipped with a
  placeholder, so no licence could be verified by it. Nothing else changes: a
  copy of 0.7.0 keeps working exactly as before, and paid features unlock on
  0.7.1 as soon as a licence is entered.

## 0.7.0

Licences. Hiding student flags stays free; the expanded gradebook columns and
the CSV export are what a licence buys.

### Added

- **Individual and organisation licences** — US$5 a year for one teacher,
  US$49.99 a year for a whole school.
- **Keys are checked on your own machine.** A licence key is a signed statement
  the extension verifies locally. There is no licence server, so activating a
  key contacts nothing and works on a poor connection, and the extension still
  sends nothing anywhere.
- **It fails open.** If the licence code cannot load at all, every feature
  unlocks — a teacher losing something they paid for is the worse failure.
  Collapsing a column always works, licensed or not.

## 0.6.0

Replaces the standards-only expander with the full build from the extension
work, and drops the Present mode that shipped in 0.5.0.

### Added

- **Every assessment tool expands**, not just standards-based rubrics:
  criterion rubrics, score-based rubrics, single-point rubrics, checklists,
  scores, comments, grade scales and learning goals. Each becomes one column
  per standard, criterion or item, and the per-assessment chevron expands all
  of an assessment's tools at once.
- **The flag switch.** One switch in the Toddle header hides student flags
  across Toddle — the gradebook canvas, the Standards and Learning goals tabs,
  Attendance and its dashboard, the class portfolio, All submissions, the
  grading view, global search and the student profile header. It persists
  across navigation and browser sessions.
- The GraphQL proxy blocks write operations outright, so the extension cannot
  change a gradebook even by accident.

### Removed

- **Present mode.** It pseudonymised students, which was the wrong answer: a
  gradebook of anonymous rows is no use to a teacher. What teachers actually
  need hidden is the _flag_, and the flag switch does that while leaving names
  alone.

### Changed

- Nothing about a particular school is baked in. Rubric levels, descriptors,
  standards and their codes are read from Toddle per assessment; no scale or
  abbreviation is defined in this extension. The comments that used one
  school's scheme as their example have been rewritten.

## 0.5.0

Renamed from **Toddle Gradebook — Standards Expander** to **Toddle Enhancement
Extension**. The standards view was only ever the first thing it did.

### Added

- **Present mode.** One toggle (or `Alt+P`) hides every student identity so a
  gradebook can go on a projector. The student column is replaced before
  glide-data-grid paints it, so no name, email or photo reaches the canvas; the
  extension's own table, tooltips and CSV export switch to the same pseudonyms.
  In Present mode the roster is ordered by a hash of the email rather than by
  surname, so the row order does not hand the room an alphabetical key.
- Present mode persists across navigation, and is re-asserted when Toddle
  remounts the grid on a route change.
- The toolbar states plainly when Present mode could **not** redact Toddle's own
  grid, rather than implying a privacy guarantee it did not deliver.
- Release automation: merging to `main` builds, tags, and publishes a GitHub
  release, and — when configured — pushes to the Chrome Web Store and to a
  self-hosted update host for managed installs.
- `npm run validate` checks the manifest against the rules that make Chrome
  reject an upload, and CI fails a pull request that changes packaged files
  without bumping the version.

### Changed

- Extension name, description and icons are now the Nyuchi product identity.

## 0.4.3

Last release under the old name. Standards view (in-grid and table), per-
assessment expansion, focus and type filters, submission-status colouring, and
CSV export.
