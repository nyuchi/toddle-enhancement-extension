# One extension core, one adapter per LMS

Status: **Designed**, with step 1 **Building** (the first pull request).
Owner decisions are quoted as given on 11 December 2026.

## Why

The extension's value (gradebook columns and export, the student sidebar,
class lists, teacher names) is not Toddle's alone. The owner's plan: reuse
the extension's structure for other LMSs with the same UI, starting with
**Google Classroom**, for adoption in Africa. Nyuchi Lingo builds these
features in natively, so the extension is for building "where others are
lacking": on other LMSs.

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
src/lms/adapter.ts   the interface every LMS implements
src/lms/toddle.ts    Toddle's
src/lms/active.ts    the one this build runs (one adapter per build)
src/features/        declare kinds of page and kinds of data, never an LMS
```

A feature says it runs on "the gradebook", not on `/gradebook/`. The
adapter says where that page is on its LMS, or that it has none, in which
case the feature never runs there.

The interface grows in steps:

1. **Pages and hosts** (this pull request): `hosts` (the manifest's match
   patterns), `pages` (`any`, `teaching`, `gradebook`, `attendance`) and
   `pagePath`.
2. **Entry points**: the adapter names its content scripts and page-world
   halves; the manifest is generated from the adapter, so a Classroom
   build never asks for Toddle's host and the reverse.
3. **Data**: one small interface per kind of data, each returning the
   shapes the features already use: classes (with teachers), a class
   roster, a student, an assessment's columns. Toddle answers them from
   its GraphQL queries as today.
4. **Words and look**: "Toddle" in the UI comes from `LMS.name`; the
   adapter brings its own design tokens mapped onto Mzizi's names (as
   `src/tokens/toddle.css` does today).

## Google Classroom, the next adapter

### Which features carry over

| Feature                                | On Classroom                                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Class lists, My classes, teacher names | **Yes.** Courses, their teachers and their students are in the Classroom API                                                                                                                         |
| Student sidebar                        | **Partly.** Roster and contact: yes. Guardians: only where the school's admin has turned on guardian access. Timetable and "Now": Classroom has no timetable                                         |
| Gradebook export (Excel, CSV)          | **Yes.** Coursework, submissions and grades are readable through the API                                                                                                                             |
| Gradebook columns per criterion        | **Likely.** Rubric grades on a submission are readable but read-only in the API. Drawing columns inside Classroom's own grades page needs a spike: its markup is Google's and changes without notice |
| Flag visibility                        | **No.** Classroom has no student flags                                                                                                                                                               |
| Attendance dashboard details           | **No.** Classroom has no attendance                                                                                                                                                                  |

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
  `https://classroom.googleapis.com/*`. Chrome shows these as a new
  permission warning, which is one more reason for a separate build.
- **Firefox**: `chrome.identity.getAuthToken` is Chrome's; a Firefox build
  needs `launchWebAuthFlow`.

### Phones

Chrome on Android runs no extensions. This repository already builds for
**Firefox for Android (142 and newer)** (`docs/firefox.md`), so the Toddle
build can reach Android teachers there today; a Classroom build would need
the `launchWebAuthFlow` sign-in for the same. Most Classroom schools run
Chromebooks, which run Chrome extensions. Phone reach at scale is Nyuchi
Lingo's job, not the extension's.

## The steps, as pull requests

Each is small, keeps Toddle unchanged for teachers, and passes the full
test suite and the end-to-end run.

1. **Pages and hosts behind the adapter** (this pull request). No
   behaviour change.
2. **Entry points**: move `src/toddle/` and `src/page-world/` under the
   Toddle adapter; generate the manifest's content scripts and hosts from
   the adapter.
3. **Data interfaces**: classes, roster, student, assessment; Toddle
   implements them; features read through them.
4. **Words and tokens from the adapter.**
5. **Classroom spike** (a development build, not published): sign-in,
   class list and roster in the sidebar on classroom.google.com.
6. **Classroom adapter, first release**: class lists, sidebar roster,
   gradebook export.

## Release

The split ships as **1.0.0**. A major is released by hand: the owner runs
**Release** on `main` with `bump: major` ([RELEASING.md](../RELEASING.md));
agents never set a major. Everything else ships on 0.x first. Open before
1.0.0, as of 11 December 2026: the Toddle compatibility report
([#189](https://github.com/nyuchi/toddle-enhancement-extension/issues/189)),
not yet confirmed as still valid. After 1.0.0: the calendar feed
([#170](https://github.com/nyuchi/toddle-enhancement-extension/issues/170)).

## Decisions for the owner

- **Store item for Classroom.** A separate Chrome Web Store item per LMS
  (its own name, listing, permissions and reviews) is recommended over one
  item that asks for every LMS's hosts. Its name is the owner's call. The
  Toddle item keeps its name and listing.
- **Google Cloud project and OAuth verification**, under Nyuchi.
- **Firefox for Android** as a supported target for Classroom.
