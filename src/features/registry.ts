/**
 * Every feature of the extension, declared once.
 *
 * A feature's code moves from src/ into features/<id>/ in its own step of
 * the rebuild (docs/rebuild-plan.md): so far the flags switch and the
 * student sidebar (with its teacher group), whose runs are decided here
 * (define.ts shouldRun). The rest still live in src/ as they did in 0.8.
 * The registry is already the source of truth for what each feature is, so
 * the menu and the docs can be generated from it as
 * each one moves.
 *
 * Switch keys are src/lib/settings.ts DEFAULTS keys; registry.test.ts holds the
 * two together.
 */
import { defineFeature, type FeatureDefinition } from "./define";

/* Toddle's own features: its student flags, its canvas gradebook and its
   attendance dashboard. Every other feature is shared by every LMS. */
export const FEATURES = [
  defineFeature({
    id: "flags",
    lms: ["toddle"],
    title: "Flag visibility",
    /* the module's own switch; shown or concealed, within it, is its own
       setting (gbxHideFlags) */
    switch: "flagVisibility",
    pages: ["any"],
    needs: [],
  }),
  defineFeature({
    id: "my-classes",
    title: "My classes",
    switch: "myClasses",
    pages: ["any"],
    needs: [],
  }),
  defineFeature({
    id: "gradebook-columns",
    lms: ["toddle"],
    title: "Gradebook columns",
    switch: "gradebook",
    pages: ["gradebook"],
    needs: ["getAssignmentBasicDetails"],
  }),
  defineFeature({
    id: "gradebook-export",
    lms: ["toddle"],
    title: "Gradebook export (Excel and CSV)",
    // a part of the gradebook module, with a switch of its own
    module: "gradebook",
    switch: "gradebookExport",
    pages: ["gradebook"],
    needs: ["getAssignmentBasicDetails"],
  }),
  defineFeature({
    id: "classroom-export",
    lms: ["classroom"],
    title: "Google Classroom: grades export (Excel and CSV)",
    // its own module in the Google Classroom bucket (src/lib/modules.ts)
    switch: "classroomExport",
    pages: ["teaching"],
    // Classroom's API, through the worker (src/background/classroom.ts)
    needs: [],
  }),
  defineFeature({
    id: "classroom-attendance",
    lms: ["classroom"],
    title: "Google Classroom: attendance, saved to a Google Sheet",
    // its own module in the Google Classroom bucket (src/lib/modules.ts)
    switch: "classroomAttendance",
    pages: ["teaching"],
    /* Classroom's API for the class's students, and the Sheets API for
       its spreadsheet, both through the worker
       (src/background/attendance.ts) */
    needs: [],
  }),
  defineFeature({
    id: "gradebook-edit",
    lms: ["toddle"],
    title: "Gradebook: edit grades",
    // a part of the gradebook module, off until the teacher turns it on
    module: "gradebook",
    switch: "gradebookEdit",
    pages: ["gradebook"],
    needs: ["getAssignmentBasicDetails"],
  }),
  defineFeature({
    id: "student-sidebar",
    title: "Student sidebar",
    switch: "sidebar",
    // drawn or left out by the sidebar itself (model.ts SidebarParts)
    parts: [
      "sidebarFamily",
      "sidebarTimetable",
      "sidebarClassLists",
      "sidebarFlags",
    ],
    pages: ["teaching"],
    needs: [
      "getStudentDetails",
      "getCourseDetailsBatch",
      /* a class's subjects and grades: fail-soft, its own request */
      "getCourseDetailsByIds",
      "getTimetableWidgetEnrolledPeriods",
      "getStudentTabsAttendanceDetails",
      /* the week: the Timetable tab's week, a class's room and times */
      "getStudentsTimetableSlots",
      "getEnrolledPeriodsV3",
      "getStudentHomeroomAdvisors",
      "getStudentAlerts",
      /* a teacher's class lists: fail-soft, asked only when shown */
      "getStaffCourses",
      "getStaffBasicDetails",
      "getCourseStudents",
    ],
  }),
  defineFeature({
    id: "teacher-group",
    title: "A class's teachers",
    // part of the sidebar: its switch turns this off too
    switch: "sidebar",
    pages: ["teaching"],
    needs: ["getCourseDetailsBatch"],
  }),
  defineFeature({
    id: "teacher-names",
    title: "Teacher names",
    switch: "teacherNames",
    // the home page's rows and a profile's classes (teacher-names/index.tsx)
    parts: ["teacherNamesHome", "teacherNamesProfile"],
    pages: ["any"],
    needs: ["getCourseDetailsBatch"],
  }),
  defineFeature({
    id: "attendance-now",
    lms: ["toddle"],
    title: "Attendance dashboard: year group and class now",
    // the Students tab: a part of the Attendance dashboard module
    module: "attendance",
    switch: "attendanceStudents",
    pages: ["attendance"],
    // the "Now: class · teacher" line (src/features/attendance-now)
    needs: ["getCourseDetailsBatch"],
  }),
  defineFeature({
    id: "attendance-excusals",
    lms: ["toddle"],
    title: "Attendance dashboard: Excusals tab details",
    // the Excusals tab: a part of the Attendance dashboard module
    module: "attendance",
    switch: "attendanceExcusals",
    pages: ["attendance"],
    // reads Toddle's own answers only (src/page-world/attendance-page.js)
    needs: [],
  }),
] as const satisfies readonly FeatureDefinition[];

export type FeatureId = (typeof FEATURES)[number]["id"];

export function feature(id: FeatureId): FeatureDefinition {
  const f = FEATURES.find((x) => x.id === id);
  if (!f) throw new Error(`no such feature: ${id}`);
  return f;
}
