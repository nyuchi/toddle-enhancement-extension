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

/** May a teacher set a mark from the criterion columns? The gradebook
    module first, then this part's own switch (module "gradebook", switch
    "gradebookEdit"), which a school can lock off by policy. */
export function editOn(stored: unknown): boolean {
  if (!gradebookOn(stored)) return false;
  const s =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  return s.gradebookEdit !== false;
}

/** Toddle's own save for one mark, and its gate's tool list, from
    queries.js. null if it is not there: then no mark can be set. */
export interface WriteText {
  SAVE_MARK: string;
  EDITABLE_TOOLS: readonly string[];
}
export function writeText(): WriteText | null {
  try {
    const Q = (window as unknown as { TEEQueries?: Partial<WriteText> })
      .TEEQueries;
    if (Q && typeof Q.SAVE_MARK === "string" && Array.isArray(Q.EDITABLE_TOOLS))
      return {
        SAVE_MARK: Q.SAVE_MARK,
        EDITABLE_TOOLS: Q.EDITABLE_TOOLS.slice(),
      };
  } catch {
    /* fall through */
  }
  return null;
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
