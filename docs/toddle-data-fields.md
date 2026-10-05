# What the extension reads from Toddle

Every piece of Toddle data the Toddle Enhancement Extension uses: what it is,
which feature needs it, and how it is read. Written for schools reviewing the
extension, and for Toddle.

This document is checked against the code, on every change
([`test/data-fields.test.mjs`](../test/data-fields.test.mjs)): every query the
code allows has its section here, and this describes none it does not. The
authoritative list of
requests is [`src/queries.js`](../src/queries.js): the extension cannot send a
query that is not written there word for word (see
[How reading is constrained](#how-reading-is-constrained)). If this document
and that file ever disagree, the file is right and this document is a bug.

Last checked against 0.8.4.

## In short

- **Read only.** The extension never writes to Toddle. Its own request
  channel refuses any write operation outright, so it cannot change Toddle
  even by mistake. Toddle's own requests, including its writes, are never
  blocked: Toddle works as it always does.
- **As the teacher, nothing more.** Every read uses the signed-in teacher's
  own Toddle session in their own browser, so it sees exactly what that
  teacher can already see in Toddle, and nothing else.
- **Nothing leaves the browser.** What is read is used on the page and held
  in memory for minutes at most. No student, teacher or school data is stored
  by the extension or sent to Nyuchi or anyone else. The only two outside
  requests the extension makes carry no Toddle data (see
  [Outside the browser](#outside-the-browser)).
- **Only when needed.** Each query runs when a teacher opens the feature that
  needs it: expanding a gradebook column, opening a student's sidebar.
  Student flags are read only when someone asks to see them.

## By feature

| Feature                                          | Licence | Toddle data it reads                                                                                                                                                                                                                             | How                                                                                          |
| ------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Hide student flags                               | Free    | None of its own. It hides the flags Toddle has already put on the page.                                                                                                                                                                          | The page Toddle drew                                                                         |
| My classes (home page filter)                    | Free    | The class list Toddle's home page already loads, with each class's staff added to it, and the signed-in teacher's id.                                                                                                                            | Toddle's own home page request, [with fields added](#toddles-own-requests-with-fields-added) |
| Gradebook: per-criterion columns, CSV export     | Paid    | One assessment's tools (rubric criteria, descriptors and their grade scale levels and colours, checklist items, score maximums, standards, learning goals) and each assigned student's name, email, student ID, submission status and responses. | [`gbxAssessment`](#gbxassessment-the-gradebook)                                              |
| Teacher names on the home page                   | Paid    | Each listed class's teachers: name, email, role.                                                                                                                                                                                                 | [`teeClassTeachers`](#teeclassteachers-a-classs-teachers)                                    |
| Student sidebar                                  | Paid    | The student's profile, classes and their teachers, today's timetable and attendance marks, homeroom advisor; flags only when asked.                                                                                                              | [`teeStudentRoster`](#teestudentroster-a-students-profile-and-classes) and the below         |
| Student sidebar: today and now                   | Paid    | The student's timetable slots and attendance marks for one day.                                                                                                                                                                                  | [`teeStudentDay`](#teestudentday-and-teestudentdayv3-one-students-day)                       |
| Student sidebar: homeroom advisor                | Paid    | The student's homeroom staff for the academic year.                                                                                                                                                                                              | [`teeStudentHomeroom`](#teestudenthomeroom-the-homeroom-advisor)                             |
| Student sidebar: flags (eye button)              | Paid    | The student's active flags: title, description, type, date.                                                                                                                                                                                      | [`teeStudentAlerts`](#teestudentalerts-flags-only-when-asked)                                |
| Student sidebar: message a teacher or the family | Paid    | Nothing more. It opens Toddle's own chat with that one person.                                                                                                                                                                                   | Toddle's own chat ([below](#what-the-extension-asks-toddle-to-do))                           |
| Attendance dashboard: year group, class now      | Paid    | What Toddle's Attendance dashboard already loads, with the year group's and period's names added.                                                                                                                                                | Toddle's own dashboard request, [with fields added](#toddles-own-requests-with-fields-added) |

## The queries, field by field

Toddle's web app reads its data through a GraphQL API. The extension sends
seven read-only queries to that API, each listed below with every field it
asks for. Field names are Toddle's.

### `gbxAssessment`: the gradebook

Sent when a teacher expands an assessment's column in the gradebook. One
request per assessment, for the whole class.

| Part                     | Fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Used for                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| The assessment           | `id`, `contentType`, `title`, `assessmentType`, `isLearningGoalsEvaluationEnabled`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Labels; summative/formative filter                                                                                                          |
| Learning goals           | `fields(uids)`: the planner elements, benchmarks, ATLs and learner profile attributes attached to the assessment (`id`, `label`, `code`, `displaySequence`, `type`)                                                                                                                                                                                                                                                                                                                                                                                                               | One column per learning goal                                                                                                                |
| Assessment tools         | Per tool: `assessmentToolType` and the tool's own definition. Standards-based and score-based rubrics: criteria (`label`, `displaySequence`, linked `standard` or `benchmark` with `code`), descriptors (`label`, `description`, `score`) and each descriptor's grade scale level (`label`, `abbreviation`, `color`). Rubrics, checklists and single-point rubrics: their rows and columns' labels. Score tools: `maxScore`. Grade scale tools: the scale's levels (`label`, `abbreviation`, `displaySequence`, `color`). Standard and learning goal tools: the linked standards. | One column per criterion; the level shown in each cell; the badge colour of a level is the colour set on the school's grade scale in Toddle |
| Each assigned student    | `firstName`, `lastName`, `email`, `sourceId` (the school's student ID); `status`, `isSubmitted`, `isEvaluated`                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Matching rows to students; the cell colour is the submission status, as in Toddle                                                           |
| Each student's responses | `toolResponsesV2`: which row and column of each tool was chosen, and any written response; `ibPYPElementRatings`; `elementRemarks` (comments)                                                                                                                                                                                                                                                                                                                                                                                                                                     | The value in each cell, and the CSV                                                                                                         |

If a school's Toddle ever refuses the grade scale `color` field, the
extension asks once more without it and shows plain levels, as before 0.8.4.

### `teeStudentRoster`: a student's profile and classes

Sent when a teacher opens a student's sidebar.

| Part                | Fields                                                                                                                                                                                                                                 | Used for                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| The student         | `firstName`, `lastName`, `preferredName`, `email`, `sourceId`, `profileImage`, `enrollmentDate`, `yearGroup` (name and grade)                                                                                                          | The sidebar's header and "About"                   |
| Family              | `familyMembers`: `firstName`, `lastName`, `preferredName`, `email`, `phoneNumber`                                                                                                                                                      | Family contacts                                    |
| Contact information | `personalContacts`: `firstName`, `middleName`, `lastName`, `email`, `phoneNumber`, `secondPhoneNumber`, `thirdPhoneNumber`, `relationship`                                                                                             | Emergency and other contacts                       |
| Additional fields   | `otherDetails`: the school's additional profile fields and `dob`. Only the fields the school labels Student group and Room number are shown. The date of birth is used only to show the student's age; the date itself is never shown. | Student group, room number, age                    |
| Classes             | Each active class: `title`, its course (`learningCourse`), and its staff (see [class fields](#class-fields))                                                                                                                           | The student's class list and each class's teachers |

### `teeClassTeachers`: a class's teachers

Sent for the classes on the home page (teacher names) and for a student's
classes (sidebar), up to 40 classes per request.

#### Class fields

Used by `teeClassTeachers` and `teeStudentRoster`. **Staff emails only:
students' emails are never asked for here.**

| Fields                                                                                                                             | Used for                            |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `id`, `title`, `learningCourse` (`id`, `title`)                                                                                    | The class's name and course         |
| `collaborator`: each staff member's `firstName`, `lastName`, `email`, `designation` (title), `displayRole`                         | The class's teachers                |
| `userMap` (staff only): `isRemovedFromClass`, and which staff are linked as the class's primary teacher (`entities`, `entityType`) | Marking at most one teacher Primary |

### `teeStudentDay` and `teeStudentDayV3`: one student's day

Sent when a student's sidebar opens and the school's timetable can be read.
Toddle has two timetable models; the school's own Toddle setting decides
which of the two queries is sent. Always one day, the current one.

| Part             | Fields                                                                                                                                                                                                     | Used for                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Attendance marks | `attendanceV2` for the day: the mark's `label`, `abbreviation`, `color`, category; the period (`label`, times); the class; whether it is homeroom attendance                                               | The day's marks         |
| Timetable slots  | `enrolledPeriodsV2` or `enrolledPeriodsV3`: `date`, `day`, `startTime`, `endTime`, `location`, `locationV2`, the period, the class, and the timetabled teachers (name, email, `profileImage`, title, role) | "Now" and the Today tab |

### `teeStudentHomeroom`: the homeroom advisor

Sent when a student's sidebar opens. `staffRelation` for the academic year,
relation `HOMEROOM`: each advisor's `firstName`, `lastName`, `email`,
`profileImage`, `designation`, `displayRole`. Its own request, so a failure
here does not cost the rest of the sidebar.

### `teeStudentAlerts`: flags, only when asked

Sent only when someone asks to see a student's flags: the sidebar's eye
button, or flags switched to shown everywhere. The student's active
`alerts` (at most 50): `title`, `description`, `createdAt`, and the alert
type's `name` and `icon`.

## What the extension reads without asking

Besides its own queries, the extension reads what Toddle has already loaded
into the page.

### Toddle's own requests, read as they pass

- **`getGradebookAssignments`** (the gradebook): each assessment's `id`,
  `contentType`, `title`, `assessmentType`, `isLearningGoalsEvaluationEnabled`
  and its tools (`id`, `assessmentToolType`). Read only, not changed. The
  list of assessments and tools the columns are built from.
- **Any Toddle request's academic year** (`academicYearIds`), noted so the
  sidebar's day query asks for the right year.

### Toddle's own requests, with fields added

Two of Toddle's own requests are extended before they are sent, so the
extension does not need a second request for the same page. The added
fields are removed from the answer before Toddle's app sees it, so Toddle's
page receives exactly what it asked for. Only while a feature that uses them is switched on:
with those switched off, or the whole extension off, Toddle's requests go
out exactly as Toddle made them.

- **`getCoursesFeed`** (the home page's classes): adds each class's staff
  (`collaborator` ids, and `userMap`: staff `id`, `firstName`, `lastName`,
  `entityType`, `isRemovedFromClass`). Reads the signed-in teacher's id from
  the request (`classesFilters.userId`). For teacher names beside each class
  and for My classes. With My classes on, the extension asks for up to 50
  courses and leaves out the classes the teacher is not on; it never empties
  the list.
- **`getStudentTabsAllAttendanceDetails`** (the Attendance dashboard): adds
  the year group's `name` and the period's `label`. Reads, per student: `id`,
  year group and grade, the day's attendance marks (period, class, mark,
  category colour, homeroom or not) and timetable slots (period, class,
  selected or not). For the "Grade · Year group" and "Now: class" lines and
  the current-block highlight.

### Toddle's page and app state

- **Toddle's icons**: the student sidebar draws Toddle's own icons (close,
  profile, message, email, copy, a class's teachers, show and hide flags) so
  they look the way teachers know them. It reads them from Toddle's icon
  module, already loaded on the page, and keeps only their SVG shapes: no
  Toddle artwork is shipped in the extension, and nothing about a school or
  a person is involved.

- **The signed-in teacher**: `id` and `email`, from Toddle's app state
  (`login.userInfo`) or its cache. The email is matched against a licence,
  in the browser.
- **Whether Toddle's chat is available** on the page (`login`).
- **The school's settings**, from Toddle's cache: which timetable model it
  uses (`Toddle2.0Timetable`), and the labels of its additional profile
  fields (to find Student group and Room number).
- **The programme** in the page address (`/platform/<id>`).
- **Students and classes in the page**, to know who was clicked: the student
  id and name on Toddle's avatars, profile links, gradebook student column,
  attendance dashboard and class portfolio; class ids on the home page and a
  student's class list.
- **Gradebook grid**: its columns, each row's student (email and id, from
  Toddle's student cell) and each tool cell's submission-status colour.
- **Flags**: the flag icons Toddle has put on the page, only to hide them.

No Toddle cookie is read, and no Toddle `localStorage` or `sessionStorage`
key. Toddle's sign-in header is used, in the page only, to send the
extension's own queries to Toddle; it is never stored, never passed to the
extension's other scripts, and never sent anywhere else.

## What the extension asks Toddle to do

One thing, only when a teacher clicks a person's message button in the
sidebar: open Toddle's own chat with that person, through two of Toddle's
own app actions (`SET_MESSAGING_USER_ID`, `SET_GLOBAL_TRAY_RETRACTED_STATE`).
Nothing is sent: the teacher writes and sends the message in Toddle.

## Outside the browser

Two requests leave the browser for somewhere other than Toddle. Neither
carries any Toddle data.

- **Feedback**, only when a person types a message in the toolbar menu and
  presses Send: what they typed, an email if they gave one, and the
  extension's version number. Posted to Nyuchi Learning's feedback form
  (Formspree).
- **Cancelled licence keys**, at most once a day and only while a licence key
  is entered: a plain request for Nyuchi's signed public list of cancelled
  keys. It carries no key, no email, no cookie and no query string. The
  licence itself is checked in the browser.

The end-to-end tests record every request the browser makes while the
extension is used and fail if any goes anywhere else.

## What is stored

In the browser's extension storage, on the teacher's own computer:

- the teacher's switches (extension on or off, each feature on or off, flags
  hidden or shown);
- the licence key, if one is entered, and the result of its last check;
- the signed-in teacher's email, to match against the licence.

In the page's own storage on Toddle's site: the switches' copy, the My
classes choice, flags hidden or shown, and the academic year last seen.

Nothing read from Toddle is stored. It is held in the page's memory while it
is shown, for a few minutes at most, and is gone when the tab closes.

## How reading is constrained

- The extension reads through one channel in the page, which runs a query
  only if it matches one of the queries in `src/queries.js` exactly, with
  variables of the expected shape (ids are digits; a day is one
  `YYYY-MM-DD`), and only to Toddle's own API host. Anything else is
  refused, whoever asks.
- Toddle's sign-in stays in the page: the extension's other scripts never see
  it.
- The extension's code is checked by tests that fail on any new permission,
  any new network destination, any widened query, or any new field on the
  feedback form (`test/closed-loop.test.mjs`).

## For Toddle

The extension depends on Toddle's internal web API and page structure, which
are not published. Everything it relies on is listed here and in the README's
[Known fragility](../README.md#known-fragility). A supported, read-only way to
get the same data, scoped to the signed-in teacher, would let the extension
stop depending on internals. Toddle's public Open API v2
([reference](toddle-api-v2-reference.md)) is server-to-server and
school-administered, which does not fit an extension that runs as the
teacher in their own browser.
