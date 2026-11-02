/**
 * What the gradebook may do, decided in the isolated world only.
 *
 * The licence: src/lib/licence.ts runs first in this same isolated world and
 * puts TEELicence on the window. If it is absent, or throws, or answers
 * anything but exactly true, the licensed features stay locked: nothing is
 * ever unlocked by a broken load (fails closed). Nothing on Toddle's page
 * can reach this world, so nothing there can answer for it.
 *
 * The switches: the master switch (`enabled`) beats the gradebook's own
 * (`gradebook`), read from the extension's storage, which this world reaches
 * directly. Off means off: no toolbar, no toggles, no columns, no export and no
 * gradebook queries.
 */

/** The licence's features (src/lib/licence.ts FREE / LICENSED): the
    columns, and the export (Excel and CSV, one feature). */
export type LicensedFeature = "columns" | "export";

interface LicenceLike {
  can?: (feature: string) => unknown;
  onChange?: (fn: () => void) => void;
}
interface SettingsLike {
  KEY?: string;
  normalise?: (stored: unknown) => Record<string, boolean>;
  switchedOn?: (settings: unknown, name: string) => boolean;
}
const shared = () =>
  window as unknown as { TEELicence?: LicenceLike; TEESettings?: SettingsLike };

export function licensed(feature: LicensedFeature): boolean {
  try {
    const L = shared().TEELicence;
    return !!L && typeof L.can === "function" && L.can(feature) === true;
  } catch {
    return false;
  }
}

/** Follow the licence: fn runs on every change. */
export function onLicenceChange(fn: () => void): void {
  try {
    shared().TEELicence?.onChange?.(fn);
  } catch {
    /* no licence code: everything licensed stays locked */
  }
}

/** The licence page opens from the extension itself (background.js), on a
    person's own action only: it is not reachable from any web page, and a
    script's event opens no tab. */
export function openLicencePage(trusted: boolean): void {
  if (!trusted) return;
  try {
    void chrome.runtime.sendMessage({ type: "GBX_OPEN_OPTIONS" });
  } catch {
    /* no background worker to hear it */
  }
}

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
