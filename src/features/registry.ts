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

/* Most 0.8 features find their place on a page by Toddle's markup, not by
   its address, so they are declared for every Toddle page. */
const ANY_PAGE = /^\//;
const GRADEBOOK = /\/gradebook\//;
/* Toddle's admin portal (School setup: /platform/school/<orgId>/…). The
   sidebar does not run there for now: Toddle's own student click goes
   through, and the page half takes nothing over: it is told "on" for one
   address only, and is off on any other (src/page-world/student-sidebar.js). */
export const ADMIN_PORTAL = /^\/+platform\/+school(?:\/|$)/i;
/* Every Toddle page but the admin portal. Any case, repeated slashes: as a
   router that ignores them would read it. */
const NOT_ADMIN = /^\/(?!\/*platform\/+school(?:\/|$))/i;

/** A page's path as Toddle's router reads it: percent-decoded, so
    `/platform/%73chool/…` is the admin portal too. */
export function pagePath(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

export const FEATURES = [
  defineFeature({
    id: "flags",
    title: "Flag visibility",
    /* the module's own switch; shown or concealed, within it, is its own
       setting (gbxHideFlags) */
    switch: "flagVisibility",
    pages: [ANY_PAGE],
    needs: [],
  }),
  defineFeature({
    id: "my-classes",
    title: "My classes",
    switch: "myClasses",
    pages: [ANY_PAGE],
    needs: [],
  }),
  defineFeature({
    id: "gradebook-columns",
    title: "Gradebook columns",
    switch: "gradebook",
    pages: [GRADEBOOK],
    needs: ["gbxAssessment"],
  }),
  defineFeature({
    id: "gradebook-export",
    title: "Gradebook export (Excel and CSV)",
    // a part of the gradebook module, with a switch of its own
    module: "gradebook",
    switch: "gradebookExport",
    pages: [GRADEBOOK],
    needs: ["gbxAssessment"],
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
    pages: [NOT_ADMIN],
    needs: [
      "teeStudentRoster",
      "teeClassTeachers",
      /* a class's subjects and grades: fail-soft, its own request */
      "teeClassDetails",
      "teeStudentDay",
      "teeStudentDayV3",
      /* the week: the Timetable tab's week, a class's room and times */
      "teeStudentWeek",
      "teeStudentWeekV3",
      "teeStudentHomeroom",
      "teeStudentAlerts",
      /* a teacher's class lists: fail-soft, asked only when shown */
      "teeStaffClasses",
      "teeStaffProfile",
      "teeClassStudents",
    ],
  }),
  defineFeature({
    id: "teacher-group",
    title: "A class's teachers",
    // part of the sidebar: its switch turns this off too
    switch: "sidebar",
    pages: [NOT_ADMIN],
    needs: ["teeClassTeachers"],
  }),
  defineFeature({
    id: "teacher-names",
    title: "Teacher names",
    switch: "teacherNames",
    // the home page's rows and a profile's classes (teacher-names/index.tsx)
    parts: ["teacherNamesHome", "teacherNamesProfile"],
    pages: [ANY_PAGE],
    needs: ["teeClassTeachers"],
  }),
  defineFeature({
    id: "attendance-now",
    title: "Attendance dashboard: year group and class now",
    // the Students tab: a part of the Attendance dashboard module
    module: "attendance",
    switch: "attendanceStudents",
    pages: [/\/attendance/],
    // the "Now: class · teacher" line (src/features/attendance-now)
    needs: ["teeClassTeachers"],
  }),
  defineFeature({
    id: "attendance-excusals",
    title: "Attendance dashboard: Excusals tab details",
    // the Excusals tab: a part of the Attendance dashboard module
    module: "attendance",
    switch: "attendanceExcusals",
    pages: [/\/attendance/],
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
