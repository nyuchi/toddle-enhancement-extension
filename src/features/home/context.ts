/**
 * What decides whether the home page features run (ISOLATED world): the
 * toolbar menu's switches, from the extension's own storage. They do not
 * come from Toddle's page, so nothing on it can switch a feature on:
 * shouldRun() (features/define.ts) makes the decision. Every feature
 * waits, off, until the
 * switches have been read from storage (runs()): a switch turned off is
 * never on for a moment while the read is on its way.
 */
import {
  type FeatureDefinition,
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

export interface HomeContext {
  /** The switches, or null until they have been read from storage. */
  readonly settings: Switches | null;
  readonly path: string;
}

/**
 * Does `def` run now? Never while the switches are unread (everything is
 * off until storage has answered); then the registry's shouldRun() decides.
 * Pure.
 */
export function runs(def: FeatureDefinition, ctx: HomeContext): boolean {
  const { settings, path } = ctx;
  return settings !== null && shouldRun(def, { settings, path }).run;
}

/**
 * Follow the switches. They are unread (null), and so every feature off,
 * until chrome.storage answers; if the read fails, they stay that way.
 */
export function homeContext(win: Window = window): Store<HomeContext> {
  const store = createStore<HomeContext>({
    settings: null,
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

  return store;
}
