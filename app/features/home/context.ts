/**
 * What decides whether the home page features run (ISOLATED world): the
 * toolbar menu's switches, from the extension's own storage, and the
 * licence, from src/licence.js in this same world. Neither comes from
 * Toddle's page, so nothing on it can switch a feature on: shouldRun()
 * (features/define.ts) makes the decision, and a licensed feature waits,
 * off, until the licence says yes.
 */
import type { LicenceState, RunContext } from "@/features/define";
import { createStore, type Store } from "@/lib/store";

const SETTINGS_KEY = "teeSettings"; // src/settings.js KEY

export type Switches = RunContext["settings"];

/**
 * The switches from what is stored. src/settings.js's normalise() where it
 * is loaded (it carries the switches' history: the attendance details that
 * once answered to the teacher-names switch stay off for a teacher who
 * turned that off); else every boolean as stored. Never throws.
 */
export function switchesFrom(stored: unknown, win: Window = window): Switches {
  try {
    const api = Object.getOwnPropertyDescriptor(win, "TEESettings")?.value as
      | { normalise?: unknown }
      | undefined;
    if (api && typeof api.normalise === "function")
      return { ...(api.normalise as (s: unknown) => Switches)(stored) };
  } catch {
    /* fall through: the plain reading below */
  }
  const out: Record<string, boolean> = {};
  if (stored && typeof stored === "object")
    for (const [k, v] of Object.entries(stored))
      if (typeof v === "boolean") out[k] = v;
  return out;
}

/** What src/licence.js says about one licensed feature. Pure. Anything but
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
  readonly settings: Switches;
  /** The licence for teacher names (the one licensed home page feature). */
  readonly licence: LicenceState;
  readonly path: string;
}

/**
 * Follow the switches and the licence. The licence is "unknown", and so
 * every licensed feature off, until src/licence.js says otherwise; if it is
 * missing or throws, it stays that way (fail closed).
 */
export function homeContext(win: Window = window): Store<HomeContext> {
  const store = createStore<HomeContext>({
    settings: switchesFrom(null, win),
    licence: "unknown",
    path: win.location.pathname,
  });
  const set = (p: Partial<HomeContext>) =>
    store.set((prev) => ({ ...prev, ...p, path: win.location.pathname }));

  void chrome.storage.local
    .get([SETTINGS_KEY])
    .then((got) => set({ settings: switchesFrom(got[SETTINGS_KEY], win) }))
    .catch(() => {
      /* no storage: the defaults stand */
    });
  chrome.storage.onChanged.addListener((changes, area) => {
    const c = area === "local" ? changes[SETTINGS_KEY] : undefined;
    if (c) set({ settings: switchesFrom(c.newValue, win) });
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
    /* licence.js missing or broken: unknown, so off */
  }
  return store;
}
