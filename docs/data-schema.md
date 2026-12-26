# What the extension reads, keeps and sends

The data schema of the Toddle Enhancement Extension. It lists every piece of
data the extension reads from Toddle, everything it stores, and everything
that leaves the teacher's computer. It is written for a school's data
protection officer or IT lead, and for Toddle.

This document is checked against the code on every change
([`test/data-fields.test.mjs`](../test/data-fields.test.mjs)). Every query the
code allows has its section here, and this document describes no query the
code does not allow. The authoritative list of requests is
[`src/page-world/queries.js`](../src/page-world/queries.js). The extension cannot send a query that
is not written there word for word (see
[How reading is constrained](#how-reading-is-constrained)). If this document
and the code ever disagree, the code is right and this document is a bug.

Last checked against the code on 29 October 2026: version 0.8.2 and the changes
listed under Unreleased in the [changelog](../CHANGELOG.md). The licence
was removed on 2 December 2026, for 0.22.0, and this document updated to
match. Anything that
could not be confirmed from the code is listed under
[Open questions](#open-questions), not guessed.

## In plain English

- **It adds tools to Toddle's own pages.** The extension runs only on
  `web.toddleapp.com`, in the teacher's own Chrome browser.
- **It reads. It changes Toddle only when a teacher saves grades.** Its own
  request channel refuses any write, unless the teacher has turned on Edit
  grades (off by default; a school can lock it off) and confirms saving a
  column: then it sends only the grades shown in that confirmation, as
  Toddle's own gradebook sends them (see
  [Grades the teacher saves](#grades-the-teacher-saves)). Toddle's own
  requests, including Toddle's writes, are never blocked.
- **It reads as the teacher.** It uses the teacher's own Toddle sign-in. Toddle
  decides what that teacher may see. The extension cannot see more.
- **Student data stays in the open tab.** Names, results, attendance,
  contacts and flags are read into the Toddle tab, shown, and forgotten when
  the tab is closed. The extension never saves them and never sends them to
  Nyuchi or anyone else.
- **What it saves, on the teacher's computer:** the teacher's switches and
  a record of Toddle compatibility checks. No student data, and no account.
  Up to 0.21 it also kept a licence key and the email of the Toddle account
  in use; the update to 0.22.0 deletes both (see
  [Removed in 0.22.0](#removed-in-0220)).
- **One thing goes to Nyuchi, and it carries no Toddle data:** feedback
  that a person chooses to send. A Toddle compatibility report (what
  changed in the structure of Toddle's page, never student data) goes the
  same way, only when the teacher sends it or has switched on sending it
  automatically (off unless they do; see
  [Toddle compatibility](#toddle-compatibility)).
- **The teacher can take data out themselves:** a gradebook Excel or CSV
  file they choose to download, an email address they copy, or an email they start.
  These are the teacher's own actions, as when saving from Toddle itself.
- **No account, no tracking.** There is no Nyuchi sign-in, no analytics and no
  advertising.
- **Descriptors and rubric levels always come from Toddle.** They are never
  written in the extension's code. The gradebook shows them as the school set
  them up in Toddle.
- **Uninstalling removes what the extension stored.** Four small settings it
  keeps on Toddle's site stay until the browser's data for Toddle's site is
  cleared (see [Retention and deletion](#retention-and-deletion)).

## By feature

Every feature answers to the master switch (`enabled`) first. With it off,
every feature is off, free ones included. Each feature also has its own switch
in the toolbar menu, shown here by its storage key (see
[What is stored](#what-is-stored)). Every feature is free; there is no
licence (from 0.22.0).

| Feature                                                     | Switch                                       | Toddle data it reads                                                                                                                                                                                                                                                                                                                                                                                     | How                                                                                                                                                                   |
| ----------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Show student flags (flag visibility)                        | `gbxHideFlags` (its own: concealed or shown) | None of its own. Shown, it does nothing to Toddle's flags. Concealed, it covers the flags Toddle has already put on the page (no colour, nothing readable), and nothing on the page uncovers them. It never hides them, except in the gradebook grid, which is drawn without flag icons while they are concealed. The sidebar's Show flags uncovers one student's, where the page shows whose a flag is. | [The page Toddle drew](#toddles-page-and-app-state)                                                                                                                   |
| My classes (home page filter)                               | `myClasses`                                  | The class list Toddle's home page already loads, with each class's staff added, and the signed-in teacher's id.                                                                                                                                                                                                                                                                                          | Toddle's own home page request, [with fields added](#toddles-own-requests-with-fields-added)                                                                          |
| Gradebook: per-criterion columns, table view, CSV export    | `gradebook`                                  | One assessment's tools (rubric criteria, descriptors and their grade scale levels and colours, checklist items, score maximums, standards, learning goals) and each assigned student's name, email, student ID, status and responses.                                                                                                                                                                    | [`getAssignmentBasicDetails`](#getassignmentbasicdetails-the-gradebook), and Toddle's own gradebook request [as it passes](#toddles-own-requests-read-as-they-pass)   |
| Primary teacher names: home page                            | `teacherNames`                               | Each listed class's primary teacher, from the home page's own request.                                                                                                                                                                                                                                                                                                                                   | Toddle's own home page request, [with fields added](#toddles-own-requests-with-fields-added)                                                                          |
| Primary teacher names: a student's profile page             | `teacherNames`                               | Each of the student's classes: its teachers' names, emails and roles.                                                                                                                                                                                                                                                                                                                                    | [`getCourseDetailsBatch`](#getcoursedetailsbatch-a-classs-teachers)                                                                                                   |
| Student sidebar                                             | `sidebar`                                    | The student's profile, contacts, classes and their teachers.                                                                                                                                                                                                                                                                                                                                             | [`getStudentDetails`](#getstudentdetails-a-students-profile-and-classes) and [`getCourseDetailsBatch`](#getcoursedetailsbatch-a-classs-teachers)                      |
| Student sidebar: today and now                              | `sidebar`                                    | The student's timetable slots and attendance marks for today.                                                                                                                                                                                                                                                                                                                                            | [`getTimetableWidgetEnrolledPeriods`](#gettimetablewidgetenrolledperiods-and-getstudenttabsattendancedetails-one-students-day)                                        |
| Student sidebar: this week                                  | `sidebar`                                    | The student's timetable slots for this week (no marks): the Timetable tab's week, a class's room and times.                                                                                                                                                                                                                                                                                              | [`getStudentsTimetableSlots`](#getstudentstimetableslots-and-getenrolledperiodsv3-one-students-week)                                                                  |
| Student sidebar: homeroom advisor                           | `sidebar`                                    | The student's homeroom staff for the academic year.                                                                                                                                                                                                                                                                                                                                                      | [`getStudentHomeroomAdvisors`](#getstudenthomeroomadvisors-the-homeroom-advisor)                                                                                      |
| Student sidebar: flags                                      | `sidebar`                                    | The student's active flags that Toddle gives this teacher: title, description, type, date. Concealed in the panel while the teacher conceals flags, until Show flags.                                                                                                                                                                                                                                    | [`getStudentAlerts`](#getstudentalerts-flags-each-time-the-sidebar-opens)                                                                                             |
| Student sidebar: a class's teachers (the class view)        | `sidebar`                                    | Every teacher on the class: name, email, title, role.                                                                                                                                                                                                                                                                                                                                                    | [`getCourseDetailsBatch`](#getcoursedetailsbatch-a-classs-teachers)                                                                                                   |
| Student sidebar: a class's subjects and grades              | `sidebar`                                    | The names of the class's subjects and grades. Field names not confirmed on Toddle: if Toddle refuses them, the rows are not shown and nothing else changes.                                                                                                                                                                                                                                              | [`getCourseDetailsByIds`](#getcoursedetailsbyids-a-classs-subjects-and-grades)                                                                                        |
| Student sidebar: a staff member (the staff view)            | `sidebar`                                    | Nothing more. What the sidebar already read about them (name, email, Display Title, designation, photo where one was given), and the student's classes and today's blocks they teach.                                                                                                                                                                                                                    | The answers above; no request of its own                                                                                                                              |
| Student sidebar: primary teachers of a tab's classes        | `sidebar`                                    | Nothing more. The primary teachers the roster already read for each class (All), or for each class on today's timetable (Today).                                                                                                                                                                                                                                                                         | The answers above; no request of its own                                                                                                                              |
| Student sidebar: message a teacher or the family            | `sidebar`                                    | Nothing more. It opens Toddle's own chat with that one person.                                                                                                                                                                                                                                                                                                                                           | Toddle's own chat ([below](#what-the-extension-asks-toddle-to-do))                                                                                                    |
| Attendance dashboard: year group, class now and its teacher | `attendance`                                 | What Toddle's Attendance dashboard already loads, with the year group's and period's names added; the primary teacher of the class each student is in now.                                                                                                                                                                                                                                               | Toddle's own dashboard request, [with fields added](#toddles-own-requests-with-fields-added), and [`getCourseDetailsBatch`](#getcoursedetailsbatch-a-classs-teachers) |

## The queries, field by field

Toddle's web app reads its data through a GraphQL API. The extension can send
eight read-only queries to that API. Each is listed below with every field it
asks for. Field names are Toddle's. Field paths start from the `node` the
query asks for (an assignment, a student or a class).

These hold for all eight, unless a section says otherwise:

- **Sent to:** Toddle's own API only: the `https://…toddleapp.com/…/graphql`
  address that Toddle's page itself used, with the teacher's own Toddle
  sign-in.
- **Sent only when:** the master switch and the feature's switch are on,
  and a teacher does something that needs it (see each section). See [Open questions](#open-questions) for one exception in the
  gradebook.
- **Variables:** only ids (digits), one day (`YYYY-MM-DD`) and fixed values
  written in the code. Anything else is refused.
- **Kept:** in the Toddle tab's memory only, never in storage. A roster
  answer is reused for up to 5 minutes, a day answer for up to 2 minutes.
  Everything is gone when the tab is closed or reloaded.
- **Leaves the device:** no. The answer comes from Toddle and goes nowhere
  else. The only exception is a gradebook Excel or CSV file that the teacher
  chooses to download.

### `getAssignmentBasicDetails`: the gradebook

**Sent when** a teacher expands an assessment's columns, expands the whole
gradebook, or picks one assessment in the gradebook toolbar's list. One
request per assessment, for the whole class. Variables: the assessment's id
and a fixed list of 14 learning-goal field ids.
**Feature:** Gradebook columns and export (Excel, CSV). **Switch:** `gradebook`
(the module); the export has its own, `gradebookExport`, within it.
**Kept:** in the tab's memory until the tab is closed or
reloaded.

| Part                             | Field path (from `node(type: ASSIGNMENT)`)                                                                                                                                                                                                                                                                                                                                                                   | Used for                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| The assessment                   | `id`, `contentType`, `content.title.value`, `content.assessmentType.value`, `content.isLearningGoalsEvaluationEnabled`                                                                                                                                                                                                                                                                                       | Labels; the summative and formative filter                                            |
| Learning goals                   | `content.fields(uids).resolvedMinimalTree`: planner elements (`id`, `label`, `code`, `displaySequence`, `type`), benchmarks (`id`, `label`, `code`, `type`), ATLs (`id`, `label`), learner profile attributes (`id`, `label`)                                                                                                                                                                                | One column per learning goal                                                          |
| Standards-based rubric           | `content.assessmentTools…StandardRubric`: `label`; its grade scale's `id` (for saving a grade, issue 208); its score tool's `maxScore`; criteria (`label`, `displaySequence`, `standard`: `label`, `code`); descriptors (`label`, `description`, `displaySequence`, `score`) and each descriptor's grade scale level (`gradeScaleValue`: `label`, `abbreviation`, `color`)                                   | One column per criterion; the level shown in each cell; the colour of a level's badge |
| Score-based rubric               | `GenericRubric`: `label`; criteria (`label`, `description`, `displaySequence`, `maxScore`, `standard` or `benchmark`: `label`, `code`); descriptors as above                                                                                                                                                                                                                                                 | The same                                                                              |
| Rubric                           | `Rubric`: `title`; criteria and indicators (`label`, `displaySequence`); descriptors (`label`, and which criterion and indicator)                                                                                                                                                                                                                                                                            | One column per criterion; the level chosen                                            |
| Checklist                        | `Checklist`: `title`; `checklistItems` and `checklistOptionItems` (`label`, `displaySequence`)                                                                                                                                                                                                                                                                                                               | One column per item; the option chosen                                                |
| Single-point rubric              | `SinglePointRubric`: `title`; `criterias` (`title`, `subTitle`, `isCriteriaStandardColumn`); `standards` (`title`, `subTitle`, `displaySequence`)                                                                                                                                                                                                                                                            | One column per criterion                                                              |
| Score                            | `ScoreAssessmentTool`: `scoreToolData.maxScore`                                                                                                                                                                                                                                                                                                                                                              | "out of" for each score                                                               |
| Comment                          | `CommentAssessmentTool`: `id` only                                                                                                                                                                                                                                                                                                                                                                           | Matching comments to their tool                                                       |
| Grade scale                      | `GradeScaleAssessmentTool`: `gradeScaleToolData.subType` and its levels (`label`, `abbreviation`, `displaySequence`, `color`); `GradeScaleEntityDetail`: the same levels                                                                                                                                                                                                                                     | The level shown; the colour of its badge                                              |
| Standard and learning goal tools | `StandardTool`, `LearningGoalTool`: `label`; `toolData` (`entityType`, `entityId`, `displaySequence`, `standard` or `benchmark`: `label`, `code`)                                                                                                                                                                                                                                                            | One column per standard or goal                                                       |
| Each assigned student            | `assignedStudents`: `id`, `status`, `isSubmitted`, `isEvaluated`; `student`: `id`, `firstName`, `lastName`, `email`, `sourceId` (the school's student ID)                                                                                                                                                                                                                                                    | Matching rows to students; the cell colour is the submission status, as in Toddle     |
| Each student's responses         | `toolResponses: toolResponsesV2(filters: {userFilter: ALL})`: `toolId`, `toolType`, and per answer `rowId`, `columnId`, `subjectiveResponse` (written response), `isDeleted`; `ibPYPElementRatings`: `value`, `ibPYPElementId`, `ibPYPElementType`, `isDeleted`, `academicCriteriaValue` (`label`, `abbreviation`); `elementRemarks`: `message` (comment), `ibPYPElementId`, `ibPYPElementType`, `isDeleted` | The value in each cell, and the CSV                                                   |

**Descriptors and levels come from Toddle.** Every rubric descriptor, rubric
level, grade scale level and level colour shown in the gradebook comes from
this answer, as the school set it up in Toddle. None is written in the
extension's code. If a school's Toddle ever refuses the grade scale `color`
field, the extension asks once more without it and shows plain levels with no
badge colours.

From this answer the extension also notes each student's email, id and name,
in memory, so that a click on the gradebook's student column can open that
student's sidebar.

**The Excel file**, only when the teacher presses Export Excel: a file
called `gradebook-expanded.xlsx`, made in the browser and saved by it like
any download. It holds every assessment in view (the assessment chosen and
the filter chips), whatever is expanded on screen (since 0.25.0, #172): an
assessment in view that is not loaded yet is asked for first, with the same
`getAssignmentBasicDetails` request a toggle makes. Sheet **Table** is the table view
with everything in view expanded: a row per student (name, and email or
student ID), a column per criterion or item, each cell as the table shows it, in its submission-status colour or
its grade-scale level's colour. Sheet **Details** holds the same rows as the
CSV file below. Every text is written as text; no cell is a formula.

**The CSV file**, only when the teacher presses CSV (beside Export Excel): a file called
`gradebook-expanded.csv`, saved by the browser like any download. One row per
student, assessment and column, for every assessment in view, whatever is
expanded (as the Excel file).
Its columns: Student (name), Email, Student ID, Assessment, Type, Tool,
Item/criterion, Value, Value label, Submission status. Values can include
written responses and comments. Once saved, the file is the teacher's, under
the school's own rules for files.

### `getStudentDetails`: a student's profile and classes

**Sent when** a teacher opens a student's sidebar, or just before: a
pointer resting on a student's avatar or profile link for a quarter of a
second, or the keyboard's focus arriving there, asks for that student's
roster ahead of the click (each student at most once in two minutes, and
only while the sidebar is on). Nothing else is asked ahead: the flags,
homeroom and day wait for the click. Variables: the student's id.
**Feature:** Student sidebar. **Switch:** `sidebar`.
**Kept:** in the tab's memory; reused for up to 5 minutes.

| Part                | Field path (from `node(type: STUDENT)`)                                                                                                                                                                                            | Used for                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| The student         | `id`, `firstName`, `lastName`, `preferredName`, `email`, `sourceId`, `profileImage`, `enrollmentDate`, `yearGroup` (`name`, `grade.name`)                                                                                          | The sidebar's header and About: name, photo (only an `https://` address), email, student ID, date enrolled, grade and year group |
| Family accounts     | `familyMembers`: `id`, `firstName`, `lastName`, `preferredName`, `email`, `phoneNumber`                                                                                                                                            | Family contacts; the message button for a family member                                                                          |
| Contact information | `personalContacts`: `id`, `firstName`, `middleName`, `lastName`, `email`, `phoneNumber`, `secondPhoneNumber`, `thirdPhoneNumber`, `relationship`                                                                                   | Emergency and other contacts                                                                                                     |
| Additional fields   | `otherDetails`: the eight additional-field slots (`firstNameLocale`, `lastNameLocale`, `birthPlaceLocale`, `dobLocale`, `religionLocale`, `primaryNationalityLocale`, `seventhAdditionalField`, `eighthAdditionalField`) and `dob` | Student group and room number; the student's age                                                                                 |
| Classes             | `courses(orderBy: TITLE, filters: {archivalState: ACTIVE})`, each with the [class fields](#class-fields)                                                                                                                           | The student's class list and each class's teachers                                                                               |

About the additional fields: Toddle uses these eight slots for a school's own
additional profile fields, so the slot names do not say what a school keeps in
them. All eight come back into the tab's memory. The sidebar finds the two
whose labels are Student group and Room number, and shows only those. The
others are never shown, stored or sent. The date of birth is used only to
work out the student's age; the date itself is never shown.

### `getCourseDetailsBatch`: a class's teachers

**Sent when** the sidebar shows a class (its class view, or a student's
classes); when a student's profile page lists the student's classes, with
teacher names on; and when the Attendance dashboard shows the class each
student is in now. Up to 40 classes per request. Variables: the class ids.
**Features and switches:** Student sidebar (`sidebar`), primary teacher names
on a student's profile (`teacherNames`), Attendance dashboard (`attendance`).
**Kept:** in the tab's memory; reused for up to 5 minutes.
The home page's teacher names do not use this query: they come from the home
page's own request.

#### Class fields

Used by `getCourseDetailsBatch` and `getStudentDetails`. **Staff emails only:
students' emails are never asked for here.**

| Field path (from the class)                                                                                                                                                       | Used for                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `id`, `title`, `learningCourse` (`id`, `title`)                                                                                                                                   | The class's name and course (the class view's Course row)                                    |
| `collaborator`: each staff member's `id`, `firstName`, `lastName`, `email`, `designation.title`, `displayRole`                                                                    | The class's teachers; a staff member's view (Display Title, and the designation as the role) |
| `userMap(filters: {userTypes: [staff]})`: `isRemovedFromClass`, and `entities` (`entityType`, `user`: `id`, `firstName`, `lastName`, `email`, `designation.title`, `displayRole`) | Marking the class's primary teacher; the groups of primary teachers in Today and All         |

### `getCourseDetailsByIds`: a class's subjects and grades

**Sent when** the sidebar's class view shows a class. One class per
request (the query takes up to 40, as `getCourseDetailsBatch`). Variables: the
class ids. **Feature:** Student sidebar (the class view). **Switch:**
`sidebar`. **Kept:** in the tab's memory; reused for up
to 5 minutes.

| Field path (from `node(type: COURSE)`)                   | Used for                                      |
| -------------------------------------------------------- | --------------------------------------------- |
| `id`, `subjects` (`id`, `name`), `grades` (`id`, `name`) | The class view's Subject(s) and Grade(s) rows |

**Field names not confirmed.** Toddle's public REST API gives a class
`subjects` (`id`, `name`) and `grades` (`id`, `name`)
([Get Classes](toddle-api-v2-reference.md)); the same names on the course
type of Toddle's GraphQL have not been seen in one of Toddle's own requests.
So this is a query of its own, never part of the [class fields](#class-fields):
if Toddle refuses the names, only this request fails, the class view shows
no Subject or Grade row, and it is not asked again until the page is
reloaded. The class, its teachers and every other query are unaffected. No
student data and no email is asked for. To confirm the names: the query
text of one of Toddle's own requests for a class's subjects and grades (its
class settings page, for example), as the browser's network panel shows it.

**Not asked for: the subject group (department).** Toddle's public API has
subject groups (`/public/v2/org-subject-groups`), but where they hang off a
class or a subject in Toddle's GraphQL is not confirmed. Pending a capture
of Toddle's own request for them.

### `getTimetableWidgetEnrolledPeriods` and `getStudentTabsAttendanceDetails`: one student's day

**Sent when** today's timetable is shown in a student's sidebar (the Now
card, the Today tab, a class opened from it) and the academic year Toddle is
showing and the programme in the page's address are known. Only the
timetable's own component asks (`src/features/student-sidebar/timetable.ts`);
nothing else in the sidebar waits on it, and the admin portal, where the
sidebar does not run, never sends it. Toddle has two timetable models. The school's own Toddle
setting decides which of the two queries is sent. Always one day: today.
Variables: the student's id, today's date, the academic year and programme
ids, and Toddle's own filter values, fixed in the code
(`isPeriodByAttendance`, `onlyHomeroomAttendance`, `isAllDayPeriods: false`,
`onlySelectedSlots: true`, `filterByViewerClassAccess: false`). The whole
day is wanted, not only the teacher's own classes: see open question 4.
**Feature:** Student sidebar (the Now card and the Today tab). **Switch:**
`sidebar`. **Kept:** in the tab's memory, by student and
date, for as long as the tab is open; while it is shown, asked again after 2
minutes at most, so a new mark shows (the last answer stays meanwhile).

**No classes, or no timetable?** Toddle's answer cannot tell these apart: for
a day without classes and for a student with no timetable at all it gives
the same empty list of periods, and nothing else (no rotation day or holiday
name on an empty day). So the sidebar says "No classes today" for both. It
says "No timetable for this student" only once Toddle's answer can say so.

| Part                | Field path (from `node(type: STUDENT)`)                                                                                                                                                                                                                   | Used for                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Marks per block     | `attendanceV2(filters: $att)`: `id`, `date`, `value` (`label`, `abbreviation`, `color`, `attendanceCategory.color`), `period` (`id`, `label`, `startTime`, `endTime`), `course` (`id`, `title`), `isHomeroomAttendance`                                   | The day's mark in each block   |
| The day's own mark  | `daily: attendanceV2(filters: $daily)`: `id`, `date`, `value` (as above), `isHomeroomAttendance`                                                                                                                                                          | Today's attendance code        |
| Timetable slots     | `enrolledPeriodsV2` or `enrolledPeriodsV3`: `date`, `isSelected`, `day`, `timetableSlotId`, `location`, `locationV2.label`, `startTime`, `endTime`, `period` (`id`, `label`, `startTime`, `endTime`), `course` (`id`, `title`)                            | "Now", the Today tab, the room |
| Timetabled teachers | Older model: `teachers` (`id`, `firstName`, `lastName`, `email`, `profileImage`, `designation.title`, `displayRole`) and `teachersV2` (`staff` with the same fields but no photo, `type`). Newer model: `teachers` (`staff` with the same fields, `type`) | The teacher of each block      |

Mark labels, abbreviations and colours come from Toddle, as the school set
them. A timetabled teacher's `profileImage`, when it is an `https://`
address, is their photo in the sidebar's staff view; anything else is
dropped. Which of today's blocks a staff member teaches the student, in the
staff view, comes from these teachers.

### `getStudentsTimetableSlots` and `getEnrolledPeriodsV3`: one student's week

**Sent when** a student's Timetable tab is open (its This week section),
or a class is opened from a student (its Room and Timetable this week),
and the academic year is known. One request per student and week, from
Monday to Sunday of the current week; the query's gate refuses any span
longer than seven days, or one ending before it starts. Variables: the
student's id, the two dates, the academic year id, and the same fixed
filter values as the day's (`isAllDayPeriods: false`,
`onlySelectedSlots: true`, `filterByViewerClassAccess: false`). The
school's timetable model decides which of the two is sent, as for the day.
**Feature:** Student sidebar (the Timetable tab's week, a class's room and
meeting times). **Switch:** `sidebar`. **Kept:** in the tab's memory;
reused for up to 5 minutes.

| Field path (from `node(type: STUDENT)`)                                                                                                                                                                                   | Used for                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `enrolledPeriodsV2` or `enrolledPeriodsV3`: the same slot and timetabled-teacher fields as [`getTimetableWidgetEnrolledPeriods`](#gettimetablewidgetenrolledperiods-and-getstudenttabsattendancedetails-one-students-day) | This week, day by day; a class's room and its times this week |

No attendance marks are asked for. The fields are the day query's, which
Toddle's own profile Timetable tab sends; only the dates span a week. If
Toddle refuses a week, only the week says so.

### `getStudentHomeroomAdvisors`: the homeroom advisor

**Sent when** a student's sidebar opens and the academic year is known. Its
own request, so a failure here does not cost the rest of the sidebar.
Variables: the student's id and the academic year id. Fixed in the code:
relation `HOMEROOM`, `archivalState: ALL`.
**Feature:** Student sidebar. **Switch:** `sidebar`.
**Kept:** in the tab's memory; reused for up to 5 minutes.

| Field path (from `node(type: STUDENT)`)                                                                                                       | Used for                |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `staffRelation`: `totalCount`; each staff member's `id`, `firstName`, `lastName`, `email`, `profileImage`, `designation.title`, `displayRole` | The homeroom advisor(s) |

The advisor's `profileImage`, when it is an `https://` address, is their
photo in the sidebar's staff view; anything else is dropped.

### `getStaffCourses`: a teacher's classes, for their class lists

**Sent when** the Class lists are shown in the sidebar's teacher view:
its Class lists tab is opened, or the teacher's view is opened on its own
(not from a student), never before. Variables: the staff member's id.
**Feature:** Student sidebar (the teacher view). **Switch:** `sidebar`.
**Kept:** in the tab's memory; reused for up to 5 minutes.

| Field path (from `node(type: STAFF)`)                                                                                               | Used for                                    |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `courses(orderBy: TITLE, orderByDirection: ASC, filters: {archivalState: ACTIVE})`: `id`, `title`, `learningCourse` (`id`, `title`) | The class lists' headings, and their course |

**Field not confirmed.** A student's `courses` is in Toddle's own requests;
the same field on a staff member has not been seen in one. So it is a query
of its own: if Toddle refuses it, the Class lists section says Toddle did
not give the classes, and nothing else in the sidebar changes. Toddle
answers with what the signed-in teacher may see.

### `getStaffBasicDetails`: a staff member's own record, for their view

**Sent when** a staff member's view opens in the sidebar, once per staff
member. Variables: the staff member's id.
**Feature:** Student sidebar (the teacher view). **Switch:** `sidebar`.
**Kept:** in the tab's memory; reused for up to 5 minutes.

| Field path (from `node(type: STAFF)`)          | Used for                                                 |
| ---------------------------------------------- | -------------------------------------------------------- |
| `id`, `firstName`, `lastName`, `preferredName` | Their name, as everywhere else in the sidebar            |
| `email`                                        | The header's email, to copy or write to                  |
| `profileImage`                                 | Their photo, when it is an `https://` address            |
| `designation` (`id`, `title`), `displayRole`   | "Staff · their title" in the header; Title and Role rows |
| `subjects` (`id`, `name`)                      | The Educator card's Subjects row                         |

**Why.** A click that carries no class (a course's Staff members tab, for
one) gives only the staff member's id and name; their record fills the
rest. Every field was checked on a live Toddle (10 December 2026). It is a
query of its own: if Toddle refuses it, the header keeps what the click
gave. No contacts beyond the school email.

### `getCourseStudents`: one class's students, for its class list

**Sent when** the Class lists are shown: each class opens with its
students showing, one class per request (a class the teacher folds away
is not asked again while it stays folded). Variables: the class id. **Feature:** Student sidebar
(the teacher view). **Switch:** `sidebar`. **Kept:** in the tab's memory;
reused for up to 5 minutes.

| Field path (from `node(type: COURSE)`)                              | Used for                                                                                  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `students`: `id`, `firstName`, `lastName`, `preferredName`, `email` | The class list: each student's name and school email; Email and Copy emails for the class |

Names and school emails only: no contacts, flags or grades are asked for.
**Field not confirmed** on Toddle's GraphQL course type, as
`getStaffCourses`: if Toddle refuses it, that class's list says so and the
rest stays.

### `getStudentAlerts`: flags, each time the sidebar opens

**Sent when** a student's sidebar opens. While the teacher conceals student
flags, the panel shows them concealed until its Show flags, a person's
click, which also uncovers that student's flags on Toddle's page. "Open in
Toddle" and Show flags send nothing: they bring up, or uncover, what Toddle
itself drew.
**Feature:** Student sidebar. **Switch:** `sidebar`.
**Kept:** in the tab's memory only while that student's sidebar is open.
Never reused: asked for afresh each time.

| Field path (from `node(type: STUDENT)`)                                                                                       | Used for                                 |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `alerts(first: 50, filters: {status: ACTIVE})`: `id`, `title`, `description`, `createdAt`, `alertType` (`id`, `name`, `icon`) | The student's active flags, newest first |

The alert type's `icon` is asked for but not used.

**Toddle's own visibility of flags is never overridden.** The query is sent
with the teacher's own session, like Toddle's popover's, with the same filter
(active flags only), so Toddle's server decides which of a student's flags
this teacher may see, and the sidebar shows those and nothing more. Toddle's
GraphQL schema is not published (introspection is off), and no per-flag
visibility field is known in it (Toddle's public REST API names none either:
[toddle-api-v2-reference.md](toddle-api-v2-reference.md)), so none is asked
for; a wrong field name would refuse the whole query. The sidebar shows the
flags the answer holds, as they come (`src/toddle/roster.js` `parseAlerts`), and
adds nothing. Concealing flags on the page, and the sidebar's Show flags, only ever cover
or uncover what Toddle drew for this teacher: neither adds a flag, and the
gradebook grid's revealed row is Toddle's own cell, unchanged.

**Not asked for: a flag's links and attached documents.** Toddle's popover
shows them, and the sidebar can draw them (https only, opening in a new tab
with no opener), but their field names on Toddle's GraphQL are not confirmed:
Toddle's public REST API names a flag's `attachments` (`id`, `url`, `name`,
`type`, [toddle-api-v2-reference.md](toddle-api-v2-reference.md)), yet the
same flag is an `alert` with an `alertType` in GraphQL, so the REST names
cannot be assumed, and a wrong field name would refuse the whole query. To
add them: the query text of Toddle's own `getStudentAlerts` request (its
student popover's), as the browser's network panel shows it. Until then
"Open in Toddle" brings up Toddle's own popover, where they are.

## What the extension reads without asking

Besides its own queries, the extension reads what Toddle has already loaded
into the page. Nothing in this section leaves the device.

### Toddle's own requests, read as they pass

These are read on every Toddle page, whatever the switches say, because the
scripts that read them load before the switches are known. What is read stays
in the page as described.

| What is read                                                                                                                                                                            | From                              | Why                                                                                    | Kept                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| The API address, and these request headers: `authorization` (Toddle's sign-in), `x-tod-source`, `x-tod-lang`, `x-tod-connection-id`, `x-tod-lsn`                                        | Toddle's own requests to its API  | To send the extension's own queries to the same address, signed in as the same teacher | Tab memory, in one page script only. Never stored, never passed to the extension's other scripts, never sent anywhere but Toddle's API |
| The academic year id (`academicYearIds` or `academicYearId`)                                                                                                                            | The body of Toddle's own requests | So the sidebar's day and homeroom queries ask for the year Toddle is showing           | Toddle's site storage, `tee-academic-year`                                                                                             |
| `getGradebookAssignments`: each assessment's `id`, `contentType`, `title.value`, `assessmentType.value`, `isLearningGoalsEvaluationEnabled`, and its tools (`id`, `assessmentToolType`) | Toddle's gradebook, as it loads   | The list of assessments and tools the gradebook columns are built from                 | Tab memory                                                                                                                             |

Toddle's gradebook request is read only. It is not changed.

### Grades the teacher saves

Only with Edit grades on, and only after the teacher confirms a column's
changes. Each write is one of the three requests Toddle's own gradebook
sends, word for word; `allowedWrite` in `src/page-world/queries.js` checks
every field by name and shape and refuses anything else.

| Request                             | What it carries                                                                                                                                  | When                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `handleAssessmentToolResponse`      | The student's assignment, the tool and its row, the chosen level (or none, to clear), the tool type, and the teacher's staff id                  | A rubric, standards-based rubric, single-point or checklist cell changed   |
| `createIBPYPElementRatings`         | Per student: the student, assignment, term, course, the score or the standard and its grade-scale value, unpublished, and the teacher's staff id | A score changed, or a standards-based rubric level whose standard is rated |
| `deleteMultipleIBPYPElementRatings` | Per student: the student, assignment, term, and the standard                                                                                     | A standard's rating cleared                                                |

The teacher's staff id is read from Toddle's own `userInfo` entry in site
storage (`id`, when `user_type` is `staff`); the sign-in token kept in the
same entry is never read. Nothing about a write is stored; the column
reloads from Toddle after saving, and Undo is held in tab memory only.

### Toddle's own requests, with fields added

Two of Toddle's own requests are extended before they are sent, so the
extension does not need a second request for the same page. The added fields
are removed from the answer before Toddle's app sees it, so Toddle's page
receives exactly what it asked for. This happens only while a feature that
uses them is switched on. With those switches off, or the whole extension off, Toddle's requests go out
exactly as Toddle made them.

- **`getCoursesFeed`** (the home page's classes). On while `myClasses` or
  `teacherNames` is switched on.
  - Reads from the request: the signed-in teacher's id
    (`classesFilters.userId`) and the school's id (`organizationId`).
  - Adds to each class: `collaborator` (each staff member's `id` only) and
    `userMap(filters: {userTypes: [staff]})` (`isRemovedFromClass`,
    `entities`: `entityType`, `user`: `id`, `firstName`, `lastName`).
  - With My classes on, it also asks for up to 50 courses a page
    (`learningCourses(first: 50)`), and leaves out the classes the teacher is
    not on. It never empties the list.
  - Used for: My classes, and the primary teacher's name beside each class.
  - Kept: in tab memory, per class: its primary teachers' names, and whether
    the signed-in teacher is on it.
    Also in tab memory, for up to two minutes: the first page of the list
    as Toddle last sent it, so switching My classes on or off can show it
    again at once instead of asking Toddle and waiting. Used only for the
    one load the extension asks for after Apply; never stored, gone when
    the tab closes.
- **`getStudentTabsAllAttendanceDetails`** (the Attendance dashboard). On
  while the Students tab's details (`attendance` and `attendanceStudents`)
  or `sidebar` is switched on.
  - Adds: the year group's grade name (`yearGroup.grade.name`) and each
    timetable period's `label`.
  - Reads, per student: `id`, `yearGroup.id`, `yearGroup.name`,
    `yearGroup.grade.id` and grade name; the day's attendance marks
    (`attendanceV2`: date, period id and label, class id and title, the
    mark's label, abbreviation and category colour, homeroom or not);
    timetable slots (`enrolledPeriodsV2`: period id and label, class id and
    title, selected or not). Also the dates the request names. The page
    half copies these as plain text and hands them over; what they mean is
    worked out in the extension's world. Everything goes over only while the
    dashboard's details run; while only the sidebar runs, one student's own
    copy goes, asked for by id, for its Now card.
  - Used for: the "Grade · Year group" and "Now: class · teacher" lines, the
    current-block highlight, and the sidebar's Now card.
  - Kept: in tab memory.
- **Toddle's other answers on the Attendance dashboard** (the Excusals
  tab's, and the day's bell schedule). On while `attendance` or `sidebar`
  is switched on, on the dashboard's address only (and in the Students
  tab's own batch, when Toddle sends them together).
  - Adds: nothing. The request goes as Toddle sent it, and Toddle gets the
    very answer that came back; the extension reads a copy.
  - Reads, from any answer: a student's year group (the student's `id`,
    `yearGroup.name` and `yearGroup.grade.name`, wherever an object with a
    numeric `id` has a `yearGroup`).
  - Reads, from `getOrganizationAttendanceExcusal` (variables `id`,
    `first`, `orderBy`, `orderByDirection`, `activeExcusalsFilters`,
    `filters`, `isOngoingExcusalVisible`, and `after` when paging): in
    `node.allExcusals` and `node.activeExcusals` (`edges[].node`), each
    excusal's `id`, `durationType` (`SINGLE_DAY`, `MULTIPLE_DAYS`,
    `PARTIAL_DAY`), `startDate`, `endDate`, `reason`, `status`; its
    `student`'s `id`, `firstName`, `middleName`, `lastName`,
    `preferredName`, `yearGroup.id`, `yearGroup.name` and
    `yearGroup.grade.id`; and its `periods[]` (`id`, `label`,
    `abbreviation`, `startTime`, `endTime`). Not read: the student's
    courses, flags (`alertTypes`), pronouns, prefix, suffix, type and
    `sourceId`; the attendance code (`attendanceOption`); who created it
    (`createdBy`); the conversation; `createdAt`. A first page replaces a
    list, a page with `after` adds to it; at most 5,000 per list.
  - Reads, from `getCurriculumProgramPeriodSet` (variables `id`,
    `selectedCurriculumId`, `periodSetFilter`): every object with a
    `startTime` and an `endTime`, and its period's id (`periodId`,
    `period.id` or `id`), `label` and `abbreviation`. The shape of this
    answer has not been captured; it is read this loosely on purpose.
  - Reads, from `getRoutineRotationDays` (variables `id`, `routineFilters`,
    `routineDatesFilters`, `curriculumProgramIds`): the dates the request
    asks about, and every dated object (`date`) in the answer, with whether
    it is marked off (`isHoliday`, `holiday` or `isOff` true; `isWorkingDay`
    or `isSchoolDay` false; or a `rotationDay`/`rotationDayId` that is
    null). The shape of this answer has not been captured either.
  - Used for: the Excusals tab's name line ("Grade · Year group"), its
    type line ("Whole day", "Multi-day", "Periods · P1, P2"), and its Time
    out column (school days, or the periods' times from the day's bell
    schedule); the Students tab's "No school today" line. The grade's name
    comes from the Students tab's answer (the excusal names the grade by id
    only).
  - Kept: in tab memory.

### Toddle's page and app state

| What                                                 | Where it is read                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Used by (switch)                                                       | Kept                                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Whether Toddle's chat is on the page                 | Toddle's app state (`login`: whether `messagingChatId` or `isGlobalTrayEnabled` exists)                                                                                                                                                                                                                                                                                                                                                                               | Message buttons (`sidebar`)                                            | Not kept                                                                                                              |
| The school's timetable model                         | Toddle's Apollo cache: the setting ending `Toddle2.0Timetable`                                                                                                                                                                                                                                                                                                                                                                                                        | Which day query to send (`sidebar`)                                    | Not kept                                                                                                              |
| The labels of the school's additional profile fields | Toddle's Apollo cache: settings ending `StudentProfile<First…Eighth>AdditionalFieldLabel`                                                                                                                                                                                                                                                                                                                                                                             | Finding Student group and Room number (`sidebar`)                      | Not kept                                                                                                              |
| The programme                                        | The page address (`/platform/<id>`)                                                                                                                                                                                                                                                                                                                                                                                                                                   | The day query; the full profile link (`sidebar`)                       | Not kept                                                                                                              |
| Which student was clicked: id and name               | Toddle's avatars (`aria-label` "Show profile details for …" and the `id` and `userType` in the props React keeps above them); links to `/student-profile/<id>`; the gradebook's student column (name, email, id); the Attendance dashboard's rows; the class portfolio's student list                                                                                                                                                                                 | Opening the sidebar (`sidebar`)                                        | Tab memory                                                                                                            |
| The Attendance dashboard's rows                      | The Students tab's avatar-and-name container (`StudentsAttendanceDetailsTable__avatarWithSubtextContainer…`); on its other tabs (the Excusals tab), a student's avatar in a table cell beside an element with their name; each avatar's student id from React's props                                                                                                                                                                                                 | The lines under a name (`attendance`); the sidebar                     | Not kept                                                                                                              |
| The Excusals tab's rows                              | Each list's tables (`StudentDetails__studentNametext…`, `StudentDetails__studentCourseNameText…`, `DurationText__durationDateText…`, `DurationText__periodText…`, the reason cell, the Duration header cell): the name, the date or range and the reason, as text, to tell which excusal a row is                                                                                                                                                                     | The Excusals tab's details (`attendance`)                              | Tab memory, per row; nothing about a person beyond the text the row shows                                             |
| Which staff member was clicked: id and name          | The Attendance dashboard's "Teacher responsible" avatar (its props, `userType` "staff")                                                                                                                                                                                                                                                                                                                                                                               | The sidebar's teacher card (`sidebar`)                                 | Tab memory                                                                                                            |
| Class ids                                            | Home page rows (`data-test-id="course-feed-table-class-<id>"`); a student profile's class rows (their buttons' `data-test-id`, ending `-<id>-button`); props above a row (`course`, `courseId`, `classId`)                                                                                                                                                                                                                                                            | Teacher names (`teacherNames`); the sidebar (`sidebar`)                | Tab memory                                                                                                            |
| The gradebook grid                                   | Its column ids, its header table, each student cell (email, name, id), and each tool cell's submission-status colour name (`data.styles.backgroundColor`); and, when the teacher exports a class with no rubric or checklist to expand, the text each score, grade and total column shows for each student (Toddle's own cells, read once per export)                                                                                                                 | Gradebook columns (`gradebook`)                                        | Tab memory                                                                                                            |
| The Attendance dashboard's block headers             | Their text, such as "Block 1" and "8:30 - 9:50 am", read in the extension's world                                                                                                                                                                                                                                                                                                                                                                                     | Which block is now (`attendance`)                                      | Tab memory                                                                                                            |
| The page's clock                                     | The page's own `Date`: year, month, day and minutes after midnight, read by the Attendance dashboard's page half                                                                                                                                                                                                                                                                                                                                                      | Which block is now, and the day (`attendance`, the sidebar's Now card) | Not kept                                                                                                              |
| A Periods-tab row's cells                            | The words of each cell of the row a staff avatar was clicked in (at most 20 cells, 200 characters each), to find that row's block                                                                                                                                                                                                                                                                                                                                     | The sidebar's teacher card (`sidebar`)                                 | Not kept                                                                                                              |
| Student flags on the page                            | Toddle's flag elements (`StudentAlerts__…`, `StudentAlertIcons__…`, `StudentAlertsSection__…`) and the gradebook's student cells (`alertIcons`)                                                                                                                                                                                                                                                                                                                       | Concealing flags (`gbxHideFlags`)                                      | Not kept. Covered on screen, never hidden (a canvas cell drawn without its icons); Toddle's own data is never changed |
| Whose flag it is                                     | The `id` and `userType` in the props React keeps above a flag (15 levels up at most), which its row must not contradict; else the student photos (their props) and profile links in the flag's own row, when the row shows that one student, no one it cannot tell, and no other flag; in Toddle's popover, the popover element that appeared for "Open in Toddle"; in the gradebook grid, the id on Toddle's access point in the student cell (`data.tooltip.props`) | The sidebar's Show flags, while flags are concealed                    | Not kept. One attribute with a random token on that student's flag elements, while the reveal lasts                   |
| Toddle's top bar                                     | Where its icons sit                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Placing the flags switch                                               | Not kept                                                                                                              |

The extension does not read which account is signed in to Toddle. Up to
0.21 it read that account's email on every Toddle page load, to check who a
licence was for; 0.22.0 removed that (see
[Removed in 0.22.0](#removed-in-0220)).

**Not read:** no Toddle cookie, and no key of Toddle's own in the site's
`localStorage` or `sessionStorage`. The extension reads only the four keys it
writes there itself. It reads no other website.

### With the extension switched off

With the master switch off the extension sends no queries, changes none of
Toddle's requests and draws nothing. Its scripts still load on Toddle's pages,
so two small things still happen, all on the computer:

- Toddle's API address and sign-in headers are noted in the tab's memory, and
  Toddle's gradebook list is read into memory as it loads.
- The academic year id Toddle asks for is noted in Toddle's site storage
  (`tee-academic-year`).

## Toddle compatibility

Toddle changes its pages without notice, and a feature that relies on
something Toddle changed can stop working without saying so. So the
extension checks, inside the teacher's own Toddle tab while it is used,
that each feature still finds what it relies on. **Nothing probes Toddle
from a server or from CI**: every check is made in a teacher's own session,
on the page Toddle already drew for them, and reads nothing more than the
feature itself reads.

### What is checked

Everything the extension relies on in Toddle's page, per feature, is the
contract list in [`src/toddle/contract.ts`](../src/toddle/contract.ts). This
table is that list ([`src/toddle/contract.test.ts`](../src/toddle/contract.test.ts)
fails if the two differ). "Pauses": when this breaks, the feature stops
cleanly, drawing nothing of its own on Toddle's page, until Toddle's page
gives it what it needs again. "Carries on with less": the feature works on
(with our own values, or the table view), and the panel shows amber. A
contract that is "Not yet" checked while running is listed so it is known;
a report says "not checked" for it.

| Contract                                                | Feature                                 | Kind        | What is relied on                                                                                                              | Checked while running | When it breaks       |
| ------------------------------------------------------- | --------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------- | -------------------- |
| `gradebook.grid.container`                              | Gradebook columns and export            | dom         | `[class*="AssessmentGradebookDataGrid__container"]`                                                                            | Yes                   | Pauses               |
| `gradebook.header.table`                                | Gradebook columns and export            | dom         | `table.gradebook-table-header or table[class*="NewDataGridAdapters__headerTable"], two header rows`                            | Yes                   | Carries on with less |
| `gradebook.header.assignment-key`                       | Gradebook columns and export            | react-key   | `<digits> (the assignment id), on the header's first row`                                                                      | Yes                   | Pauses               |
| `gradebook.header.tool-key`                             | Gradebook columns and export            | react-key   | `<aid>__evaluationStatus__<anchor>, on the header's second row (none when no listed assessment has a tool to expand)`          | Yes                   | Carries on with less |
| `gradebook.grid.data-editor`                            | Gradebook columns and export            | react-props | `[class*="gdg-"] host; a fiber above it with columns[] and getCellContent`                                                     | Yes                   | Carries on with less |
| `gradebook.grid.column-id`                              | Gradebook columns and export            | react-props | `column ids <aid>__evaluationStatus__<toolId>_<TOOL_TYPE> (none when no listed assessment has a tool to expand)`               | Yes                   | Carries on with less |
| `gradebook.grid.student-cell`                           | Gradebook columns and export            | react-props | `student cell: copyData (email), data.tooltip.props (id, userType)`                                                            | Not yet               | Carries on with less |
| `gradebook.graphql.getGradebookAssignments`             | Gradebook columns and export            | graphql     | `getGradebookAssignments`                                                                                                      | Yes                   | Pauses               |
| `gradebook.graphql.getAssignmentBasicDetails`           | Gradebook columns and export            | graphql     | `getAssignmentBasicDetails`                                                                                                    | Yes                   | Carries on with less |
| `gradebook.page-hook.grid-render`                       | Gradebook columns and export            | page-hook   | `the DataEditor's render, patched (gradebook-grid.js)`                                                                         | Not yet               | Carries on with less |
| `attendance.dom.students-row`                           | Attendance dashboard and excusals       | dom         | `[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]`                                                        | Yes                   | Pauses               |
| `attendance.graphql.getStudentTabsAllAttendanceDetails` | Attendance dashboard and excusals       | graphql     | `getStudentTabsAllAttendanceDetails`                                                                                           | Not yet               | Pauses               |
| `attendance.dom.excusals-row`                           | Attendance dashboard and excusals       | dom         | `[class*="StudentDetails__studentNametext"], [class*="DurationText__durationDateText"]`                                        | Not yet               | Carries on with less |
| `attendance.graphql.getOrganizationAttendanceExcusal`   | Attendance dashboard and excusals       | graphql     | `getOrganizationAttendanceExcusal`                                                                                             | Not yet               | Carries on with less |
| `attendance.graphql.getCurriculumProgramPeriodSet`      | Attendance dashboard and excusals       | graphql     | `getCurriculumProgramPeriodSet`                                                                                                | Not yet               | Carries on with less |
| `attendance.graphql.getRoutineRotationDays`             | Attendance dashboard and excusals       | graphql     | `getRoutineRotationDays`                                                                                                       | Not yet               | Carries on with less |
| `sidebar.dom.avatar-label`                              | Student sidebar                         | dom         | `[aria-label^="Show profile details for"]`                                                                                     | Not yet               | Pauses               |
| `sidebar.react-props.person`                            | Student sidebar                         | react-props | `id and userType in the props above an avatar`                                                                                 | Not yet               | Pauses               |
| `sidebar.app-state.chat`                                | Student sidebar                         | app-state   | `login.messagingChatId, login.isGlobalTrayEnabled`                                                                             | Not yet               | Carries on with less |
| `sidebar.app-state.school-settings`                     | Student sidebar                         | app-state   | `Apollo cache settings …Toddle2.0Timetable, …AdditionalFieldLabel`                                                             | Not yet               | Carries on with less |
| `sidebar.app-action.chat`                               | Student sidebar                         | app-action  | `SET_MESSAGING_USER_ID, SET_GLOBAL_TRAY_RETRACTED_STATE`                                                                       | Not yet               | Carries on with less |
| `flags.dom.alerts`                                      | Student flags switch                    | dom         | `[class*="StudentAlerts__"], [class*="StudentAlertIcons__"], [class*="StudentAlertsSection__"]`                                | Yes                   | Pauses               |
| `flags.grid.alert-icons`                                | Student flags switch                    | react-props | `the gradebook's student cell: data.alertIcons`                                                                                | Not yet               | Pauses               |
| `home.graphql.getCoursesFeed`                           | Home page: My classes and teacher names | graphql     | `getCoursesFeed`                                                                                                               | Yes                   | Pauses               |
| `home.dom.course-row`                                   | Home page: My classes and teacher names | dom         | `[data-test-id^="course-feed-table-class-"]`                                                                                   | Not yet               | Carries on with less |
| `home.page-hook.apollo`                                 | Home page: My classes and teacher names | page-hook   | `Toddle's Apollo client, from the React container`                                                                             | Not yet               | Carries on with less |
| `gradebook.page-hook.requests`                          | Gradebook columns and export            | page-hook   | `Toddle's own GraphQL requests: endpoint and sign-in headers (hook.js)`                                                        | Not yet               | Pauses               |
| `gradebook.page-hook.query-channel`                     | Gradebook columns and export            | page-hook   | `the extension's queries, under Toddle's own operation names, answered (hook.js: not blocked)`                                 | Yes                   | Pauses               |
| `gradebook.page-hook.write-channel`                     | Gradebook columns and export            | page-hook   | `a grade saved: handleAssessmentToolResponse, createIBPYPElementRatings, deleteMultipleIBPYPElementRatings (hook.js runWrite)` | Yes                   | Carries on with less |
| `attendance.page-hook.query-channel`                    | Attendance dashboard and excusals       | page-hook   | `the extension's queries, under Toddle's own operation names, answered (hook.js: not blocked)`                                 | Yes                   | Pauses               |
| `sidebar.page-hook.query-channel`                       | Student sidebar                         | page-hook   | `the extension's queries, under Toddle's own operation names, answered (hook.js: not blocked)`                                 | Yes                   | Pauses               |

The `query-channel` contracts (gradebook, attendance and sidebar) are checked on every answer the
gradebook or the sidebar gets: `ok` when Toddle answered, `changed` (shape
`{ blocked: true }`) when Toddle answered a bare `{ __typename }` but
refused the query itself, as it did from 14 December 2026 for operation
names starting `tee` or `gbx`. A network failure (`offline`) or a record
Toddle does not have is not counted against the contract.

**Checks that run by themselves.** On any Toddle page, at most every six
hours (`teeCompatSelf`), the extension asks Toddle two questions its
features depend on, about a record that does not exist (id `0`): the
sidebar's `getStudentDetails` and the attendance "Now" line's
`getCourseDetailsBatch`, through the same query channel and gate as the
features themselves. An answer, even "no such record", records the
`sidebar.page-hook.query-channel` and `attendance.page-hook.query-channel`
contracts as `ok`; Toddle refusing the request records them as `changed`.
Nothing from the answer is kept. `flags.dom.alerts` is recorded `ok`
whenever a Toddle page draws a student flag the switch conceals, once per
page address; a page with no flag records nothing.

The two `licence.*` contracts are left from the licence of 0.21 and
earlier, and are still in `src/toddle/contract.ts`. From 0.22.0 no feature
relies on them: the extension has no licence and does not read which
account is signed in to Toddle.

Since 0.12.0 the student sidebar no longer reads Toddle's icon module (it
borrowed Toddle's webpack loader to draw Toddle's own icons): it draws the
extension's own icons, Mzizi's (Lucide's) shapes, so there is no contract
for icons. And Toddle's design tokens are not read at all: the extension
wears Mzizi alone (owner, 11 December 2026), so there is no contract for
Toddle's look either.

### What a check keeps: a shape, never data

A check says `ok`, `missing` or `changed`, and what it saw, as a **shape**
([`src/toddle/compat/mask.ts`](../src/toddle/compat/mask.ts), tested with
names, emails and marks in
[`mask.test.ts`](../src/toddle/compat/mask.test.ts)):

- a React key or an id: its format, with every run of digits `<digits>`, a
  UUID `<uuid>`, an email `<email>` and a hash-like run `<hash>`, as in
  `<digits>__evaluationStatus__<digits>_RUBRIC`;
- a word is kept only if it is a structural one: a fixed vocabulary of
  Toddle's component and field words (`assessment`, `evaluationStatus`,
  `StudentAlerts`…) or one of Toddle's tool types in capitals. Any other
  word, a name above all, is `<word>`; anything with a space in it (a name,
  a sentence, a mark like "7 / 10") is `<text>`;
- a class name: Toddle's generated suffix masked
  (`StudentAlerts__container___<hash>`);
- a DOM element: its tag, its masked classes and how many children it has;
- a GraphQL answer: the names of fields that are missing or were added,
  and the field and type names Toddle gives when it refuses a field. Never
  a value;
- counts (small whole numbers only) and yes or no.

Never a name, an email, a mark, a comment, a student's or a class's id, an
address with an id in it, or free text. The page's address is kept as its
path pattern only (`/platform/<digits>/gradebook/assessments`): no host, no
query, no fragment. A shape that comes from Toddle's page world is masked
again in the extension's world before it is kept.

### Where it is kept

In `chrome.storage.local`, under `teeCompat`: per contract, the last
status, when, the page's path pattern and the shape. See
[In the extension's storage](#in-the-extensions-storage).

### The compatibility panel, and what a report contains

The About page (the extension's options page) has a **Toddle
compatibility** card: per feature, green (working), amber (working, Toddle
changed something), red (paused: Toddle changed) or grey (not checked
yet), and when it was last checked. The toolbar menu shows the same in one
line. **Copy report** puts the report on the clipboard, on the teacher's
click. A report is JSON:

- `kind` (`tee-compat-report`) and `v` (1);
- `extension`: the extension's version;
- `chrome`: Chrome's major version, from the browser's user agent (digits
  only);
- `at`: when the report was made, to the minute;
- `features`: each feature's level (green, amber, red or grey);
- `contracts`: every contract above, with its id and kind, its status
  (`ok`, `missing`, `changed` or `not checked`), whether the feature
  recovered, the page's path pattern, when it was checked (to the minute)
  and the masked shape.

Nothing else: no account, no school, no licence, no student data.

### Sending a report

A report reaches Nyuchi Learning only through the feedback form's existing
connection (Formspree, [below](#requests-the-extension-makes)), with the
topic "Toddle compatibility report" and the report as the message. No
other address and no new permission. It is sent only:

- when the teacher presses **Send report** on the About page, or
- when the teacher has switched on **Automatically send compatibility
  reports** (`teeCompatAuto`, off unless they switch it on), and the
  extension's toolbar menu or About page opens while the record holds
  something that is not ok and is not what was sent last: once per change,
  at most once an hour. `teeCompatSent` keeps which (a fingerprint of the
  contract ids, statuses and shapes) and when.

Nothing is ever sent from a Toddle page or from the background worker.

## What is stored

### In the extension's storage

All in `chrome.storage.local`, on the teacher's computer. Nothing goes to
`chrome.storage.sync` or the teacher's Google account. The extension does
not use `chrome.storage.session`. It reads, and never writes, managed
storage (`chrome.storage.managed`): one property (`managed_schema.json`),
`modules`, the modules the school switches on or off for every teacher,
which the background worker copies into `teeSchoolModules` and applies to
`teeSettings`.

| Key                  | Type and shape                                                                                                                                                                                                                                                                                                                                   | When absent                                  | Written by                                                                                       | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `teeSettings`        | Object of booleans: `enabled`, `flagVisibility`, `myClasses`, `sidebar`, `sidebarFamily`, `sidebarTimetable`, `sidebarClassLists`, `sidebarFlags`, `teacherNames`, `teacherNamesHome`, `teacherNamesProfile`, `gradebook`, `gradebookExport`, `attendance`, `attendanceStudents`, `attendanceExcusals`, `classroomExport`, `classroomAttendance` | Every switch on                              | The toolbar menu and the welcome page, when a switch is changed                                  | The switches. `enabled` is the master switch; `flagVisibility` is the flag visibility module (off: no concealing, no top-bar switch, flags left to Toddle). `gradebookExport`, `attendanceStudents` and `attendanceExcusals` are parts of the `gradebook` and `attendance` modules, the four `sidebar…` parts of `sidebar` and the two `teacherNames…` parts of `teacherNames`: off while their module is off. `classroomExport` and `classroomAttendance` are Google Classroom's grades export and attendance, each a module of its own. A missing or non-boolean value reads as on (but see the carry-over below). |
| `teeSchoolModules`   | Object of booleans, any of the `teeSettings` keys but `enabled`                                                                                                                                                                                                                                                                                  | Nothing set by the school                    | The background worker, from the school's `modules` policy                                        | The modules the school set for every teacher. The toolbar menu and the welcome page show them locked, "Set by your school"; the worker writes them over the teacher's own in `teeSettings`.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `teeClassroomSheets` | `{ <Classroom class id>: <spreadsheet id> }`                                                                                                                                                                                                                                                                                                     | No spreadsheet made yet                      | The background worker, when a teacher first saves a class's attendance                           | Which Google Sheet in the teacher's own Drive holds each class's attendance, so the next save appends to it. Ids only: the attendance itself is in the teacher's Google Sheet, never here.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `gbxHideFlags`       | Boolean                                                                                                                                                                                                                                                                                                                                          | Flags shown                                  | The toolbar menu, the welcome page, and the flags switch in Toddle's top bar                     | The toolbar menu, the welcome page, the flags switch in Toddle's top bar; the background worker, once, on the update from 0.8.2 or earlier                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `teeFlagsDefault`    | `"shown"`                                                                                                                                                                                                                                                                                                                                        | Nothing stored for flags counts as concealed | The background worker, on install and on every update (in the same write as the 0.8.2 migration) | That this install's default for student flags is in place: from then on, nothing stored under `gbxHideFlags` means shown. Until it is written (a tab restored on an update's first start can read before the worker writes), flags stay concealed. No personal data.                                                                                                                                                                                                                                                                                                                                                 |
| `teeCompat`          | `{ v: 1, at: number, checks: { <contract id>: { s, at, p, shape?, recovered? } } }`                                                                                                                                                                                                                                                              | Nothing checked yet                          | The extension on Toddle's pages, as a feature relies on one of Toddle's contracts                | The last [Toddle compatibility](#toddle-compatibility) check of each contract: `ok`, `missing` or `changed`, when, the page's path pattern (ids masked) and a masked shape. No student data: names, emails, marks, comments, ids and free text are masked before anything is kept.                                                                                                                                                                                                                                                                                                                                   |
| `teeCompatAuto`      | Boolean                                                                                                                                                                                                                                                                                                                                          | Off                                          | The About page's **Automatically send compatibility reports** switch                             | `true` only once the teacher switches it on: then a report goes, through the feedback form, when something changes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `teeCompatSent`      | `{ fp: string, at: number }`                                                                                                                                                                                                                                                                                                                     | No report sent                               | The About page and the toolbar menu, when a report is sent                                       | Which report went last (a fingerprint of the contract ids, statuses and masked shapes that were not ok) and when, so the same one is not sent twice.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `teeCompatSelf`      | `number` (ms since 1970)                                                                                                                                                                                                                                                                                                                         | Never run                                    | The extension on any Toddle page, when the automatic checks run                                  | When the [automatic checks](#toddle-compatibility) last ran, so they run at most every six hours.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Nothing else is written to extension storage. No student, class, result or
attendance data is ever stored there.

#### Removed in 0.22.0

Up to 0.21 the extension also kept, for its licence: the licence key
(`licence`, also in `chrome.storage.sync`), the result of the last check of
the cancelled-keys list (`licenceCheck`), and the email of the Toddle
account last seen (`licenceViewer`), and it read a school's key from the
`licenceKey` policy. The extension is free and open source from 0.22.0 and
has no licence. On the update, the background worker deletes `licence`,
`licenceCheck` and `licenceViewer` from local storage and `licence` from
synced storage
([`src/background/forget-licence.ts`](../src/background/forget-licence.ts)).
A `licenceKey` a school's policy still sets is not read.

#### Legacy and carried-over values

- **`gbxHideFlags`** is a legacy name, from the extension's first name
  (Gradebook Standards Expander). It meant "hide student flags", then "blur
  them"; it now means "conceal them". The old choice carries over: a
  teacher who had hidden or blurred flags has them concealed, so nothing
  they had covered shows on a shared screen. Up to and including 0.8.2,
  flags were hidden by default and the key stayed absent unless a teacher
  showed them; since then absent means shown. So on the update from 0.8.2
  or earlier, with the key absent, the background worker sets it to `true`
  (concealed). A teacher's own `true` or `false` stands; a new install, or
  an update from a later version, leaves it absent (shown). The flags
  feature removes the oldest page copy, `gbx-hide-flags`, from Toddle's
  site storage. Only `true` conceals. The sidebar's Show flags is never
  stored, anywhere.
- **`teacherNames` → `attendance`.** The Attendance dashboard's details once
  followed the teacher-names switch. So when `teeSettings` has no `attendance`
  value and `teacherNames` is `false`, `attendance` is read as `false`. A
  teacher who switched names off keeps the dashboard details off too, until
  they choose otherwise. The carried value is written to storage the next time
  any switch is saved. From then on `attendance` stands on its own.

### In Toddle's site storage

Three keys in the `localStorage` of `web.toddleapp.com`. This storage
belongs to Toddle's site, so Toddle's own scripts can read and change it.
That is why these hold nothing about students and decide nothing: no
switch is kept here (the `tee-settings` copy of 0.8 is cleared
at start).

| Key                 | Type and shape                     | Written by          | Meaning                                                                                                                                                                                                                                                                                                         |
| ------------------- | ---------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tee-blur-flags`    | `"1"` (concealed) or `"0"` (shown) | The flags feature   | The choice in force (the master switch off: shown), so flags are concealed before the page first paints. Anything but `"0"`, or none at all, is read as concealed at `document_start` until the extension says otherwise. Its name is from when concealing was blurring. (The old `gbx-hide-flags` is removed.) |
| `tee-course-view`   | `"MY_CLASSES"`, or absent          | My classes          | The teacher's My classes choice in the home page filter                                                                                                                                                                                                                                                         |
| `tee-academic-year` | A string of digits                 | The student sidebar | The academic year id Toddle last asked for                                                                                                                                                                                                                                                                      |

### In memory only

- Everything read from Toddle: query answers, the extended Toddle answers, and
  what is read off the page. It is held in the Toddle tab's memory. Roster
  answers are reused for up to 5 minutes and day answers for up to 2 minutes;
  flags are not reused. All of it is gone when the tab is closed or reloaded,
  or the browser quits. Moving between Toddle pages without a reload does not
  clear it.
- Toddle's sign-in headers, in one page script only.
- A short record of the extension's own recent events (at most 200: time,
  level, part of the extension, message, and an error's name and message).
  It never holds the data a part of the extension was showing. It lives in
  the memory of the extension's own pages and is gone when they close.

## What leaves the device

### Requests the extension makes

| To                                                                             | When                                                                                                                                                                                                                                                                       | What is sent                                                                                                                                                                                                                                                                                                                         | Toddle data in it                                                         |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Toddle's own API (`https://…toddleapp.com/…/graphql`)                          | When a feature needs it (see [The queries](#the-queries-field-by-field))                                                                                                                                                                                                   | One of the eight queries, with ids, one date and fixed values, and the teacher's own Toddle sign-in                                                                                                                                                                                                                                  | Only ids Toddle gave the page. It is a read from Toddle, back to Toddle   |
| Formspree (`https://formspree.io/f/xdekjwvj`), Nyuchi Learning's feedback form | Only when a person writes in the toolbar menu's feedback form and presses Send; and a Toddle compatibility report, only when the teacher presses Send report, or has switched on sending them automatically (from the toolbar menu or the About page, never a Toddle page) | `_subject` ("Nyuchi Learning feedback"), `topic` (one of five fixed choices, or "Toddle compatibility report"), `message` (what they typed, 3 to 5,000 characters; or the [report](#the-compatibility-panel-and-what-a-report-contains)), `email` (only if they typed one; never with a report), `version` (the extension's version) | None. A report holds masked shapes of Toddle's page structure, never data |
| Formspree (`https://formspree.io/f/mwlognpj`), the opt-in sign-up's own form   | Only when a person fills in **Stay in touch** (the welcome page, or the settings page's About), ticks the consent box and presses Sign up; never without the box ticked                                                                                                    | `_subject` ("Toddle Enhancement Extension: stay in touch"), `email` (what they typed), `role` (`teacher` or `school`), `topics` (the updates chosen, any of `extension`, `learning`, `campuspass`), `consent` (`yes`), `version`                                                                                                     | None                                                                      |
| The address of a student's or staff member's photo                             | When the sidebar shows a student who has a photo, or a staff member whose photo came with the day's timetable or the homeroom advisor                                                                                                                                      | The browser loads the `https://` address Toddle gave in `profileImage`, as Toddle's own page does, with no referrer                                                                                                                                                                                                                  | None added. The address is Toddle's                                       |

Like any web request, each of these lets the receiving server see the
computer's IP address and browser type.

The end-to-end tests record every request the browser makes while the
extension is used, and fail if any goes anywhere else.

### What the teacher can do with data

These happen only when the teacher acts. The extension sends nothing itself.

- **Download an Excel or CSV file** of gradebook results (see
  [the files](#getassignmentbasicdetails-the-gradebook)). The browser saves it like any
  download.
- **Email someone.** An email address in the sidebar is a `mailto:` link. It
  opens the computer's own email app with that address. If no email app opens
  within about a second, the address is put on the clipboard and the sidebar
  says so. A class's teachers can be emailed together, or their addresses
  copied with a button.
- **Phone someone.** A phone number is a `tel:` link, for the computer's own
  phone app.
- **Message in Toddle.** A message button opens Toddle's own chat (see
  [below](#what-the-extension-asks-toddle-to-do)). The teacher writes and sends
  the message in Toddle.
- **Open a page.** The menu and pages link to the product page and its
  Support the project section, the source code and its licence on GitHub,
  the help centre, the version's release notes and Toddle.
  These open in a new tab. Nothing is added to the address.

Chrome itself checks the Chrome Web Store for extension updates, as it does
for every extension. That is the browser, not the extension's code.

## Permissions and why

From [`manifest.json`](../manifest.json):

| Permission or entry                                                       | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                                                                 | To keep the keys in [the extension's storage](#in-the-extensions-storage): switches, the flags choice, the school's modules, and the Toddle compatibility record and opt-in.                                                                                                                                                                                                                                                                                                                      |
| Host access: `https://web.toddleapp.com/*`                                | To run the extension's scripts on Toddle's pages, and nowhere else.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Content scripts on `https://web.toddleapp.com/*`                          | Page-world scripts (`queries.js`, `hook.js`, `gradebook-grid.js`, `flags-page.js`, `courses-page.js`, `attendance-page.js`, `student-sidebar.js`) read Toddle's page and send the queries with Toddle's own sign-in. Extension-world scripts (`build/content/start.js`: the switches and the page halves' private channels, from `src/lib/` and `src/content/`; `queries.js`, `roster.js` and `build/content/toddle.js`: every rebuilt feature) read the switches and draw the extension's tools. |
| Background service worker (`build/background.js`, from `src/background/`) | Opens the welcome page on first install; on an update, deletes what the licences of 0.21 and earlier kept; applies a school's `modules` policy. No network request.                                                                                                                                                                                                                                                                                                                               |
| Toolbar menu (`action`) and About page (`options_page`)                   | The extension's own pages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Not asked for: `tabs` (opening a new tab needs no permission), `cookies`,
`webRequest`, `scripting`, `downloads` (the export is an ordinary browser
download), `clipboardRead` or `clipboardWrite` (copying happens only on a
click), `identity`, `notifications`, `alarms`, `history`, `bookmarks`, or
access to any other site. There are no optional permissions, no pages other
sites can load (`web_accessible_resources`), and no change to the default
content security policy. `test/closed-loop.test.mjs` fails on any new
permission.

The feedback form's address and Toddle's regional API addresses need no
host permission. The feedback request is an ordinary web request, sent
without cookies. The queries to Toddle are sent by Toddle's own page,
with the page's own access.

## Retention and deletion

| When                                                       | What goes                                                                                   | What stays                                                                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| The Toddle tab is closed or reloaded, or the browser quits | Everything read from Toddle, and Toddle's sign-in headers                                   | All storage                                                                                                                               |
| A feature's switch is turned off                           | Nothing is deleted. The feature stops at once, with no reload: no more reads, nothing drawn | What it already read stays in the tab's memory until the tab is closed or reloaded. The switch's own value is stored                      |
| The master switch is turned off                            | The same, for every feature                                                                 | As above. The two small things in [With the extension switched off](#with-the-extension-switched-off) still happen                        |
| My classes is turned off in the home page filter           | `tee-course-view`                                                                           | —                                                                                                                                         |
| The extension is uninstalled                               | Chrome deletes the extension's own storage: all its keys                                    | The three keys in Toddle's site storage, until the browser's data for `web.toddleapp.com` is cleared. Any CSV file the teacher downloaded |
| The browser's data for `web.toddleapp.com` is cleared      | The three keys in Toddle's site storage                                                     | Extension storage. (This also clears Toddle's own data in the browser and signs the teacher out of Toddle)                                |

The extension keeps no record of teachers or students on any server. Nyuchi
holds only what reaches it: feedback that someone sent, and the records of
licences bought before 0.22.0. How long those are kept is not set in this code (see
[Open questions](#open-questions)).

## How reading is constrained

- The extension reads through one channel in the page. It runs a query only
  if it matches one of the queries in `src/page-world/queries.js` exactly, with
  variables of the expected shape (ids are digits; a day is one
  `YYYY-MM-DD`), and only to Toddle's own API address. Anything else is
  refused, whoever asks. Any write (`mutation`) is refused.
- Answers come back on a private channel to the part of the extension that
  asked. No other script in the page can read them.
- Toddle's sign-in stays in one page script. The extension's other scripts
  never see it.
- The extension's code is checked by tests that fail on any new permission,
  any new network destination, any widened query, or any new field on the
  feedback form (`test/closed-loop.test.mjs`).

## What the extension asks Toddle to do

One thing, only when a teacher clicks a person's message button in the
sidebar: open Toddle's own chat with that person, through two of Toddle's own
app actions (`SET_MESSAGING_USER_ID`, `SET_GLOBAL_TRAY_RETRACTED_STATE`).
Nothing is sent. The teacher writes and sends the message in Toddle, under
the school's own messaging rules.

## For Toddle

The extension depends on Toddle's internal web API and page structure, which
are not published. Everything it relies on is listed here and in the README's
[Known fragility](../README.md#known-fragility). A supported, read-only way to
get the same data, scoped to the signed-in teacher, would let the extension
stop depending on internals. Toddle's public Open API v2
([reference](toddle-api-v2-reference.md)) is server-to-server and
school-administered, which does not fit an extension that runs as the
teacher in their own browser.

## Open questions

These could not be confirmed from the code. They are listed rather than
guessed.

1. **Where students' photos are served from.** The sidebar loads the
   `https://` address Toddle gives in `profileImage`. The code does not fix
   that host; it is whatever Toddle uses.
2. **Logs at Formspree.** Formspree can see the computer's IP address and
   browser type. Whether it logs these, and for how long, is not set in this
   code. Nor is how long feedback messages are kept. (Up to 0.21 the same
   applied to Nyuchi's licence service, which 0.22.0 no longer contacts.)
3. **Whether every key is issued with `bind`** (no longer applies). The
   extension has no licence from 0.22.0.
4. **The day query's `filterByViewerClassAccess: false`** (decided). The
   extension asks as Toddle's own profile Timetable tab does, for the
   student's whole day. The owner decided on 14 October 2026 that this is a
   requirement of the extension: a teacher needs the student's full
   timetable, or the sidebar would give a skewed view of what the student is
   doing. This is the extension's product decision only; what Toddle's API
   allows a signed-in user to see is Toddle's to decide.
5. **The Attendance dashboard and `getCourseDetailsBatch`** (resolved). The
   "Now: class · teacher" line sends `getCourseDetailsBatch`
   (`src/toddle/attendance/teachers.ts`), and the feature registry
   (`src/features/registry.ts`) declares it: `attendance-now` needs
   `getCourseDetailsBatch`.
6. **The gradebook toolbar's assessment list and the licence** (no longer
   applies). Every gradebook control is free from 0.22.0.
7. **What stays after Remove** (resolved in 0.22.0). The update deletes
   `licence`, `licenceCheck` and `licenceViewer`, and nothing writes them
   any more ([Removed in 0.22.0](#removed-in-0220)).
8. **The Attendance dashboard's Excusals tab.** Captured from the real
   page on 6 October 2026 (structure, class names and operation and field
   names only; no student data): `getOrganizationAttendanceExcusal` and
   its fields are listed above, and so is the markup the extension reads
   (`src/toddle/attendance/excusals-dom.ts`). Still open:
   - the shape of the answers to `getCurriculumProgramPeriodSet` and
     `getRoutineRotationDays` (only their operation names and variables
     were captured), which is why they are read loosely; a capture of the
     two answers would let them be read exactly;
   - that an excusal's own period times can disagree with the day's
     timetable (seen once: 07:00 for a block that starts at 8:00). The
     timetable is used; the excusal's own times only when the timetable
     does not have the period, marked "~";
   - which list's table on Upcoming & Ongoing is `activeExcusals` (taken to
     be the first, Ongoing) and whether the student's avatar carries the
     "Show profile details for" label there, as on the Students tab (the
     sidebar opens from it only if it does);
   - whether the Time out cell should take the attendance code's colour
     (`attendanceOption.color`): not for now, it is neutral.
9. **"Copy diagnostics".** The code comments mention a "Copy diagnostics"
   action for the record of recent events, but no such button exists in the
   toolbar menu today. If one is added, what it copies should be listed here.
10. **A class's subjects and grades on Toddle's GraphQL.** `getCourseDetailsByIds`
    asks a course for `subjects { id name }` and `grades { id name }`, the
    names Toddle's public REST API uses. They are not yet seen in one of
    Toddle's own GraphQL requests. If Toddle refuses them, the class view
    shows no Subject or Grade row (see
    [`getCourseDetailsByIds`](#getcoursedetailsbyids-a-classs-subjects-and-grades)).
11. **A class's subject group (department).** Not asked for: where it sits
    in Toddle's GraphQL is not confirmed. Pending a capture of Toddle's own
    request.
12. **A staff profile page in Toddle.** The sidebar's staff view has no
    "Open in Toddle" link: no address for a staff member's profile in
    Toddle's web app has been confirmed.
13. **A teacher's classes and a class's students on Toddle's GraphQL.**
    `getStaffCourses` asks a staff member for `courses`, and
    `getCourseStudents` asks a course for `students`. Neither field has been
    seen in one of Toddle's own requests. If Toddle refuses either, the
    teacher view's Class lists say so and nothing else changes (see
    [`getStaffCourses`](#getstaffcourses-a-teachers-classes-for-their-class-lists)).
    A capture of Toddle's own class Students tab would confirm them.
