/**
 * A feature, declared once.
 *
 * Every feature of the extension is a module that declares itself here: what
 * it is called, whether it is free or licensed, which switch in the toolbar
 * menu turns it off, which Toddle pages it runs on, and which Toddle queries
 * it needs. shouldRun() is then the ONE place that decides whether it runs.
 *
 * In 0.8 each feature asked these questions its own way, and the 0.8.4 code
 * review found three bugs in exactly those checks (the master switch not
 * reaching the gradebook, My classes deciding per response, an option shown
 * while switched off). One decision, tested once, is the fix.
 */

export type Tier = "free" | "licensed";

/** The queries a feature may ask Toddle for (src/page-world/queries.js's allow-list). */
export type QueryName =
  | "gbxAssessment"
  | "teeStudentRoster"
  | "teeClassTeachers"
  | "teeClassDetails"
  | "teeStudentDay"
  | "teeStudentDayV3"
  | "teeStudentHomeroom"
  | "teeStudentAlerts";

export interface FeatureDefinition {
  /** Stable id, kebab-case: also the shadow host's data-tee-feature. */
  readonly id: string;
  /** What the menu and the docs call it. */
  readonly title: string;
  readonly tier: Tier;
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
  /** Toddle pages it runs on, by path. */
  readonly pages: readonly RegExp[];
  /** Toddle data it reads. */
  readonly needs: readonly QueryName[];
}

export function defineFeature<const F extends FeatureDefinition>(f: F): F {
  if (!/^[a-z][a-z0-9-]*$/.test(f.id))
    throw new Error(`feature id must be kebab-case: ${f.id}`);
  return Object.freeze(f);
}

/** Licence state as the page knows it. "unknown" until the extension says. */
export type LicenceState = "valid" | "none" | "unknown";

export interface RunContext {
  /** The toolbar menu's switches: `enabled` is the master; absent means on. */
  readonly settings: Readonly<Record<string, boolean | undefined>>;
  readonly licence: LicenceState;
  /** location.pathname of the Toddle page. */
  readonly path: string;
}

export type RunDecision =
  | { run: true; reason: "ok" }
  | {
      run: false;
      reason: "master-off" | "switched-off" | "unlicensed" | "wrong-page";
    };

/**
 * Does `feature` run here and now? In order: the master switch beats
 * everything (off is off, free features included); then the module it is
 * part of, if any; then the feature's own switch; then its licence (a licensed feature waits while the licence is
 * unknown: it is never on until the extension says so); then the page.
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
  if (feature.tier === "licensed" && ctx.licence !== "valid")
    return { run: false, reason: "unlicensed" };
  if (!feature.pages.some((p) => p.test(ctx.path)))
    return { run: false, reason: "wrong-page" };
  return { run: true, reason: "ok" };
}
