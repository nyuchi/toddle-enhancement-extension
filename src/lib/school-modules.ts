/**
 * Modules a school sets for every teacher, through Chrome policy.
 *
 * School IT sets `modules` in the extension's managed policy
 * (managed_schema.json; chrome.storage.managed, which only the browser's
 * administrator can write), as on or off for any module or part by its
 * switch's name: `{ "gradebookExport": false, "attendance": true }`. A
 * module the policy names is the school's choice: every teacher has it so,
 * and the toolbar menu shows it locked, "Set by your school". A module it
 * does not name stays each teacher's own choice.
 *
 * The background worker applies it (src/background/worker.ts): it keeps a
 * copy of the policy in chrome.storage.local under SCHOOL_KEY for the
 * extension's pages, and writes the school's choices over the teacher's
 * own in teeSettings. Every feature on Toddle already follows teeSettings,
 * so none of them has to know a policy exists. The master switch is not a
 * module and stays the teacher's: a school that wants the extension off
 * removes it.
 */
import type { Settings, SwitchKey } from "./extension";
import { DEFAULTS } from "./settings";

/** The policy's name in managed_schema.json. */
export const POLICY_KEY = "modules";
/** The extension's own copy of it, for its pages. */
export const SCHOOL_KEY = "teeSchoolModules";

export type SchoolModules = Partial<
  Record<Exclude<SwitchKey, "enabled">, boolean>
>;

/** The modules a policy sets, from whatever Chrome holds: known switch
    names with a true or false only; anything else is not the school's
    choice. Pure. */
export function schoolModules(policy: unknown): SchoolModules {
  const out: SchoolModules = {};
  if (!policy || typeof policy !== "object" || Array.isArray(policy))
    return out;
  const p = policy as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as SwitchKey[]) {
    if (k === "enabled") continue;
    if (typeof p[k] === "boolean") out[k] = p[k] as boolean;
  }
  return out;
}

/** The teacher's switches with the school's choices over them. Pure. */
export function withSchool(
  settings: Settings,
  school: SchoolModules,
): Settings {
  return { ...settings, ...school };
}

/** Do the stored switches already say what the school says? Pure. */
export function followsSchool(
  settings: Settings,
  school: SchoolModules,
): boolean {
  return (Object.keys(school) as (keyof SchoolModules)[]).every(
    (k) => settings[k] === school[k],
  );
}

/** Read the policy from Chrome: {} when there is none, or no access. */
export function readSchoolModules(): Promise<SchoolModules> {
  try {
    const area = chrome.storage.managed;
    if (!area) return Promise.resolve({});
    return Promise.resolve(area.get([POLICY_KEY])).then(
      (got) => schoolModules((got as Record<string, unknown>)?.[POLICY_KEY]),
      () => ({}),
    );
  } catch {
    return Promise.resolve({});
  }
}
