# One extension, one adapter per LMS

Status: **Designed**, with steps 1 and 2 **Building** (pull requests).
Owner decisions are quoted as given on 11 December 2026.

## Why

The extension's value (gradebook columns and export, the student sidebar,
class lists, teacher names) is not Toddle's alone. The owner's plan: reuse
the extension's structure for other LMSs with the same UI, starting with
**Google Classroom**, for adoption in Africa. Nyuchi Lingo builds these
features in natively, so the extension is for building "where others are
lacking": on other LMSs.

One extension, not one per LMS: "What I want is a single extension so
schools using more that one lms don't have to have multiple extensions."
The owner approved the shape on 11 December 2026: one install, the adapter
picked by the address of the LMS the teacher has open, the same core and
UI, and each LMS's access asked for on first use where possible.

Release: "This split gets a v1 major release. So everything else part of
the extension ships before this." The calendar feed comes after 1.0.0 and
is planned on its own.

Growth metric: active teachers and schools, per LMS.

## What is shared today and what is Toddle's

Measured on 0.33.0, source lines without tests:

| Part                                                                                   | Lines   | Whose                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components`, `src/lib`, `src/pages`, `src/runtime`, `src/hooks`, `src/background` | ~8,900  | **Shared.** Mzizi's UI, switches and school policy, storage, the closed shadow-root mount, the Excel and CSV writer, the menu, settings and welcome pages, the worker                  |
| `src/toddle`, `src/page-world`, `src/tokens`, `src/content`                            | ~14,400 | **Toddle's.** GraphQL queries and their allow-list, the page-world halves (fetch hook, canvas grid patch, React props), Toddle's DOM, Toddle's design tokens, the content entry points |
| `src/features`                                                                         | ~13,900 | **Mixed.** Each feature's UI and model are shared in kind, but each reads Toddle directly (its queries, its answers' shapes, its markup)                                               |
| `manifest.json`                                                                        | —       | **Toddle's.** Every content script and the one host permission are `https://web.toddleapp.com/*`                                                                                       |

So about a quarter of the code moves to a new LMS as it is, and most of the
features' UI does too once they read through an adapter instead of Toddle.
What does not move is how data is read: on Toddle the extension borrows the
teacher's own session inside Toddle's page. That way of working is specific
to Toddle and is not the right one for Classroom (below).

## The shape

```
src/lms/adapter.ts             the interface every LMS implements
src/lms/toddle.ts              Toddle's
src/lms/toddle.manifest.json   Toddle's hosts and content scripts
src/lms/adapters.json          every LMS the one extension supports
src/lms/data.ts                what an LMS answers, in the features' shapes
src/lms/active.ts              which LMS a page is, by its address
src/features/                  declare kinds of page and data, never an LMS
```

A feature says it runs on "the gradebook", not on `/gradebook/`. On a page,
the extension finds the adapter whose hosts the page's address matches
(`lmsFor`), and that adapter says where the gradebook is, or that it has
none, in which case the feature never runs there. Off every LMS (the
extension's own pages) no feature runs.

`manifest.json` is the one extension's: its name, version, icons and menu,
with every listed LMS's hosts and content scripts written in by
`scripts/manifest.mjs`. `npm test` fails if they drift. Chrome injects each
LMS's content scripts on that LMS's hosts only, so no LMS's code runs on
another's pages. Settings, General, **Learning platforms** lists each LMS,
where it runs, and whether Chrome lets it run there now (a teacher can
limit an extension's site access in Chrome).

### Shared features and one LMS's own

Owner, 11 December 2026: "Some things will be unique to each lms that the
others can't do."

- **Shared features** live in the core and run on every LMS that has their
  kind of page: the student sidebar, class lists, My classes and teacher
  names.
- **One LMS's own features** say so (`lms` on the feature in
  `src/features/registry.ts`, and on its bucket, module or part in
  `src/lib/modules.ts`), and run on that LMS alone. Toddle's own: student
  flags, the canvas gradebook (columns and export) and the attendance
  dashboard. Classroom's own, when it comes: attendance with its Google
  Sheets export (below).
- **Settings, the toolbar menu and the welcome page** show only what
  exists on an LMS the extension supports (`bucketsFor`), so no teacher is
  offered a switch for a platform the extension does not run on. With
  Toddle alone, every switch shows as before.

The interface grows in steps:

1. **Pages and hosts**: `hosts` (the manifest's match patterns), `pages`
   (`any`, `teaching`, `gradebook`, `attendance`) and `pagePath`.
2. **One manifest, every LMS**: each adapter's hosts and content scripts in
   its own part, written into the one manifest; the page's adapter found
   by its address; the Learning platforms list in Settings.
3. **Data**: one small interface per kind of data, each returning the
   shapes the features already use: classes (with teachers), a class
   roster, a student, an assessment's columns. Toddle answers them from
   its GraphQL queries as today.
4. **Words**: shared text names the LMS from its adapter (`name`). The
   look is Mzizi's on every LMS; an adapter brings no colours.

## Google Classroom, the next adapter

### Which features carry over

| Feature                                | On Classroom                                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Class lists, My classes, teacher names | **Yes.** Courses, their teachers and their students are in the Classroom API                                                                                                                         |
| Student sidebar                        | **Partly.** Roster and contact: yes. Guardians: only where the school's admin has turned on guardian access. Timetable and "Now": Classroom has no timetable                                         |
| Gradebook export (Excel, CSV)          | **Yes.** Coursework, submissions and grades are readable through the API                                                                                                                             |
| Gradebook columns per criterion        | **Likely.** Rubric grades on a submission are readable but read-only in the API. Drawing columns inside Classroom's own grades page needs a spike: its markup is Google's and changes without notice |
| Flag visibility                        | **No.** Classroom has no student flags                                                                                                                                                               |
| Attendance dashboard details           | **No.** Classroom has no attendance; the extension takes it instead (below)                                                                                                                          |

### Class attendance, new on Classroom (Designed)

Owner, 11 December 2026: "For attendance in Google Classroom our extension
takes attendance for the class", and "It exports to Google Sheets".

- A teacher takes attendance for a class from its roster (the Classroom
  API's students), in the extension's own UI on classroom.google.com.
- The record goes to a **Google Sheet in the teacher's own Drive**,
  written through the Google Sheets API with the teacher's sign-in. The
  Classroom API has no attendance of its own, and nothing reaches Nyuchi.
- Ask for the narrowest Google scope that does it (`drive.file`, which
  reaches only the files the extension creates or the teacher opens with
  it), when the teacher first takes attendance, as with the other
  Classroom scopes.
- Settled by the owner, 26 December 2026: one sheet per class, and the
  marks present, absent, late and excused.

### Read through the API, draw on the page

On Toddle, data comes from Toddle's own GraphQL inside its page. On
Classroom the plan is the reverse: read data from the public **Classroom
API** with the teacher's own Google sign-in (`chrome.identity`), and use
Classroom's page only to place the UI. Reasons:

- The API is documented and versioned; Classroom's page internals are not,
  and Google changes them often.
- It needs no page-world code, which is the part of the Toddle build the
  security review reads hardest.
- Data still goes only between the teacher's browser and Google. Nothing
  reaches Nyuchi.

What it costs:

- **A Google Cloud project and OAuth consent screen** owned by Nyuchi.
  Most Classroom scopes are sensitive, so the app goes through Google's
  OAuth verification, which Google says can take several weeks.
- **School admins.** Google Workspace for Education admins control which
  third-party apps their users may use, and unconfigured apps are blocked
  for users designated under 18 by default. Teachers are usually adults,
  but many schools restrict all users. Expect a school's admin to allow the
  app before its teachers can sign in. Ask for scopes only when a feature
  needs them (incremental sign-in), as Google advises.
- **Permissions**: `identity`, an `oauth2` block with the client id and
  scopes, and hosts `https://classroom.google.com/*` and
  `https://classroom.googleapis.com/*`. See the next section on how to
  add them without switching the extension off for Toddle schools.
- **Firefox**: `chrome.identity.getAuthToken` is Chrome's; a Firefox build
  needs `launchWebAuthFlow`.

### Adding an LMS to the one extension

When an update asks for a permission with a new warning, Chrome disables
the extension until the teacher accepts it. Adding Classroom's hosts to
the required `host_permissions` would switch the extension off for every
Toddle teacher who installed it themselves, until they each accept. A
school that force-installs it through the Google Admin console is not
asked.

So a new LMS's hosts go in `optional_host_permissions` (an adapter's part
may set it). Nothing changes for current teachers on the update. In
Settings, **Learning platforms**, a teacher or school turns Classroom on;
Chrome asks once (`chrome.permissions.request`, on that click), and the
extension then registers Classroom's content scripts itself
(`chrome.scripting.registerContentScripts`, which adds the `scripting`
permission). A school can grant it for everyone through policy. To check
before that step ships: whether `scripting` alone adds an install warning,
and how the store review treats it.

Installing the extension still grants every **required** host. Toddle
stays required, as it is today; every LMS added later is optional.

### Phones

Chrome on Android runs no extensions. This repository already builds for
**Firefox for Android (142 and newer)** (`docs/firefox.md`), so the
extension reaches Android teachers on Toddle there today; Classroom would
need the `launchWebAuthFlow` sign-in for the same. Most Classroom schools run
Chromebooks, which run Chrome extensions. Phone reach at scale is Nyuchi
Lingo's job, not the extension's.

## The steps, as pull requests

Each is small, keeps Toddle unchanged for teachers, and passes the full
test suite and the end-to-end run.

1. **Pages and hosts behind the adapter**
   ([#195](https://github.com/nyuchi/toddle-enhancement-extension/pull/195)).
   No behaviour change.
2. **One manifest, every LMS**: each adapter's hosts and content scripts
   written into the one manifest, the page's adapter found by its address,
   and Settings' Learning platforms list. No change for Toddle teachers
   but the new list.
3. **Folders**: move `src/toddle/` and `src/page-world/` under the Toddle
   adapter, last before 1.0.0, so that 0.x work in the meantime does not
   conflict with the move.
4. **Data interfaces**: `src/lms/data.ts` (`LmsData`): students, classes
   and their teachers, class lists, staff, and, where an LMS has them, a
   day's and a week's timetable, homeroom and flags (optional, so an LMS
   without them leaves those parts out). The adapter answers it
   (`data()`); the student sidebar and the home page's class teachers
   read through it. The gradebook stays Toddle's own and reads Toddle
   directly (owner, 11 December 2026).
5. **Words from the adapter, the look from Mzizi**: shared text names the
   page's LMS (`lmsName`), or, on the extension's own pages, every
   supported one (`lmsNames`); the welcome page opens each. The look is
   Mzizi's alone on every LMS (owner, 11 December 2026: "We use Mzizi now
   purely"): Toddle's design tokens are no longer read, and what the
   extension draws inside Toddle's own grid (the gradebook's status and
   header colours, the attendance border, the flags button) is Mzizi's
   too. The extension's name stays as it is.
6. **Classroom, opt-in** (draft PR, 14 December 2026; in the same
   extension, owner: "we building the classroom build inside the same
   extension"): Classroom's site is an optional host, turned on from
   Settings, General, Learning platforms, with `scripting` to register its
   content script and `identity` for the teacher's Google sign-in, neither
   of which warns on install. The worker asks Classroom's read-only API
   (`classroom.courses.readonly`, `classroom.rosters.readonly`) for the
   extension's own Classroom script only, and cuts each answer to ids and
   names. On a class page a Class list button opens the shared sidebar on
   that class's students. It works once the owner adds a Google sign-in
   client (`oauth2` in the manifest; the owner's steps are in
   [google-sign-in.md](google-sign-in.md)); until then it says sign-in isn't set
   up. Not yet: a live test on a Classroom account, the store's privacy
   answers submitted, and an end-to-end run (Chrome's permission prompt
   cannot be answered by the test browser).
7. **Classroom adapter, first release**: class lists, sidebar roster,
   gradebook export. The export shipped in 0.39.4 (a test build): Export
   Excel and CSV on a class page, a class's returned grades by student and
   piece of published coursework, read with one more read-only scope
   (`classroom.coursework.students.readonly`), asked for on the teacher's
   first export only, with its own switch from 0.39.6 (Settings, Google
   Classroom, Grades export; school policy `classroomExport`). My
   classes, the teacher's own class lists in the sidebar from every
   Classroom page, shipped in 0.39.5 with no new scope.
   The end-to-end run covers Classroom on a stand-in (`e2e/classroom.mjs`).
8. **Classroom attendance**: taken in the extension, written to the
   teacher's Google Sheet. Shipped in 0.39.7 (a test build), as the owner
   chose on 26 December 2026: one spreadsheet per class, made in the
   teacher's Drive on the first Save and appended to after (date, time,
   student, mark), marks Present, Absent, Late or Excused, with
   `drive.file` asked for on the first Save only
   (`src/background/attendance.ts`). Its own switch: Settings, Google
   Classroom, Attendance (`classroomAttendance`).

## Release

The split ships as **1.0.0**. A major is released by hand: the owner runs
**Release** on `main` with `bump: major` ([RELEASING.md](../RELEASING.md));
agents never set a major. Everything else ships on 0.x first. Open before
1.0.0, as of 11 December 2026: the Toddle compatibility report
([#189](https://github.com/nyuchi/toddle-enhancement-extension/issues/189)),
not yet confirmed as still valid. After 1.0.0: the calendar feed
([#170](https://github.com/nyuchi/toddle-enhancement-extension/issues/170)).

## Decisions for the owner

- **The name.** One listing serves every LMS (owner, 11 December 2026).
  It keeps its name, "Toddle Enhancement Extension", and listing for now;
  a name that fits more than Toddle is the owner's call, before Classroom
  ships.
- **Google Cloud project and OAuth verification**, under Nyuchi.
- **Firefox for Android** as a supported target for Classroom.
