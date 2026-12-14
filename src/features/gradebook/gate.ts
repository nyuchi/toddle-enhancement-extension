/**
 * What the gradebook may do, decided in the isolated world only.
 *
 * The switches: the master switch (`enabled`) beats the gradebook's own
 * (`gradebook`), read from the extension's storage, which this world reaches
 * directly. Off means off: no toolbar, no toggles, no columns, no export and no
 * gradebook queries.
 */

interface SettingsLike {
  KEY?: string;
  normalise?: (stored: unknown) => Record<string, boolean>;
  switchedOn?: (settings: unknown, name: string) => boolean;
}
const shared = () => window as unknown as { TEESettings?: SettingsLike };

export const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY

/** Is the gradebook switched on? The master switch first, then its own;
    anything but an explicit false is on (src/lib/settings.ts normalise). */
export function gradebookOn(stored: unknown): boolean {
  const T = shared().TEESettings;
  try {
    if (T?.switchedOn && T.normalise)
      return T.switchedOn(T.normalise(stored), "gradebook") === true;
  } catch {
    /* read it here instead */
  }
  const s =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  return s.enabled !== false && s.gradebook !== false;
}

/** Is the export switched on? The gradebook module first (above), then
    the export's own switch, as shouldRun() decides it for the registry's
    gradebook-export (module "gradebook", switch "gradebookExport"). */
export function exportOn(stored: unknown): boolean {
  if (!gradebookOn(stored)) return false;
  const s =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  return s.gradebookExport !== false;
}

/** May the teacher save grades (issue 208)? The gradebook module first,
    then the edit switch, which is on only when set to exactly true: a
    setting that is missing, or anything but true, is off. */
export function editOn(stored: unknown): boolean {
  if (!gradebookOn(stored)) return false;
  const s =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  return s.gradebookEdit === true;
}

/** The gradebook query and its learning-goal field ids, from queries.js
    (the list of everything the extension may ask Toddle), loaded in this
    world before the rebuilt features. null if it is not there. */
export interface GradebookQueries {
  GRADEBOOK: string;
  GRADEBOOK_PLAIN: string;
  LG_UIDS: readonly string[];
}
export function gradebookQueries(): GradebookQueries | null {
  try {
    const Q = (window as unknown as { TEEQueries?: Partial<GradebookQueries> })
      .TEEQueries;
    if (
      Q &&
      typeof Q.GRADEBOOK === "string" &&
      typeof Q.GRADEBOOK_PLAIN === "string" &&
      Array.isArray(Q.LG_UIDS)
    )
      return {
        GRADEBOOK: Q.GRADEBOOK,
        GRADEBOOK_PLAIN: Q.GRADEBOOK_PLAIN,
        LG_UIDS: Q.LG_UIDS.slice(),
      };
  } catch {
    /* fall through */
  }
  return null;
}
