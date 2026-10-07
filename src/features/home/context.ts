/**
 * What decides whether the home page features run (ISOLATED world): the
 * toolbar menu's switches, from the extension's own storage, and the
 * licence, from src/lib/licence.ts in this same world. Neither comes from
 * Toddle's page, so nothing on it can switch a feature on: shouldRun()
 * (features/define.ts) makes the decision, and a licensed feature waits,
 * off, until the licence says yes. Every feature waits, off, until the
 * switches have been read from storage (runs()): a switch turned off is
 * never on for a moment while the read is on its way.
 */
import {
  type FeatureDefinition,
  type LicenceState,
  type RunContext,
  shouldRun,
} from "@/features/define";
import { createStore, type Store } from "@/lib/store";

const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY

export type Switches = RunContext["settings"];

/** Everything off: what the switches read as without src/lib/settings.ts. */
const ALL_OFF: Switches = { enabled: false };

/**
 * The switches from what is stored, by src/lib/settings.ts's normalise() (it
 * knows the defaults, and carries the switches' history: the attendance
 * details that once answered to the teacher-names switch stay off for a
 * teacher who turned that off). Without it, or if it throws, everything
 * is off: nothing here guesses at a default. Never throws.
 */
export function switchesFrom(stored: unknown, win: Window = window): Switches {
  try {
    const api = Object.getOwnPropertyDescriptor(win, "TEESettings")?.value as
      | { normalise?: unknown }
      | undefined;
    if (api && typeof api.normalise === "function")
      return { ...(api.normalise as (s: unknown) => Switches)(stored) };
  } catch {
    /* fall through: off */
  }
  return { ...ALL_OFF };
}

/** What src/lib/licence.ts says about one licensed feature. Pure. Anything but
    a ready state that names the feature exactly true is not "valid":
    unknown while it is not ready, "none" otherwise. */
export function licenceFor(state: unknown, feature: string): LicenceState {
  if (!state || typeof state !== "object") return "unknown";
  const s = state as { ready?: unknown; features?: unknown };
  if (s.ready !== true) return "unknown";
  const f = s.features;
  return f &&
    typeof f === "object" &&
    (f as Record<string, unknown>)[feature] === true
    ? "valid"
    : "none";
}

export interface HomeContext {
  /** The switches, or null until they have been read from storage. */
  readonly settings: Switches | null;
  /** The licence for teacher names (the one licensed home page feature). */
  readonly licence: LicenceState;
  readonly path: string;
}

/**
 * Does `def` run now? Never while the switches are unread (everything is
 * off until storage has answered); then the registry's shouldRun() decides.
 * Pure.
 */
export function runs(def: FeatureDefinition, ctx: HomeContext): boolean {
  const { settings, licence, path } = ctx;
  return settings !== null && shouldRun(def, { settings, licence, path }).run;
}

/**
 * Follow the switches and the licence. The switches are unread (null), and
 * so every feature off, until chrome.storage answers; if the read fails,
 * they stay that way. The licence is "unknown", and so every licensed
 * feature off, until src/lib/licence.ts says otherwise; if it is missing or
 * throws, it stays that way (fail closed).
 */
export function homeContext(win: Window = window): Store<HomeContext> {
  const store = createStore<HomeContext>({
    settings: null,
    licence: "unknown",
    path: win.location.pathname,
  });
  const set = (p: Partial<HomeContext>) =>
    store.set((prev) => ({ ...prev, ...p, path: win.location.pathname }));

  /* a change heard before the first read answers is newer than it */
  let changed = false;
  void chrome.storage.local
    .get([SETTINGS_KEY])
    .then((got) => {
      if (!changed) set({ settings: switchesFrom(got[SETTINGS_KEY], win) });
    })
    .catch(() => {
      /* no storage: unread, so off */
    });
  chrome.storage.onChanged.addListener((changes, area) => {
    const c = area === "local" ? changes[SETTINGS_KEY] : undefined;
    if (!c) return;
    changed = true;
    set({ settings: switchesFrom(c.newValue, win) });
  });

  try {
    /* an own property of this world's window: never an element of
       Toddle's page with that id (DOM clobbering) */
    const L = Object.getOwnPropertyDescriptor(win, "TEELicence")?.value as
      | { onChange?: unknown }
      | undefined;
    if (L && typeof L.onChange === "function")
      (L.onChange as (fn: (s: unknown) => void) => void).call(L, (s) =>
        set({ licence: licenceFor(s, "teacherNames") }),
      );
  } catch {
    /* src/lib/licence.ts missing or broken: unknown, so off */
  }
  return store;
}
