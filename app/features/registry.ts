/**
 * Every feature of the extension, declared once.
 *
 * A feature's code moves from src/ into features/<id>/ in its own step of
 * the rebuild (docs/rebuild-plan.md): so far the flags switch and the
 * student sidebar (with its teacher group), whose runs are decided here
 * (define.ts shouldRun). The rest still live in src/ as they did in 0.8.
 * The registry is already the source of truth for what each feature is, so
 * the menu, the licence gating and the docs can be generated from it as
 * each one moves.
 *
 * Switch keys are src/settings.js DEFAULTS keys; registry.test.ts holds the
 * two together.
 */
import { defineFeature, type FeatureDefinition } from "./define";

/* Most 0.8 features find their place on a page by Toddle's markup, not by
   its address, so they are declared for every Toddle page. */
const ANY_PAGE = /^\//;
const GRADEBOOK = /\/gradebook\//;

export const FEATURES = [
  defineFeature({
    id: "flags",
    title: "Hide student flags",
    tier: "free",
    // hidden or shown is its own setting (gbxHideFlags), not an on/off switch
    switch: null,
    pages: [ANY_PAGE],
    needs: [],
  }),
  defineFeature({
    id: "my-classes",
    title: "My classes",
    tier: "free",
    switch: "myClasses",
    pages: [ANY_PAGE],
    needs: [],
  }),
  defineFeature({
    id: "gradebook-columns",
    title: "Gradebook columns",
    tier: "licensed",
    switch: "gradebook",
    pages: [GRADEBOOK],
    needs: ["gbxAssessment"],
  }),
  defineFeature({
    id: "gradebook-csv",
    title: "Gradebook CSV export",
    tier: "licensed",
    // the same switch as the columns: one gradebook toolbar
    switch: "gradebook",
    pages: [GRADEBOOK],
    needs: ["gbxAssessment"],
  }),
  defineFeature({
    id: "student-sidebar",
    title: "Student sidebar",
    tier: "licensed",
    switch: "sidebar",
    pages: [ANY_PAGE],
    needs: [
      "teeStudentRoster",
      "teeClassTeachers",
      "teeStudentDay",
      "teeStudentDayV3",
      "teeStudentHomeroom",
      "teeStudentAlerts",
    ],
  }),
  defineFeature({
    id: "teacher-group",
    title: "A class's teachers",
    tier: "licensed",
    // part of the sidebar: its switch turns this off too
    switch: "sidebar",
    pages: [ANY_PAGE],
    needs: ["teeClassTeachers"],
  }),
  defineFeature({
    id: "teacher-names",
    title: "Teacher names",
    tier: "licensed",
    switch: "teacherNames",
    pages: [ANY_PAGE],
    needs: ["teeClassTeachers"],
  }),
  defineFeature({
    id: "attendance-now",
    title: "Attendance dashboard: year group and class now",
    tier: "licensed",
    switch: "attendance",
    pages: [/\/attendance/],
    // the "Now: class · teacher" line (src/attendance-page.js)
    needs: ["teeClassTeachers"],
  }),
] as const satisfies readonly FeatureDefinition[];

export type FeatureId = (typeof FEATURES)[number]["id"];

export function feature(id: FeatureId): FeatureDefinition {
  const f = FEATURES.find((x) => x.id === id);
  if (!f) throw new Error(`no such feature: ${id}`);
  return f;
}
