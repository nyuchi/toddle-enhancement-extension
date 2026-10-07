<!-- markdownlint-disable MD001 MD010 MD024 MD026 MD032 MD034 MD036 MD051 MD060 -->
<!-- Style rules are off for this file alone: it is reproduced as Toddle
     published it, typos and all, so that it can be compared with the source.
     Reformatting it to this repository's house style would make the copy
     disagree with the thing it documents. -->

<!-- Reference material, not a description of this extension.

     This documents Toddle's PUBLIC Open API v2 — server-to-server, bearer
     token. The extension uses none of it: it reads Toddle's internal GraphQL
     in the browser on the teacher's own session and makes no outside calls
     (see background.js). Kept here for the vocabulary, because it names the
     things that differ between schools — setupType, gradebookVersion,
     isTeacherCourseEnabled, and the two timetable routine modes — which is
     what makes one school's set-up behave unlike another's.

     School-identifying references in the original have been generalised:
     this repository is public-facing and names no customer. -->

# Toddle Open API v2 — Complete Endpoint Reference

Compiled from Toddle's two public Postman collections, retrieved 2 Oct 2026:

- **Toddle 1.0** — *Toddle Open API – V2 (Only for Toddle 1.0)*: https://documenter.getpostman.com/view/25308020/2s93eeQ9CK
- **Toddle 2.0** — *Toddle Open API – V2.0 (With Toddle 2.0 support)*: https://documenter.getpostman.com/view/48289859/2sBXiqF9SU

Totals: **122** requests in the 1.0 collection, **139** in the 2.0 collection, **129** unique method + path combinations.

> Toddle's examples, field names, and typos are reproduced as published. Example IDs are Toddle's demo data. Verify against the school's own tenant before building a sync.

## 1. Basics

**Base URL:** `https://{region}-production-apis.toddleapp.com` — a school's region is one of the list below; South-East Asian tenants use `ap-southeast-1`.

Regions: `eu-west-1`, `us-east-1`, `eu-central-1`, `ap-southeast-2`, `ap-southeast-1`, `cn-north-1`, `ap-east-1`.

**Auth:** Bearer token in the `Authorization` header.

**IDs:** Send all IDs as strings.

**Which collection applies?** Call `GET /public/v2/curriculums` and check `gradebookVersion`, `isTeacherCourseEnabled`, and `setupType` per curriculum:

| Mode | Gradebook | Teacher Course | Hierarchy | Use |
|---|---|---|---|---|
| V1 | 1 | No | Class → Subject | 1.0 collection |
| Gradebook 2.0 only | 2 | No | Class → Subject | 2.0 collection ("Classes (Teacher Course Not Enabled)") |
| Gradebook 2.0 + Teacher Course | 2 | Yes | Class → Teacher Course → Subject | 2.0 collection ("Classes" + "Teacher Courses") |

## 2. Role levels

Toddle has four role levels: **ACCOUNT, SCHOOL, CLASS, COURSE**. List the roles for each with `GET /public/v2/org-roles?roleLevel=<LEVEL>`.

| Level | How to assign via API | Endpoint |
|---|---|---|
| ACCOUNT | `systemRoleId` (custom role) or `role` (predefined designation) at creation | `POST /public/v2/staff` |
| SCHOOL | Not writable. Read via `curriculumProgramRoles` | `GET /public/v2/staff` |
| CLASS | `staffs: [{ id, roleId }]` | `PUT /public/v2/courses/:id/staffs/add` |
| COURSE | `staffs: [{ id, roleId }]` (Teacher Course enabled only) | `PUT /public/v2/teacher-courses/:id/staff/add` |

Note: `PUT /public/v2/staff/:id` (Update Staff) does not accept `role` or `systemRoleId`, so an account role can't be changed via API after creation.

Note: some Postman copies use `/staffs`; current Toddle docs use `/staff`.

## 3. Endpoint index

✅ = documented in that collection.

### Academics

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/curriculums` | [Get Curriculums ( Schools )](#get-curriculums--schools) | ✅ | ✅ |
| GET | `/public/v2/academic-years` | [Get Academic Years](#get-academic-years) | ✅ | ✅ |
| GET | `/public/v2/year-groups` | [Get Year Groups](#get-year-groups) | ✅ | ✅ |
| GET | `/public/v2/grades` | [Get Grades](#get-grades) | ✅ | ✅ |
| GET | `/public/v2/grading-periods` | [Grading Periods](#grading-periods) | ✅ | ✅ |
| GET | `/public/v2/grading-categories` | [Get Grading Categories](#get-grading-categories) | ✅ | ✅ |
| GET | `/public/v2/org-roles` | [Get Org Roles](#get-org-roles) | ✅ | ✅ |

### Classes (Teacher Course Not Enabled)

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/courses` | [Get Classes](#get-classes) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id` | [Update Class](#update-class) | ✅ | ✅ |
| POST | `/public/v2/courses` | [Create Class](#create-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/archive` | [Archive Class](#archive-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/unarchive` | [Unarchive Class](#unarchive-class) | ✅ | ✅ |
| GET | `/public/v2/courses/:id/students` | [Class Students](#class-students) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/students/add` | [Add Students to Class](#add-students-to-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/students/bulk-update` | [Bulk Update Class Students](#bulk-update-class-students) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/students/remove` | [Remove Students from Class](#remove-students-from-class) | ✅ | ✅ |
| GET | `/public/v2/courses/:id/staffs` | [Class Staff](#class-staff) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/staffs/add` | [Add Staff to Class](#add-staff-to-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/staffs/remove` | [Remove Staff from Class](#remove-staff-from-class) | ✅ | ✅ |
| GET | `/public/v2/enrollments` | [Get Enrollments](#get-enrollments) | ✅ | ✅ |

### Classes

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/courses` | [Get Classes](#get-classes) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id` | [Update Class](#update-class) | ✅ | ✅ |
| POST | `/public/v2/courses` | [Create Class](#create-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/archive` | [Archive Class](#archive-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/unarchive` | [Unarchive Class](#unarchive-class) | ✅ | ✅ |
| GET | `/public/v2/courses/:id/students` | [Course Students](#course-students) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/students/add` | [Add Students to Class](#add-students-to-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/students/remove` | [Remove Students from Class](#remove-students-from-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/students/bulk-update` | [Bulk Update Class Students](#bulk-update-class-students) | ✅ | ✅ |
| GET | `/public/v2/courses/:id/staffs` | [Class Staff](#class-staff) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/staffs/add` | [Add Staff to Class](#add-staff-to-class) | ✅ | ✅ |
| PUT | `/public/v2/courses/:id/staffs/remove` | [Remove Staff from Class](#remove-staff-from-class) | ✅ | ✅ |
| GET | `/public/v2/enrollments` | [Get Enrollments](#get-enrollments) | ✅ | ✅ |

### Teacher Courses

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/academic-course-codes` | [Academic course codes](#academic-course-codes) |  | ✅ |
| GET | `/public/v2/teacher-courses` | [Get Teacher Courses](#get-teacher-courses) |  | ✅ |
| PUT | `/public/v2/teacher-courses/:id` | [Update Teacher Course](#update-teacher-course) |  | ✅ |
| POST | `/public/v2/teacher-courses` | [Create Teacher Course](#create-teacher-course) |  | ✅ |
| PUT | `/public/v2/teacher-courses/:id/archive` | [Archive Teacher Course](#archive-teacher-course) |  | ✅ |
| PUT | `/public/v2/teacher-courses/:id/unarchive` | [Unarchive Teacher Course](#unarchive-teacher-course) |  | ✅ |
| GET | `/public/v2/teacher-courses/:id/staff` | [Get Teacher Course Staff](#get-teacher-course-staff) |  | ✅ |
| PUT | `/public/v2/teacher-courses/:id/staff/add` | [Add Staff to Teacher Course](#add-staff-to-teacher-course) |  | ✅ |
| PUT | `/public/v2/teacher-courses/:id/staff/remove` | [Remove Staff from Teacher Course](#remove-staff-from-teacher-course) |  | ✅ |

### Students

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/students` | [Get Students](#get-students) | ✅ | ✅ |
| PUT | `/public/v2/students/:id` | [Update Student](#update-student) | ✅ | ✅ |
| POST | `/public/v2/students` | [Create Student](#create-student) | ✅ | ✅ |
| PUT | `/public/v2/students/:id/archive` | [Archive Student](#archive-student) | ✅ | ✅ |
| PUT | `/public/v2/students/:id/unarchive` | [Unarchive Student](#unarchive-student) | ✅ | ✅ |
| GET | `/public/v2/students/:id/teacher-note` | [Teacher-Notes for Student](#teacher-notes-for-student) | ✅ | ✅ |
| GET | `/public/v2/students/:id/other-info` | [Student Other Info](#student-other-info) | ✅ | ✅ |
| POST | `/public/v2/students/:id/other-info/response` | [Create Student Other-Info Response](#create-student-other-info-response) | ✅ | ✅ |
| PUT | `/public/v2/students/:id/other-info/response` | [Update Student Other-Info Response](#update-student-other-info-response) | ✅ | ✅ |
| GET | `/public/v2/contact-details/:id` | [Get Contact Details](#get-contact-details) | ✅ | ✅ |
| POST | `/public/v2/contact-details` | [Create Contact Details](#create-contact-details) | ✅ | ✅ |
| DELETE | `/public/v2/contact-details/:id` | [Delete Contact details](#delete-contact-details) | ✅ | ✅ |
| PUT | `/public/v2/contact-details/:id` | [Update Contact details](#update-contact-details) | ✅ | ✅ |
| PUT | `/public/v2/students/:id/blockUnblockStudents` | [Block/unblock students](#blockunblock-students) | ✅ | ✅ |
| PUT | `/public/v2/students/:id/profileImageUpload` | [Profile Image Upload](#profile-image-upload) | ✅ | ✅ |

### Staff

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/staff` | [Get Staff](#get-staff) | ✅ | ✅ |
| POST | `/public/v2/staff` | [Create Staff](#create-staff) | ✅ | ✅ |
| PUT | `/public/v2/staff/:id/archive` | [Archive Staff](#archive-staff) | ✅ | ✅ |
| PUT | `/public/v2/staff/:id/unarchive` | [Unarchive Staff](#unarchive-staff) | ✅ | ✅ |
| PUT | `/public/v2/staff/:id` | [Update Staff](#update-staff) | ✅ | ✅ |
| PUT | `/public/v2/staff/:id/profileImageUpload` | [Profile Image Upload](#profile-image-upload) | ✅ | ✅ |

### Family

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| POST | `/public/v2/parents` | [Create Parent](#create-parent) | ✅ | ✅ |
| PUT | `/public/v2/parents/:id` | [Update Parent](#update-parent) | ✅ | ✅ |
| GET | `/public/v2/parents` | [Get Parents](#get-parents) | ✅ | ✅ |

### Subjects

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/subjects` | [Get Subjects](#get-subjects) | ✅ | ✅ |
| GET | `/public/v2/org-subject-groups/:id` | [Get Subject Groups](#get-subject-groups) | ✅ | ✅ |

### Term Grades

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/term-grades` | [Get Term Grades](#get-term-grades) | ✅ | ✅ |
| POST | `/public/v2/term-grades` | [Create Term Grades](#create-term-grades) | ✅ | ✅ |
| GET | `/public/v2/grade-scale` | [Get Grade Scale](#get-grade-scale) | ✅ | ✅ |

### Gradebook

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/progress-summary` | [Progress Summary](#progress-summary) | ✅ | ✅ |
| GET | `/public/v2/student-project-ratings` | [Get Student Project Ratings](#get-student-project-ratings) | ✅ | ✅ |
| GET | `/public/v2/student-observation-ratings` | [Get Student Observation Ratings](#get-student-observation-ratings) | ✅ | ✅ |

### Timetable

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/timetable-slots` | [Get Timetable Slots](#get-timetable-slots) | ✅ | ✅ |
| POST | `/public/v2/period` | [Create Period](#create-period) | ✅ | ✅ |
| PUT | `/public/v2/period/:id` | [Update Period](#update-period) | ✅ | ✅ |
| DELETE | `/public/v2/period/:id` | [Delete Period](#delete-period) | ✅ | ✅ |
| GET | `/public/v2/periods` | [Get Periods](#get-periods) | ✅ | ✅ |
| GET | `/public/v2/periods/:id` | [Get Period](#get-period) | ✅ | ✅ |
| POST | `/public/v2/bell-schedule` | [Create Bell Schedule](#create-bell-schedule) | ✅ | ✅ |
| PUT | `/public/v2/bell-schedule/:id` | [Update Bell Schedule](#update-bell-schedule) | ✅ | ✅ |
| DELETE | `/public/v2/bell-schedule/:id` | [Delete Bell Schedule](#delete-bell-schedule) | ✅ | ✅ |
| GET | `/public/v2/bell-schedule/:id` | [Get Bell Schedule By Id](#get-bell-schedule-by-id) | ✅ | ✅ |
| GET | `/public/v2/bell-schedule` | [Get Bell Schedule](#get-bell-schedule) | ✅ | ✅ |
| POST | `/public/v2/routine` | [Create Routine](#create-routine) | ✅ | ✅ |
| POST | `/public/v2/routine/:id` | [Update Routine](#update-routine) | ✅ | ✅ |
| DELETE | `/public/v2/routine/:id` | [Delete Routine](#delete-routine) | ✅ | ✅ |
| GET | `/public/v2/routine/:id` | [Get Routine](#get-routine) | ✅ | ✅ |
| GET | `/public/v2/routines` | [Get Routines](#get-routines) | ✅ | ✅ |
| POST | `/public/v2/timetable-slots` | [Post Timetable Slots](#post-timetable-slots) | ✅ | ✅ |

### Attendance

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/attendance-codes` | [Get Attendance Codes](#get-attendance-codes) | ✅ | ✅ |
| GET | `/public/v2/attendance-codes/:id` | [Get Attendance Codes by Id](#get-attendance-codes-by-id) | ✅ | ✅ |
| POST | `/public/v2/attendance-codes` | [Create Attendance Codes](#create-attendance-codes) | ✅ | ✅ |
| PUT | `/public/v2/attendance-codes/:id` | [Update Attendance Codes](#update-attendance-codes) | ✅ | ✅ |
| DELETE | `/public/v2/attendance-codes/:id` | [Delete Attendance Codes](#delete-attendance-codes) | ✅ | ✅ |
| GET | `/public/v2/attendance` | [Get Attendance](#get-attendance) | ✅ | ✅ |
| POST | `/public/v2/attendance` | [Post Attendance](#post-attendance) | ✅ | ✅ |

### Attendance V4

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/attendance-categories` | [Get Attendance Categories](#get-attendance-categories) | ✅ | ✅ |
| GET | `/public/v2/attendance-categories/:id` | [Get Attendance Categories by Id](#get-attendance-categories-by-id) | ✅ | ✅ |
| POST | `/public/v2/attendance-categories` | [Create Attendance Categories](#create-attendance-categories) | ✅ | ✅ |
| PUT | `/public/v2/attendance-categories/:id` | [Update Attendance Categories](#update-attendance-categories) | ✅ | ✅ |
| DELETE | `/public/v2/attendance-categories/:id` | [Delete Attendance Categories](#delete-attendance-categories) | ✅ | ✅ |
| GET | `/public/v2/attendance-codes-v2` | [Get Attendance Codes](#get-attendance-codes) | ✅ | ✅ |
| GET | `/public/v2/attendance-codes-v2/:id` | [Get Attendance Codes by Id](#get-attendance-codes-by-id) | ✅ | ✅ |
| POST | `/public/v2/attendance-codes-v2` | [Create Attendance Codes](#create-attendance-codes) | ✅ | ✅ |
| PUT | `/public/v2/attendance-codes-v2/:id` | [Update Attendance Codes](#update-attendance-codes) | ✅ | ✅ |
| DELETE | `/public/v2/attendance-codes-v2/:id` | [Delete Attendance Codes](#delete-attendance-codes) | ✅ | ✅ |
| GET | `/public/v2/attendance` | [Get Attendance](#get-attendance) | ✅ | ✅ |
| POST | `/public/v2/attendance` | [Post Attendance](#post-attendance) | ✅ | ✅ |

### Student Flags

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/flag-types` | [Get FlagTypes](#get-flagtypes) | ✅ | ✅ |
| POST | `/public/v2/flag-types` | [Create FlagTypes](#create-flagtypes) | ✅ | ✅ |
| PUT | `/public/v2/flag-types/:id` | [Update FlagTypes](#update-flagtypes) | ✅ | ✅ |
| GET | `/public/v2/student-flags` | [Get StudentFlag](#get-studentflag) | ✅ | ✅ |
| POST | `/public/v2/student-flags` | [Create StudentFlag](#create-studentflag) | ✅ | ✅ |
| PUT | `/public/v2/student-flags/:id` | [Update StudentFlag](#update-studentflag) | ✅ | ✅ |

### Behaviour

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| POST | `/public/v2/behaviour/get-incidents` | [Get Incidents](#get-incidents) | ✅ | ✅ |

### Assignments

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/assignments` | [Get Assignments](#get-assignments) | ✅ | ✅ |
| GET | `/public/v2/assignments/:id` | [Get Assignment By Id](#get-assignment-by-id) | ✅ | ✅ |
| POST | `/public/v2/assignment` | [Create Assignment](#create-assignment) | ✅ | ✅ |
| PUT | `/public/v2/assignment/:id` | [Update Assignment](#update-assignment) | ✅ | ✅ |
| GET | `/public/v2/student-assignments` | [Get Student Assignments Ratings](#get-student-assignments-ratings) | ✅ | ✅ |
| GET | `/public/v2/student-assignments/:id` | [Get Student Assignment Ratings By Student Id](#get-student-assignment-ratings-by-student-id) | ✅ | ✅ |
| GET | `/public/v2/student-assignment-result` | [Get Student Assignments Ratings with Filter](#get-student-assignments-ratings-with-filter) | ✅ | ✅ |
| POST | `/public/v2/student-assignment-result` | [Create Student Assignment Rating](#create-student-assignment-rating) | ✅ | ✅ |

### Progress Reports

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/progress-report-sets` | [Get Progress Report Sets](#get-progress-report-sets) | ✅ | ✅ |
| GET | `/public/v2/progress-report-templates` | [Get Progress Report templates](#get-progress-report-templates) | ✅ | ✅ |
| GET | `/public/v2/progress-report-remark` | [Get Progress Report Remark](#get-progress-report-remark) | ✅ | ✅ |
| GET | `/public/v2/student-progress-report-ratings` | [Get Student Progress Report Ratings](#get-student-progress-report-ratings) | ✅ | ✅ |
| POST | `/public/v2/progress-report-remark` | [Create Progress Report Remark](#create-progress-report-remark) | ✅ | ✅ |

### Teacher Notes

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/teacher-note-types` | [Teacher Note Types](#teacher-note-types) | ✅ | ✅ |
| GET | `/public/v2/teacher-note-types/:id` | [Teacher Note Type By Id](#teacher-note-type-by-id) | ✅ | ✅ |
| GET | `/public/v2/teacher-notes` | [Get Teacher Notes](#get-teacher-notes) | ✅ | ✅ |
| GET | `/public/v2/teacher-notes/:id` | [Get Teacher Note By Id](#get-teacher-note-by-id) | ✅ | ✅ |
| POST | `/public/v2/teacher-notes` | [Create Teacher Note](#create-teacher-note) | ✅ | ✅ |
| PUT | `/public/v2/teacher-notes/:id` | [Update Teacher Note](#update-teacher-note) | ✅ | ✅ |

### Standards

| Method | Path | Name | 1.0 | 2.0 |
|---|---|---|:-:|:-:|
| GET | `/public/v2/standard-sets` | [Get Standard Sets](#get-standard-sets) | ✅ | ✅ |
| GET | `/public/v2/standards` | [Get Standards](#get-standards) | ✅ | ✅ |
| GET | `/public/v2/student-standard-ratings` | [Get Student Standard Ratings](#get-student-standard-ratings) | ✅ | ✅ |

### Only in the Toddle 1.0 collection

| Method | Path | Name | Folder (1.0) |
|---|---|---|---|
| POST | `/public/v2/subjects` | Create Subject | Subjects |
| PUT | `/public/v2/subjects/:id/archive` | Archive Subject | Subjects |
| PUT | `/public/v2/subjects/:id/unarchive` | Unarchive Subject | Subjects |
| GET | `/public/v2/excusals` | Get Excusals | Attendance V4 |
| POST | `/public/open-api/v1/students/progress-summary` | Progress Summary | Gradebook V1 |

## 4. Endpoint details

### Academics

#### Get Curriculums ( Schools )

`GET /public/v2/curriculums`  
Available in: 1.0 and 2.0

This endpoint will return the list of curriculums of the organization

**Example response**

```json
{
    "response": {
        "curriculums": [
            {
                "id": "284899890096511865",
                "title": "UBD",
                "label": "N7 Subjects",
                "setupType": "SUBJECT_BASED_GRADING",
                "organizationId": "284898051347201887",
                "organizationName": "N7 Academy",
                "isTeacherCourseEnabled": true,
                "gradebookVersion": "2"
            },
            {
                "id": "284899890130066299",
                "title": "IB_MYP",
                "label": "Middle School",
                "setupType": "SUBJECT_BASED_GRADING",
                "organizationId": "284898051347201887",
                "organizationName": "N7 Academy",
                "isTeacherCourseEnabled": true,
                "gradebookVersion": "2"
            },
            {
                "id": "284899890109094778",
                "title": "UBD",
                "label": "N7 Courses",
                "setupType": "COURSE_BASED_GRADING",
                "organizationId": "284898051347201887",
                "organizationName": "N7 Academy",
                "isTeacherCourseEnabled": true,
                "gradebookVersion": "2"
            }
        ]
    }
}
```

#### Get Academic Years

`GET /public/v2/academic-years`  
Available in: 1.0 and 2.0

This endpoint will return a list of academic\_years of the organization

**Example response**

```json
{
    "response": {
        "academicYears": [
            {
                "id": 19162,
                "organization_id": 12004,
                "start_date": "2022-05-14T18:30:00.000Z",
                "end_date": "2023-05-13T18:30:00.000Z"
            },
            {
                "id": 19163,
                "organization_id": 12004,
                "start_date": "2023-05-14T18:30:00.000Z",
                "end_date": "2024-05-13T18:30:00.000Z"
            },
            {
                "id": 19164,
                "organization_id": 12004,
                "start_date": "2024-05-14T18:30:00.000Z",
                "end_date": "2025-05-13T18:30:00.000Z"
            }
        ]
    }
}
```

#### Get Year Groups

`GET /public/v2/year-groups`  
Available in: 1.0 and 2.0

Query Parameter

| Field | Data Type | Required |
| --- | --- | --- |
| curriculumId | Integer | No |

If curriculumId is passed, it will return all the Year groups of that particular curriculum.

if curriculumId is not passed, it will return all the Year groups of this organisation.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` *(optional)* | {{curriculumProgramId}} | Unique identifier of the curriculum program. |

**Example response**

```json
{
    "response": {
        "yearGroups": [
            {
                "id": 9132,
                "name": "Class of 2023"
            }
        ]
    }
}
```

#### Get Grades

`GET /public/v2/grades?curriculumId={{curriculumProgramId}}`  
Available in: 1.0 and 2.0

Query Parameters

| Field | Data Type | Required |
| --- | --- | --- |
| curriculumId | Integer | No |

If curriculumId is passed, it will return all the grades of that particular curriculum.

if curriculumId is not passed, it will return all the students of this organisation.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` | {{curriculumProgramId}} | Unique identifier of the curriculum program. |

**Example response**

```json
{
    "response": {
        "grades": [
            {
                "id": "64920",
                "name": "DP 1"
            },
            {
                "id": "64921",
                "name": "DP 2"
            }
        ]
    }
}
```

#### Grading Periods

`GET /public/v2/grading-periods?curriculumProgramId={{curriculumProgramId}}`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | {{curriculumProgramId}} | Unique Identifier for curriculum program |
| `academicYearId` *(optional)* | {{academicYearId}} | Unique Identifier for academic year |

**Example response**

```json
{
  "response": [
    {
      "id": "91314464330104381",
      "name": "T1R",
      "label": "Term 1 RP",
      "type": "REPORTING",
      "startDate": "2024-02-29",
      "endDate": "2024-05-29",
      "academicYearId": "89937659631246649",
      "curriculumProgramId": "89937659698348373"
    },
    {
      "id": "91314547515735614",
      "name": "T1E",
      "label": "Term 1 Exam",
      "type": "EXAM",
      "startDate": "2024-05-30",
      "endDate": "2024-06-06",
      "academicYearId": "89937659631246649",
      "curriculumProgramId": "89937659698348373"
    },
  ]
}
```

#### Get Grading Categories

`GET /public/v2/grading-categories?curriculumProgramId=string&gradingPeriodId=string`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | string | Filters grading categories belonging to a specific curriculum program [ Required ] |
| `gradingPeriodId` | string | Filters grading categories by grading period [ Required for Gradebook 1.0] |
| `count` *(optional)* | Integer | Number of records per page. (default: 400, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "totalCount": 2,
        "edges": [
            {
                "id": "329744471023419914",
                "name": "Test",
                "createdAt": "2025-12-22 05:16:21",
                "createdBy": "284898055482772851"
            },
            {
                "id": "319645870419083742",
                "name": "Assignment",
                "createdAt": "2025-11-24 08:28:07",
                "createdBy": "284898055482772851"
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": "eyJpZCI6IjMyOTc0NDQ3MTAyMzQxOTkxNCJ9",
            "endCursor": "eyJpZCI6IjMxOTY0NTg3MDQxOTA4Mzc0MiJ9"
        }
    }
}
```

#### Get Org Roles

`GET /public/v2/org-roles`  
Available in: 1.0 and 2.0

For roleLevel filter use any roleLevel : ACCOUNT, SCHOOL, CLASS, COURSE.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `roleId` *(optional)* | integer | To get details of specific role of an organization. |
| `roleLevels` *(optional)* | [] string | To get all roles at the same Level in organization |

**Example response**

```json
{
    "response": {
        "roles": [
            {
                "roleId": "284888148763220490",
                "roleName": "Substitute Teacher",
                "roleDescription": "Substitute Teacher",
                "roleLevel": "CLASS",
                "organizationId": "284888126562778974"
            }
        ]
    }
}
```

### Classes (Teacher Course Not Enabled)

#### Get Classes

`GET /public/v2/courses`  
Available in: 1.0 and 2.0

if any query parameter is not passed, it will return all the classes of this organisation.

If curriculumId is passed, it will return all the classes of that particular curriculum.

If courseIds (class ids in 2.0) is passed, it will return the classes for those ids.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` *(optional)* | {{curriculumProgramId}} | Unique identifier of the curriculum program. |
| `courseIds` *(optional)* | [] String | A comma-separated list of class IDs |

**Example response**

```json
{
  "response": {
    "courses": {
      "id": "148835622436479213",
      "title": "Teaching IPad Basics To Young Children",
      "curriculumId": "89937659681571156",
      "isArchived": false,
      "sourceId": "TDC-148835622436479213",
      "grades": [
        {
          "id": "89937676303601838",
          "grade": "17",
          "name": "DP 2"
        }
      ],
      "subjects": [
        {
          "id": "130075117521732429",
          "name": "Others"
        }
      ],
      "sisId": "5242",
      "subjectLevels": [],
      "resposneLanguage": []
    }
  }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

if any query parameter is not passed, it will return all the courses of this organisation.

If curriculumId is passed, it will return all the courses of that particular curriculum.

If courseIds is passed, it will return the courses for those ids.

</details>

#### Update Class

`PUT /public/v2/courses/:id`  
Available in: 1.0 and 2.0

Request Body

| Field | Data type | Required |
| --- | --- | --- |
| title | String | No |

This api will update the class using courseid (class id in 2.0).

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Example response**

```json
{
    "response": {
        "course": {
            "id": 109012,
            "title": "Test Course",
            "grades": [
                "64431",
                "64432"
            ]
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request Body

| Field | Data type | Required |
| --- | --- | --- |
| title | String | No |

This api will update the course using courseid.

</details>

#### Create Class

`POST /public/v2/courses`  
Available in: 1.0 and 2.0

Request Body

| Field | Data Type | Required |
| --- | --- | --- |
| title | String | Yes |
| grades | Array [ String ] | Yes |
| academicYearId | String | Yes |
| subjectIds | Array [ String ] | No |
| responseLanguageIds | Array [ String ] | No |
| subjectLevelIds | Array [ String ] | No |
| curriculumProgramId | String | Yes |
| staffIds | Array [ String ] | No |
| studentIds | Array [ String ] | No |
| sourcedId | String | No |

- subjectLevelIds and responseLanguageIds are only supproted in DP curriculum.
- In DP and MYP only one subjectId to be passed, as they supprot only single subject.
- In PYP no subjects to be passed, as there isn't subject support.
- In UBD multiple subjects can be passed.
- If academicYearId is not passed, it will take currentAcademicYear as default value.
- In Get Subjects API you can find subjectLevelIds and responseLanguageIds.

**Example response**

```json
{
    "response": {
        "course": {
            "id": 110828,
            "title": "Test Course",
            "grades": [
                "64921"
            ]
        }
    }
}
```

#### Archive Class

`PUT /public/v2/courses/:id/archive`  
Available in: 1.0 and 2.0

Api to archive class for the given id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Example response**

```json
{
    "response": {
        "course": {
            "id": 109705,
            "title": "New Course",
            "grades": [
                "64920"
            ],
            "is_archived": true
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Api to archive course for the given id.

</details>

#### Unarchive Class

`PUT /public/v2/courses/:id/unarchive`  
Available in: 1.0 and 2.0

Api to unarchive class of given id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Example response**

```json
{
    "response": {
        "course": {
            "id": 109705,
            "title": "New Course",
            "grades": [
                "64920"
            ],
            "is_archived": false
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Api to unarchive course of given id.

</details>

#### Class Students

`GET /public/v2/courses/:id/students`  
Available in: 1.0 and 2.0

Endpoint to fetch students of class.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Example response**

```json
{
    "response": {
        "students":[
            {
                "id": "289636822659644137",
                "dob": null,
                "city": null,
                "email": "ab@gmail.com",
                "sisId": "3292969",
                "state": null,
                "gender": null,
                "country": null,
                "zipcode": null,
                "families": [],
                "lastName": "Student",
                "sourceId": "284898051347201887",
                "createdAt": "2025-09-02T13:02:53.089618",
                "firstName": "Test",
                "isBlocked": false,
                "languages": [],
                "updatedAt": "2025-09-02T13:02:54.666067",
                "yearGroup": "Batch of 2026",
                "birthPlace": null,
                "isArchived": false,
                "middleName": null,
                "nationalId": null,
                "phoneNumber": null,
                "yearGroupId": "285774167712734639",
                "addressLine1": null,
                "addressLine2": null,
                "profileImage": null,
                "personalEmail": null,
                "preferredName": null,
                "contactDetails": [],
                "organizationId": "284898051347201887",
                "secondaryEmail": null,
                "last_name_locale": null,
                "organizationName": "N7 Academy",
                "first_name_locale": null,
                "primaryNationality": null,
                "registrationCategory": null,
                "secondaryNationality": null,
                "eighth_additional_field": null,
                "seventh_additional_field": null,
                "custom_fields": {},
                "familyInviteCode": "Y655345345345JG3",
                "studentSignInCode": "4365443",
                "grade": "Parent Toddler",
                "gradeLevelId": "284899893728774340",
                "academicYears": [
                    {
                        "id": "284898051544333908",
                        "startdate": "2025-08-20T00:00:00.000Z",
                        "endDate": "2026-08-19T00:00:00.000Z",
                        "isCurrent": true,
                        "student_grade": "Parent Toddler"
                    }
                ],
                "courseId": "290731010952276502",
                "courseName": "New History Class",
  … (truncated — see Toddle docs for full example)
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Endpoint to fetch students of course.

</details>

#### Add Students to Class

`PUT /public/v2/courses/:id/students/add`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| studentIds | Array [ String ] | Yes |
| subjectLevelId | String | No |

1. The provided API is used to add students to a class based on the courseId (class id in 2.0) and their respective studentIds.  
2. In classes following the DP (Diploma Programme) curriculum, there is an optional field called subjectLevelId.  
3. The subjectLevelId is used to assign subject levels to the students being added to the DP curriculum class.  
4. If subjectLevelId is not provided for DP curriculum classes, a default subject level will be assigned to the added students.  
5. To obtain the subjectLevelIds data, you can refer to the Get Subjects API.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Example response**

```json
{
    "response": {
        "students": {
            "studentIds": [
                "289636822659644137"
            ],
            "courseId": "290731010952276502",
            "courseTitle": "New History Class"
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| studentIds | Array [ String ] | Yes |
| subjectLevelId | String | No |

1. The provided API is used to add students to a course based on the courseId and their respective studentIds.  
2. In courses following the DP (Diploma Programme) curriculum, there is an optional field called subjectLevelId.  
3. The subjectLevelId is used to assign subject levels to the students being added to the DP curriculum course.  
4. If subjectLevelId is not provided for DP curriculum courses, a default subject level will be assigned to the added students.  
5. To obtain the subjectLevelIds data, you can refer to the Get Subjects API.

</details>

#### Bulk Update Class Students

`PUT /public/v2/courses/students/bulk-update`  
Available in: 1.0 and 2.0

Add or remove students from a class. Supports conditional handling of subject levels for DP curriculum.

###### Request Fields

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| courseId (class id in 2.0) | String | Yes | Unique identifier of the class |
| addStudentIds | Array | No | List of student IDs to be added |
| removeStudentIds | Array | No | List of student IDs to be removed |
| subjectLevelId | String | Conditional | Required for DP curriculum when multiple subject levels exist |

###### Subject Level Rules (DP Curriculum)

- If the curriculum is **DP (Diploma Programme)**:

  - If the class has **only one subject level** → `subjectLevelId` is **optional** (auto-selected)
  - If the class has **multiple subject levels** → `subjectLevelId` is **mandatory**
- For **non-DP curriculum**:

  - `subjectLevelId` is **not required**

**Example request body**

```json
[
    {
        "courseId": "138059444251527329",
        "addStudentIds": [
            "290640012951683767"
        ],
        "removeStudentIds": [
            "319658477360260446"
        ],
        "subjectLevelId": "16009"
    }
]
```

**Example response**

```json
{
    "response": {
        "success": true,
        "totalOperations": 1,
        "successfulOperations": 1,
        "failedOperations": 0,
        "results": [
            {
                "courseId": "350762838228211318",
                "success": true,
                "removeSuccess": true,
                "addSuccess": true,
                "errors": []
            }
        ]
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Add or remove students from a course. Supports conditional handling of subject levels for DP curriculum.

###### Request Fields

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| courseId | String | Yes | Unique identifier of the course |
| addStudentIds | Array | No | List of student IDs to be added |
| removeStudentIds | Array | No | List of student IDs to be removed |
| subjectLevelId | String | Conditional | Required for DP curriculum when multiple subject levels exist |

###### Subject Level Rules (DP Curriculum)

- If the curriculum is **DP (Diploma Programme)**:

  - If the course has **only one subject level** → `subjectLevelId` is **optional** (auto-selected)
  - If the course has **multiple subject levels** → `subjectLevelId` is **mandatory**
- For **non-DP curriculum**:

  - `subjectLevelId` is **not required**

</details>

#### Remove Students from Class

`PUT /public/v2/courses/:id/students/remove`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| studentIds | Array [ String ] | Yes |

The provided API removes students from a class using their staffIds and the corresponding classId.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Example response**

```json
{
    "response": {
        "students": {
            "studentIds": [],
            "courseId": "290731010952276502",
            "courseTitle": "New History Class"
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| studentIds | Array [ String ] | Yes |

The provided API removes students from a course using their staffIds and the corresponding courseId.

</details>

#### Class Staff

`GET /public/v2/courses/:id/staffs`  
Available in: 1.0 and 2.0

End point to fetch staff of a class.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `isPrimarySubjectTeacher` *(optional)* | true | A filter to fetch the staff who are the primary teacher of at least 1 subject. |

**Example response**

```json
{
    "response": {
        "staff": [
            {
                "id": "289636823221680884",
                "firstName": "Betty",
                "lastName": "Tyler",
                "email": "bettytyler@gmail.com.blackbaud",
                "gender": null,
                "courseId": "292153948909874774",
                "courseName": "11 New History Class",
                "courseRole": "Class Observer",
                "primaryTeacherSubjects": [
                    "284899893821060247"
                ]
            },
            {
                "id": "289636824387697410",
                "firstName": "Caitlin",
                "lastName": "Warner",
                "email": "caitlinwarner@gmail.com.blackbaud",
                "gender": null,
                "courseId": "292153948909874774",
                "courseName": "11 New History Class",
                "courseRole": "Class Teacher",
                "primaryTeacherSubjects": [
                    "284899893821060244",
                    "284899893821060245"
                ]
            },
            {
                "id": "289636824563858187",
                "firstName": "Bill",
                "lastName": "Palmerton",
                "email": "billpalmerton@gmail.com.blackbaud",
                "gender": null,
                "courseId": "292153948909874774",
                "courseName": "11 New History Class",
                "courseRole": "Class Teacher",
                "primaryTeacherSubjects": [
                    "284899893821060244",
                    "284899893821060245"
                ]
            },
            {
                "id": "289636824706464530",
                "firstName": "Alex",
                "lastName": "Dalbello",
                "email": "student17a@blackbaud.com.blackbaud",
                "gender": null,
                "courseId": "292153948909874774",
                "courseName": "11 New History Class",
                "courseRole": "Class Teacher",
                "primaryTeacherSubjects": [
                    "284899893821060244",
                    "284899893821060245"
                ]
            },
            {
                "id": "300776632937881678",
  … (truncated — see Toddle docs for full example)
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

End point to fetch staff of a coruse.

</details>

#### Add Staff to Class

`PUT /public/v2/courses/:id/staffs/add`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffs | Array [{ id , roleId }] | Yes |

This apis takes courseId (class id in 2.0), to which we need to add staff using thier ids ( staffIds) and roleId (use the **Get Org Roles API** (found under the *Academics* section)).

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <classId> | Unique Identifier for Class |

**Example request body**

```json
{
    "staffs": [
        {
            "id": "289930364636380802",
            "roleId": "284888148763220490"
        }
    ]
}
```

**Example response**

```json
{
    "response": {
        "staff": {
            "response": {
                "addedStaffV2": [
                    {
                        "id": "289930364636380802",
                        "roleId": "284888148763220490"
                    }
                ],
                "courseId": "299749917847459636",
                "courseTitle": "Maths"
            }
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffs | Array [{ id , roleId }] | Yes |

This apis takes courseId, to which we need to add staff using thier ids ( staffIds) and roleId (use the **Get Org Roles API** (found under the *Academics* section)).

</details>

#### Remove Staff from Class

`PUT /public/v2/courses/:id/staffs/remove`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffIds | Array [ String ] | Yes |

This apis takes courseid (class id in 2.0), from which we need to remove staff using thier ids. ( staffids)

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <class> | Unique Identifier for Class |

**Example response**

```json
{
    "response": {
        "staffs": {
            "staffIds": [
                "289636824165399293"
            ],
            "courseId": "289636810571654617",
            "courseTitle": "Updated Title"
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffIds | Array [ String ] | Yes |

This apis takes courseid, from which we need to remove staff using thier ids. ( staffids)

</details>

#### Get Enrollments

`GET /public/v2/enrollments`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` *(optional)* | String | Filters enrollments belonging to a specific curriculum program |
| `academicYearId` *(optional)* | String | Filters enrollments by academic year |
| `classIds` *(optional)* | list<string> | Comma separated classIds (used to filter enrollments by class) |
| `userIds` *(optional)* | list<string> | Filters enrollments for specific users (comma separate ids) |
| `isClassArchived` *(optional)* | Boolean | Filter enrollments by archived class status |
| `isUserArchived` *(optional)* | Boolean | Filter enrollments by archived user status |
| `count` *(optional)* | Integer | Number of records per page. (default: 400, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "enrollments": [
            {
                "academicYearId": "284898051544333908",
                "courseId": "292153948909874774",
                "courseTitle": "11 New History Class",
                "userId": "289636823007771376",
                "firstName": "David",
                "lastName": "Haley",
                "type": "staff",
                "roleId": "284898061140892186",
                "roleName": "Teaching Assistant",
                "isClassArchived": false,
                "isUserArchived": false,
                "isUserBlocked": false,
                "dateModified": "2025-10-07T09:38:35.334Z",
                "curriculumProgramId": "284899890109094778",
                "primaryTeacherSubjects": []
            },
            {
                "academicYearId": "284898051544333908",
                "courseId": "292153948909874774",
                "courseTitle": "11 New History Class",
                "userId": "289636823221680884",
                "firstName": "Betty",
                "lastName": "Tyler",
                "type": "staff",
                "roleId": "284898061140892185",
                "roleName": "Class Observer",
                "isClassArchived": false,
                "isUserArchived": false,
                "isUserBlocked": false,
                "dateModified": "2025-10-07T09:38:35.334Z",
                "curriculumProgramId": "284899890109094778",
                "primaryTeacherSubjects": [
                    "284899893821060247"
                ]
            },
            {
                "academicYearId": "284898051544333908",
                "courseId": "292153948909874774",
                "courseTitle": "11 New History Class",
                "userId": "289636824165399293",
                "firstName": "Bruce",
                "lastName": "Boone",
                "type": "staff",
                "roleId": "284898061140892186",
                "roleName": "Teaching Assistant",
                "isClassArchived": false,
                "isUserArchived": false,
                "isUserBlocked": false,
                "dateModified": "2025-10-07T09:38:35.334Z",
                "curriculumProgramId": "284899890109094778",
                "primaryTeacherSubjects": []
            },
            {
                "academicYearId": "284898051544333908",
                "courseId": "292153948909874774",
                "courseTitle": "11 New History Class",
  … (truncated — see Toddle docs for full example)
```

### Classes

#### Get Classes

`GET /public/v2/courses?curriculumId={{curriculumProgramId}}`  
Available in: 1.0 and 2.0

if any query parameter is not passed, it will return all the classes of this organisation.

If curriculumId is passed, it will return all the classes of that particular curriculum.

If courseIds (class ids in 2.0) is passed, it will return the classes for those ids.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` | {{curriculumProgramId}} |  |

**Example response**

```json
{
    "response": {
        "courses": [
            {
                "id": "289636810571654617",
                "title": "Early World History - 1",
                "curriculumId": "284899890109094778",
                "isArchived": false,
                "sourceId": "1516646-284898051347201887",
                "sisId": "1516646",
                "teacherCourseId": "289636765319309949"
            }
        ]
    }
}
```

#### Update Class

`PUT /public/v2/courses/:id`  
Available in: 1.0 and 2.0

Request Body

| Field | Data type | Required |
| --- | --- | --- |
| title | String | No |

This api will update the class using courseid (class id in 2.0).

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example request body**

```json
{
    "title": "Updated Title"
}
```

**Example response**

```json
{
    "response": {
        "course": {
            "id": "289636810571654617",
            "title": "Updated Title"
        }
    }
}
```

#### Create Class

`POST /public/v2/courses`  
Available in: 1.0 and 2.0

Request Body

| Field | Data Type | Required |
| --- | --- | --- |
| title | String | Yes |
| academicYearId | String | No ( Defaults to current AY) |
| curriculumProgramId | String | Yes |
| sourcedId | String | No |
| teacherCourseId | String | Yes |

**Example request body**

```json
{
  "title": "New History Class",
  "teacherCourseId": "289636810571654617",
  "curriculumId": "284899890109094778"
}
```

**Example response**

```json
{
    "response": {
        "course": {
            "id": "290731010952276502",
            "title": "New History Class"
        }
    }
}
```

#### Archive Class

`PUT /public/v2/courses/:id/archive`  
Available in: 1.0 and 2.0

Api to archive class for the given id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example response**

```json
{
    "response": {
        "course": {
            "id": "290731010952276502",
            "title": "New History Class",
            "grades": [],
            "is_archived": true
        }
    }
}
```

#### Unarchive Class

`PUT /public/v2/courses/:id/unarchive`  
Available in: 1.0 and 2.0

Api to unarchive class of given id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example response**

```json
{
    "response": {
        "course": {
            "id": "290731010952276502",
            "title": "New History Class",
            "grades": [],
            "is_archived": false
        }
    }
}
```

#### Course Students

`GET /public/v2/courses/:id/students`  
Available in: 1.0 and 2.0

Endpoint to fetch students of class.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example response**

```json
{
    "response": {
        "students":[
            {
                "id": "289636822659644137",
                "dob": null,
                "city": null,
                "email": "ab@gmail.com",
                "sisId": "3292969",
                "state": null,
                "gender": null,
                "country": null,
                "zipcode": null,
                "families": [],
                "lastName": "Student",
                "sourceId": "284898051347201887",
                "createdAt": "2025-09-02T13:02:53.089618",
                "firstName": "Test",
                "isBlocked": false,
                "languages": [],
                "updatedAt": "2025-09-02T13:02:54.666067",
                "yearGroup": "Batch of 2026",
                "birthPlace": null,
                "isArchived": false,
                "middleName": null,
                "nationalId": null,
                "phoneNumber": null,
                "yearGroupId": "285774167712734639",
                "addressLine1": null,
                "addressLine2": null,
                "profileImage": null,
                "personalEmail": null,
                "preferredName": null,
                "contactDetails": [],
                "organizationId": "284898051347201887",
                "secondaryEmail": null,
                "last_name_locale": null,
                "organizationName": "N7 Academy",
                "first_name_locale": null,
                "primaryNationality": null,
                "registrationCategory": null,
                "secondaryNationality": null,
                "eighth_additional_field": null,
                "seventh_additional_field": null,
                "custom_fields": {},
                "familyInviteCode": "Y655345345345JG3",
                "studentSignInCode": "4365443",
                "grade": "Parent Toddler",
                "gradeLevelId": "284899893728774340",
                "academicYears": [
                    {
                        "id": "284898051544333908",
                        "startdate": "2025-08-20T00:00:00.000Z",
                        "endDate": "2026-08-19T00:00:00.000Z",
                        "isCurrent": true,
                        "student_grade": "Parent Toddler"
                    }
                ],
                "courseId": "290731010952276502",
                "courseName": "New History Class",
  … (truncated — see Toddle docs for full example)
```

#### Add Students to Class

`PUT /public/v2/courses/:id/students/add`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| studentIds | Array [ String ] | Yes |

1. The provided API is used to add students to a class based on the courseId (class id in 2.0) and their respective studentIds.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example request body**

```json
{
    "studentIds" : [
        "289636822659644137"
    ]
}
```

**Example response**

```json
{
    "response": {
        "students": {
            "studentIds": [
                "289636822659644137"
            ],
            "courseId": "290731010952276502",
            "courseTitle": "New History Class"
        }
    }
}
```

#### Remove Students from Class

`PUT /public/v2/courses/:id/students/remove`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| studentIds | Array [ String ] | Yes |

The provided API removes students from a class using their staffIds and the corresponding courseId (class id in 2.0).

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example request body**

```json
{
    "studentIds" : ["289636822659644137"]
}
```

**Example response**

```json
{
    "response": {
        "students": {
            "studentIds": [],
            "courseId": "290731010952276502",
            "courseTitle": "New History Class"
        }
    }
}
```

#### Bulk Update Class Students

`PUT /public/v2/courses/students/bulk-update`  
Available in: 1.0 and 2.0

Add or remove students from a class. Supports conditional handling of subject levels for DP curriculum.

###### Request Fields

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| courseId (class id in 2.0) | String | Yes | Unique identifier of the class |
| addStudentIds | Array | No | List of student IDs to be added |
| removeStudentIds | Array | No | List of student IDs to be removed |
| subjectLevelId | String | Conditional | Required for DP curriculum when multiple subject levels exist |

###### Subject Level Rules (DP Curriculum)

- If the curriculum is **DP (Diploma Programme)**:

  - If the class has **only one subject level** → `subjectLevelId` is **optional** (auto-selected)
  - If the class has **multiple subject levels** → `subjectLevelId` is **mandatory**
- For **non-DP curriculum**:

  - `subjectLevelId` is **not required**

**Example request body**

```json
[
    {
        "courseId": "138059444251527329",
        "addStudentIds": [
            "290640012951683767"
        ],
        "removeStudentIds": [
            "319658477360260446"
        ],
        "subjectLevelId": "16009"
    }
]
```

**Example response**

```json
{
    "response": {
        "success": true,
        "totalOperations": 1,
        "successfulOperations": 1,
        "failedOperations": 0,
        "results": [
            {
                "courseId": "350762838228211318",
                "success": true,
                "removeSuccess": true,
                "addSuccess": true,
                "errors": []
            }
        ]
    }
}
```

#### Class Staff

`GET /public/v2/courses/:id/staffs`  
Available in: 1.0 and 2.0

End point to fetch staff of a class.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example response**

```json
{
    "response": {
        "staff": [
            {
                "id": "287341171334720442",
                "firstName": "Nischay",
                "lastName": "NIschay",
                "email": "ghanghas@gmail.com",
                "gender": null,
                "courseId": "299749917847459636",
                "courseName": "Maths",
                "courseRole": "Class Observer"
            }
        ]
    }
}
```

#### Add Staff to Class

`PUT /public/v2/courses/:id/staffs/add`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffs | Array [{ id , roleId }] | Yes |

This apis takes courseId (class id in 2.0), to which we need to add staff using thier ids ( staffIds) and roleId.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example request body**

```json
{
    "staffs": [
        {
            "id": "289930364636380802",
            "roleId": "284888148763220490"
        }
    ]
}
```

**Example response**

```json
{
    "response": {
        "staff": {
            "response": {
                "addedStaffV2": [
                    {
                        "id": "289930364636380802",
                        "roleId": "284888148763220490"
                    }
                ],
                "courseId": "299749917847459636",
                "courseTitle": "Maths"
            }
        }
    }
}
```

#### Remove Staff from Class

`PUT /public/v2/courses/:id/staffs/remove`  
Available in: 1.0 and 2.0

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffIds | Array [ String ] | Yes |

This apis takes courseid (class id in 2.0), from which we need to remove staff using thier ids. ( staffids)

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Course |

**Example request body**

```json
{
    "staffIds": ["289636822970022638"]
}
```

**Example response**

```json
{
    "response": {
        "staffs": {
            "staffIds": [
                "289636824165399293"
            ],
            "courseId": "289636810571654617",
            "courseTitle": "Updated Title"
        }
    }
}
```

#### Get Enrollments

`GET /public/v2/enrollments`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` *(optional)* | String | Filters enrollments belonging to a specific curriculum program |
| `academicYearId` *(optional)* | String | Filters enrollments by academic year |
| `classIds` *(optional)* | list<string> | Comma separated classIds (used to filter enrollments by class) |
| `userIds` *(optional)* | list<string> | Filters enrollments for specific users (comma separate ids) |
| `isClassArchived` *(optional)* | Boolean | Filter enrollments by archived class status |
| `isUserArchived` *(optional)* | Boolean | Filter enrollments by archived user status |
| `count` *(optional)* | Integer | Number of records per page. (default: 400, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "enrollments": [
            {
                "academicYearId": "284898051544333908",
                "courseId": "285147858213016505",
                "courseTitle": "Updated Title",
                "userId": "285147299389115788",
                "firstName": "Ashley",
                "lastName": "Williams",
                "type": "student",
                "roleId": null,
                "roleName": null,
                "isClassArchived": false,
                "isUserArchived": false,
                "isUserBlocked": false,
                "dateModified": "2025-08-21T03:45:20.927Z",
                "curriculumProgramId": "284899890130066299"
            },
            {
                "academicYearId": "284898051544333908",
                "courseId": "285147858213016505",
                "courseTitle": "Updated Title",
                "userId": "286711641838460612",
                "firstName": "vinoth",
                "lastName": "kumar",
                "type": "staff",
                "roleId": null,
                "roleName": null,
                "isClassArchived": false,
                "isUserArchived": true,
                "isUserBlocked": false,
                "dateModified": "2025-08-25T11:19:16.009Z",
                "curriculumProgramId": "284899890130066299"
            },
            {
                "academicYearId": "284898051544333908",
                "courseId": "285147858213016505",
                "courseTitle": "Updated Title",
                "userId": "319658339258606941",
                "firstName": "Ashwani 1979",
                "lastName": "Preeti",
                "type": "student",
                "roleId": null,
                "roleName": null,
                "isClassArchived": false,
                "isUserArchived": false,
                "isUserBlocked": false,
                "dateModified": "2025-12-10T12:07:18.696Z",
                "curriculumProgramId": "284899890130066299"
            },
            {
                "academicYearId": "284898051544333908",
                "courseId": "285147858221405114",
                "courseTitle": "1B Phy",
                "userId": "286711641838460612",
                "firstName": "vinoth",
                "lastName": "kumar",
                "type": "staff",
                "roleId": null,
  … (truncated — see Toddle docs for full example)
```

### Teacher Courses

#### Academic course codes

`GET /public/v2/academic-course-codes?curriculumProgramId=284899890109094778`  
Available in: 2.0 only

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | 284899890109094778 |  |

**Example response**

```json
{
    "response": {
        "academicCourses": [
            {
                "academicCourseId": "285771739357512576",
                "courseCode": "All 1",
                "courseName": "All 101",
                "curriculumProgramId": "284899890109094778",
                "organizationId": "284898051347201887"
            }
        ]
    }
}
```

#### Get Teacher Courses

`GET /public/v2/teacher-courses?cursor=String&curriculumProgramId=String&teacherCourseIds=Array [ String ]`  
Available in: 2.0 only

if any query parameter is not passed, it will return all the teacher courses of this organisation.

If curriculumId is passed, it will return all the teacher courses of that particular curriculum.

If teacherCourseIds is passed, it will return the teacher courses for those ids.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `cursor` | String |  |
| `curriculumProgramId` | String |  |
| `teacherCourseIds` | Array [ String ] |  |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "290717086022380336",
                "title": "Creative Writing 6",
                "description": "An introduction to various forms of creative writing.",
                "code": "C-290717086022380336",
                "curriculumProgramId": "284899890109094778",
                "startDate": "2025-08-20T00:00:00.000Z",
                "endDate": "2025-11-20T00:00:00.000Z",
                "state": "ACTIVE",
                "createdAt": "2025-09-05T12:35:27.945Z",
                "updatedAt": "2025-09-05T12:38:32.498Z",
                "subjects": [
                    {
                        "id": "284899893821060243",
                        "title": "English"
                    }
                ],
                "grades": [
                    {
                        "id": "284899893732968649",
                        "title": "Grade 10",
                        "isDefault": true
                    }
                ],
                "gradingPeriods": [
                    {
                        "id": "285771587133639826",
                        "title": "Term 1",
                        "start_date": "2025-08-20",
                        "end_date": "2025-11-20"
                    }
                ],
                "sourcedId": null,
                "levels": [
                    {
                        "id": "358502257018289692",
                        "label": "SL",
                        "subjectId": "361017605760221509"
                    }
                ],
                "responseLanguage": [
                    {
                        "id": "361017609241493915",
                        "label": "Afrikaans"
                    }
                ]
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": "MjkwNzE3MDg2MDIyMzgwMzM2IyM9PT4jIzI5MDcxNzA4NjAyMjM4MDMzNg%3D%3D",
            "endCursor": "MjkwNzE3MDg2MDIyMzgwMzM2IyM9PT4jIzI5MDcxNzA4NjAyMjM4MDMzNg%3D%3D"
        },
        "totalCount": 1
    }
}
```

#### Update Teacher Course

`PUT /public/v2/teacher-courses/:id`  
Available in: 2.0 only

Request Body

| Field | Data type | Required |
| --- | --- | --- |
| title | String | No |

This api will update the course using teacher courses Id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | String | Unique Identifier for teacher Course |

**Example request body**

```json
{
  "title": "Poetry Workshop",
  "description": "Advanced course focused on poetry."
}
```

**Example response**

```json
{
    "response": {
        "message": "Course updated successfully",
        "courseId": "289636765273172588"
    }
}
```

#### Create Teacher Course

`POST /public/v2/teacher-courses`  
Available in: 2.0 only

Request Body

| Field | Data Type | Required |
| --- | --- | --- |
| title | String | Yes |
| gradeLevels | Array [ String ] | Yes |
| subjects | Array [ String ] | Yes |
| gradingPeriods | Array [ String ] | Yes |
| academicCourseId | String | Yes |
| curriculumProgramId | String | Yes |
| description | String | No |
| defaultGradeLevel | String | Yes |

**Example request body**

```json
{
  "title": "Creative Writing 6",
  "description": "An introduction to various forms of creative writing.",
  "curriculumProgramId": "284899890109094778",
  "gradeLevels": ["284899893732968649"],
  "gradingPeriods": ["285771587133639826"],
  "subjects": ["284899893821060243"],
  "defaultGradeLevel": "284899893732968649",
  "academicCourseId": "285771739357512576"
}
```

**Example response**

```json
{
    "response": {
        "message": "Course created successfully",
        "teacherCourseId": "290717086022380336"
    }
}
```

#### Archive Teacher Course

`PUT /public/v2/teacher-courses/:id/archive`  
Available in: 2.0 only

Api to archive teacher course for the given id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Teacher Course |

**Example response**

```json
{
    "response": {
        "message": "Course archived successfully",
        "teacherCourseId": "290717086022380336"
    }
}
```

#### Unarchive Teacher Course

`PUT /public/v2/teacher-courses/:id/unarchive`  
Available in: 2.0 only

Api to unarchive teacher course of given id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Teacher Course |

**Example response**

```json
{
    "response": {
        "message": "Course unarchived successfully",
        "teacherCourseId": "290717086022380336"
    }
}
```

#### Get Teacher Course Staff

`GET /public/v2/teacher-courses/:id/staff`  
Available in: 2.0 only

End point to fetch staff of a teacher course.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier for Teacher Course |

**Example response**

```json
{
    "response": {
        "staff": [
            {
                "id": "288260279228183580",
                "firstName": "akash",
                "lastName": "akash",
                "email": "akash@gmail.com",
                "role": "Course Creator",
                "roleLevel": "LEARNING_COURSE",
                "isActive": true,
                "createdAt": "2025-08-29T17:52:59.560Z",
                "updatedAt": "2025-08-29T17:52:59.560Z"
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": "eyJpZCI6IjI4ODI2MDI3OTIyODE4MzU4MCJ9",
            "endCursor": "eyJpZCI6IjI4ODI2MDI3OTIyODE4MzU4MCJ9"
        },
        "totalCount": 1
    }
}
```

#### Add Staff to Teacher Course

`PUT /public/v2/teacher-courses/:id/staff/add`  
Available in: 2.0 only

Request body ( Will be updated )

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffs | Array [{ id , roleId }] | Yes |

This API accepts a **teacher course ID** and allows you to **add staff members** to the course by specifying their **user IDs** and **roles**.

###### **Parameters:**

- `id` (string): The ID of the learning course.
- `staffs` (array of objects): List of staff members to add, each with:

  - `user_id` (string): The ID of the staff member.
  - `roleId` (string): The roleId to assign.  
     **Supported roles**: `"course_editor"`, `"course_viewer"`

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> |  |

**Example request body**

```json
{
    "staffs": [
        {
            "id": "289930364636380802",
            "roleId": "284888148767414796"
        }
    ]
}
```

**Example response**

```json
{
    "response": {
        "message": "Staff added to course successfully",
        "teacherCourseId": "289156861511346559",
        "addedStaffs": [
            {
                "id": "289930364636380802",
                "roleId": "284888148767414796"
            }
        ]
    }
}
```

#### Remove Staff from Teacher Course

`PUT /public/v2/teacher-courses/:id/staff/remove`  
Available in: 2.0 only

Request body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| staffIds | Array [ String ] | Yes |

This apis takes teacher course id, from which we need to remove staff using thier ids. ( staffids)

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> |  |

**Example request body**

```json
{ 
    "staffIds" : ["289636822252796629"]
}
```

**Example response**

```json
{
    "response": {
        "message": "Staff removed from course successfully",
        "teacherCourseId": "290717086022380336",
        "removedStaffIds": [
            "289636822252796629"
        ]
    }
}
```

### Students

#### Get Students

`GET /public/v2/students`  
Available in: 1.0 and 2.0

The endpoint allows you to retrieve students with optional filters. If no filters are provided, it returns the complete list of organization students.

**Note:** The "custom field" feature is not available for everyone and will be provided only upon school request.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` *(optional)* | {{curriculumProgramId}} | Unique identifier of the curriculum program. |
| `studentIds` *(optional)* | [] String | Comma seperated unique Identifiers for students |
| `sourceIds` *(optional)* | [] String | Comma seperated sourceId for students |
| `pageNumber` *(optional)* | Integer | Specifies the current page index starting with 1 |
| `pageSize` *(optional)* | Integer | Defines the number of records per page, range ( 100, 400 ) |

**Example response**

```json
{
  "response": {
    "students": [
      {
        "id": "139493666430390074",
        "city": "NANNING, GUANGXI",
        "email": "24039869test@edu.my",
        "grade": "Play Group",
        "sisId": null,
        "state": "",
        "gender": "M",
        "country": "CN",
        "zipcode": "53000",
        "profileImage": null,
        "preferredName": "Zhou",
        "families": [
          {
            "id": "162356797393342303",
            "email": "goshdsfafafi.t@gmail.com",
            "gender": null,
            "last_name": "TSUKAMOTO",
            "created_at": "2024-09-16T07:37:30.317532",
            "first_name": "MR GOSHI",
            "updated_at": "2024-09-18T08:39:08.072624",
            "profile_image": null,
            "relationship": "Uncle"
          },
          {
            "id": "162384011438591852",
            "email": "gos4e@gmail.com",
            "gender": null,
            "last_name": "TSUKAMOTO",
            "created_at": "2024-09-16T09:25:38.651543",
            "first_name": "MRS GOSHI",
            "updated_at": "2024-09-16T09:25:38.651546",
            "profile_image": null
          }
        ],
        "lastName": "ZHOU",
        "sourceId": "240343439869",
        "createdAt": "2024-07-15T05:27:35.119497",
        "firstName": "GANG",
        "updatedAt": "2024-08-14T05:24:55.974749",
        "yearGroup": "YG1",
        "isArchived": true,
        "isBlocked": false,
        "middleName": null,
        "addressLine1": "02, BSHANGHUI, ANJI STREET,",
        "addressLine2": "IANGTANG, DISTRICT",
        "custom_fields": {
          "student_oen": "OEN99999",
          "residential_street_1": "BUILDING 8, DASUI,STREET,",
          "residential_street_2": "XNGTANG, DISTRICT",
          "residential_postcode": "53890",
          "residential_city": "NANNING,NGXI",
          "personal_email": "ganj@gmyai2l.com",
          "phone_number": "01226888",
          "pdpa_consent": "Y",
          "family_id": "S0394694",
          "residential_tel_no": "999999999999",
  … (truncated — see Toddle docs for full example)
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

The endpoint allows you to retrieve students with optional filters. If no filters are provided, it returns the complete list of organization students.

**Note:** The "custom field" feature is not available for everyone and will be provided only upon school request.

\*\* Pagination is Required (Use pageNumber and pageSize in Query Params)\*\*

</details>

#### Update Student

`PUT /public/v2/students/:id`  
Available in: 1.0 and 2.0

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | First Name of the student | No |
| lastName | String | Last Name of the student | No |
| preferredName | String | Preferred Name of the student | No |
| email | String | Email of the student | No |
| gender | String | Gender of the student (values: M, F, X) | No |
| sourceId | String | Source ID of the student | No |
| dob | String | Date of Birth (YYYY-MM-DD) | No |
| enrollmentDate | String | Enrollment Date (YYYY-MM-DD) | No |
| primaryNationality | String | Primary Nationality in ISO 3166-1 alpha-2 code | No |
| secondaryNationality | String | Secondary Nationality in ISO 3166-1 alpha-2 code | No |
| secondaryEmail | String | Secondary email which can be used to login | No |
| languages | Array [String] | Array of languages code in ISO 639-1 alpha-3 code | No |
| addressLine1 | String | Address line 1 of the student | No |
| addressLine2 | String | Address line 2 of the student | No |
| city | String | City | No |
| state | String | State | No |
| zipcode | String | Zip Code | No |
| country | String | Country | No |
| registrationCategory | String | [ DIPLOMA, COURSE,  OTHERS ] | No |
| yearGroupId | String | ID | No |
| customFields |  |  |  |

- "The 'registrationCategory' is exclusive to DP curriculum students and can be categorized into three types: 'DIPLOMA', 'COURSE', and 'OTHERS.'"

###### **Custom Fields Mapping:**

| **Custom Field** | **Student Field** |
| --- | --- |
| given\_name | NAME |
| ic\_passport | IC\_PASSPORT |
| student\_programme\_id | STUDENT\_PROGRAMME\_ID |
| student\_oen | STUDENT\_OEN |
| marital\_status | MARITAL\_STATUS |
| race | RACE |
| religion | RELIGION |
| residential\_street\_1 | RESIDENTIAL\_STREET\_1 |
| residential\_postcode | RESIDENTIAL\_POSTCODE |
| family\_id | FAMILY\_ID |

**Note:** The "custom field" feature is not available for everyone and will be provided only upon school request.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
  "response": {
    "student": {
      "id": "152912321327410342",
      "city": "NANNING, GUANGXI",
      "email": "25344st@yynway.edu.my",
      "grade": "Play Group",
      "sisId": null,
      "state": null,
      "gender": "M",
      "country": "CN",
      "zipcode": "53000",
      "families": [
        {
          "id": "162356797393342303",
          "email": "goshdsfafafi.t@gmail.com",
          "gender": null,
          "last_name": ":",
          "created_at": "2024-09-16T07:37:30.317532",
          "first_name": "MR GOSHI TSUKAMOTO",
          "updated_at": "2024-09-18T08:39:08.072624",
          "profile_image": null
        },
        {
          "id": "162384011438591852",
          "email": "gos4e@gmail.com",
          "gender": null,
          "last_name": ":",
          "created_at": "2024-09-16T09:25:38.651543",
          "first_name": "MR TSUKAMOTO",
          "updated_at": "2024-09-16T09:25:38.651546",
          "profile_image": null
        }
      ],
      "lastName": "ZHOU",
      "sourceId": "56342423432",
      "createdAt": "2024-08-21T06:08:31.752391",
      "firstName": "Tang",
      "updatedAt": "2024-08-21T06:10:20.342901",
      "yearGroup": "YG1",
      "isArchived": false,
      "isBlocked": false,
      "middleName": null,
      "addressLine1": "302, BUILDING 8, DASHANGHUI, ANJI STREET",
      "addressLine2": "XIXIANGTANG, DISTRICT",
      "profileImage": null,
      "custom_fields": {
        "family_id": "S0394694",
        "given_name": "ZMUS GYEO",
        "ic_passport": "EL8711937",
        "marital_status": "Single",
        "pdpa_consent": "Y",
        "permanent_tel_no": "18378842850",
        "personal_email": "email@email2.com",
        "phone_number": "324324234324",
        "race": "OTHERS",
        "religion": "OTHERS",
        "residential_city": "NANNING, GUANGXI",
        "residential_country": "CHINA",
        "residential_postcode": "53000",
  … (truncated — see Toddle docs for full example)
```

#### Create Student

`POST /public/v2/students`  
Available in: 1.0 and 2.0

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | First name of the student | Yes |
| middleName | String | Middle name of the student | No |
| lastName | String | Last name of the student | Yes |
| preferredName | String | Preferred Name of the student | No |
| email | String | Email of the student | No |
| yearGroupId | String | Id of year group | Yes |
| gender | String | Gender of the student (values: M, F, X) | No |
| sourceId | String | Unique Identifier for the student | No |
| homeroomAdvisorId | String | Unique Identifer for the Hoomeroom Advisor. | No |
| dob | String | Date of Birth (YYYY-MM-DD) | No |
| enrollmentDate | String | Enrollment Date (YYYY-MM-DD) | No |
| primaryNationality | String | Primary Nationality in ISO 3166-1 alpha-2 code | No |
| secondaryNationality | String | Secondary Nationality in ISO 3166-1 alpha-2 code | No |
| secondaryEmail | String | Secondary email which can be used to login | No |
| languages | Array [String] | Array of languages in ISO 639-1 alpha-3 code | No |
| addressLine1 | String | Address of the student | No |
| state | String | State | No |
| zipcode | String | Zip Code | No |
| country | String | Country | No |
| customFields | Object | key value pair of custom fields | No, Only available on school requests |

###### **Custom Fields Mapping:**

| **Custom Field** | **Student Field** |
| --- | --- |
| given\_name | NAME |
| ic\_passport | IC\_PASSPORT |
| student\_programme\_id | STUDENT\_PROGRAMME\_ID |
| student\_oen | STUDENT\_OEN |
| marital\_status | MARITAL\_STATUS |
| race | RACE |
| religion | RELIGION |
| residential\_street\_1 | RESIDENTIAL\_STREET\_1 |
| residential\_postcode | RESIDENTIAL\_POSTCODE |
| family\_id | FAMILY\_ID |

**Note:** The "custom field" feature is not available for everyone and will be provided only upon school request.

**Example response**

```json
{
"response": {
  "student": {
    "id": "152912321327410342",
    "city": "NANNING, GUANGXI",
    "email": "deept32@s666uyyynway.edu.my",
    "grade": "Play Group",
    "sisId": null,
    "state": null,
    "gender": "M",
    "country": "CN",
    "zipcode": "53000",
    "families": [],
    "lastName": "ZHOU",
    "sourceId": "9879823432",
    "createdAt": "2024-08-21T06:08:31.752391",
    "firstName": "Deep",
    "preferredName": "Deep",
    "updatedAt": "2024-08-21T06:08:31.752393",
    "yearGroup": "YG1",
    "isArchived": false,
    "isBlocked": false,
    "middleName": null,
    "addressLine1": "302, BUILDING 8, DASHANGHUI, ANJI STREET,",
    "addressLine2": "XIXIANGTANG, DISTRICT",
    "profileImage": null,
    "custom_fields": {
      "family_id": "S0394694",
      "given_name": "ZMUS GYEO",
      "ic_passport": "EL8711937",
      "marital_status": "Single",
      "pdpa_consent": "Y",
      "permanent_tel_no": "18378842850",
      "personal_email": "email@email2.com",
      "phone_number": "324324234324",
      "race": "OTHERS",
      "religion": "OTHERS",
      "residential_city": "NANNING, GUANGXI",
      "residential_country": "CHINA",
      "residential_postcode": "53000",
      "residential_state": null,
      "residential_street_1": "302, BUILDING 8, DASHANGHUI, ANJI STREET,",
      "residential_street_2": "XIXIANGTANG, DISTRICT",
      "residential_tel_no": "999999999999",
      "secondary_email": "emial@gmail.com",
      "student_oen": "OEN99999",
      "student_programme_id": "CIMP99999"
    },
    "contactDetails": [],
    "organizationId": 12507,
    "secondaryEmail": "gangzhou3j@gmayil.com",
    "organizationName": "schoolbase - staging",
    "registrationCategory": null,
    "dob": "2005-06-28",
    "personal_email": "gangzh34ou.jjjj@gmyai2l.com",
    "phone_number": "012268268268888",
    "primary_nationality": "CN",
    "familyInviteCode": "OGOD49MXV",
    "studentSignInCode": "STN63L7B8W"
  }
  … (truncated — see Toddle docs for full example)
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | First name of the student | Yes |
| middleName | String | Middle name of the student | No |
| lastName | String | Last name of the student | Yes |
| preferredName | String | Preferred Name of the student | No |
| email | String | Email of the student | No |
| yearGroupId | String | Id of year group | Yes |
| academicYearId | String | Id of the academic year | No |
| gender | String | Gender of the student (values: M, F, X) | No |
| sourceId | String | Unique Identifier for the student | No |
| homeroomAdvisorId | String | Unique identifier of the homeroom Advisor. | No |
| dob | String | Date of Birth (YYYY-MM-DD) | No |
| enrollmentDate | String | Enrollment Date (YYYY-MM-DD) | No |
| primaryNationality | String | Primary Nationality in ISO 3166-1 alpha-2 code | No |
| secondaryNationality | String | Secondary Nationality in ISO 3166-1 alpha-2 code | No |
| secondaryEmail | String | Secondary email which can be used to login | No |
| languages | Array [String] | Array of languages in ISO 639-1 alpha-3 code | No |
| addressLine1 | String | Address of the student | No |
| state | String | State | No |
| zipcode | String | Zip Code | No |
| country | String | Country | No |
| customFields | Object | key value pair of custom fields | No, Only available on school requests |

###### **Custom Fields Mapping:**

| **Custom Field** | **Student Field** |
| --- | --- |
| given\_name | NAME |
| ic\_passport | IC\_PASSPORT |
| student\_programme\_id | STUDENT\_PROGRAMME\_ID |
| student\_oen | STUDENT\_OEN |
| marital\_status | MARITAL\_STATUS |
| race | RACE |
| religion | RELIGION |
| residential\_street\_1 | RESIDENTIAL\_STREET\_1 |
| residential\_postcode | RESIDENTIAL\_POSTCODE |
| family\_id | FAMILY\_ID |

**Note:** The "custom field" feature is not available for everyone and will be provided only upon school request.

</details>

#### Archive Student

`PUT /public/v2/students/:id/archive`  
Available in: 1.0 and 2.0

This endpoint archives a student based on the provided ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
    "response": {
        "student": {
            "id": 404039,
            "firstName": "John",
            "lastName": "Doe456",
            "email": "johndoe@gmail.com",
            "is_archived": true
        }
    }
}
```

#### Unarchive Student

`PUT /public/v2/students/:id/unarchive`  
Available in: 1.0 and 2.0

To unarchive an archived course use this api.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
    "response": {
        "student": {
            "id": 404039,
            "firstName": "John",
            "lastName": "Doe456",
            "email": "johndoe@gmail.com",
            "is_archived": false
        }
    }
}
```

#### Teacher-Notes for Student

`GET /public/v2/students/:id/teacher-note`  
Available in: 1.0 and 2.0

Using this api, we can fetch teacher notes of any student using Student ID as input.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
    "response": {
        "student_notes": [
            {
                "title": "Random Notes",
                "description": "Random Notes",
                "id": "697"
            },
            {
                "title": "Somethihng",
                "description": "Something",
                "id": "698"
            }
        ]
    }
}
```

#### Student Other Info

`GET /public/v2/students/:id/other-info`  
Available in: 1.0 and 2.0

Using this api, we can fetch students other info of any student using Student ID as input.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
    "response": {
        "other_info": [
            {
                "sectionid": "472",
                "sectionTitle": "Section 1 ",
                "data": [
                    {
                        "questionid": "391",
                        "questionTitle": "Question 1",
                        "response": [
                            {
                                "title": "Answer 1",
                                "id": "19086"
                            }
                        ]
                    },
                    {
                        "questionid": "392",
                        "questionTitle": "Question 2",
                        "response": [
                            {
                                "title": "Answer 1",
                                "id": "19087"
                            },
                            {
                                "title": "Answer 2",
                                "id": "19088"
                            }
                        ]
                    }
                ]
            }
        ]
    }
}
```

#### Create Student Other-Info Response

`POST /public/v2/students/:id/other-info/response`  
Available in: 1.0 and 2.0

This endpoint creates a new response for a student's other info using the student ID and question ID.

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| questionId | String | Unique identifier of the question | Yes |
| response | String | The answer to the question | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
    "response": {
        "other_info": {
            "questionId": "212447454636716506",
            "questionTitle": "Write an answer",
            "response": {
                "id": "213517289345544254",
                "title": "New response here"
            }
        }
    }
}
```

#### Update Student Other-Info Response

`PUT /public/v2/students/:id/other-info/response`  
Available in: 1.0 and 2.0

This endpoint updates a student's other info response using the student ID and response ID.

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| responseId | String | Unique identifier of the response to update | Yes |
| response | String | The updated answer to the question | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
    "response": {
        "other_info": {
            "questionId": "212447454636716506",
            "questionTitle": "Write an answer",
            "response": {
                "id": "213517289345544254",
                "title": "Updated response here"
            }
        }
    }
}
```

#### Get Contact Details

`GET /public/v2/contact-details/:id`  
Available in: 1.0 and 2.0

This API retrieves the contact details of a student using the student ID as the identifier. By making use of this API and providing the student ID, you can obtain the necessary contact information associated with that particular student.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example response**

```json
{
    "response": {
        "contactDetails": [
            {
                "id": 2662,
                "firstName": "Ben",
                "lastName": "Stokes",
                "email": null,
                "phoneNumber": null,
                "relationship": "brother"
            },
            {
                "id": 2675,
                "firstName": "John",
                "lastName": "Stokes",
                "email": "johntofffffke@gmail.com",
                "phoneNumber": "+920040505500",
                "relationship": "Father"
            }
        ]
    }
}
```

#### Create Contact Details

`POST /public/v2/contact-details`  
Available in: 1.0 and 2.0

Request Body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| firstName | String | Yes |
| lastName | String | Yes |
| studentId | String | Yes |
| relationship | String | Yes |
| email | String | No |
| phoneNumber | String | No |

**Example response**

```json
{
    "response": {
        "contactDetails": [
            {
                "id": 2660,
                "firstName": "Ben",
                "lastName": "Stokes",
                "email": "ben_stoke@gmail.com",
                "phoneNumber": "+920040505500",
                "relationship": "brother"
            }
        ]
    }
}
```

#### Delete Contact details

`DELETE /public/v2/contact-details/:id`  
Available in: 1.0 and 2.0

This endpoint deletes contact details using the contact detail ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <contactId>  | Unique identifier of the contact detail |

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Update Contact details

`PUT /public/v2/contact-details/:id?studentIds=[] String`  
Available in: 1.0 and 2.0

This API updates contact details using the contact\_details ID.

- To update contact details of related students, with same email or phoneNumber in contacts can be updated by passing studentIds as query parameter

Request Body

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| firstName | String | No |
| lastName | String | No |
| phoneNumber | String | No |
| relationship | String | No |
| email | String | No |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <contactId> | Unique identifier of the contact detail |

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `studentIds` | [] String | comma seperated unique Ids of student with similar contact details, having same email or phoneNumber |

**Example response**

```json
{
    "response": {
        "contact": [
            {
                "id": 2660,
                "firstName": "Ben",
                "lastName": "Stokes",
                "email": "ben_stofffffke@gmail.com",
                "phoneNumber": "+920040505500",
                "relationship": "brother", 
                "studentId" : "32342423423"
            },
            {
                "id": 2663,
                "firstName": "Ben",
                "lastName": "Stokes",
                "email": "ben_stofffffke@gmail.com",
                "phoneNumber": "+920040505500",
                "relationship": "brother", 
                "studentId" : "234324324234"
            }
        ]
    }
}
```

#### Block/unblock students

`PUT /public/v2/students/:id/blockUnblockStudents`  
Available in: 1.0 and 2.0

This Api blocks and unblocks the students which will refrain them to login into the system.

Request Body:

| **Field** | **Data Type** | **Required** |
| --- | --- | --- |
| isBlocked | Boolean | Yes |
| blockMessage | String | Yes (incase where isBlocked is true) |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{studentId}} | Unique identifier of the student |

**Example request body**

```json
{
    "isBlocked": "Boolean!",
    "blockMessage": "String"
}
```

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Profile Image Upload

`PUT /public/v2/students/:id/profileImageUpload`  
Available in: 1.0 and 2.0

**Description:**  
This API endpoint allows for the upload of a profile image for a specific student by taking a base64-encoded image string in the request body. The uploaded image is added to the student's profile, replacing any existing profile image.

**Path Parameters:**

- `id` (string): The unique identifier of the student whose profile image is being updated.

**Request Body:**

- `base64Image` (string): The base64-encoded string representation of the image to be uploaded. The image should be properly encoded and should not exceed the size limits imposed by the server.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | ID | Students Unique Identity |

**Example request body**

```json
{
    "base64Image" : "Base 64 Image String"
}
```

**Example response**

```json
{
  "response": {
    "student": {
      "id": "152912321327410342",
      "city": "NANNING, GUANGXI",
      "email": "25344st@yynway.edu.my",
      "grade": "Play Group",
      "sisId": null,
      "state": null,
      "gender": "M",
      "country": "CN",
      "zipcode": "53000",
      "families": [],
      "lastName": "ZHOU",
      "sourceId": "56342423432",
      "createdAt": "2024-08-21T06:08:31.752391",
      "firstName": "Tang",
      "updatedAt": "2024-08-21T06:10:20.342901",
      "yearGroup": "YG1",
      "isArchived": false,
      "isBlocked" : false,
      "middleName": null,
      "addressLine1": "302, BUILDING 8, DASHANGHUI, ANJI STREET",
      "addressLine2": "XIXIANGTANG, DISTRICT",
      "profileImage": "https://s3.ap-southeast-1.amazonaws.com/bucketname/student12345/profile.jpg",
      "custom_fields": {
        "family_id": "S0394694",
        "given_name": "ZMUS GYEO",
        "ic_passport": "EL8711937",
        "marital_status": "Single",
        "pdpa_consent": "Y",
        "permanent_tel_no": "18378842850",
        "personal_email": "email@email2.com",
        "phone_number": "324324234324",
        "race": "OTHERS",
        "religion": "OTHERS",
        "residential_city": "NANNING, GUANGXI",
        "residential_country": "CHINA",
        "residential_postcode": "53000",
        "residential_state": null,
        "residential_street_1": "302, BUILDING 8, DASHANGHUI, ANJI STREET",
        "residential_street_2": "XIXIANGTANG, DISTRICT",
        "residential_tel_no": "43534583490543",
        "secondary_email": "emial@gmail.com",
        "student_oen": "OEN99999",
        "student_programme_id": "CIMP99999"
      },
      "contactDetails": [],
      "organizationId": 12507,
      "secondaryEmail": "zhou3j@gmayil.com",
      "organizationName": "schoolbase - staging",
      "registrationCategory": null,
      "dob": "2005-06-28",
      "personal_email": "gangzj@gmyai2l.com",
      "phone_number": "012268268268888",
      "primary_nationality": "CN",
      "familyInviteCode": "OGOD49MXV",
      "studentSignInCode": "STN63L7B8W"
    }
  }
  … (truncated — see Toddle docs for full example)
```

### Staff

#### Get Staff

`GET /public/v2/staff`  
Available in: 1.0 and 2.0

Query Parameters

if query parameter is not passed, it will return all the staff of this organisation.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` *(optional)* | {{curriculumProgramId}} | Unique identifier of the curriculum program. |
| `staffIds` *(optional)* | [] String | Comma seperated list of Unique Identifier for Staff |
| `sourceIds` *(optional)* | [] String | Comma seperated list of SourceIds for Staff |

**Example response**

```json
{
    "response": {
        "staff": [
            {
                "id": "386344384867604365",
                "role": "staff",
                "last_name": "PYPT",
                "first_name": "Siddanth",
                "email": "siddanth.nayak+pypt@toddleapp.com",
                "gender": null,
                "profile_image": null,
                "created_at": "2026-05-27T09:44:12.659Z",
                "organization_id": "292502409513549749",
                "phone_number": null,
                "sourced_id": "TD-2XO3NK7LR91P",
                "sisId": null,
                "grades": [
                    {
                        "id": "292502422360691102",
                        "name": "Pre-K"
                    },
                    {
                        "id": "292502422385856927",
                        "name": "K1"
                    }
                ],
                "courses": [
                    {
                        "id": "292503222487101896",
                        "name": "1A Gujarati"
                    },
                    {
                        "id": "292503323624354249",
                        "name": "myp class 1"
                    }
                ],
                "curriculumProgramRoles": [
                    {
                        "curriculumProgramId": "292502417444969657",
                        "curriculumProgramLabel": "Primary Years Programme",
                        "roleId": "292502421387616181",
                        "roleLabel": "Teacher"
                    },
                    {
                        "curriculumProgramId": "292502417444969658",
                        "curriculumProgramLabel": "Middle Years Programme",
                        "roleId": "292502421387616179",
                        "roleLabel": "Non Admin User"
                    }
                ],
                "isArchived": false,
                "organizationName": "Naman homeroom classes test org",
                "displayRole": "Teacher",
                "systemRole": "Teacher"
            }
        ]
    }
}
```

#### Create Staff

`POST /public/v2/staff`  
Available in: 1.0 and 2.0

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | First Name of the staff | Yes |
| middleName | String | Middle Name of the staff | No |
| lastName | String | Last Name of the staff | Yes |
| email | String | Email of the staff | Yes |
| gender | String | Gender of the staff  [ 'M', 'F', 'X' ] | No |
| sourceId | String | Unique Identifier of the staff | No |
| secondaryEmail | String | Secondary email for staff login | No |
| role | String | Designation of staff | No |
| systemRoleId | String | SystemRole of staff | No |

- Here are the list of roles you can assign to a staff : [ 'Visitor', 'Teacher', 'PYP Coordinator', 'Evaluator', 'Other', 'IT Specialist', 'School Administrator' ]
- Default value for role is 'Teacher'

**Example response**

```json
{
    "response": {
        "staff": {
            "id": "299760003684767251",
            "firstName": "Ashwani",
            "middleName": "Ghanghas",
            "lastName": "Ghanghas",
            "email": "ashwani.1112ten@mail.com",
            "gender": "M",
            "sourceId": null,
            "secondaryEmail": null,
            "organizationId": "284888126562778974",
            "displayRole": "Teacher"
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | First Name of the staff | Yes |
| middleName | String | Middle Name of the staff | No |
| lastName | String | Last Name of the staff | Yes |
| email | String | Email of the staff | Yes |
| gender | String | Gender of the staff  [ 'M', 'F', 'X' ] | No |
| sourceId | String | Unique Identifier of the staff | No |
| secondaryEmail | String | Secondary email for staff login | No |
| role | String | Designation of staff | No |
| systemRoleId | String | System Role of staff (ACCOUNT Role) | No |

- To assign a predefined role, use the **`role`** field in the request body.
- To assign a custom role, use the **`systemRoleId`** field in the request body.
- Here are the list of roles you can assign to a staff : [ 'Teacher', 'Other', 'IT Specialist', 'School Administrator' ].
- Default value for role is 'Teacher'
- To fetch the **`systemRoleId`** for custom ACCOUNT-level roles, use the **Get Org Roles API** (found under the *Academics* section).

</details>

#### Archive Staff

`PUT /public/v2/staff/:id/archive`  
Available in: 1.0 and 2.0

Api to arvhive staff using id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{staffId}} | Unique Identifier for Staff |

**Example response**

```json
{
    "response": {
        "staff": {
            "id": 403956,
            "firstName": "Ben",
            "lastName": "Stokes",
            "email": "ben1ten@mail.com",
            "is_archived": true
        }
    }
}
```

#### Unarchive Staff

`PUT /public/v2/staff/:id/unarchive`  
Available in: 1.0 and 2.0

Api to unarchive archived course using staff and course id.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{staffId}} | Unique Identifier for Staff |

**Example response**

```json
{
    "response": {
        "staff": {
            "id": 403956,
            "firstName": "Ben",
            "lastName": "Stokes",
            "email": "ben1ten@mail.com",
            "is_archived": false
        }
    }
}
```

#### Update Staff

`PUT /public/v2/staff/:id`  
Available in: 1.0 and 2.0

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | First Name of the staff | No |
| lastName | String | Last Name of the staff | No |
| email | String | Email of the staff | No |
| gender | String | Gender of the staff (values: M, F, X) | No |
| sourceId | String | Source ID of the staff | No |
| secondaryEmail | String | Secondary email for staff login | No |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{staffId}} | Unique Identifier for Staff |

**Example response**

```json
{
    "response": {
        "staff": {
            "id": 403956,
            "firstName": "Ben",
            "lastName": "Stokes",
            "email": "ben1ten@gmail.com",
            "gender": "M",
            "sourceId": "TD-403956",
            "secondaryEmail": "ben.ten.2@gmail.com"
        }
    }
}
```

#### Profile Image Upload

`PUT /public/v2/staff/:id/profileImageUpload`  
Available in: 1.0 and 2.0

**Description:**  
This API endpoint allows for the upload of a profile image for a specific student by taking a base64-encoded image string in the request body. The uploaded image is added to the staff's profile, replacing any existing profile image.

**Path Parameters:**

- `id` (string): The unique identifier of the staff whose profile image is being updated.

**Request Body:**

- `base64Image` (string): The base64-encoded string representation of the image to be uploaded. The image should be properly encoded and should not exceed the size limits imposed by the server.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | ID | Staff Unique Identity |

**Example request body**

```json
{
    "base64Image" : "Base 64 Image String"
}
```

**Example response**

```json
{
    "response": {
        "staff": {
            "id": 403956,
            "firstName": "Ben",
            "lastName": "Stokes",
            "email": "ben1ten@gmail.com",
            "gender": "M",
            "sourceId": "TD-403956",
            "secondaryEmail": "ben.ten.2@gmail.com"
            "profileImage": "https://s3.ap-southeast-1.amazonaws.com/bucketname/student12345/profile.jpg"
        }
    }
}
```

### Family

#### Create Parent

`POST /public/v2/parents`  
Available in: 1.0 and 2.0

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | The first name of the user | Yes |
| middleName | String | The middle name of the user | No |
| lastName | String | The last name of the user | Yes |
| gender | String | The gender of the user | No |
| email | String | The email address of the user | Yes |
| children | Array [ String ] | An array of child IDs associated with user | Yes |
| relationships | Array [ String ] of Objects | An array of objects, each object containing child ID and relationship to that child ID | No |

###### **Relationships' Input structure:**

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| childId | String | Contains the child ID for whom you want to define relationship | Yes |
| relationship | String | Specifies what relationship you want parent to have with the given child ID | Yes |

**Example response**

```json
{
    "response": {
        "parent": {
            "id": 409321,
            "firstName": "Ramesh",
            "lastName": "Ram",
            "email": "leffo@gmail.com",
            "gender": "M",
            "sourceId": null,
            "secondaryEmail": null
        }
    }
}
```

#### Update Parent

`PUT /public/v2/parents/:id`  
Available in: 1.0 and 2.0

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | The first name of the user | No |
| lastName | String | The last name of the user | No |
| gender | String | The gender of the user | No |
| email | String | The email address of the user | No |
| removedChildren | Array [ String ] | An array of child IDs to be removed from the parent | No |
| addedChildren | Array [ String ] | An array of child IDs to be added to the parent | No |
| relationships | Array [ String ] of Objects | An array of objects, each object containing child ID and relationship to that child ID | No |

###### **Relationships' Input structure:**

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| childId | String | Contains the child ID for whom you want to define relationship | Yes |
| relationship | String | Specifies what relationship you want parent to have with the given child ID | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | {{parentId}} | Unique Identifier for Parent |

**Example response**

```json
{
    "response": {
        "parent": {
            "id": 409321,
            "firstName": "Leo",
            "lastName": "Stark",
            "email": "leoffnnnfe.s@gmail.com",
            "gender": "M",
            "sourceId": null,
            "secondaryEmail": null
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Request Body

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| firstName | String | The first name of the user | No |
| lastName | String | The last name of the user | No |
| gender | String | The gender of the user | No |
| removedChildren | Array [ String ] | An array of child IDs to be removed from the parent | No |
| addedChildren | Array [ String ] | An array of child IDs to be added to the parent | No |
| relationships | Array [ String ] of Objects | An array of objects, each object containing child ID and relationship to that child ID | No |

###### **Relationships' Input structure:**

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| childId | String | Contains the child ID for whom you want to define relationship | Yes |
| relationship | String | Specifies what relationship you want parent to have with the given child ID | Yes |

</details>

#### Get Parents

`GET /public/v2/parents`  
Available in: 1.0 and 2.0

- Api to get parents using parentIds.
- If no parentIds provided, it will return all the parents of the organization.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `parentIds` *(optional)* | [] String | Comma seperated list of Id for parents |

**Example response**

```json
{
    "response": {
        "parents": [
            {
                "id": 409321,
                "firstName": "Leo",
                "lastName": "Stark",
                "email": "leoffnnnfe.s@gmail.com",
                "phoneNumber": null,
                "children": [
                    {
                        "id": "406126",
                        "firstName": "Jon",
                        "lastName": "Stark",
                        "relationship": "Father"
                    }
                ],
            }
        ]
    }
}
```

### Subjects

#### Get Subjects

`GET /public/v2/subjects?curriculumId={{curriculumProgramId}}`  
Available in: 1.0 and 2.0

If curriculumId is passed, it will return all the subjects of that particular curriculum and all subjects which does not belong to any course of this organisation.

if curriculumId is not passed, it will return all the subjects of this organisation.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` | {{curriculumProgramId}} |  |

**Example response**

```json
{
    "response": {
        "subjects": [
            {
                "id": "100396609417785732",
                "name": "Afrikaans A: literature",
                "variants": [
                    {
                        "response_language_id": "100396615038145034",
                        "subject_level_id": "92358471474745641",
                        "subject_level": "SL",
                        "response_language": "Afrikaans"
                    }
                ]
            }
        ]
    }
}
```

#### Get Subject Groups

`GET /public/v2/org-subject-groups/:curriculumId`  
Available in: 1.0 and 2.0

This api returns subject groups with all subjects, and its variants.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumId` | {{curriculumProgramId}} | Unique Identifier for curriculum program |

**Example response**

```json
For MYP subject groups resposne example. 
{
    "response": {
        "subjectGroups": [
            {
                "presetSubjectIds": [
                    {
                        "id": "48917",
                        "name": "MYP Design"
                    },
                    {
                        "id": "1860206451505800",
                        "name": "Design_prod"
                    }
                ],
                "subjectGroupId": "99617136107862453",
                "subjectGroupTitle": "Design",
                "curriculumId": "99617093908955694"
            }
        ]
    }
}

For DP subejct groups resposne example. 
{
    "response": {
      "subjectGroups": [
        {
          "subjectGroupId": "9",
          "subjectGroupTitle": "Studies in language and literature",
          "curriculumId": "92358459462254986",
          "subjects": [
            {
              "subjecttitle": "Afrikaans A: literature",
              "subjectid": 287,
              "subjectvariants": [
                {
                  "subjectlevelId": 63,
                  "responseLanguageIds": [
                    {
                      "type": "RESPONSE_LANGUAGE",
                      "label": "Afrikaans",
                      "response_language_id": 2
                    }
                  ]
                },
                {
                  "subjectlevelId": 64,
                  "responseLanguageIds": [
                    {
                      "type": "RESPONSE_LANGUAGE",
                      "label": "Afrikaans",
                      "response_language_id": 2
                    }
                  ]
                }
              ]
            }
          ]
        }
  … (truncated — see Toddle docs for full example)
```

### Term Grades

#### Get Term Grades

`GET /public/v2/term-grades?curriculumProgramId={{curriculumProgramId}}`  
Available in: 1.0 and 2.0

This API fetches the term grade data for a specific student, including ratings for various subjects for the provided grading period Ids.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | {{curriculumProgramId}} | Unique Identifier for CurriculumProgram |
| `academicYearId` *(optional)* | {{academicYearId}} | Unique Identifier for the Academic Year. Defaults to the current academic year. |
| `cursor` *(optional)* | <cursor> | Pass the endCursor value received in the previous response to get the next set of entries beyond that cursor. Not required in the first API call |
| `count` *(optional)* | <count>  | The number of entries per page. Default is 100. |
| `criteriaType` *(optional)* | {{criteriaType}} | FINAL\_SCORE, FINAL\_GRADE, IB\_DEFINED, LOCAL\_GRADE, GRADE\_SCALE. Use FINAL\_SCORE for term overall score, FINAL\_GRADE for Term overall grade, IB\_DEFINED for MYP criteria scores, LOCAL\_GRADE for local grades, GRADE\_SCALE for custom created grades. |
| `gradingPeriodId` *(optional)* | {{gradingPeriodId}} | Unique Identifier for Grading Period |
| `showCategoryDetails` *(optional)* | true | It will show the Category Score Details [ when the criteriaType is FINAL\_SCORE ] |
| `studentId` *(optional)* | Integer | Unique identifier for the student. |

**Example response**

```json
{
    "response": {
        "totalCount": 37,
        "edges": [
            {
                "id": "289636821975972557",
                "name": "Gregory Stanfield",
                "yearGroup": "Batch of 2026",
                "ratings": []
            },
            {
                "id": "289636821980166862",
                "name": "sarah diaz",
                "yearGroup": "Batch of 2037",
                "ratings": [
                    {
                        "subjectId": null,
                        "subjectName": null,
                        "teacherCourseId": "289636765021514344",
                        "teacherCourseTitle": "AP European History",
                        "courseIds": [
                            {
                                "id": "289636807274931630",
                                "name": "AP European History - 1"
                            },
                            {
                                "id": "289636807325263279",
                                "name": "AP European History - 1"
                            }
                        ],
                        "gradingPeriodId": "285771587133639826",
                        "score": "33",
                        "academicCriteriaSetLabel": "Overall score",
                        "academicCriteriaSetId": "288442611285363959",
                        "academicCriteriaSetType": "FINAL_SCORE",
                        "criteriaLabel": null,
                        "gradeLevelId": "284899893732968649",
                        "criteriaValueId": null,
                        "criteriaValueLabel": null
                    }
                ]
            },
            {
                "id": "289636821996944079",
                "name": "allan border",
                "yearGroup": "Batch of 2039",
                "ratings": []
            },
            {
                "id": "289636822022109904",
                "name": "Andrew Jeffs",
                "yearGroup": "Batch of 2026",
                "ratings": []
            },
            {
                "id": "289636822034692817",
                "name": "Joseph Cox",
                "yearGroup": "Batch of 2026",
                "ratings": [
                    {
  … (truncated — see Toddle docs for full example)
```

#### Create Term Grades

`POST /public/v2/term-grades`  
Available in: 1.0 and 2.0

**Description**  
This API allows the upserting of ratings for students.\*\*

- Use **subjectId** for *Subject-Based Grading*.
- Use **teacherCourseId** for *Course-Based Grading*.
- To post an **overall score**, only include `postedGrade` (omit `gradeScaleId` and `criteriaType`).
- To post a **grade**, set `criteriaType` to `GRADE_SCALE`, include `gradeScaleId` (from **GET Grade Scale**), and use the grade abbreviation in `postedGrade`.

Request Body\*\*

| Field | Type | **Required** | Description |
| --- | --- | --- | --- |
| studentId | string | Yes | Unique identifier of the student. |
| gradingPeriodId | string | Yes | Unique identifier of the grading period. |
| criteriaType | string | No | GRADE\_SCALE |
| gradeScaleId | string | No | Custom Grade Scale Id |
| postedGrade | string | Yes | The grade to be posted. |
| curriculumProgramId | string | Yes | Unique identifier of the curriculum program. |
| subjectId | string | No [ for subject based grading ] | Unique identifier of the subject. |
| teacherCourseId | string | No [ for course based grading ] | Unique identifier of the teacher Course. |
| academicYearId | string | Yes | Unique identifier of the academic year, default value is current academic year. |

**Example request body**

```json
{
  "studentId": "289636822508649188",
  "gradingPeriodId": "285771587133639826",
  "criteriaType": "GRADE_SCALE",
  "gradeScaleId": "305559363186073091",
  "postedGrade": "3",
  "curriculumProgramId": "284899890109094778",
  "teacherCourseId": "289636765587745454",
  "academicYearId": "284898051544333908"
}
```

**Example response**

```json
{
    "response": {
        "gradebook": [
            {
                "id": "305849972115388757",
                "studentId": "302614477310802906",
                "subjectId": "284899892323693713",
                "teacherCourseId": null,
                "academicCriteriaSetId": "285172519344815899",
                "criteriaType": "GRADE_SCALE",
                "value": "F",
                "gradingPeriodId": "289627017530313962"
            }
        ]
    }
}
```

#### Get Grade Scale

`GET /public/v2/grade-scale?curriculumProgramId={{curriculumProgramId}}`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | {{curriculumProgramId}} | filter to get curriculum Grade Scales. |

**Example response**

```json
{
    "response": {
        "gradeScales": [
            {
                "gradeScaleId": "302219651310423584",
                "gradeScaleLabel": "Grades 1 to 10",
                "scaleType": "REGULAR",
                "valueType": "NUMERIC",
                "criteriaType": "GRADE_SCALE",
                "values": [
                    {
                        "gradeValueId": "302219651499172616",
                        "abbreviation": "10",
                        "label": "10"
                    },
                    {
                        "gradeValueId": "302219651499172615",
                        "abbreviation": "9",
                        "label": "9"
                    },
                    {
                        "gradeValueId": "302219651528532745",
                        "abbreviation": "8",
                        "label": "8"
                    },
                    {
                        "gradeValueId": "302219651536921354",
                        "abbreviation": "7",
                        "label": "7"
                    },
                    {
                        "gradeValueId": "302219651545309963",
                        "abbreviation": "6",
                        "label": "6"
                    },
                    {
                        "gradeValueId": "302219651562087181",
                        "abbreviation": "5",
                        "label": "5"
                    },
                    {
                        "gradeValueId": "302219651562087180",
                        "abbreviation": "4",
                        "label": "4"
                    },
                    {
                        "gradeValueId": "302219651578864398",
                        "abbreviation": "3",
                        "label": "3"
                    },
                    {
                        "gradeValueId": "302219651591447311",
                        "abbreviation": "2",
                        "label": "2"
                    },
                    {
                        "gradeValueId": "302219651599835920",
                        "abbreviation": "1",
                        "label": "1"
                    }
  … (truncated — see Toddle docs for full example)
```

### Gradebook

#### Progress Summary

`GET /public/v2/progress-summary?curriculumProgramId=284899890096511865&ratingType=AssignmentRatings`  
Available in: 1.0 and 2.0

| Field Name | Data Type | Description | Required | **Example** |
| --- | --- | --- | --- | --- |
| cursor | String | Pass the endCursor value received in the previous response to get the next set of entries beyond that cursor | No | eyJzdHVkZW50X2lkIjoiMjc3NjM2ODI4NDg2NDQ0MzE0Iiwic291cmNlX2lkIjoiMzMwMDk4MDM2NDg1MTMwMjkzIn0= |
| academicYearId | Integer | Returns entries published in the specified academic year. Defaults to the current academic year if not provided. | No | 284899890096511865 |
| count | Integer | Number of rows to return. Maximum value set to 4000 (this can change in future)  default: 4000 | No | 1000 |
| gradingPeriodId | Integer | Unique Identifier of grading period | No | 28489989009658879 |
| studentIds | Array of Integers | Comma separated unique Identifier of students | No | 28890096588794899, 28489989658879009 |
| sourceTitle | String | Unique Identifier of source title | No | "the main chapter" |
| ratingType | String | Unique Identifier of rating type.  Use any of the following: ProgressReportRatings, ObservationRatings, PlannerElementRatings, AssignmentRatings, ProjectReportRatings | Yes | AssignmentRatings |
| curriculumProgramId | Integer | Unique Identifier of curriculum program | Yes | 28489989009690880 |
| fromDate | String | Return entries published after the date specified  format: “yyyy-mm-dd” | No | 2025-08-01 |
| toDate | String | Return entries published before the date specified  format: “yyyy-mm-dd” | No | 2025-09-01 |

| ratingType | **Description** |
| --- | --- |
| **ProgressReportRatings** | Returns the ratings from **Student Progress Reports**, grouped under the **Progress Report Sets** configured in the **Reporting Setup** section. |
| **PlannerElementRatings** | Returns the ratings for **Learning Goals** attached to **Class Assignments**. |
| **AssignmentRatings** | Returns the ratings for **SCORE assessment tool types** attached to **Class Assignments**. |
| **ObservationRatings** | Returns the ratings recorded for **Observations** under the **Learning Goals** or **Subject Standards** tabs in the **Class Gradebook**. |
| **ProjectReportRatings** | Returns the ratings from **Personal Projects** and **Community Projects**. |

##### **Limitations**

###### **Reports**

- UBD Overall score might not be visible based on the configuration of the template.
- Cumulative Term ratings will not be visible in the API output.
- Ratings from unlocked reports will not be present as part of the open API output.

###### **Assessment Learning Goals**

- PYP Learning goal ratings like Subject Standards, ATLs, etc are not covered.
- If an assessment is not linked with a term, its ratings will not be present as part of the output.
- Only the ratings from assessments which are marked as completed will be part of the output.

###### **Project Ratings**

- While ratings from Personal and Community Projects are covered as part of the output, ratings from Service as Actions are not part of the API output.
- Ratings from Community Projects that are configured as "Individually assessed" are not yet supported as part of the API Output.

###### **Worksheets**

- Ratings of worksheet assessments are not the part of API output.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | 284899890096511865 | Unique Identifier of curriculumProgram |
| `ratingType` | AssignmentRatings | Use any of the following: ProgressReportRatings, ObservationRatings, PlannerElementRatings, AssignmentRatings, ProjectReportRatings |
| `sourceTitle` *(optional)* | "The Sound" | Unique Identifier of the source title |
| `gradingPeriodId` *(optional)* | 284899890096511865 | Unique Identifier of the grading period |
| `studentIds` *(optional)* | ["308079433099517259"] | Unique identifier for the students |
| `cursor` *(optional)* | eyJwdWJsaXNoZWRfYXQiOiIyMDI1LTEwLTA4IDEwOjU4OjIzLjI1MDQxOCIsImlkIjoiMzAyNjUxND | EndCursor of the previous paginated page. |
| `academicYearId` *(optional)* | 284899890096511865 | Unique Identifier of the academic year. |
| `fromDate` *(optional)* | 2025-08-01 | Return entries published after the date specified. Format: “yyyy-mm-dd” |
| `toDate` *(optional)* | 2025-09-01 | Return entries published before the date specified. Format: “yyyy-mm-dd” |

**Example response**

```json
{
    "response": {
        "totalCount": 20,
        "edges": [
            {
                "org_id": "284898051347201887",
                "org_name": "N7 Academy",
                "curr_prog_id": "284899890096511865",
                "curr_prog_title": "N7 Subjects",
                "acad_year_id": "284898051544333908",
                "acad_year_title": "2025-2026",
                "term_id": "289627017530313962",
                "term_name": "Term 1",
                "due_date": "2025-10-08 08:30",
                "grade_id": "284899892134938801",
                "grade_name": "Play Group",
                "subject_id": "284899892323693714",
                "subject_name": "Mathematics",
                "subject_title": "Mathematics",
                "class_id": "302614129628159881",
                "class_sourced_id": "1 no.",
                "class_name": "English 1A",
                "class_title": "English 1A",
                "student_id": "302614477310802906",
                "student_fname": "Andrew",
                "student_lname": "Clark",
                "is_imported": false,
                "published_at": "2025-10-08 10:58:23.250418",
                "updated_at": "2025-10-08 10:58:20.513011",
                "id": "302651443561639795",
                "source_id": "302614815765964822",
                "source_type": "CLASS_ASSIGNMENT",
                "source_title": "Test1 cvmku cvbnm,",
                "assignment_id": "302614815707249479",
                "assmt_score_category_id": null,
                "assmt_score_category": null,
                "assmt_max_score": "100",
                "assmt_tool_type": "SCORE",
                "assmt_tool_id": "302651355728714335",
                "assessment_type": "fmt",
                "assmt_tool_title": "Score",
                "evaluated_element_id": "302614815765964822",
                "evaluated_element_type": "CLASS_ASSIGNMENT",
                "evaluated_element_hierarchy_level": null,
                "evaluated_element_title": "Test1 cvmku cvbnm,",
                "value_id": null,
                "value": "90",
                "primary_subject_teachers": []
            },
            {
                "org_id": "284898051347201887",
                "org_name": "N7 Academy",
                "curr_prog_id": "284899890096511865",
                "curr_prog_title": "N7 Subjects",
                "acad_year_id": "284898051544333908",
                "acad_year_title": "2025-2026",
                "term_id": "289627017530313962",
                "term_name": "Term 1",
                "due_date": "2025-10-08 08:30",
                "grade_id": "284899892134938801",
  … (truncated — see Toddle docs for full example)
```

#### Get Student Project Ratings

`GET /public/v2/student-project-ratings?curriculumProgramId=String`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Unique identifier of the curriuclum program. |
| `academicYearId` *(optional)* | String | Unique identifier of the academic year (defaults to current academic year) |
| `studentIds` *(optional)* | String | Filter grades by student ids (pass comma separated ids) |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
  "response": {
    "totalCount": 1,
    "edges": [
      {
        "studentId": "353835437929805463",
        "studentName": "Manish Student",
        "ratings": [
          {
            "subjectId": null,
            "subjectName": null,
            "projectId": "353835607752970914",
            "projectTitle": "Personal project",
            "assmtToolId": "304477628503431626",
            "assmtToolType": "CRITERIA_RUBRIC",
            "assmtToolTitle": "Achievement level",
            "evaluatedElementType": "MYP_CRITERION",
            "evaluatedElementId": "304477580570920513",
            "evaluatedElementTitle": "Criterion A: Planning",
            "evaluatedElementHierarchyLevel": null,
            "valueId": "304477628507635640",
            "value": "7",
            "publishedAt": "2026-04-09 11:27:31.806343",
            "updatedAt": "2026-04-09 11:27:31.806343"
          },
          {
            "subjectId": null,
            "subjectName": null,
            "projectId": "353835607752970914",
            "projectTitle": "Personal project",
            "assmtToolId": "304477628503431626",
            "assmtToolType": "CRITERIA_RUBRIC",
            "assmtToolTitle": "Achievement level",
            "evaluatedElementType": "MYP_CRITERION",
            "evaluatedElementId": "304477580579309122",
            "evaluatedElementTitle": "Criterion B: Applying skills",
            "evaluatedElementHierarchyLevel": null,
            "valueId": "304477628507635640",
            "value": "7",
            "publishedAt": "2026-04-09 11:27:34.030827",
            "updatedAt": "2026-04-09 11:27:34.031171"
          }
        ]
      }
    ],
    "pageInfo": {
      "hasNextPage": false,
      "hasPreviousPage": false,
      "startCursor": "eyJpZCI6IjM1MzgzNTQzNzkyOTgwNTQ2MyJ9",
      "endCursor": "eyJpZCI6IjMwNDQ4MzAyNDY4NTIzNzU1OCJ9"
    }
  }
}
```

#### Get Student Observation Ratings

`GET /public/v2/student-observation-ratings`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` *(optional)* | String | Unique identifier of the curriuclum program. |
| `academicYearId` *(optional)* | String | Unique identifier of the academic year (defaults to current academic year) |
| `gradingPeriodId` *(optional)* | String | Unique identifier of the grading period. |
| `studentIds` *(optional)* | String | Filter grades by student ids (pass comma separated ids) |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "totalCount": 41,
    "edges": [
        {
            "studentId": "289636821975972557",
            "studentName": "Gregory Stanfield",
            "ratings": []
        },
        {
            "studentId": "289636821980166862",
            "studentName": "sarah diaz",
            "ratings": []
        },
        {
            "studentId": "289636821996944079",
            "studentName": "allan border",
            "ratings": []
        },
        {
            "studentId": "289636822055664338",
            "studentName": "Georgia Aftisse",
            "ratings": []
        },
        {
            "studentId": "289636822085024467",
            "studentName": "August Edwards",
            "ratings": []
        },
        {
            "studentId": "289636822034692817",
            "studentName": "Joseph Cox",
            "ratings": []
        },
        {
            "studentId": "289636822277962454",
            "studentName": "Charlotte Wears",
            "ratings": []
        },
        {
            "studentId": "289636822282156759",
            "studentName": "Barrett Anderson",
            "ratings": []
        },
        {
            "studentId": "289636822282156760",
            "studentName": "Marc Cashin",
            "ratings": []
        },
        {
            "studentId": "289636822206659284",
            "studentName": "Alexandra Fike",
            "ratings": [
                {
                    "subjectId": null,
                    "subjectName": null,
                    "teacherCourseId": "289636765587745454",
                    "teacherCourseName": "20th Century Propaganda",
                    "assmtToolId": "305559363186073091",
                    "assmtToolType": "GRADE_SCALE",
                    "assmtToolTitle": "Grades A to H",
  … (truncated — see Toddle docs for full example)
```

### Timetable

#### Get Timetable Slots

`GET /public/v2/timetable-slots`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `count` *(optional)* | Integer | Number of slots to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |
| `curriculumIds` *(optional)* | [] String (Required) | Comma seperated unique Identifiers for curriculums |
| `academicYearId` *(optional)* | String (Required) | Unique identifier for academic year |
| `startDate` *(optional)* | String (Required) | String containing startDate in the format "YYYY-MM-DD". |
| `endDate` *(optional)* | String (Required) | String containing endDate in the format "YYYY-MM-DD". |
| `courseIds` *(optional)* | [] String | Array of courseIDs (string), if passed, it will return all the timetable-slots for those courses. |

**Example response**

```json
{
    "response": {
        "totalCount": 26,
        "edges": [
            {
                "periodId": "16797",
                "courseId": "34852",
                "weekday": 2,
                "rotationDayId": null,
                "staffIds": [
                    "24452",
                    "14852"
                ],
                "location": "",
                "subjectInfo": "English",
                "startTime": "09:00:00",
                "endTime": "09:45:00",
                "curriculumProgramId": "2965",
                "date": "2024-12-31",
                "routineId": "132",
                "cursor": "eyJpZCI6IjExNTIxODk1NTA1NTkyNzU5NCIsImRhdGUiOiIyMDI0LTEyL"
            },
            {
                "periodId": "4700061380380114",
                "courseId": "34852",
                "weekday": 2,
                "rotationDayId": null,
                "staffIds": [
                    "24452",
                    "14852"
                ],
                "location": "",
                "subjectInfo": "Science",
                "startTime": "10:30:00",
                "endTime": "11:15:00",
                "curriculumProgramId": "2965",
                "date": "2024-12-24",
                "routineId": "132",
                "cursor": "eyJpZCI6IjExNTIxODk1NTA1NTkyNzU5NSIsImRhdGUiOiIyMDI0LTEyLTI"
            },
            {
                "periodId": "4700061380380114",
                "courseId": "34852",
                "weekday": 2,
                "rotationDayId": null,
                "staffIds": [
                    "24452",
                    "14852"
                ],
                "location": "",
                "subjectInfo": "Maths",
                "startTime": "10:30:00",
                "endTime": "11:15:00",
                "curriculumProgramId": "2965",
                "date": "2024-12-31",
                "routineId": "132",
                "cursor": "eyJpZCI6IjExNTIxODk1NTA1NTkyNzU5NSIsImRhd"
            },
            {
                "periodId": "4700061380380114",
  … (truncated — see Toddle docs for full example)
```

#### Create Period

`POST /public/v2/period`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP POST request to create a new period.  
Request Body for the same is as follows:

| Field | Type | Description | **Is Required ?** |
| --- | --- | --- | --- |
| label | string | Unique name given to a period. | Yes |
| abbreviation | string | Short abbreviation given to the period. | Yes |
| type | string | Type of period to be created. | Yes |
| curriculumId | string | Unique identifier of the curriculum program. | Yes |
| academicYearId | string | Unique identifier of the academic year. | Yes |

**Example request body**

```json
{
    "label": "String!",
    "type": "String!",
    "abbreviation": "String!",
    "curriculumId": "String!",
    "academicYearId": "String!"
}
```

**Example response**

```json
{
    "response": {
        "period": {
            "id": "135911876696475302",
            "label": "Test Period",
            "abbreviation": "MP",
            "type": "REGULAR",
            "organizationId": "12499",
            "curriculumId": "14923",
            "academicYearId": "20589"
        }
    }
}
```

#### Update Period

`PUT /public/v2/period/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP PUT request to update an existing period.

Request Body for the same is as follows:  
- Pass either the updated value or the existnig value.

| Field | Type | Description | **Is Required ?** |
| --- | --- | --- | --- |
| label | string | Unique name given to a period. | Yes |
| abbreviation | string | Short abbreviation given to the period. | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | unique identifier of the period to be updated (Required) |

**Example request body**

```json
{
    "label": "String!",
    "abbreviation": "String!"
}
```

**Example response**

```json
{
    "response": {
        "period": {
            "id": "135911876696475302",
            "label": "testperiod -2",
            "abbreviation": "MP",
            "type": "REGULAR"
        }
    }
}
```

#### Delete Period

`DELETE /public/v2/period/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP DELETE request to delete the existing period.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | unique identifier of the period to be deleted (Required) |

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Get Periods

`GET /public/v2/periods`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to retrieve a list of periods. The request includes query parameters for curriculumIds, academicYearIds, count, and cursor.

###### Request Parameters

- `curriculumIds` (optional) : A comma-separated list of curriculum IDs.
- `academicYearIds` (required): A comma-separated list of academic year IDs.
- `count` (optional): The number of periods to retrieve. (default 25)
- `cursor`: A cursor for pagination.

###### Response

The response will include the list of periods based on the provided query parameters.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumIds` *(optional)* | [] String | Comma seperated unique Identifiers for curriculums |
| `academicYearIds` *(optional)* | [] String | Comma seperated unique Identifiers for academic years |
| `count` *(optional)* | Integer | Number of periods to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |

**Example response**

```json
{
    "response": {
        "totalCount": 32,
        "edges": [
            {
                "id": 32382832,
                "label": "Period 1",
                "abbreviation": "P1",
                "sourceId": "TDP-32382832",
                "type": "REGULAR",
                "academicYearId": 67632748,
                "curriculumId": 82327123
            },
            {
                "id": 98283732,
                "label": "Lunch",
                "abbreviation": "Lu",
                "sourceId": "TDP-98283732",
                "type": "BREAK",
                "academicYearId": 98273582,
                "curriculumId": 56725352
            }
        ],
        "pageInfo": {
            "hasNextPage": true,
            "hasPreviousPage": false,
            "startCursor": null,
            "endCursor": "eyJjdXJzb3IiOiJrdW1hciI"
        }
    }
}
```

#### Get Period

`GET /public/v2/periods/:periodId`  
Available in: 1.0 and 2.0

##### Get Period by ID

This endpoint retrieves information about a specific period identified by its unique ID.

###### Request

###### Request Path Parameters

- `periodId` (Required): The unique ID of the period.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `periodId` |  | The unique ID of the period. |

**Example response**

```json
{
 "response": {
   "period": {
     "id": 98283732,
     "label": "Lunch",
     "abbreviation": "Lu",
     "sourceId": "TDP-98283732",
     "type": "BREAK",
     "academicYearId": 98273582,
     "curriculumId": 56725352
   }
 }
}
```

#### Create Bell Schedule

`POST /public/v2/bell-schedule`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP POST request to create a new bell schedule.  
Request Body for the same is as follows:

| Field | Type | Description | **Is Required ?** |
| --- | --- | --- | --- |
| label | string | Unique name given to a period. | Yes |
| curriculumId | string | Unique identifier of the curriculum program. | Yes |
| academicYearId | string | Unique identifier of the academic year. | Yes |
| periods | Array | List of periods with startTime and endTime | Yes |

**Structure of Periods**

| Field | Type | Description | **Is Required ?** |
| --- | --- | --- | --- |
| startTime | string | Starting time of the period (00:00:00) | Yes |
| endTime | string | Ending time of the period (00:00:00) | Yes |
| periodId | string | Unique identifier of the period | Yes |

**Example request body**

```json
{
 "label": "String!",
 "curriculumId": "String!",
 "academicYearId": "String!",
 "periods": [
   {
     "startTime": "String!",
     "endTime": "String!",
     "periodId": "String!"
   },
   {
     "startTime": "String!",
     "endTime": "String!",
     "periodId": "String!"
   }
 ]
}
```

**Example response**

```json
{
    "response": {
        "isSuccess": true,
        "id": "135937124233905814",
        "label": "openAPI2.0"
    }
}
```

#### Update Bell Schedule

`PUT /public/v2/bell-schedule/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP PUT request to update an existing bell schedule.  
Request Body for the same is as follows:

- Pass either the updated value or the existnig value.

| Field | Type | Description | **Is Required ?** |
| --- | --- | --- | --- |
| label | string | Unique name given to a period. | Yes |
| periods | Array | List of periods with startTime and endTime | Yes |

**Structure of Periods**

| Field | Type | Description | **Is Required ?** |
| --- | --- | --- | --- |
| startTime | string | Starting time of the period (00:00:00) | Yes |
| endTime | string | Ending time of the period (00:00:00) | Yes |
| periodId | string | Unique identifier of the period | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | unique identifier of the Bell Schedule to be updated (Required) |

**Example request body**

```json
{
 "label": "String!",
 "periods": [
   {
     "startTime": "String!",
     "endTime": "String!",
     "periodId": "String!"
   },
   {
     "startTime": "String!",
     "endTime": "String!",
     "periodId": "String!"
   }
 ]
}
```

**Example response**

```json
{
    "response": {
        "isSuccess": true,
        "id": "134834882273609331",
        "label": "Bell-schedule label"
    }
}
```

#### Delete Bell Schedule

`DELETE /public/v2/bell-schedule/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP DELETE request to delete the existing bell schedule by its unique identifier.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | unique identifier of the Bell Schedule to be deleted. (Required) |

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Get Bell Schedule By Id

`GET /public/v2/bell-schedule/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to retrieve a bell schedule by it's unique identifier.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | unique identifier of the Bell Schedule. (Required) |

**Example response**

```json
{
    "response": {
        "bellSchedule": {
            "id": "134834882273609331",
            "label": "Updated BS",
            "curriculumId": "14923",
            "academicYearId": "20589",
            "periods": [
                {
                    "periodId": 15992,
                    "startTime": "08:00:00",
                    "endTime": "08:30:00"
                },
                {
                    "periodId": 15997,
                    "startTime": "09:00:00",
                    "endTime": "09:45:00"
                }
            ]
        }
    }
}
```

#### Get Bell Schedule

`GET /public/v2/bell-schedule?curriculumIds=[] String&academicYearIds=[] String&count=Integer&cursor=String`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to retrieve a list of bell schedule. The request includes query parameters for curriculumIds, academicYearIds, count, and cursor.

**Request Parameters**

- `curriculumIds` (Optional): A comma-separated list of curriculum IDs.
- `academicYearIds` (Required): A comma-separated list of academic year IDs.
- `count` (Optional): The number of bell schedule to retrieve. (default 25)
- `cursor`: A cursor for pagination.

**Response**  
The response will include the list of bell schedule based on the provided query parameters.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumIds` | [] String | Comma seperated unique Identifiers for curriculums (Optional) |
| `academicYearIds` | [] String | Comma seperated unique Identifiers for academic years (Required) |
| `count` | Integer | Number of bell schedule to return (Optional) |
| `cursor` | String | Previous response endCursor to get next page |

**Example response**

```json
{
    "response": {
        "totalCount": 29,
        "bellSchedules": [
            {
                "id": "34",
                "label": "Regular",
                "curriculumId": "14923",
                "academicYearId": "20589",
                "periodSet": [
                    {
                        "periodId": 15997,
                        "startTime": "00:30:00",
                        "endTime": "01:00:00"
                    },
                    {
                        "periodId": 15998,
                        "startTime": "01:00:00",
                        "endTime": "02:00:00"
                    },
                    {
                        "periodId": 15999,
                        "startTime": "02:00:00",
                        "endTime": "03:00:00"
                    },
                    {
                        "periodId": 16000,
                        "startTime": "03:00:00",
                        "endTime": "04:00:00"
                    },
                    {
                        "periodId": 16001,
                        "startTime": "04:00:00",
                        "endTime": "05:00:00"
                    },
                    {
                        "periodId": 16922,
                        "startTime": "05:00:00",
                        "endTime": "06:00:00"
                    },
                    {
                        "periodId": 5015488451053071,
                        "startTime": "06:00:00",
                        "endTime": "07:00:00"
                    },
                    {
                        "periodId": "44226694734679803",
                        "startTime": "10:00:00",
                        "endTime": "11:00:00"
                    },
                    {
                        "periodId": "44226737566912252",
                        "startTime": "11:00:00",
                        "endTime": "12:00:00"
                    },
                    {
                        "periodId": "44226764142022397",
                        "startTime": "12:00:00",
                        "endTime": "12:45:00"
                    },
  … (truncated — see Toddle docs for full example)
```

#### Create Routine

`POST http://localhost:3001/public/v2/routine`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP POST request to create a new routine.

Request Body for the same is as follows:

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| label | String | The label for the request | Yes |
| gradeIds | Array of Strings | List of grade IDs | Yes |
| routineMode | String | The routine mode  (Rotation Cycle or Operational Days) | Yes |
| rotationDays | Array | List of rotation days (optional)  *( Required only where routine mode is Rotation Cycle)* | No |
| startDate | String | The start date (required) | Yes |
| endDate | String | The end date | Yes |
| curriculumId | String | Unique identifier of the curriculum | Yes |
| academicYearId | String | Unique identifier of the academic year | Yes |
| countHolidayAsRotationDay | Boolean | Whether to count holidays as rotation days | Yes |
| dayPatterns | Array | List of day patterns *(Required only where routine mode is Rotation Cycle)* | No |
| bellScheduleMap | Array | List of bell schedules | Yes |

**Structure of rotationDays**

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| label | String | label of rotation day | Yes |
| abbreviation | String | short abbreviation given to rotation day label | Yes |

**Structure of dayPatterns**

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| rotationDay | String | Rotation day label | Yes |
| isStartCycle | Boolean | specifies the start of the cycle | No |

**Structure of bellScheduleMap (In case where routine mode is Rotation Cycle)**

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| rotationDay | String | Rotation day label | Yes |
| bellScheduleId | String | Unique identifier of the Bell Schedule | Yes |

###### Structure of bellScheduleMap (In case where routine mode is Operational Days)

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| weekday | Integer | Weekday number of the organisation operational day | Yes |
| bellScheduleId | String | Unique identifier of the Bell Schedule | Yes |

**Example request body**

```json
{
    "label": "String!",
    "gradeIds": [
        "String!"
    ],
    "routineMode": "String!",
    "rotationDays": [ // incase of rotation_cycle only
        {
            "label": "String!",
            "abbreviation": "String!"
        }
    ],
    "startDate": "String!",
    "endDate": "String!",
    "curriculumId": "String!",
    "academicYearId": "String!",
    "countHolidayAsRotationDay": "Boolean!",
    "dayPatterns": [ // incase of rotation_cycle only
        {
            "rotationDay": "String!",
            "isStartCycle": "Boolean"
        },
        {
            "rotationDay": "String!",
            "isStartCycle": "Boolean"
        }
    ],
    "bellScheduleMap": [
        {
            "rotationDay": "Integer", // weekday: incase of operational_days
            "bellScheduleId": "String!"
        }
    ]
}
```

**Example response**

```json
{
    "response": {
        "routine": {
            "id": "135967186786190632",
            "label": "routine_label",
            "routineMode": "ROTATION_CYCLE",
            "dayPatternType": "INDEPENDENT_OF_WEEKDAYS",
            "countHolidayAsRotationDay": false,
            "startDate": "2023-04-01",
            "endDate": "2023-04-03",
            "rotationDays": [
                {
                    "id": "135967195854278209",
                    "label": "Day 1",
                    "abbreviation": "1"
                },
                {
                    "id": "135967195963330114",
                    "label": "Day 2",
                    "abbreviation": "2"
                }
            ]
        }
    }
}
```

#### Update Routine

`POST http://localhost:3001/public/v2/routine/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP POST request to create a new routine.

Request Body for the same is as follows:

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| label | String | The label for the request | Yes |
| gradeIds | Array of Strings | List of grade IDs | Yes |
| routineMode | String | The routine mode  (Rotation Cycle / Opertional Days) | Yes |
| rotationDays | Array | List of rotation days (optional)  (Required only where routine mode is Rotation Cycle) | No |
| startDate | String | The start date | Yes |
| endDate | String | The end date | Yes |
| countHolidayAsRotationDay | Boolean | Whether to count holidays as rotation days | Yes |
| dayPatterns | Array | List of day patterns (optional)  (Required only where routine mode is Rotation Cycle) | No |
| bellScheduleMap | Array | List of bell schedules | Yes |

**Structure of rotationDays**

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| id | String | ID of rotation day | Yes |
| label | String | label of rotation day | Yes |
| abbreviation | String | short abbreviation given to rotation day label | Yes |

**Structure of dayPatterns**

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| rotationDayId | String | Rotation day Id | Yes |
| isStartCycle | Boolean | specifies the start of the cycle.  (Default: false) | No |

**Structure of bellScheduleMap (In case where routine mode is Rotation Cycle)**

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| rotationDayId | String | Rotation day Id | Yes |
| bellScheduleId | String | List of grade IDs | Yes |

###### Structure of bellScheduleMap (In case where routine mode is Operational Days)

| Field | Type | Description | Is Required ? |
| --- | --- | --- | --- |
| weekday | Integer | weekday number of the organisation operational day | Yes |
| bellScheduleId | String | List of grade IDs | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique id of the routine to be updated. (Required) |

**Example response**

```json
{
    "response": {
        "routine": {
            "id": "134498390531638563",
            "label": "p906",
            "routineMode": "ROTATION_CYCLE",
            "dayPatternType": "INDEPENDENT_OF_WEEKDAYS",
            "countHolidayAsRotationDay": true,
            "startDate": "2023-11-28",
            "endDate": "2023-11-30"
        }
    }
}
```

#### Delete Routine

`DELETE /public/v2/routine/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP DELETE request to delete the existing routine.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | unique identifier of the routine to be deleted. (Required) |

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Get Routine

`GET /public/v2/routine/:routineId`  
Available in: 1.0 and 2.0

This endpoint retrieves information about a specific routine identified by the routine Id parameter.

###### Request

###### Request Path Parameters

- `routineId` (Required): The unique ID of the routine.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `routineId` | <routineId> | Unique identifier for a specific routine (Required) |

**Example response**

```json
{
    "response": {
        "routine": {
            "id": "195",
            "curriculumProgramId": "2965",
            "academicYearId": "3913",
            "label": "Test routine",
            "routineMode": "ROTATION_CYCLE",
            "dayPatternType": "DEPENDENT_OF_WEEKDAYS",
            "countHolidayAsRotationDay": false,
            "validity": {
                "startDate": "2023-07-14",
                "endDate": "2024-06-01"
            },
            "rotationDays": [
                {
                    "id": "823",
                    "label": "Day 1"
                },
                {
                    "id": "824",
                    "label": "Day 2"
                },
                {
                    "id": "825",
                    "label": "Day 3"
                },
                {
                    "id": "826",
                    "label": "Day 4"
                },
                {
                    "id": "827",
                    "label": "Day 5"
                }
            ],
            "dayPatterns": [
                {
                    "id": "21142878088593628",
                    "relation": "CYCLES",
                    "rotationDays": [
                        {
                            "id": 823,
                            "isStartCycle": true
                        },
                        {
                            "id": 824,
                            "isStartCycle": false
                        }
                    ]
                },
                {
                    "id": "26136148321501423",
                    "relation": "CYCLES",
                    "rotationDays": [
                        {
                            "id": 823,
                            "isStartCycle": true
                        },
                        {
  … (truncated — see Toddle docs for full example)
```

#### Get Routines

`GET /public/v2/routines`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to retrieve a list of routines for the specified curriculum and academic year.

###### Request

###### Query Parameters

- `curriculumIds` (Optional): A comma-separated list of curriculum IDs to filter the routines.
- `academicYearIds` (Required): A comma-separated list of academic year IDs to filter the routines.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumIds` *(optional)* | [] String | Comma seperated unique Identifiers for curriculums (Optional) |
| `academicYearIds` *(optional)* | [] String | Comma seperated unique Identifiers for academic years (Required) |

**Example response**

```json
{
    "response": {
        "routines": [
            {
                "id": "109",
                "label": "test",
                "curriculumProgramId": "2965",
                "academicYearId": "3913",
                "routineMode": "OPERATIONAL_DAYS",
                "validity": {
                    "startDate": "2025-01-14",
                    "endDate": "2026-02-11"
                },
                "dayPatternType": null,
                "countHolidayAsRotationDay": false
            },
            {
                "id": "114",
                "label": "Grade 2 routine edit",
                "curriculumProgramId": "2965",
                "academicYearId": "3913",
                "routineMode": "ROTATION_CYCLE",
                "validity": {
                    "startDate": "2026-12-23",
                    "endDate": "2027-02-01"
                },
                "dayPatternType": "INDEPENDENT_OF_WEEKDAYS",
                "countHolidayAsRotationDay": true
            },
            {
                "id": "132",
                "label": "New Routine By Meet",
                "curriculumProgramId": "2965",
                "academicYearId": "3913",
                "routineMode": "OPERATIONAL_DAYS",
                "validity": {
                    "startDate": "2022-01-12",
                    "endDate": "2025-01-31"
                },
                "dayPatternType": "DEPENDENT_OF_WEEKDAYS",
                "countHolidayAsRotationDay": false
            },
            {
                "id": "195",
                "label": "Test routine",
                "curriculumProgramId": "2965",
                "academicYearId": "3913",
                "routineMode": "ROTATION_CYCLE",
                "validity": {
                    "startDate": "2023-07-14",
                    "endDate": "2024-06-01"
                },
                "dayPatternType": "DEPENDENT_OF_WEEKDAYS",
                "countHolidayAsRotationDay": false
            },
            {
                "id": "31951469749993903",
                "label": "routine 123",
                "curriculumProgramId": "2965",
                "academicYearId": "3913",
  … (truncated — see Toddle docs for full example)
```

#### Post Timetable Slots

`POST /public/v2/timetable-slots`  
Available in: 1.0 and 2.0

**Description:**

The Post Timetable Slots API is used to create and configure timetable slots, specifying details such as curriculum, academic year, course, weekday/rotation day, period, and associated metadata like subject, location, and staff IDs.

**Request Body:**

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| curriculumId | String | Unique identifier of the curriculum program. | Yes |
| academicYearId | String | Unique identifier of the academic year. | Yes |
| courseId | String | Unique identifier of the course associated with the timetable slot. | Yes |
| rotationDayId | String | The rotation day on which the timetable slot occurs when the routine mode is ‘ROTATION CYCLE’. | Yes |
| weekDay | Integer | The weekday on which the timetable slot occurs when the routine mode is ‘OPERATIONAL DAYS’. | Yes |
| periodId | String | Unique identifier of the period associated with the timetable slot. | No |
| startTIme | String | The start time of the timetable slot in 24-hour format (hh:mm:ss) | No |
| endTime | String | The end time of the timetable slot in 24-hour format (hh:mm:ss) | No |
| tImeTableSlotData | Object | Object containing the info of timetable slot | No |
| applicableFrom | String | The date from which the timetable slot is applicable. | No |
| applicableTill | String | The date until which the timetable slot is applicable. | No |
| isEnabled | boolean | A boolean indicating whether the timetable slot is enabled.    This is set to true by default | No |

**timeTableSlotData Object**

| **Field** | **Type** | **Description** | **Is Required?** |
| --- | --- | --- | --- |
| subject | string | The subject associated with the timetable slot. | No |
| location | string | The location where the timetable slot takes place | No |
| staffIDs | [string] | An array of unique identifiers of the staff associated with the timetable slot. | No |

**Example request body**

```json
{
  "curriculumId": "String!",
  "academicYearId": "String!",
  "courseId": "String!",
  "rotationDayId/weekDay": "String!",
  "periodId": "String",
  "startTime": "String",
  "endTime": "String",
  "timetableSlotData": {
    "subject": "String",
    "location": "String",
    "staffIDs": ["String"]
  },
  "applicableFrom": "String",
  "applicableTill": "String",
  "isEnabled": "boolean"
}
```

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

### Attendance

#### Get Attendance Codes

`GET /public/v2/attendance-codes`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to retrieve attendance codes from the specified domain. The request includes query parameters for curriculumIds, academicYearIds, count, and cursor. These parameters allow for filtering and pagination of the results.

The response will include the attendance codes based on the provided query parameters, with details such as code name, code, and any additional information associated with each code.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumIds` *(optional)* | [] String | Comma seperated unique Identifiers for curriculums |
| `academicYearIds` *(optional)* | [] String (Required) | Comma seperated unique Identifiers for academic years |
| `count` *(optional)* | Integer | Number of periods to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |

**Example response**

```json
{
 "response": {
   "totalCount": 73,
   "edges": [
     {
       "id": 34859843,
       "label": "Present",
       "value": 1.0,
        "sendSMS": false,
        "sendEmail": true,
        "isDefault": true,
       "abbreviation": "P",
       "color": "#00ff00",
       "curriculumId": "2768",
       "academicYearId": "3913"
     },
     {
       "id": 34855534,
       "label": "Absent",
       "value": 0.0,
        "sendSMS": false,
        "sendEmail": true,
        "isDefault": true,
       "abbreviation": "A",
       "color": "#00ff01",
       "curriculumId": "2768",
       "academicYearId": "3913"
     }
   ],
   "pageInfo": {
     "hasNextPage": false,
     "hasPreviousPage": true,
     "startCursor": "eyJjdXJzb3IiiJrdW1hciI",
     "endCursor": null
   }
 }
}
```

#### Get Attendance Codes by Id

`GET /public/v2/attendance-codes/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HHTP GET request to fetch the exsting attendance code given by it's unique ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance code (Required) |

**Example response**

```json
{
    "response": {
        "attendanceCodes": {
            "id": "137662837865589275",
            "label": "Weekend",
            "value": "0.50",
            "abbreviation": "WK",
            "sendSMS": false,
            "sendEmail": false,
            "isDefault": false,
            "curriculumId": "14923",
            "academicYearId": "20589"
        }
    }
}
```

#### Create Attendance Codes

`POST /public/v2/attendance-codes`  
Available in: 1.0 and 2.0

This endpoint makes an HHTP POST request to create a new attendance code.

The request body structure is as follows:

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| label | String | Unique label name given to the attendance code. | Yes |
| abbreviation | String | Short name given to the attendance code. | Yes |
| value | Number | Value assigned to the code. | Yes |
| color | String | Color assigned to the code. Default: #6464dc | No |
| sendSMS | Boolean | Check to send sms to family. Default: false | No |
| sendEmail | Boolean | Check to send email to family. Default: false | No |
| curriculumId | String | Unique Identifier of the curriculum to which code belongs to. | yes |
| academicYearId | String | Unique Identifier of the academicYear to which code belongs to. | yes |

**Example request body**

```json
{
    "label": "String!",
    "abbreviation": "String!",
    "value": "Number",
    "color": "String",
    "sendSMS": "Boolean",
    "sendEmail": "Boolean",
    "curriculumId": "String!",
    "academicYearId": "String!"
}
```

**Example response**

```json
{
    "response": {
        "attendanceCodes": {
            "id": "137662837865589275",
            "label": "Weekend",
            "value": "0.50",
            "abbreviation": "WK",
            "sendSMS": false,
            "sendEmail": false,
            "isDefault": false,
            "curriculumId": "14923",
            "academicYearId": "20589"
        }
    }
}
```

#### Update Attendance Codes

`PUT /public/v2/attendance-codes/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HHTP PUT request to update an existing attendance code given by its unique ID.

The request body structure is as follows:

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| label | String | Unique label name given to the attendance code. | Yes |
| abbreviation | String | Short name given to the attendance code. | Yes |
| value | Number | Value assigned to the code. | Yes |
| color | String | Color assigned to the code. Default: #6464dc | No |
| sendSMS | Boolean | Check to send sms to family. Default: false | No |
| sendEmail | Boolean | Check to send email to family. Default: false | No |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance code (Required) |

**Example request body**

```json
{
    "label": "String!",
    "abbreviation": "String!",
    "value": "Number",
    "color": "String",
    "sendSMS": "Boolean",
    "sendEmail": "Boolean"
}
```

**Example response**

```json
{
    "response": {
        "attendanceCodes": {
            "id": "137662837865589275",
            "label": "weekend",
            "value": "0.50",
            "abbreviation": "WK",
            "sendSMS": false,
            "sendEmail": false,
            "isDefault": false
        }
    }
}
```

#### Delete Attendance Codes

`DELETE /public/v2/attendance-codes/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HHTP Delete request to delete the exsting attendance code given by it's unique ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance code (Required) |

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Get Attendance

`GET /public/v2/attendance`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `count` *(optional)* | Integer | Numnber of records to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |
| `startDate` *(optional)* | String  | String containing startDate in the format "YYYY-MM-DD". |
| `endDate` *(optional)* | String  | String containing endDate in the format "YYYY-MM-DD". |
| `masterAttendance` *(optional)* | Boolean | Indicates if it is homeroom attendance |
| `courseIds` *(optional)* | [] String | Array of course IDs (string). If provided, it returns attendance for those courses. |
| `studentIds` *(optional)* | [] String | Array of student IDs (string). If provided, it returns attendance for those students. |
| `modifiedSince` *(optional)* | String | String containing modifiedSince in the format "YYYY-MM-DD". |
| `modifiedTill` *(optional)* | String | String containing modifiedTill in the format "YYYY-MM-DD". |
| `attendanceCodeIds` *(optional)* | [] String | Array of Attendnace code Id ( String) |

**Example response**

```json
{
 "response": {
   "totalCount": 76,
   "edges": [
     {
       "id": 32754463,
       "studentId": 37834458,
       "courseId": 41552533,
       "periodId": 24578133,
       "date": "2024-01-21",
       "lastModifiedTimeStamp": "2024-09-16T01:29:58.365Z",
       "isDeleted": false,
       "notes": "message here",
       "startTime": "8:00:00",
       "endTime": "8:15:00",
       "attendanceOption": {
         "id": 98453493,
         "label": "Present",
         "abbreviation": "P"
       },
     {
       "id": 32754463,
       "studentId": 37834458,
       "courseId": 34458456,
       "periodId": null,
       "date": "2024-01-21",
       "lastModifiedTimeStamp": "2024-09-16T01:29:58.365Z",
       "isDeleted": false,
       "notes": "message here",
       "startTime": "null",
       "endTime": "null",
       "attendanceOption": {
         "id": 98453493,
         "label": "Present",
         "abbreviation": "P"
       },
     {
       "id": 32754463,
       "studentId": 37834458,
       "courseId": null,
       "periodId": null,
       "date": "2024-01-21",
       "lastModifiedTimeStamp": "2024-09-16T01:29:58.365Z",
       "isDeleted": false,
       "lastModifiedTimeStamp": "2024-09-16T01:29:58.365Z",
       "isDeleted": false,
       "notes": "message here",
       "startTime": "null",
       "endTime": "null",
       "attendanceOption": {
         "id": 98453493,
         "label": "Present",
         "abbreviation": "P"
       }
     },
     {
       "id": 32347463,
       "studentId": 63734473,
       "courseId": 89437454,
       "periodId": 3454513,
  … (truncated — see Toddle docs for full example)
```

#### Post Attendance

`POST /public/v2/attendance`  
Available in: 1.0 and 2.0

**Description**

API for marking attendance record for a student.\*\*

Request Body\*\*

| **Field** | **Type** | **Description** | **Is Required?** |
| --- | --- | --- | --- |
| curriculumId | string | Unique identifier of the curriculum program. | Conditional\* |
| academicYearId | string | Unique identifier of the academic year, default value is current academic year. | No |
| attendanceData | Object | Attendance record | Yes |

**Attendance Data Object**

| **Field** | **Type** | **Description** | **Is Required?** |
| --- | --- | --- | --- |
| date | string | Date on which attendance is marked | Yes |
| studentId | string | Student for whom attendance is being marked | Conditional\* |
| studentUID | string | Student UID for whom attendance is being marked | Conditional\* |
| courseId | string | Course on which attendance is being marked | No |
| periodId | string | Period on which attendance is being marked | No |
| startTime | string | Start time of attendance record | No |
| endTime | string | End time of attendance record | No |
| optionId | string | Attendance option of the record | Conditional\* |
| optionCode | string | Attendance status for the record, indicating whether the student is present or absent. Acceptable values are PRESENT or ABSENT. | Conditional\* |
| isMasterAttendance | boolean | Is the attendance being taken for daily marking | No |
| remark | string | Remark for attendance record | No |

**Note**: If periodId is not provided, startTime and endTime will be used to validate the corresponding timetable slots. When periodId is provided, startTime and endTime will not be considered.

**Conditional\* fields requirements:**

- **curriculumId**: Required when recording attendance for a specific class or period. Can be omitted for daily attendance.
- **studentId**: Unique identifier for the student. Either *studentId* or *studentUID* must be provided, required if *studentUID* is not included.
- **studentUID**: Alternate unique identifier for the student. Either *studentUID* or *studentId* must be provided, required if *studentId* is not included.
- **optionId**: Either *optionId* or *optionCode* must be provided, required if *optionCode* is not included.
- **optionCode**: Alternative representation for attendance status. Either *optionCode* or *optionId* must be provided, required if *optionId* is not included.

**Example request body**

```json
{
 "curriculumId": "String!",
 "academicYearId": "String!",
 "attendanceData": {
     "date": "String!",
     "studentId": "ID!",
     "courseId": "ID",
     "periodId": "ID",
     "startTime": "String",
     "endTime": "String",
     "optionId": "ID!",
     "isMasterAttendance": "boolean",
     "remark": "String"
   }
}
```

**Example response**

```json
{
    "response": {
        "id": 327463,
        "studentId": 3783458,
        "courseId": 4152533,
        "date": "2024-12-21",
        "attendanceOption": {
            "id": 98493,
            "label": "Present",
            "abbreviation": "P"
        }
    }
}
```

### Attendance V4

#### Get Attendance Categories

`GET /public/v2/attendance-categories`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to retrieve attendance categories from the specified domain. The request includes query parameters for academicYearIds, count, and cursor. These parameters allow for filtering and pagination of the results.

The response will include the attendance categories based on the provided query parameters, with details such as category name, abbreviation, and any additional information associated with each category.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `academicYearIds` *(optional)* | [] String (Required) | Comma seperated unique Identifiers for academic years |
| `count` *(optional)* | Integer | Number of periods to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |

**Example response**

```json
{
  "response": {
    "totalCount": 10,
    "edges": [
      {
        "id": 34859843,
        "label": "Present",
        "description": "Present category",
        "isDefault": true,
        "academicYearId": "3913"
      },
      {
        "id": 34859843,
        "label": "Excused",
        "description": "Excused category",
        "isDefault": false,
        "academicYearId": "3913"
      }
    ],
    "pageInfo": {
      "hasNextPage": false,
      "hasPreviousPage": true,
      "startCursor": "eyJjdXJzb3IiiJrdW1hciI",
      "endCursor": null
    }
  }
}
```

#### Get Attendance Categories by Id

`GET /public/v2/attendance-categories/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to fetch the exsting attendance category given by it's unique ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance category (Required) |

**Example response**

```json
{
  "response": {
    "attendanceCategory": {
      "id": 34859843,
      "label": "Excused",
      "description": "Excused category",
      "isDefault": false,
      "academicYearId": "3913"
    }
  }
}
```

#### Create Attendance Categories

`POST /public/v2/attendance-categories`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP POST request to create a new attendance category.

The request body structure is as follows:

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| label | String | Unique label name given to the attendance category. | Yes |
| description | String | Long description of what this category mean | Yes |
| academicYearId | String | Unique Identifier of the academicYear to which category belongs to. | Yes |

**Example request body**

```json
{
    "label": "String!",
    "description": "String!",
    "academicYearId": "String!"
}
```

**Example response**

```json
{
  "response": {
    "attendanceCategory": {
        "id": 34859843,
        "label": "Present",	
        "description": "Student is in class",
        "isDefault": false
    }
  }
}
```

#### Update Attendance Categories

`PUT /public/v2/attendance-categories/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HHTP PUT request to update an existing attendance category given by its unique ID.

The request body structure is as follows:

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| label | String | Unique label name given to the attendance category. | Yes |
| description | String | Long description of what this category mean | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance category (Required) |

**Example request body**

```json
{
    "label": "String!",
    "description": "String!"
}
```

**Example response**

```json
{
  "response": {
    "attendanceCategory": {
        "id": 34859843,
        "label": "Excused",	
        "description": "Excused category",
        "isDefault": false
    }
  }
}
```

#### Delete Attendance Categories

`DELETE /public/v2/attendance-categories/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP Delete request to delete the exsting attendance category given by it's unique ID. An attendance category can only be deleted if none of its attendance codes have been used to mark attendance.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance category (Required) |

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Get Attendance Codes

`GET /public/v2/attendance-codes-v2`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to retrieve attendance codes from the specified domain. The request includes query parameters for curriculumIds, academicYearIds, count, and cursor. These parameters allow for filtering and pagination of the results.

The response will include the attendance codes based on the provided query parameters, with details such as code name, code, and any additional information associated with each code.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumIds` *(optional)* | [] String | Comma seperated unique Identifiers for curriculums |
| `academicYearIds` *(optional)* | [] String (Required) | Comma seperated unique Identifiers for academic years |
| `count` *(optional)* | Integer | Number of periods to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |

**Example response**

```json
{
  "response": {
    "totalCount": 7,
    "edges": [
      {
        "id": 34859843,
        "label": "Present",
        "isDefault": true,
        "abbreviation": "P",
        "presentInCampus": true,
        "attendanceCategoryId": "2348",
        "curriculumProgramSettings": [
          {
            "curriculumId": "2769",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "ENABLED"
          },
          {
            "curriculumId": "2768",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "DISABLED"
          }
        ],
        "academicYearId": "3913"
      },
      {
        "id": 34855534,
        "label": "Absent",
        "value": 0,
        "isDefault": true,
        "abbreviation": "A",
        "presentInCampus": false,
        "attendanceCategoryId": "2348",
        "curriculumProgramSettings": [
          {
            "curriculumId": "2769",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "ENABLED"
          },
          {
            "curriculumId": "2768",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "DISABLED"
          }
        ],
        "academicYearId": "3913"
      }
    ],
    "pageInfo": {
      "hasNextPage": true,
      "hasPreviousPage": false,
      "startCursor": "eyJjdXJzb3IiiJrdW1hciI",
  … (truncated — see Toddle docs for full example)
```

#### Get Attendance Codes by Id

`GET /public/v2/attendance-codes-v2/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP GET request to fetch the exsting attendance code given by it's unique ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance code (Required) |

**Example response**

```json
{
  "response": {
    "attendanceCode": {
      "id": 34859843,
      "label": "Present",
      "isDefault": true,
      "abbreviation": "P",
      "presentInCampus": true,
      "attendanceCategoryId": "2348",
      "curriculumProgramSettings": [
        {
          "curriculumId": "2769",
          "value": 1,
          "sendSMS": false,
          "sendEmail": true,
          "status": "ENABLED"
        },
        {
          "curriculumId": "2768",
          "value": 1,
          "sendSMS": false,
          "sendEmail": true,
          "status": "DISABLED"
        }
      ],
      "academicYearId": "3913"
    }
  }
}
```

#### Create Attendance Codes

`POST /public/v2/attendance-codes-v2`  
Available in: 1.0 and 2.0

This endpoint makes an HTTP POST request to create a new attendance code.

The request body structure is as follows:

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| label | String | Unique label name given to the attendance code. | Yes |
| abbreviation | String | Short name given to the attendance code. | Yes |
| presentInCampus | Boolean | Boolean value indicating that student is present in campus or not. | No |
| attendanceCategoryId | String | Unique Identifier of attendance category to which code belongs. | Yes |
| academicYearId | String | Unique Identifier of the academicYear to which code belongs to. | Yes |
| curriculumProgramSettings | Object | Code settings at curriculum program. If not passed default settings will be applied. | No |

Structure of `curriculumProgramSettings`

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| curriculumProgramId | String | Unique Identifier of curriculum program to which this settings belong | Yes |
| sendEmail | Boolean | Check to send sms to family. Default: false | No |
| sendSMS | Boolean | Check to send email to family. Default: false | No |
| status | String | To indicate enable or disable for given curriculum. Should consist of either of this values: ENABLED, DISABLED | Yes |
| value | Number | Value assigned to the code. | Yes |

**Example request body**

```json
{
    "label": "String!",
    "abbreviation": "String!",
    "presentInCampus": "Boolean",
    "attendanceCategoryId": "String!",
    "curriculumProgramSettings": [
        {
            "curriculumProgramId": "String!",
            "sendEmail": "Boolean",
            "sendSMS": "Boolean",
            "status": "String!",
            "value": "Number!"
        }
    ],
    "academicYearId": "String!"
}
```

**Example response**

```json
{
  "response": {
    "attendanceCode": {
      "id": "137662837865589275",
      "label": "Weekend",
      "abbreviation": "WK",
      "isDefault": false,
      "attendanceCategoryId": "34443",
      "curriculumProgramSettings": [
        {
          "curriculumProgramId": "2345",
          "sendEmail": true,
          "sendSMS": false,
          "status": "ENABLED",
          "value": 1
        },
        {
          "curriculumProgramId": "2211",
          "sendEmail": true,
          "sendSMS": false,
          "status": "DISABLED",
          "value": 0.3
        }
      ],
      "academicYearId": "20589"
    }
  }
}
```

#### Update Attendance Codes

`PUT /public/v2/attendance-codes-v2/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HHTP PUT request to update an existing attendance code given by its unique ID.

The request body structure is as follows:

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| label | String | Unique label name given to the attendance code. | Yes |
| abbreviation | String | Short name given to the attendance code. | Yes |
| presentInCampus | Boolean | Boolean value indicating that student is present in campus or not. | No |
| attendanceCategoryId | String | Unique Identifier of attendance category to which code belongs. | No |
| academicYearId | String | Unique Identifier of the academicYear to which code belongs to. | Yes |
| updatedCurriculumProgramSettings | Object | Code settings at curriculum program. If not passed default settings will be applied. | No |

Structure of `updatedCurriculumProgramSettings`

| **Field** | **Type** | **Description** | **Is Required ?** |
| --- | --- | --- | --- |
| curriculumProgramId | String | Unique Identifier of curriculum program to which this settings belong | Yes |
| sendEmail | Boolean | Check to send sms to family. Default: false | No |
| sendSMS | Boolean | Check to send email to family. Default: false | No |
| status | String | To indicate enable or disable for given curriculum. Should consist of either of this values: ENABLED, DISABLED | Yes |
| value | Number | Value assigned to the code. | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance code (Required) |

**Example request body**

```json
{
    "label": "String!",
    "abbreviation": "String!",
    "presentInCampus": "Boolean",
    "attendanceCategoryId": "String",
    "academicYearId": "String!",
    "updatedCurriculumProgramSettings": [
        {
            "curriculumProgramId": "String!",
            "sendEmail": "Boolean",
            "sendSMS": "Boolean",
            "status": "String!",
            "value": "Number!"
        }
    ]
}
```

**Example response**

```json
{
  "response": {
    "attendanceCode": {
      "label": "Present",
      "abbreviation": "P",
      "color": "#00FF00",
      "presentInCampus": true,
      "attendanceCategoryId": "232332",
      "curriculumProgramSettings": [
        {
          "curriculumProgramId": "12345",
          "sendEmail": true,
          "sendSMS": false,
          "status": "ENABLE",
          "value": 1
        },
        {
          "curriculumProgramId": "67890",
          "sendEmail": false,
          "sendSMS": true,
          "status": "DISABLE",
          "value": 2
        }
      ]
    }
  }
}
```

#### Delete Attendance Codes

`DELETE /public/v2/attendance-codes-v2/:id`  
Available in: 1.0 and 2.0

This endpoint makes an HHTP Delete request to delete the exsting attendance code given by it's unique ID. An attendance code can only be deleted if its not used to mark attendance.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <id> | Unique Identifier of the attendance code (Required) |

**Example response**

```json
{
    "response": {
        "isSuccess": true
    }
}
```

#### Get Attendance

`GET /public/v2/attendance`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `count` *(optional)* | Integer | Numnber of records to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |
| `startDate` *(optional)* | String  | String containing startDate in the format "YYYY-MM-DD". |
| `endDate` *(optional)* | String  | String containing endDate in the format "YYYY-MM-DD". |
| `masterAttendance` *(optional)* | Boolean | Indicates if it is homeroom attendance |
| `courseIds` *(optional)* | [] String | Array of course IDs (string). If provided, it returns attendance for those courses. |
| `studentIds` *(optional)* | [] String | Array of student IDs (string). If provided, it returns attendance for those students. |
| `modifiedSince` *(optional)* | String | String containing modifiedSince in the format "YYYY-MM-DD". |
| `modifiedTill` *(optional)* | String | String containing modifiedTill in the format "YYYY-MM-DD". |
| `attendanceCodeIds` *(optional)* | [] String | Array of Attendnace code Id ( String) |

**Example response**

```json
{
  "response": {
    "totalCount": 76,
    "edges": [
      {
        "id": 32754463,
        "studentId": 37834458,
        "courseId": 41552533,
        "periodId": 24578133,
        "date": "2024-01-21",
        "lastModifiedTimeStamp": "2024-09-16T01:29:58.365Z",
        "isDeleted": false,
        "notes": "message here",
        "startTime": "8:00:00",
        "endTime": "8:15:00",
        "attendanceOption": {
          "id": 98453493,
          "label": "Present",
          "abbreviation": "P"
        },
        "attendanceCategory": {
          "id": 34859843,
          "label": "Excused"
        }
      },
      {
        "id": 32754463,
        "studentId": 37834458,
        "courseId": 34458456,
        "periodId": null,
        "date": "2024-01-21",
        "lastModifiedTimeStamp": "2024-09-16T01:29:58.365Z",
        "isDeleted": false,
        "notes": "message here",
        "startTime": "null",
        "endTime": "null",
        "attendanceOption": {
          "id": 98453493,
          "label": "Present",
          "abbreviation": "P"
        },
        "attendanceCategory": {
          "id": 34859843,
          "label": "Excused"
        }
      },
      {
        "id": 32754463,
        "studentId": 37834458,
        "courseId": null,
        "periodId": null,
        "date": "2024-01-21",
        "lastModifiedTimeStamp": "2024-09-16T01:29:58.365Z",
        "isDeleted": false,
        "notes": "message here",
        "startTime": "null",
        "endTime": "null",
        "attendanceOption": {
          "id": 98453493,
          "label": "Present",
  … (truncated — see Toddle docs for full example)
```

#### Post Attendance

`POST /public/v2/attendance`  
Available in: 1.0 and 2.0

**Description**

API for marking attendance record for a student.\*\*

Request Body\*\*

| **Field** | **Type** | **Description** | **Is Required?** |
| --- | --- | --- | --- |
| curriculumId | string | Unique identifier of the curriculum program. | Conditional\* |
| academicYearId | string | Unique identifier of the academic year, default value is current academic year. | No |
| attendanceData | Object | Attendance record | Yes |

**Attendance Data Object**

| **Field** | **Type** | **Description** | **Is Required?** |
| --- | --- | --- | --- |
| date | string | Date on which attendance is marked | Yes |
| studentId | string | Student for whom attendance is being marked | Conditional\* |
| studentUID | string | Student UID for whom attendance is being marked | Conditional\* |
| courseId | string | Course on which attendance is being marked | No |
| periodId | string | Period on which attendance is being marked | No |
| startTime | string | Start time of attendance record | No |
| endTime | string | End time of attendance record | No |
| optionId | string | Attendance option of the record | Conditional\* |
| optionCode | string | Attendance status for the record, indicating whether the student is present or absent. Acceptable values are PRESENT or ABSENT. | Conditional\* |
| isMasterAttendance | boolean | Is the attendance being taken for daily marking | No |
| remark | string | Remark for attendance record | No |

**Note**: If periodId is not provided, startTime and endTime will be used to validate the corresponding timetable slots. When periodId is provided, startTime and endTime will not be considered.

**Conditional\* fields requirements:**

- **curriculumId**: Required when recording attendance for a specific class or period. Can be omitted for daily attendance.
- **studentId**: Unique identifier for the student. Either *studentId* or *studentUID* must be provided, required if *studentUID* is not included.
- **studentUID**: Alternate unique identifier for the student. Either *studentUID* or *studentId* must be provided, required if *studentId* is not included.
- **optionId**: Either *optionId* or *optionCode* must be provided, required if *optionCode* is not included.
- **optionCode**: Alternative representation for attendance status. Either *optionCode* or *optionId* must be provided, required if *optionId* is not included.

**Example request body**

```json
{
 "curriculumId": "String!",
 "academicYearId": "String!",
 "attendanceData": {
     "date": "String!",
     "studentId": "ID!",
     "courseId": "ID",
     "periodId": "ID",
     "startTime": "String",
     "endTime": "String",
     "optionId": "ID!",
     "isMasterAttendance": "boolean",
     "remark": "String"
   }
}
```

**Example response**

```json
{
    "response": {
        "id": 327463,
        "studentId": 3783458,
        "courseId": 4152533,
        "date": "2024-12-21",
        "attendanceOption": {
            "id": 98493,
            "label": "Present",
            "abbreviation": "P"
        }
    }
}
```

### Student Flags

#### Get FlagTypes

`GET /public/v2/flag-types`  
Available in: 1.0 and 2.0

Fetches a list of flag types configured for the authenticated user's organization.

Supports filtering by enabled status, curriculum IDs, and flag type IDs.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `isEnabled` *(optional)* | boolean | Filter flag types by enabled/disabled status. |
| `curriculums` *(optional)* | array [] string | Filter flag types linked to specific curriculum IDs. |
| `ids` *(optional)* | array [] string | Retrieve specific flag types by their IDs. |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "320325057639350659",
                "name": "Attention Required",
                "icon": {
                    "name": "BehaviorAlertColored"
                },
                "isEnabled": true,
                "createdAt": "2025-11-26T05:26:58.469Z",
                "updatedAt": "2025-11-26T05:29:34.928Z",
                "organizationId": "284898051347201887"
            },
            {
                "id": "320324768341426562",
                "name": "Medical Alert",
                "icon": {
                    "name": "MedicalAlertColored"
                },
                "isEnabled": true,
                "createdAt": "2025-11-26T05:25:49.495Z",
                "updatedAt": "2025-11-26T05:25:49.495Z",
                "organizationId": "284898051347201887"
            }
        ]
    }
}
```

#### Create FlagTypes

`POST /public/v2/flag-types`  
Available in: 1.0 and 2.0

Creates a new flag type within the organization.

A flag type represents a label or category used for tagging or flagging entities such as behaviors, alerts, or curriculum elements.

When created, the flag type is automatically linked to all curriculums associated with the organization.

| **Field** | **Type** | **Description** |
| --- | --- | --- |
| name | String | Provide the name of the Flag Type. |

**Example request body**

```json
{
    "name":"Medical Issue "
}
```

**Example response**

```json
{
    "response": {
        "edges": {
            "id": "322908555151671692",
            "name": "Medical Issue",
            "icon": {
                "name": "BehaviorAlertColored"
            },
            "isEnabled": true,
            "createdAt": "2025-12-03T08:32:52.275Z",
            "updatedAt": "2025-12-03T08:32:52.275Z",
            "organizationId": "284898051347201887"
        }
    }
}
```

#### Update FlagTypes

`PUT /public/v2/flag-types/:id`  
Available in: 1.0 and 2.0

This endpoint allows updating flag type details such as its name, enabled status, and curriculum associations.

**Request Body:**

| **Field** | **Type** | **Description** | **Required** | **Example** |
| --- | --- | --- | --- | --- |
| name | String | Updated name of the flag type. Must be unique and non-empty. | No | "Urgent" |
| isEnabled | Boolean | Indicates whether the flag type is active. | No | false |
| curriculums | Object | Specifies curriculum mapping updates. | No | { "added": ["284898051347201887"], "removed": ["284898051347201999"] } |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 322908555151671692 |  |

**Example request body**

```json
{
    "name": "Medical Issue Triggered",
    "icon": "MedicalAlertColored"
}
```

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "322908555151671692",
                "name": "Medical Issue Triggered",
                "icon": {
                    "name": "BehaviorAlertColored"
                },
                "isEnabled": true,
                "createdAt": "2025-12-03T08:32:52.275Z",
                "updatedAt": "2025-12-03T08:34:55.975Z",
                "organizationId": "284898051347201887"
            }
        ]
    }
}
```

#### Get StudentFlag

`GET /public/v2/student-flags`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `studentIds` *(optional)* | String | Filter student flags by student ids. Pass multiple student IDs as a comma-separated list. |
| `flagTypeIds` *(optional)* | String | Filter student flags by flag type ids. Pass multiple flag type ids as a comma-separated list. |
| `activeOnly` *(optional)* | boolean | Returns only currently active flags when true. |
| `first` *(optional)* | integer | Number of records to return per page. |
| `after` *(optional)* | string | Pass the endCursor of current page to fetch next page |

**Example response**

```json
{
  "response": {
    "edges": [
      {
        "id": "421987655081795440",
        "studentId": "308079433099517259",
        "flagTypeId": "323603531628020110",
        "curriculumProgramId": "284899890096511865",
        "title": "Info",
        "description": "Reported by the counsellor",
        "expiresAt": "2026-12-31 23:59:59",
        "isArchived": false,
        "createdAt": "2026-09-02 18:17:50",
        "updatedAt": "2026-09-02 18:17:50",
        "organizationId": "284898051347201887",
        "attachments": [
          {
            "id": "421987655132134231",
            "url": "https://web.toddleapp.com/",
            "name": "Link 1",
            "type": "LINK"
          },
          {
            "id": "421987655174077272",
            "url": "https://web.toddleapp.com/",
            "name": "Link 2",
            "type": "LINK"
          }
        ]
      }
    ],
    "pageInfo": {
      "hasNextPage": false,
      "hasPreviousPage": false,
      "startCursor": "MjAyNi0wOS0wMiAxODoxNzo1MC40OTg4ODcjIz09PiMjNDIxOTg3NjU1MDgxNzk1NDQw",
      "endCursor": null
    }
  }
}
```

#### Create StudentFlag

`POST /public/v2/student-flags`  
Available in: 1.0 and 2.0

Creates a new student flag associated with a specific student and flag type.

A student flag is used to track behaviors, alerts, or observations, and may include additional descriptive information and an optional expiration date.

**Request Body:**

| **Field** | **Type** | **Description** | **Required** |
| --- | --- | --- | --- |
| studentId | string | Identifier of the student for whom the flag is being created. | Yes |
| flagTypeId | string | Identifier of the flag type or category. | Yes |
| title | string | Title or short summary describing the flag. | Yes |
| description | string | Detailed explanation or context for the flag. | No |
| expiresAt | string | Expiration timestamp for the flag, if applicable.  fomat: "yyyy-mm-dd" | No |
| academicYearId | string | Academic Year ID of the student. Defaults to the current academic year if not provided. | No |
| attachments | array | List of attachments associated with the student flag. Each attachment contains a URL and a name. | No |

###### `attachments` :

Each item in the `attachments` array supports the following fields:

| Field | Type | Description | Required |
| --- | --- | --- | --- |
| `url` | string | URL of the attachment. | Yes |
| `name` | string | Name or label of the attachment. | Yes |

**Example request body**

```json
{
    "studentId": "291755415329310273",
    "flagTypeId": "323603234067317133",
    "title": "Info",
    "description": "Reported by the counsellor",
    "expiresAt": "2026-12-31",
    "academicYearId": "284898051544333908",
    "attachments": [
        {
            "url": "https://web.toddleapp.com/platform/137732588843312438/courses",
            "name": "House 1"
        },
        {
            "url": "https://web.toddleapp.com/platform/137732588843312438/courses",
            "name": "House 2"
        }
    ]
}
```

**Example response**

```json
{
  "response": {
    "edges": [
      {
        "id": "423592034125750136",
        "studentId": "291755415329310273",
        "flagTypeId": "323603234067317133",
        "curriculumProgramId": "284899890109094778",
        "title": "Info",
        "description": "Reported by the counsellor",
        "expiresAt": "2026-12-31T23:59:59.999Z",
        "isArchived": false,
        "createdAt": "2026-09-07T04:33:04.271Z",
        "updatedAt": "2026-09-07T04:33:04.271Z",
        "organizationId": "284898051347201887",
        "attachments": [
          {
            "id": "423592034188656803",
            "url": "https://web.toddleapp.com/platform/137732588843312438/courses",
            "name": "House 1",
            "type": "LINK"
          },
          {
            "id": "423592034213822628",
            "url": "https://web.toddleapp.com/platform/137732588843312438/courses",
            "name": "House 2",
            "type": "LINK"
          }
        ]
      }
    ]
  }
}
```

#### Update StudentFlag

`PUT /public/v2/student-flags/:id`  
Available in: 1.0 and 2.0

Updates the details of an existing student flag.

This endpoint allows modifications to the flag’s title, description, expiration date, flag type, or archival status.

**Request Body:**

| Field | Type | Description | Required |
| --- | --- | --- | --- |
| `flagTypeId` | string | Identifier of the flag type to reassign the student flag to. | No |
| `title` | string | Updated title of the student flag. | No |
| `description` | string | Updated detailed notes or comments for the flag. | No |
| `expiresAt` | string | New expiration date for the flag. Format: `yyyy-mm-dd`. | No |
| `isArchived` | boolean | Marks the flag as archived if `true`. | No |
| `addAttachments` | array | List of new attachments to add to the student flag. | No |
| `removeAttachments` | array of strings | List of attachment IDs to remove from the student flag. | No |

###### `addAttachments` :

Each item in the `addAttachments` array supports:

| Field | Type | Description | Required |
| --- | --- | --- | --- |
| `url` | string | URL of the attachment. | Yes |
| `name` | string | Name or label of the attachment. | Yes |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 423592034125750136 |  |

**Example request body**

```json
{
    "title": "Counsellor follow-up",
    "addAttachments": [
        {
            "url": "https://example.com/updated-report",
            "name": "Updated report"
        }
    ],
    "removeAttachments": [
        "423592034213822628"
    ]
}
```

**Example response**

```json
{
  "response": {
    "edges": [
      {
        "id": "423592034125750136",
        "studentId": "291755415329310273",
        "flagTypeId": "323603234067317133",
        "curriculumProgramId": "284899890109094778",
        "title": "Counsellor follow-up",
        "description": "Reported by the counsellor",
        "expiresAt": "2026-12-31T23:59:59.999Z",
        "isArchived": false,
        "createdAt": "2026-09-07T04:33:04.271Z",
        "updatedAt": "2026-09-07T04:36:28.135Z",
        "organizationId": "284898051347201887",
        "attachments": [
          {
            "id": "423592034188656803",
            "url": "https://web.toddleapp.com/platform/137732588843312438/courses",
            "name": "House 1",
            "type": "LINK"
          },
          {
            "id": "423592889252053157",
            "url": "https://example.com/updated-report",
            "name": "Updated report",
            "type": "LINK"
          }
        ]
      }
    ]
  }
}
```

### Behaviour

#### Get Incidents

`POST /public/v2/behaviour/get-incidents`  
Available in: 1.0 and 2.0

This API retrieves a paginated list of behaviour incidents. It returns detailed information about each incident, including description, involved students, category, sub-category, level, location, linked incidence, actions, and the full activity log of updates and sharing history.  
The API supports cursor-based pagination using the after parameter and allows fetching specific incidents by IDs if required.

| **Field** | **Type** | **Description** | **Required** | **Default Value** |
| --- | --- | --- | --- | --- |
| `after` | `string` | Cursor-based pagination token in the format: "timestamp##==>##incidentId". Use this to fetch incidents created after a specific point. | Yes | - |
| `first` | `integer` | The number of incidents to retrieve per request. | No | 200 |
| `ids` | `array[string]` | List of specific incident IDs to fetch. If empty, all matching incidents are returned based on pagination. | No | - |
| `returnDescriptionInHTMLFormat` | `Boolean` | This will return the description in HTML format | No | false |
| `shouldIncludeStudentHomeroomAdvisorInfo` | `Boolean` | This returns the homeroom advisor details for the involved student. | No | false |

**Example request body**

```json
{
    "after": "2025-09-29 04:41:55.723068##==>##298282367909371909",
    "first": 5,
    "ids": [],
    "returnDescriptionInHTMLFormat" : false,
    "shouldIncludeStudentHomeroomAdvisorInfo" : false
}
```

**Example response**

```json
{
            "recordtype": "CREATE",
            "id": "298235771452661761",
            "uid": "IC775",
            "title": "test incident upated 2",
            "state": "DRAFT",
            "createdAt": "2025-09-26T01:02:02.242Z",
            "createdBy": {
                "userId": 211874,
                "userName": "Support Toddle S."
            },
            "updatedAt": "2025-10-08T04:55:30.804Z",
            "updatedBy": {
                "userId": 211874,
                "userName": "Support Toddle S."
            },
            "incidentTime": "2025-09-25T01:02:02.242Z",
            "description": {
                "text": "test",
                "attachments": [
                    {
                        "url": "https://cloud.toddleapp.com/eu-west-1/s/NPm2zL/content/buMegRBzj/3223023.jpeg",
                        "mimeType": "image/jpeg"
                    },
                    {
                        "url": "https://cloud.toddleapp.com/eu-west-1/s/NPm2zL/content/mK3ByVB8B/72da8e918336efe1313e62f05f090e08.jpeg",
                        "mimeType": "image/jpeg"
                    }
                ]
            },
            "confidentialNote": {
                "text": "ub-category:Sports AchievementsSeverity:GoodIncident description may be visible to families and students based on the sharing setting of the individual incident  Potter Harry S.ub-category:Sports AchievementsSeverity:GoodIncident description may be visible to families and students based on the sharing setting of the individual incident  Potter Harry S.ub-category:Sports AchievementsSeverity:GoodIncident description may be visible to families and students based on the sharing setting of the individual incident  Potter Harry S.jkdskjvd",
                "attachments": []
            },
            "involvedStudent": {
                "userId": "18479240710198398",
                "userName": "01 student",
                "grade": "Grade 5 PYP",
                "yearGroup": "Batch of 2024",
                "homeroomAdvisor": {
                    "userId": "18473702328898678",
                    "userName": "Test Teacher Andrew"
                }
            },
            "category": {
                "id": "155484036238672764",
                "name": "Achievement",
                "level": 0,
                "sentiment": {
                    "id": "109852275798704129",
                    "label": "Negative"
                }
            },
            "subCategory": {
                "id": "157274169044632602",
                "name": "High Grades",
                "level": 2
            },
            "level": {
                "id": "226855969403963268",
  … (truncated — see Toddle docs for full example)
```

### Assignments

#### Get Assignments

`GET /public/v2/assignments?curriculumProgramId=13065`  
Available in: 1.0 and 2.0

Retrieves assignments associated with a curriculum program.

Supports filtering by assignment, class, teacher course, and academic year, along with cursor-based pagination.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | 13065 | Unique Identifier of the curriculum Program. |
| `classIds` *(optional)* | 104414335496882348, 290699009910123023 | Unique Identifier of the classIds. Pass comma separate values |
| `teacherCourseIds` *(optional)* | 284899890096511865 | Unique identifier of the teacher course. Pass comma separate values. |
| `assignmentId` *(optional)* | 330430126355384436 | Unique identifier of the assignment |
| `academicYearId` *(optional)* | 1014223204253776711 | Unique identifier of the academicYear |
| `count` *(optional)* | 400 | Number of records per page. (400-1000) default 400 |
| `cursor` *(optional)* | MjAyNS0wNy0zMSAxMDoyMTo1MS40MTk5MzgjIz09PiMjMjAyNS0wNy0zMSAxMDoyMTowMCMjPT0%2BIyMyNzc2Mzc0OTkxMjYyOTA4MDk%3D | Pass the endCursor of the previous page to fetch nextPage. |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "330098036485130293",
                "title": "Solar Workshop",
                "dueDate": "24-12-2025 10:30:00",
                "closeSubmissionDate": "26-12-2025 04:45:00",
                "publishedAt": "23-12-2025 04:41:00",
                "createdAt": "23-12-2025 04:41:18",
                "state": "PUBLISHED",
                "assessmentType": "assessment",
                "subAssessmentType": "fmt",
                "teacherCourseId": "",
                "teacherCourseName": "",
                "classId": "104414335496882348",
                "className": "Chahat's MYP class",
                "curriculumProgramId": "13065",
                "subjects": [
                    {
                        "id": "134155",
                        "name": "English A"
                    }
                ],
                "categoryId": "239229690064142340",
                "categoryName": "cat 2",
                "createdBy": "368261"
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": "MjAyNS0xMi0yMyAwNDo0MToxOC4xOTcxMjEjIz09PiMjMjAyNS0xMi0yMyAwNDo0MTowMCMjPT0%2BIyMzMzAwOTgwMzY0ODUxMzAyOTM%3D",
            "endCursor": "MjAyNS0xMi0yMyAwNDo0MToxOC4xOTcxMjEjIz09PiMjMjAyNS0xMi0yMyAwNDo0MTowMCMjPT0%2BIyMzMzAwOTgwMzY0ODUxMzAyOTM%3D"
        },
        "totalCount": 1
    }
}
```

#### Get Assignment By Id

`GET /public/v2/assignments/:id`  
Available in: 1.0 and 2.0

Fetches complete information about an assignment, including its title, description, due date, grading configuration, and associated class or course, identified by the provided assignment ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 330430126355384436 |  |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "330430126355384436",
                "title": "Ashwani doing score test",
                "dueDate": "26-12-2025 10:30:00",
                "closeSubmissionDate": "27-12-2025 02:45:00",
                "publishedAt": "24-12-2025 12:28:00",
                "createdAt": "24-12-2025 02:40:54",
                "state": "PUBLISHED",
                "assessmentType": "assessment",
                "subAssessmentType": "fmt",
                "teacherCourseId": "",
                "teacherCourseName": "",
                "classId": "104414335496882348",
                "className": "Chahat's MYP class",
                "curriculumProgramId": "13065",
                "subjects": [
                    {
                        "id": "134155",
                        "name": "English A"
                    }
                ],
                "categoryId": "239229690038976515",
                "categoryName": "category 2",
                "createdBy": "368261"
            }
        ]
    }
}
```

#### Create Assignment

`POST /public/v2/assignment`  
Available in: 1.0 and 2.0

Create a new assignment, including assessment tools (`SCORE` and/or `COMMENT`), and assign it to specified students.

---

###### Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| curriculumProgramId | String | Yes | Curriculum program ID |
| classId | String | Yes | Class ID (course ID) where assignment will be created |
| title | String | Yes | Assignment title (cannot be empty) |
| description | String | No | Assignment description (default: empty string) |
| duration | Number | No | Duration in minutes (max: 1440) |
| assessmentType | String | No | `FORMATIVE` or `SUMMATIVE` (UBD allows only FORMATIVE currently) |
| assessmentTools | Array | No | Assessment tools: `["SCORE", "COMMENT"]` |
| categoryId | String | No | Global category ID for grading |
| maxScore | Number | Conditional | Required if `SCORE` is included in `assessmentTools` |
| gradingPeriodId | String | Yes | Grading period ID |
| subjectIds | Array | Conditional | Required for `SUBJECT_BASED_GRADING` |
| deadline | String | No | Assignment duedate (`YYYY-MM-DD`) |
| publishedAt | String | No | Assignment open date (`YYYY-MM-DD`) |
| studentIds | Array | Yes | List of student IDs assigned to the assignment |
| closeSubmissionDate | String | No | Close submission date (`YYYY-MM-DD`) |

**Example request body**

```json
{
    "curriculumProgramId": "284899890096511865",
    "classId": "313133089419178707",
    "title": "End of Unit Science Assessment 12",
    "description": "Assessment covering topics from chapters 1-7",
    "duration": 60, 
    "assessmentType": "FORMATIVE",
    "assessmentTools": [
        "SCORE",
        "COMMENT"
    ],
    "maxScore": 50,
    "gradingPeriodId": "289627017530313962",
    "deadline": "2026-03-30",
    "publishedAt": "2026-03-15",
    "closeSubmissionDate": "2026-03-31",
    "studentIds": [
        "305876680260459815"
    ],
    "subjectIds": [
        "284899892323693713"
    ]
}
```

**Example response**

```json
{
    "response": {
        "assignment": {
            "assignmentId": "365621086009695211",
            "assessmentType": "fmt",
            "title": "End of Unit Science Assessment 12",
            "deadline": "2026-03-30T00:00:00Z",
            "publishedAt": "2026-03-15T00:00:00Z",
            "closeSubmissionDate": "2026-03-31T00:00:00Z",
            "studentsAssigned": 1,
            "classId": "313133089419178707"
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Create a new assignment, including assessment tools (`SCORE` and/or `COMMENT`), and assign it to specified students.

---

###### Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| curriculumProgramId | String | Yes | Curriculum program ID |
| classId | String | Yes | Class ID (course ID) where assignment will be created |
| title | String | Yes | Assignment title (cannot be empty) |
| description | String | No | Assignment description (default: empty string) |
| duration | Number | No | Duration in minutes (max: 1440) |
| assessmentType | String | No | `FORMATIVE` or `SUMMATIVE` (UBD Curriculum allows only FORMATIVE currently) |
| assessmentTools | Array | No | Assessment tools: `["SCORE", "COMMENT"]` |
| categoryId | String | No | category ID for grading |
| maxScore | Number | Conditional | Required if `SCORE` is included in `assessmentTools` |
| gradingPeriodId | String | Yes | Grading period ID |
| subjectIds | Array | Conditional | Required for `SUBJECT_BASED_GRADING` |
| deadline | String | No | Assignment duedate (`YYYY-MM-DD`) |
| publishedAt | String | No | Assignment open date (`YYYY-MM-DD`) |
| studentIds | Array | Yes | List of student IDs assigned to the assignment |
| closeSubmissionDate | String | No | Close submission date (`YYYY-MM-DD`) |

</details>

#### Update Assignment

`PUT /public/v2/assignment/:id`  
Available in: 1.0 and 2.0

**Description:**

Update an existing assignment's details and properties.

---

###### Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| title | String | No | Assignment title |
| description | String | No | Assignment description |
| duration | Number | No | Duration in minutes |
| deadline | String | No | Deadline (`YYYY-MM-DD`) |
| publishedAt | String | No | Published date (`YYYY-MM-DD`) |
| closeSubmissionDate | String | No | Close submission date (`YYYY-MM-DD`) |
| addStudentIds | Array | No | List of student IDs to add |
| removeStudentIds | Array | No | List of student IDs to remove |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 359142002295576487 |  |

**Example request body**

```json
{
    "title": "End of Unit Science Assessment",
    "description": "Update Assessment covering topics from chapters 1-5",
    "duration": 120,
    "deadline": "2026-03-29",
    "publishedAt": "2026-03-24",
    "closeSubmissionDate": "2026-03-30",
    "addStudentIds": [
        "289636822823221995"
    ],
    "removeStudentIds": [
        "289636822206659284"
    ]
}
```

**Example response**

```json
{
    "response": {
        "assignment": {
            "id": "359142002295576487",
            "message": "Assignment updated successfully",
            "title": "End of Unit Science Assessment",
            "description": "Update Assessment covering topics from chapters 1-5",
            "duration": 120,
            "deadline": "2026-03-29T00:00:00Z",
            "publishedAt": "2026-03-24T00:00:00Z",
            "closeSubmissionDate": "2026-03-30T00:00:00Z",
            "studentsAdded": 0,
            "studentsRemoved": 0
        }
    }
}
```

#### Get Student Assignments Ratings

`GET /public/v2/student-assignments?curriculumProgramId=String`  
Available in: 1.0 and 2.0

Retrieves student-level assignment data for a given curriculum program.

Supports filtering by assignment IDs and student IDs, along with cursor-based pagination.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Unique Identifier of the Curriculum Program |
| `assignmentIds` *(optional)* | String | Unique Identifier of the assignments. Pass comma separated values |
| `studentIds` *(optional)* | String | Unique identifier of the students. Pass comma separated values |
| `academicYearId` *(optional)* | String | Unique identifier of the academic year. Defaults to the current academic year if not provided. |
| `count` *(optional)* | Integer | Number of records per page. Range (400-1000) default 400 |
| `cursor` *(optional)* | String | Pass the end cursor of previous page to fetch the next page |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "assignmentTitle": "Ozymandias",
                "assignmentType": "fmt",
                "studentName": "Reed Richards",
                "studentId": "277636828486444314",
                "evaluatedAt": null,
                "evaluationSharedAt": null,
                "assignmentId": "277637499126290809",
                "academicTermId": "277634214763957306",
                "academicTermName": "Term 1",
                "assessmentToolData": {
                    "remark": [
                        {
                            "id": "277951587530312429",
                            "message": "Comment"
                        }
                    ],
                    "mypObjectiveRubricRating": [
                        {
                            "id": "277942448116737589",
                            "value": "3-4",
                            "toolType": "MYP_OBJECTIVE_RUBRIC",
                            "criteriaId": "19356871",
                            "criteriaLabel": "Objective A: Analysing",
                            "objectiveLabel": "identify and comment upon significant aspects of texts",
                            "assessmentToolId": "277637375033606715"
                        },
                        {
                            "id": "295429498638186674",
                            "value": "1-2",
                            "toolType": "MYP_OBJECTIVE_RUBRIC",
                            "criteriaId": "19356911",
                            "criteriaLabel": "Objective B: Organizing",
                            "objectiveLabel": "organize opinions and ideas in a logical manner",
                            "assessmentToolId": "277637375033606715"
                        },
                        {
                            "id": "295429500676618419",
                            "value": "5-6",
                            "toolType": "MYP_OBJECTIVE_RUBRIC",
                            "criteriaId": "19356911",
                            "criteriaLabel": "Objective B: Organizing",
                            "objectiveLabel": "use referencing and formatting tools to create a presentation style suitable to the context and intention.",
                            "assessmentToolId": "277637375033606715"
                        },
                        {
                            "id": "295429508314446004",
                            "value": "1-2",
                            "toolType": "MYP_OBJECTIVE_RUBRIC",
                            "criteriaId": "19356874",
                            "criteriaLabel": "Objective C:  Producing text",
                            "objectiveLabel": "produce texts that demonstrate thought and imagination while exploring new perspectives and ideas arising from personal engagement with the creative process",
                            "assessmentToolId": "277637375033606715"
                        },
                        {
                            "id": "295429514354243765",
                            "value": "5-6",
  … (truncated — see Toddle docs for full example)
```

#### Get Student Assignment Ratings By Student Id

`GET /public/v2/student-assignments/:id`  
Available in: 1.0 and 2.0

Fetches complete information for a single student assignment, including assignment metadata, student details, submission status, and related grading information, identified by the provided student ID.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 299418884715319919 | Unique Identifier of the Student |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "assignmentTitle": "tera",
                "assignmentType": "smt",
                "studentName": "Arohi Mehra",
                "studentId": "299418884715319919",
                "evaluatedAt": null,
                "evaluationSharedAt": null,
                "assignmentId": "304862478192360579",
                "academicTermId": "277634214763957306",
                "academicTermName": "Term 1",
                "assessmentToolData": {
                    "score": [],
                    "scoreBasedRubric": []
                }
            },
            {
                "assignmentTitle": "🌿 Photosynthesis Explorer",
                "assignmentType": "ai_tutor",
                "studentName": "Arohi Mehra",
                "studentId": "299418884715319919",
                "evaluatedAt": null,
                "evaluationSharedAt": null,
                "assignmentId": "322534284621513897",
                "academicTermId": "277634214763957306",
                "academicTermName": "Term 1",
                "assessmentToolData": {}
            },
            {
                "assignmentTitle": "myp rubric",
                "assignmentType": "fmt",
                "studentName": "Arohi Mehra",
                "studentId": "299418884715319919",
                "evaluatedAt": "12-01-2026 11:35:34",
                "evaluationSharedAt": null,
                "assignmentId": "324837101579273626",
                "academicTermId": "277634214763957306",
                "academicTermName": "Term 1",
                "assessmentToolData": {
                    "mypObjectiveRubricRating": [],
                    "mypObjectiveCriteriaRating": [
                        {
                            "id": "337449779300677230",
                            "value": "2",
                            "criteriaId": "19356911",
                            "criteriaLabel": "Objective B: Organizing"
                        },
                        {
                            "id": "337449791921337968",
                            "value": "2",
                            "criteriaId": "19356871",
                            "criteriaLabel": "Objective A: Analysing"
                        }
                    ]
                }
            },
            {
                "assignmentTitle": "Ashwani Testing 1.0",
  … (truncated — see Toddle docs for full example)
```

#### Get Student Assignments Ratings with Filter

`GET /public/v2/student-assignment-result?curriculumProgramId=String&assessmentToolType=String`  
Available in: 1.0 and 2.0

| Assessment Tool Type | Response Key | Purpose |
| --- | --- | --- |
| `SCORE` | `score` | Returns the student's numeric score along with the maximum possible score for the assessment. |
| `COMMENT` | `remark` | Returns remarks provided by the evaluator for the student's submission. |
| `RUBRIC` | `rubric` | Returns rubric-based evaluations, including the selected descriptor for each criterion and indicator. |
| `CHECKLIST` | `checklist` | Returns the selected option for each checklist item used during the assessment. |
| `SINGLE_POINT_RUBRIC` | `singlePointRubric` | Returns ratings recorded using a Single Point Rubric, including the evaluated standard, criterion, and response value. |
| `MYP_OBJECTIVE_RUBRIC` | `mypObjectiveRubricRating` | Returns criterion-level ratings for IB MYP Objective Rubrics, including the objective and the assigned achievement level. |
| `MYP_OBJECTIVE_CRITERIA_RATING` | `mypObjectiveCriteriaRating` | Returns the overall grade assigned for each MYP objective criterion. |
| `STANDARD_BASED_RUBRIC` | `standardBasedRubric` | Returns rubric ratings mapped to curriculum standards along with the selected grade scale value and descriptor. |
| `SCORE_BASED_RUBRIC` | `scoreBasedRubric` | Returns rubric evaluations where each descriptor contributes a numeric score. |
| `GRADE_SCALE_TOOL` | `gradeScaleTool` | Returns ratings based on a configured grade scale |
| `DP_ASSESSMENT_RUBRIC` | `dpAssessmentCriteria` | Returns criterion-wise scores for IB Diploma Programme (DP) assessments, including the criterion, objective, and awarded marks. |
| `ASSESSMENT_GRADE_BOUNDARY` | `ibGradeScale` | Returns the overall IB grade awarded using the IB grade boundary |
| `SUBJECT_STANDARDS` | `subjectStandards` | Returns ratings assigned against standards assessed in assessment. |
| `SKILLS` | `skills` | Returns ratings assigned for specific skills evaluated in the assessment. |
| `CONCEPTS` | `concepts` | Returns ratings assigned for concepts assessed in the assignment. |
| `LEARNER_PROFILES` | `learnerProfiles` | Returns ratings assigned for learner profile attributes. |

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Unique identifier of the curriuclum program. |
| `assessmentToolType` | String | Type of assessment tool used to filter assignment results |
| `academicYearId` *(optional)* | String | Unique identifier of the academic year. If not provided, the current academic year is used. |
| `assignmentIds` *(optional)* | String | Comma-separated list of assignment IDs. Returns results only for the specified assignments. |
| `studentIds` *(optional)* | String | Comma-separated list of student IDs. Returns assignment results only for the specified students. |
| `gradingPeriodId` *(optional)* | String | Unique identifier of the grading period used to filter assignment results. |
| `count` *(optional)* | Integer | Maximum number of records to return in a single response. Default: 400. Maximum: 1000. |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
  "response": {
    "edges": [
      {
        "assignmentTitle": "Maths",
        "assignmentType": "fmt",
        "studentName": "Tushar Gupta",
        "studentId": "141030251588232716",
        "evaluatedAt": null,
        "evaluationSharedAt": null,
        "assignmentId": "391427566163995286",
        "gradingPeriodId": "287879237770153157",
        "gradingPeriodName": "Term 4",
        "assessmentToolData": {
          "score": [
            {
              "ratingId": "123",
              "maxScore": 100,
              "scoreValue": 95
            }
          ],
          "remark": [
            {
              "remarkId": "123",
              "remarkMessage": "Excellent work"
            }
          ],
          "rubric": [
            {
              "responseId": "123",
              "toolType": "RUBRIC",
              "assessmentToolId": "456",
              "criteriaId": "789",
              "criteriaLabel": "Knowledge",
              "indicatorId": "100",
              "indicatorLabel": "Understanding",
              "descriptorId": "200",
              "descriptorLabel": "Excellent"
            }
          ],
          "skills": [
            {
              "ratingId": "123",
              "skillId": "SK001",
              "skillLabel": "Research Skills",
              "gradeValueId": "21002",
              "gradeValueLabel": "Exceeding Expectations",
              "gradeValueAbbreviation": "EE",
              "gradeScaleId": "5001",
              "gradeScaleLabel": "Standards Grade Scale"
            }
          ],
          "concepts": [
            {
              "ratingId": "123",
              "conceptId": "CON001",
              "conceptLabel": "Change",
              "gradeValueId": "21002",
              "gradeValueLabel": "Exceeding Expectations",
              "gradeValueAbbreviation": "EE",
  … (truncated — see Toddle docs for full example)
```

#### Create Student Assignment Rating

`POST /public/v2/student-assignment-result`  
Available in: 1.0 and 2.0

Create a result (score or comment) for a student's assignment submission.

---

Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| assignmentId | String | Yes | Unique identifier of the assignment |
| studentId | String | Yes | Unique identifier of the student |
| gradingPeriodId | String | Yes | Unique identifier of the grading period in which assignment is created. |
| curriculumProgramId | String | Yes | Unique identifier of the curriculum program |
| toolType | String | Yes | Type of result: `SCORE` or `COMMENT` |
| postedResult | String | Yes | Score value or comment text |

**Example request body**

```json
{
    "studentId": "289636822206659284",
    "assignmentId": "355157995765634296",
    "postedResult": "99",
    "gradingPeriodId": "302232906535800934",
    "curriculumProgramId": "284899890109094778",
    "toolType": "SCORE"
}
```

**Example response**

```json
{
    "response": {
        "assignment": {
            "id": "355166475138383696",
            "studentId": "289636822206659284",
            "assignmentId": "355157995765634296",
            "gradingPeriodId": "302232906535800934",
            "toolType": "COMMENT"
        }
    }
}
```

### Progress Reports

#### Get Progress Report Sets

`GET /public/v2/progress-report-sets?curriculumProgramId=String`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Filters progress report set to a specific curriculum program [ Required ] |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "353373244700493890",
                "title": "Report set",
                "createdAt": "2026-02-25",
                "deadline": "2026-03-12",
                "reportingStartDate": "2025-08-31",
                "reportingEndDate": "2025-12-31",
                "template": {
                    "id": "353373144116891014",
                    "name": "Template"
                },
                "entity": [
                    {
                        "id": "353373244981514178",
                        "name": "Year 1 @#$%",
                        "students": [
                            {
                                "studentProgressReportId": "353373245308670350",
                                "studentId": "299418884715319919",
                                "studentName": "Arohi Mehra",
                                "progressReportStatus": "PENDING"
                            },
                            {
                                "studentProgressReportId": "353373245325447570",
                                "studentId": "295795737650792010",
                                "studentName": "Darth Patel",
                                "progressReportStatus": "PENDING"
                            },
                            {
                                "studentProgressReportId": "353373245325447571",
                                "studentId": "289966113972829969",
                                "studentName": "Divyal Jain",
                                "progressReportStatus": "PENDING"
                            },
                            {
                                "studentProgressReportId": "353373245329641876",
                                "studentId": "289683588578818839",
                                "studentName": "Divyal Jain",
                                "progressReportStatus": "PENDING"
                            },
                            {
                                "studentProgressReportId": "353373245325447569",
                                "studentId": "299307231810161661",
                                "studentName": "Ishan Awasthi",
                                "progressReportStatus": "PENDING"
                            },
                            {
                                "studentProgressReportId": "353373245325447568",
                                "studentId": "299418644033573485",
                                "studentName": "Naina Talwar",
                                "progressReportStatus": "PENDING"
                            },
                            {
                                "studentProgressReportId": "353373245329641877",
                                "studentId": "277636828486444314",
                                "studentName": "Reed Richards",
                                "progressReportStatus": "PENDING"
  … (truncated — see Toddle docs for full example)
```

#### Get Progress Report templates

`GET /public/v2/progress-report-templates?curriculumProgramId=String`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Filters progress report templates to a specific curriculum program [ Required ] |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "327760802507393529",
                "name": "Test",
                "sections": {
                    "Page 2": [
                        {
                            "sectionId": "commentBox=>NEW_BMoPuNHA0f",
                            "sectionLabel": "learning "
                        }
                    ],
                    "Page title": [
                        {
                            "sectionId": "commentBox=>NEW_OBnZignFHU",
                            "sectionLabel": "title"
                        }
                    ],
                    "Subject title": [
                        {
                            "sectionId": "commentBox=>NEW_xKEVJYNxSa",
                            "sectionLabel": "subject"
                        }
                    ]
                }
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": "MjAyNi0wMi0yNSAxMDowODoxNi4yODc5MSwyMDI2LTAyLTI1IDEwOjA4OjE2LjI4NzkxIyM9PT4jIzM1MzM3MzE0NDExNjg5MTAxNA%3D%3D",
            "endCursor": null
        },
        "totalCount": 1
    }
}
```

#### Get Progress Report Remark

`GET /public/v2/progress-report-remark?progressReportSetId=String`  
Available in: 1.0 and 2.0

This API only exposes **Teacher Comment Boxes**, which are attached separately to a new page in the Progress Report template.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `progressReportSetId` | String | Unique Identifier of the Progress Report Set |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |
| `studentIds` *(optional)* | String | Unique identifiers of the students. (Comma Separated Ids) |

**Example response**

```json
{
    "response": {
        "totalCount": "2",
        "edges": [
            {
                "studentId": "329708439393538921",
                "studentName": "Aditya Verma",
                "progressReportSetId": "381554756352479237",
                "progressReportSetName": "Checking data issue",
                "remarks": [
                    {
                        "studentProgressReportId": "381554756960661623",
                        "studentProgressReportStatus": "LOCKED",
                        "sectionId": "commentBox=>NEW_YwaiwuhmAe",
                        "sectionLabel": "Add comment here",
                        "sectionRemark": "not bad<div>not bad </div><div>now you</div>",
                        "createdBy": "262314",
                        "updatedBy": "262314",
                        "createdAt": "2026-05-14T04:41:38+00:00",
                        "updatedAt": "2026-05-14T04:41:41+00:00"
                    }
                ]
            },
            {
                "studentId": "329754116853076845",
                "studentName": "Kumar Sharma",
                "progressReportSetId": "381554756352479237",
                "progressReportSetName": "Checking data issue",
                "remarks": [
                    {
                        "studentProgressReportId": "381554756960661627",
                        "studentProgressReportStatus": "PENDING",
                        "sectionId": "commentBox=>NEW_YwaiwuhmAe",
                        "sectionLabel": "Add comment here",
                        "sectionRemark": "hey <div>how </div><div>are </div><div>you</div>",
                        "createdBy": "262314",
                        "updatedBy": "262314",
                        "createdAt": "2026-05-14T04:55:24+00:00",
                        "updatedAt": "2026-05-22T04:40:15+00:00"
                    },
                    {
                        "studentProgressReportId": "381554756960661624",
                        "studentProgressReportStatus": "PENDING",
                        "sectionId": "commentBox=>NEW_YwaiwuhmAe",
                        "sectionLabel": "Add comment here",
                        "sectionRemark": "k<div>k</div><div>k</div><div>k</div><div><br></div>",
                        "createdBy": "262314",
                        "updatedBy": "262314",
                        "createdAt": "2026-05-14T04:54:48+00:00",
                        "updatedAt": "2026-05-14T04:54:48+00:00"
                    }
                ]
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": null,
            "endCursor": null
        }
  … (truncated — see Toddle docs for full example)
```

#### Get Student Progress Report Ratings

`GET /public/v2/student-progress-report-ratings?curriculumProgramId=String&progressReportSetId=String`  
Available in: 1.0 and 2.0

Returns student progress report ratings, including unit, project, category-level ratings, and calculated rollups such as credits, grade points, and quality points.

- **New grading setup:** Returns ratings only for **locked progress reports**.
- **Grading 1.0:** Returns ratings only when they are **published**. For PYP, this includes ATL, benchmark, concept, learner profile, and subject ratings.
- `evaluatedElementHierarchyLevel` is always `null` in the new grading setup.
- `classId` and `className` are populated only for Grading 1.0 (PYP); they are `null` in the new grading setup.
- Use `evaluatedElementType` to identify what the rating is against.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Unique identifier of the curriuclum program. [Required] |
| `progressReportSetId` | String | Unique identifier of the progress report set. [Required] |
| `studentIds` *(optional)* | String | Filter by specific student ids by passing comma-separated ids. |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 100) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "progressReportSetId": "411327709784839772",
                "progressReportSetTitle": "Multi set ",
                "studentId": "305876680260459815",
                "studentName": "Alex Peirera",
                "gradeName": "Parent Toddler SUbjects",
                "gradeId": "284899892139133106",
                "ratings": [
                    {
                        "classId": null,
                        "className": null,
                        "subjectId": "284899892306916494",
                        "subjectName": "English",
                        "sectionId": "284899892306916494",
                        "sectionType": "Subject",
                        "sectionName": "English",
                        "evaluatedElementId": "284899892306916494",
                        "evaluatedElementType": "SUBJECT",
                        "evaluatedElementTitle": "English",
                        "evaluatedElementHierarchyLevel": null,
                        "assmtToolId": "288442611251809471",
                        "assmtToolTitle": "Overall score",
                        "categoryId": "329744471023419914",
                        "categoryName": "Testing 1.0",
                        "gradingPeriodId": "289627017530313962",
                        "gradingPeriodTitle": "Term 1",
                        "value": "96.00",
                        "abbreviation": null
                    },
                    {
                        "classId": null,
                        "className": null,
                        "subjectId": "284899892306916494",
                        "subjectName": "English",
                        "sectionId": "284899892306916494",
                        "sectionType": "Subject",
                        "sectionName": "English",
                        "evaluatedElementId": "284899892306916494",
                        "evaluatedElementType": "SUBJECT",
                        "evaluatedElementTitle": "English",
                        "evaluatedElementHierarchyLevel": null,
                        "assmtToolId": "288442611251809471",
                        "assmtToolTitle": "Overall score",
                        "categoryId": null,
                        "categoryName": null,
                        "gradingPeriodId": "289627017530313962",
                        "gradingPeriodTitle": "Term 1",
                        "value": "96.00",
                        "abbreviation": null
                    },
                    {
                        "classId": null,
                        "className": null,
                        "subjectId": "284899892323693711",
                        "subjectName": "Arts",
                        "sectionId": "284899892323693711",
                        "sectionType": "Subject",
  … (truncated — see Toddle docs for full example)
```

#### Create Progress Report Remark

`POST /public/v2/progress-report-remark`  
Available in: 1.0 and 2.0

Create remarks for student progress reports using predefined comment sections.

---

###### Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| progressReportSetId | String | Yes | Identifier of the Progress Report Set |
| data | Array of object | Yes | Array of remarks to be created |
| data[].sectionId | String | Yes | Comment section ID from template |
| data[].studentProgressReportId | String | Yes | Student progress report identifier |
| data[].message | String | Yes | HTML-supported remark content |

**Example request body**

```json
{
  "progressReportSetId": "327761027586327869",
  "data": [
    {
      "sectionId": "commentBox=>NEW_BMoPuNHA0f",
      "studentProgressReportId": "327761028290980176",
      "message": "<p>Demonstrates strong understanding of concepts.1</p>"
    }
  ]
}
```

**Example response**

```json
{
    "response": {
        "success": true,
        "remarksCreated": 1,
        "reportSetId": "327761027586327869",
        "studentCount": 1
    }
}
```

### Teacher Notes

#### Teacher Note Types

`GET /public/v2/teacher-note-types`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `teacherNoteTypeId` *(optional)* | String | Unique Identifier of the teacher note type. |
| `label` *(optional)* | String | Filter the teacher note type on the basis of title |
| `count` *(optional)* | String | No. of record per page (default: 25, max: 100) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page |

**Example response**

```json
{
    "response": {
        "totalCount": 1,
        "edges": [
            {
                "id": "3",
                "label": "Behaviour"
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": "Mw%3D%3D",
            "endCursor": "Mw%3D%3D"
        }
    }
}
```

#### Teacher Note Type By Id

`GET /public/v2/teacher-note-types/:id`  
Available in: 1.0 and 2.0

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 4 |  |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "4",
                "label": "Parent Teacher Meeting"
            }
        ]
    }
}
```

#### Get Teacher Notes

`GET /public/v2/teacher-notes`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `studentId` *(optional)* | string | Unique identifier of the student. |
| `teacherNoteId` *(optional)* | string | Unique identifier of the teacher note. |
| `count` *(optional)* | integer | Number of records per page. (Maximum: 400, Default: 400) |
| `cursor` *(optional)* | string | Pass the endCursor of current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "totalCount": 9,
        "edges": [
            {
                "id": "364147824180333020",
                "studentId": "291755415329310273",
                "title": "Wonderful",
                "description": "Okay ",
                "teacherNoteType": "Behaviour",
                "createdBy": "284898055482772851",
                "createdAt": "2026-03-26 22:13:00",
                "updatedBy": "284898055482772851",
                "updatedAt": "2026-03-26 22:13:00"
            },
            {
                "id": "364148016212347357",
                "studentId": "291755415329310273",
                "title": "good one",
                "description": "amazing effort + 1",
                "teacherNoteType": "Parent Teacher Meeting",
                "createdBy": "284898055482772851",
                "createdAt": "2026-03-26 22:13:45",
                "updatedBy": "284898055482772851",
                "updatedAt": "2026-03-26 22:16:24"
            },
            {
                "id": "364151223135242718",
                "studentId": "291755415329310273",
                "title": "checking ",
                "description": "amazing effort",
                "teacherNoteType": "Behaviour",
                "createdBy": "284898055482772851",
                "createdAt": "2026-03-26 22:26:30",
                "updatedBy": "284898055482772851",
                "updatedAt": "2026-03-26 22:26:30"
            },
            {
                "id": "364217659396458975",
                "studentId": "291755415329310273",
                "title": "testing 1.0 + 12",
                "description": "amazing",
                "teacherNoteType": "Behaviour",
                "createdBy": "284898055482772851",
                "createdAt": "2026-03-27 02:50:30",
                "updatedBy": "284898055482772851",
                "updatedAt": "2026-03-27 04:07:27"
            },
            {
                "id": "364232585573829088",
                "studentId": "291755415329310273",
                "title": "API Test + 1",
                "description": "amazing effort + 1",
                "teacherNoteType": "Parent Teacher Meeting",
                "createdBy": "284898055482772851",
                "createdAt": "2026-03-27 03:49:48",
                "updatedBy": "284898055482772851",
                "updatedAt": "2026-03-27 04:22:23"
            },
            {
  … (truncated — see Toddle docs for full example)
```

#### Get Teacher Note By Id

`GET /public/v2/teacher-notes/:id`  
Available in: 1.0 and 2.0

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 364147824180333020 |  |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "364147824180333020",
                "studentId": "291755415329310273",
                "title": "Wonderful",
                "description": "Okay ",
                "teacherNoteType": "Behaviour",
                "createdBy": "284898055482772851",
                "createdAt": "2026-03-26 22:13:00",
                "updatedBy": "284898055482772851",
                "updatedAt": "2026-03-26 22:13:00"
            }
        ]
    }
}
```

#### Create Teacher Note

`POST /public/v2/teacher-notes`  
Available in: 1.0 and 2.0

Create a teacher note for a student.

---

###### Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| title | String | Yes | Title of the note |
| description | String | No | Additional description of the note |
| teacherNoteTypeId | String | No | Type identifier for the teacher note |
| studentId | String | Yes | Unique identifier of the student |
| staffId | String | Yes | Unique identifier of the staff/teacher |

**Example request body**

```json
{
  "title": "Assignment Result",
  "description": "amazing effort",
  "teacherNoteTypeId": "4",
  "studentId": "291755415329310273",
  "staffId": "336124930716342955"
}
```

**Example response**

```json
{
    "response": {
        "teacherNote": {
            "id": "365641800796342766",
            "title": "Assignment Result",
            "description": "amazing effort",
            "teacherNoteTypeId": "4",
            "studentId": "291755415329310273",
            "createdAt": "2026-03-31 01:09:31",
            "createdBy": "336124930716342955"
        }
    }
}
```

<details><summary>Toddle 1.0 version of this endpoint's notes</summary>

Create a teacher note for a student.

---

###### Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| title | String | Yes | Title of the note |
| description | String | No | Additional description of the note |
| teacherNoteTypeId | String | Yes | Type identifier for the teacher note |
| studentId | String | Yes | Unique identifier of the student |
| staffId | String | Yes | Unique identifier of the staff/teacher |

</details>

#### Update Teacher Note

`PUT /public/v2/teacher-notes/:id`  
Available in: 1.0 and 2.0

Update an existing teacher note.

---

###### Request Body

| Field Name | Type | Required | Description |
| --- | --- | --- | --- |
| staffId | String | Yes | Staff ID (must be the same as used during creation) |
| title | String | No | Updated title of the note |
| description | String | No | Updated description |
| teacherNoteTypeId | String | No | Updated teacher note type ID |

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | 364232585573829088 |  |

**Example request body**

```json
{
  "title": "Assignment Result Test 1",
  "description": "Amazing effort",
  "teacherNoteTypeId": "3",
  "staffId": "336124930716342955"
}
```

**Example response**

```json
{
    "response": {
        "teacherNote": {
            "id": "365641800796342766",
            "title": "Assignment Result Test 1",
            "description": "Amazing effort",
            "teacherNoteTypeId": "3",
            "studentId": "291755415329310273",
            "updatedAt": "2026-03-31 01:12:36",
            "updatedBy": "336124930716342955"
        }
    }
}
```

### Standards

#### Get Standard Sets

`GET /public/v2/standard-sets?curriculumProgramId=String`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Unique identifier of the curriuclum program. |
| `subjectIds` *(optional)* | String | Unique identifier of subject (comma separated ids) |
| `isArchived` *(optional)* | Boolean | Filter standard sets by archival status. |
| `status` *(optional)* | String | Filter standard sets by status. Possible status: PARTIALLY\_PUBLISHED, DRAFT, NOT\_CONFIGURED, PUBLISHED |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "284899893581972172",
                "title": "English",
                "type": "UBD_LEARNING_STANDARD",
                "isArchived": false,
                "createdAt": "2025-08-20T11:20:01.188Z",
                "createdBy": "284898055482772851",
                "updatedAt": null,
                "updatedBy": null,
                "prefix": "AAAP",
                "status": "DRAFT",
                "subjectId": "284899892306916494"
            }
        ],
        "pageInfo": {
            "hasNextPage": false,
            "hasPreviousPage": false,
            "startCursor": "Mjg0ODk5ODkzNTgxOTcyMTcyLDIwMjUtMDgtMjAgMTE6MjA6MDEuMTg4ODQ5IyM9PT4jIzI4NDg5OTg5MzU4MTk3MjE3Mg==",
            "endCursor": "Mjg0ODk5ODkzNTgxOTcyMTcyLDIwMjUtMDgtMjAgMTE6MjA6MDEuMTg4ODQ5IyM9PT4jIzI4NDg5OTg5MzU4MTk3MjE3Mg=="
        }
    }
}
```

#### Get Standards

`GET /public/v2/standards?curriculumProgramId=String&standardSetId=String`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Unique identifier of the curriuclum program. |
| `standardSetId` | String | Unique identifier of standard set. |
| `depth` *(optional)* | Integer | Filter standards by hierarchy depth |
| `subjectIds` *(optional)* | String | Filter standards by subject ids (pass comma separated ids) |
| `gradeIds` *(optional)* | String | Filter standards by grade ids (pass comma separated ids) |
| `teacherCourseIds` *(optional)* | String | Filter standards by teacher course ids (pass comma separated ids) |
| `isArchived` *(optional)* | Boolean | Filter standards by archival status. |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 400) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "response": {
        "edges": [
            {
                "id": "351127956678000135",
                "label": "Vedic Math",
                "parentId": "351127956514422278",
                "code": "",
                "depth": 1,
                "type": "LEARNING_OUTCOME",
                "description": "nice",
                "isPowerStandard": true,
                "isGradedStandard": true,
                "isArchived": false,
                "gradingType": "INDIVIDUAL",
                "updatedBy": "284898055482772851",
                "updatedAt": "2026-05-28T06:52:41.651Z",
                "createdAt": "2026-02-19T05:26:41.845Z",
                "createdBy": "284898055482772851",
                "children": [
                    "351127956690583049",
                    "351127956703165962",
                    "351127956711554571",
                    "351127956728331788",
                    "351127956728331789",
                    "351127956728331790",
                    "351127956728331791",
                    "351127956745109008",
                    "351127956749303313",
                    "351127956753497618",
                    "351127956757691923",
                    "351127956774469140",
                    "351127956774469141",
                    "351127956778663446",
                    "351127956778663447",
                    "351127956778663448",
                    "351127956778663449",
                    "351127956782857754",
                    "351127956782857755",
                    "351127956782857756",
                    "351127956782857757",
                    "351127956782857758",
                    "351127956782857759",
                    "351127956782857760",
                    "351127956782857761",
                    "351127956782857762",
                    "351127956782857763",
                    "351127956782857764",
                    "351127956782857765",
                    "351127956787052070",
                    "351127956787052071",
                    "351127956787052072",
                    "351127956787052073",
                    "351127956787052074",
                    "351127956787052075",
                    "351127956787052076"
                ],
                "gradeIds": [
                    "351123854082453758",
                    "351123854090842369"
  … (truncated — see Toddle docs for full example)
```

#### Get Student Standard Ratings

`GET /public/v2/student-standard-ratings?curriculumProgramId=String`  
Available in: 1.0 and 2.0

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumProgramId` | String | Unique identifier of the curriuclum program. |
| `academicYearId` *(optional)* | String | Unique identifier of the academic year (defaults to current academic year) |
| `gradingPeriodId` *(optional)* | String | Unique identifier of the grading period. |
| `standardIds` *(optional)* | String | Filter by specific standard ids by passing comma-separated ids. |
| `studentIds` *(optional)* | String | Filter by specific student ids by passing comma-separated ids. |
| `teacherCourseIds` *(optional)* | String | Filter by specific teacher course ids by passing comma-separated ids. |
| `subjectIds` *(optional)* | String | Filter by specific subject ids by passing comma-separated ids. |
| `count` *(optional)* | Integer | Number of records per page. (default: 100, max: 100) |
| `cursor` *(optional)* | String | Pass the endCursor of the current page to fetch the next page. |

**Example response**

```json
{
    "totalCount": 3,
    "edges": [
        {
            "studentId": "351127817687141613",
            "studentName": "Alex Peirera",
            "ratings": [
                {
                    "subjectId": "351123854157953210",
                    "subjectLabel": "Arts",
                    "teacherCourseId": null,
                    "teacherCourseLabel": null,
                    "gradingPeriodId": "351127475096392489",
                    "gradingPeriodLabel": "Term 1",
                    "academicCriteriaSetId": "351128353857609323",
                    "academicCriteriaSetLabel": "A to F ",
                    "standardId": "351127956690583049",
                    "standardLabel": "Solve sums on Complement",
                    "value": "B+",
                    "isOverridden": false
                },
                {
                    "subjectId": "351123854157953210",
                    "subjectLabel": "Arts",
                    "teacherCourseId": null,
                    "teacherCourseLabel": null,
                    "gradingPeriodId": "351127475096392489",
                    "gradingPeriodLabel": "Term 1",
                    "academicCriteriaSetId": "351128353857609323",
                    "academicCriteriaSetLabel": "A to F ",
                    "standardId": "351127956703165962",
                    "standardLabel": "Using Sutra :- Nikhilam Navatascaramam Dasatah – Subtract all from 9 and last from 10",
                    "value": "B",
                    "isOverridden": false
                },
                {
                    "subjectId": "351123854157953210",
                    "subjectLabel": "Arts",
                    "teacherCourseId": null,
                    "teacherCourseLabel": null,
                    "gradingPeriodId": "351127475096392489",
                    "gradingPeriodLabel": "Term 1",
                    "academicCriteriaSetId": "351128353857609323",
                    "academicCriteriaSetLabel": "A to F ",
                    "standardId": "351127956745109008",
                    "standardLabel": "Using Sutra:- Ekadhikena Purvena – one more than the Previous",
                    "value": "B+",
                    "isOverridden": true
                },
                {
                    "subjectId": "351123854157953210",
                    "subjectLabel": "Arts",
                    "teacherCourseId": null,
                    "teacherCourseLabel": null,
                    "gradingPeriodId": "351127475096392489",
                    "gradingPeriodLabel": "Term 1",
                    "academicCriteriaSetId": "351128353857609323",
                    "academicCriteriaSetLabel": "A to F ",
                    "standardId": "351127956745109008",
                    "standardLabel": "Using Sutra:- Ekadhikena Purvena – one more than the Previous",
  … (truncated — see Toddle docs for full example)
```

### Toddle 1.0-only endpoints

#### Create Subject

`POST /public/v2/subjects`  
Available in: 1.0 only

PYP Subject Creation :

- `name` and `curriculumId` is required. `grades` is optional.
- For PYP subject, Example request Body :

```
{
   "name" : "PYP Subject Title",
    "grades" : [
      "Grade 1"
   ],
   "curriculumId" : "99617093908955695"
}
```

To Create a MYP subject, use [Subject Groups Api Using MYP curriculumId](https://documenter.getpostman.com/view/25308020/2s93eeQ9CK#7de411b4-5b2e-4916-8f8c-d437d2e7b516) api to fetch `presetSubjectId` and `subjectGroupId`.

- `name`, `grades` and `curriculum` are requred fields, including fields listed below.

| Request Body Input | **Fields From Subject Group Api** | **Required** |
| --- | --- | --- |
| presetSubjectId | presetSubjectId | Yes |
| subjectGroupId | subjectGroupId | Yes |

- For MYP subject, Example request Body :

```
{
   "name" : "MYP Subject Title",
    "grades" : [
      "Year 2"
   ],
   "presetSubjectId" : "3249043584324"
   "curriculumId" : "844039660941778573"
    "subjectGroupId": "99617136107862453", 
}
```

To create a DP subject use [Subject Groups Api Using DP curriculumId](https://documenter.getpostman.com/view/25308020/2s93eeQ9CK#7de411b4-5b2e-4916-8f8c-d437d2e7b516) to get all the required data to create subject.  
Here are the fields required.

| Request Body Input | Fields From Subject Group Api | **Required** |
| --- | --- | --- |
| responseLanguageId | responseLanguageId | Yes ( If not null ) |
| subjectlevelId | subjectlevelId | Yes ( if not null ) |
| subjectGroupId | subjectGroupId | Yes |
| ibOfferedSubjectId | subjectid | Yes |
| curriculumId | Curriculum ID for DP | Yes |

- For DP subject, Example request Body :

```
{
        "curriculumId" : "92358459462254986", 
        "responseLanguageId" : "2", 
        "subjectLevelId" : "63",
        "subjectGroupId" : "9",
        "ibOfferedSubjectId" : "287"
}
```

- For some subject Groups from [Subject Groups Api](https://documenter.getpostman.com/view/25308020/2s93eeQ9CK#7de411b4-5b2e-4916-8f8c-d437d2e7b516), subjectLevelId or responseLangaugeId is null, in that case here is the example request body.

```
{
        "curriculumId" : "92358459462254986", 
        "subjectGroupId" : "9",
        "ibOfferedSubjectId" : "287"
}
```

**Example response**

```json
{
    "response": {
        "subjects": {
            "id": "100396609417785732",
            "name": "PYP Subject Title",
            "ibOfferedSubjectId": "287"
             "presetSubjectId": "1860206451505800",
        }
    }
}
```

#### Archive Subject

`PUT /public/v2/subjects/:id/archive`  
Available in: 1.0 only

Required : `id` of Subject which neetds to be archived in path variable.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <subjectId>  | Unique Identifier for Subject |

**Example response**

```json
{
    "response": {
        "subjects": true
    }
}
```

#### Unarchive Subject

`PUT /public/v2/subjects/:id/unarchive`  
Available in: 1.0 only

Required : `id` of Subject which neetds to be unarchived as path variable.

**Path parameters**

| Name | Example | Description |
|---|---|---|
| `id` | <subjectId> | Unique Identifier for Subject |

**Example response**

```json
{
    "response": {
        "subjects": true
    }
}
```

#### Get Excusals

`GET /public/v2/excusals`  
Available in: 1.0 only

This endpoint makes an HTTP GET request to retrieve attendance excusals from the specified domain. The request includes query parameters for curriculumIds, academicYearIds, courseIds, studentIds, startDate, endDate, status, type, attendanceOptionIds, count, and cursor. These parameters allow for filtering and pagination of the results.

The response will include the attendance excusals based on the provided query parameters, with details such as excusal id, studentId, durationType, startDate, endDate, reason, periodIds, attendanceOptionId and status.

**Query parameters**

| Name | Example | Description |
|---|---|---|
| `curriculumIds` *(optional)* | ["872348723"] | Comma-separated unique identifiers for curriculums |
| `academicYearIds` *(optional)* | [] String (Required) | Comma-separated unique identifiers for academic years |
| `courseIds` *(optional)* | [] String | Comma-separated unique identifiers for courses. If provided, only excusals of those courses's students will be returned |
| `studentIds` *(optional)* | [] String | Comma-separated unique identifiers for students. If provided, only excusals of those students will be returned |
| `startDate` *(optional)* | String | String containing startDate in the format "YYYY-MM-DD" |
| `endDate` *(optional)* | String | String containing endDate in the format "YYYY-MM-DD" |
| `status` *(optional)* | String | ["ALL", "PENDING", "MARKED"] |
| `attendanceOptionIds` *(optional)* | [] String | Comma-separated unique identifiers for attendance codes. If provided, only excusals marked with those attendance codes will be returned |
| `count` *(optional)* | Integer | Number of periods to return |
| `cursor` *(optional)* | String | Previous response endCursor to get next page |

**Example response**

```json
{
  "response": {
    "totalCount": 7,
    "edges": [
      {
        "id": 34859843,
        "label": "Present",
        "isDefault": true,
        "abbreviation": "P",
        "presentInCampus": true,
        "attendanceCategoryId": "2348",
        "curriculumProgramSettings": [
          {
            "curriculumId": "2769",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "ENABLED"
          },
          {
            "curriculumId": "2768",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "DISABLED"
          }
        ],
        "academicYearId": "3913"
      },
      {
        "id": 34855534,
        "label": "Absent",
        "value": 0,
        "isDefault": true,
        "abbreviation": "A",
        "presentInCampus": false,
        "attendanceCategoryId": "2348",
        "curriculumProgramSettings": [
          {
            "curriculumId": "2769",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "ENABLED"
          },
          {
            "curriculumId": "2768",
            "value": 1,
            "sendSMS": false,
            "sendEmail": true,
            "status": "DISABLED"
          }
        ],
        "academicYearId": "3913"
      }
    ],
    "pageInfo": {
      "hasNextPage": true,
      "hasPreviousPage": false,
      "startCursor": "eyJjdXJzb3IiiJrdW1hciI",
  … (truncated — see Toddle docs for full example)
```

#### Progress Summary

`POST /public/open-api/v1/students/progress-summary`  
Available in: 1.0 only

| Field Name | Data Type | Description | Required |
| --- | --- | --- | --- |
| cursor | String | pass the endCursor value received in the previous response to get the next set of entries beyond that cursor | No |
| fromDate | String | return entries published after the date specified  format: “yyyy-mm-dd” | No |
| toDate | String | return entries published before the date specified  format: “yyyy-mm-dd” | No |
| academicYearId | String | return entries published in the specified  academicYear | No |
| count | String | number of rows to return. Maximum value set to 4000 (this can change in future)  default: 4000 | No |
| filters | Object | In order to selectively access data from specific sources, we support some filters. These help in filtering data for certain specific use cases. | No |

###### **Filters:**

| **Field Name** | **Data Type** | **Description** | **Required** |
| --- | --- | --- | --- |
| sourceTitle | String | filter by title, the student ratings pertaining to certain specific sources where ratings are picked from  applicable sources where this source title filter works:  Student Progress, Reports, Assessments, Projects | No |
| curriculumProgramId | String | Unique Identifier of the Curriculum | No |

**Note:** All of these parameters should be added to the request body.

##### **Limitations**

###### **Reports**

- UBD Overall score might not be visible based on the configuration of the template.
- Cumulative Term ratings will not be visible in the API output.
- Ratings from unlocked reports will not be present as part of the open API output.

###### **Assessment Learning Goals**

- PYP Learning goal ratings like Subject Standards, ATLs, etc are not covered.
- If an assessment is not linked with a term, its ratings will not be present as part of the output.
- Only the ratings from assessments which are marked as completed will be part of the output.

###### **Project Ratings**

- While ratings from Personal and Community Projects are covered as part of the output, ratings from Service as Actions are not part of the API output.
- Ratings from Community Projects that are configured as "Individually assessed" are not yet supported as part of the API Output.

###### **Worksheets**

- Ratings of worksheet assessments are not the part of API output.

**Example request body**

```json
{
    "count" : "1000",
    "fromDate" : "2025-08-01",
    "toDate" : "2025-09-01",
    "cursor" : "_cursor_",
    "filters" : {
        "sourceTitle" : "title filter text",
        "curriculumProgramId" : "5911"
    }
}
```

**Example response**

```json
{
  "response": {
    "data": [
      {
        "org_id": "4829",
        "org_name": "Greenfield Academy",
        "curr_prog_id": "5911",
        "curr_prog_title": "Future Leaders Programme",
        "acad_year_id": "9735",
        "acad_year_title": "2023-2024",
        "term_id": "238",
        "term_title": "Semester 1",
        "grade_id": "47890",
        "grade_name": "Grade VII",
        "subject_id": "139284",
        "subject_name": "Design Thinking",
        "subject_title": "Design Thinking",
        "class_id": "137842",
        "class_sourced_id": "ID-137842",
        "class_title": "Design Thinking – G7 – Mira",
        "student_id": "605832",
        "student_fname": "Arnav",
        "student_lname": "Kapoor",
        "is_imported": false,
        "published_at": "2023-08-14 10:45:32.123456",
        "updated_at": "2023-08-14 10:44:11.987654",
        "id": "19837462",
        "source_id": "24501877",
        "source_type": "CLASS_ASSIGNMENT",
        "assmt_title": "Creative Impact – 14th Aug",
        "assmt_score_category_id": null,
        "assmt_score_category": null,
        "assmt_max_score": null,
        "assmt_type": "le",
        "assmt_tool_id": "6723",
        "assmt_tool_type": "CUSTOM",
        "assmt_tool_title": "Reflection",
        "evaluated_element_id": "8574920",
        "evaluated_element_type": "MYP_LEARNING_STANDARD",
        "evaluated_element_hierarchy_level": "Strands",
        "evaluated_element_title": "Creative Impact",
        "value_id": "41298",
        "value": "Demonstrating"
      }
    ],
    "pageInfo": {
      "hasNextPage": true,
      "hasPreviousPage": false,
      "startCursor": "eyJwdWJsaXNoZWRfYXQiOiIyMDIzLTA4LTE0IDEwOjQ1OjMyLjEyMzQ1NiIsImlkIjoiMTk4Mzc0NjIifQ==",
      "endCursor": "eyJwdWJsaXNoZWRfYXQiOiIyMDIzLTA4LTE0IDEwOjQ0OjExLjk4NzY1NCIsImlkIjoiMTk4Mzc0NjIifQ=="
    }
  }
}
```
