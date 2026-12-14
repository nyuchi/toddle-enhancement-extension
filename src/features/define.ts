/**
 * A feature, declared once.
 *
 * Every feature of the extension is a module that declares itself here: what
 * it is called, which switch in the toolbar menu turns it off, which Toddle pages it runs on, and which Toddle queries
 * it needs. shouldRun() is then the ONE place that decides whether it runs.
 *
 * In 0.8 each feature asked these questions its own way, and the 0.8.4 code
 * review found three bugs in exactly those checks (the master switch not
 * reaching the gradebook, My classes deciding per response, an option shown
 * while switched off). One decision, tested once, is the fix.
 */

/** The queries a feature may ask Toddle for (src/page-world/queries.js's allow-list). */
import { currentLms } from "@/lms/active";
import { onPage, type LmsAdapter, type PageKind } from "@/lms/adapter";

export type QueryName =
  | "getAssignmentBasicDetails"
  | "getStudentDetails"
  | "getCourseDetailsBatch"
  | "getCourseDetailsByIds"
  | "getTimetableWidgetEnrolledPeriods"
  | "getStudentTabsAttendanceDetails"
  | "getStudentsTimetableSlots"
  | "getEnrolledPeriodsV3"
  | "getStudentHomeroomAdvisors"
  | "getStudentAlerts"
  | "getStaffCourses"
  | "getStaffBasicDetails"
  | "getCourseStudents";

export interface FeatureDefinition {
  /** Stable id, kebab-case: also the shadow host's data-tee-feature. */
  readonly id: string;
  /** What the menu and the docs call it. */
  readonly title: string;
  /**
   * The settings key of its own switch in the toolbar menu (src/lib/settings.ts
   * DEFAULTS), or null when it has none and follows the master switch only.
   */
  readonly switch: string | null;
  /**
   * The module it is part of: the settings key of the module's own switch,
   * when this feature is one part of a larger module (the gradebook's
   * export, the Attendance dashboard's two tabs). Off, every part is off,
   * whatever its own switch says. Absent when the feature is its own module.
   */
  readonly module?: string;
  /**
   * Parts it draws itself, each with a switch of its own (settings keys):
   * the feature reads them and leaves that part out while it is off (the
   * sidebar's Family tab, Timetable, Class lists and Flags; teacher names
   * on the home page and on profiles). Absent when it has none.
   */
  readonly parts?: readonly string[];
  /** The kinds of page it runs on: the LMS adapter says where they are
      (src/lms/adapter.ts). */
  readonly pages: readonly PageKind[];
  /**
   * The LMSs it exists on, by adapter id, when it is one LMS's own (Toddle's
   * gradebook columns and student flags). Absent: a shared feature, on every
   * LMS that has its kinds of page (docs/lms-adapters.md).
   */
  readonly lms?: readonly string[];
  /** Toddle data it reads. */
  readonly needs: readonly QueryName[];
}

export function defineFeature<const F extends FeatureDefinition>(f: F): F {
  if (!/^[a-z][a-z0-9-]*$/.test(f.id))
    throw new Error(`feature id must be kebab-case: ${f.id}`);
  return Object.freeze(f);
}

export interface RunContext {
  /** The toolbar menu's switches: `enabled` is the master; absent means on. */
  readonly settings: Readonly<Record<string, boolean | undefined>>;
  /** location.pathname of the LMS page, as its router reads it. */
  readonly path: string;
  /** The LMS the page is: the page's own (currentLms) when absent; null
      off every LMS, where nothing runs. */
  readonly lms?: LmsAdapter | null;
}

export type RunDecision =
  | { run: true; reason: "ok" }
  | {
      run: false;
      reason: "master-off" | "switched-off" | "wrong-page" | "other-lms";
    };

/**
 * Does `feature` run here and now? In order: the master switch beats
 * everything (off is off, free features included); then the module it is
 * part of, if any; then the feature's own switch; then the LMS (a feature
 * of one LMS's own runs on that LMS alone); then the page. Every
 * feature is free: there is no licence to ask (from 0.22.0).
 */
export function shouldRun(
  feature: FeatureDefinition,
  ctx: RunContext,
): RunDecision {
  if (ctx.settings["enabled"] === false)
    return { run: false, reason: "master-off" };
  if (feature.module && ctx.settings[feature.module] === false)
    return { run: false, reason: "switched-off" };
  if (feature.switch && ctx.settings[feature.switch] === false)
    return { run: false, reason: "switched-off" };
  const lms = ctx.lms === undefined ? currentLms() : ctx.lms;
  if (!lms) return { run: false, reason: "wrong-page" };
  if (feature.lms && !feature.lms.includes(lms.id))
    return { run: false, reason: "other-lms" };
  if (!onPage(lms, feature.pages, ctx.path))
    return { run: false, reason: "wrong-page" };
  return { run: true, reason: "ok" };
}
