/**
 * The extension's own pages, and what they share with the content scripts.
 *
 * The licence check (src/lib/licence.ts) and the switch definitions
 * (src/lib/settings.ts) are the same modules on every extension page
 * (src/pages/shared/install.ts) and on Toddle (build/content/start.js), so
 * the menu can never disagree with Toddle about a licence or a switch. They
 * are put on the window as TEELicence and TEESettings; this file gives the
 * pages typed access.
 */

/** The feature switches (src/lib/settings.ts DEFAULTS). */
export interface Settings {
  enabled: boolean;
  flagVisibility: boolean;
  myClasses: boolean;
  sidebar: boolean;
  teacherNames: boolean;
  gradebook: boolean;
  gradebookExport: boolean;
  attendance: boolean;
  attendanceStudents: boolean;
  attendanceExcusals: boolean;
}
export type SwitchKey = keyof Settings;

export interface SettingsApi {
  readonly KEY: string;
  readonly FLAGS_KEY: string;
  readonly DEFAULTS: Readonly<Settings>;
  normalise(stored: unknown): Settings;
}

import type { Licence, PLANS, UPGRADE } from "./licence";

/** The licence's state (src/lib/licence.ts), as far as the pages read it. */
export interface LicenceState {
  ready: boolean;
  valid: boolean;
  plan?: string;
  expires?: Date | null;
  revoked?: boolean;
  /** The key is the school's, set by Chrome policy (src/lib/licence.ts). */
  managed?: boolean;
  binding?: string;
  reason?: string;
  email?: string;
  /** Who to ask about a revoked key (src/lib/licence.ts SUPPORT). */
  support?: string;
}

export interface LicenceApi {
  readonly state: LicenceState;
  onChange(fn: (state: LicenceState) => void): void;
  /** Check a key's signature, store it, and resolve to the new state. */
  activate(key: string): Promise<LicenceState>;
  /** Remove the typed key from this browser, and from the Chrome account's
      synced copy. The school's key (Chrome policy) is never removed. */
  clear(): void;
  readonly PURCHASE_URL: string;
  /** The plans and where each is bought (src/lib/licence.ts). */
  readonly PLANS: typeof PLANS;
  /** The individual-to-organisation upgrade code. */
  readonly UPGRADE: typeof UPGRADE;
}

declare global {
  interface Window {
    TEESettings?: SettingsApi;
    TEELicence?: Licence;
  }
}

export function settingsApi(): SettingsApi {
  const api = window.TEESettings;
  if (!api) throw new Error("the switches are not installed on this page");
  return api;
}

/** null when the licence could not be installed: the page then shows the free
    features and says the licence could not be checked. */
export function licenceApi(): LicenceApi | null {
  return window.TEELicence ?? null;
}

/* ---------- chrome.storage.local, as promises ---------- */

export function readLocal(keys: string[]): Promise<Record<string, unknown>> {
  return chrome.storage.local.get(keys);
}

export function writeLocal(items: Record<string, unknown>): Promise<void> {
  return chrome.storage.local.set(items);
}

export function version(): string {
  return chrome.runtime.getManifest().version;
}

/** Open a page in a new tab, and close the toolbar menu. */
export function openTab(url: string): void {
  void chrome.tabs.create({ url });
  window.close();
}

/** Ask background.js to open the welcome page (after a licence is
    activated anywhere but the welcome page itself). */
export function openWelcome(): void {
  try {
    void chrome.runtime.sendMessage({ type: "TEE_OPEN_WELCOME" });
  } catch {
    /* no background worker to hear it: nothing to open */
  }
}

/** Open the licence page, and close the toolbar menu. */
export function openLicencePage(): void {
  void chrome.runtime.openOptionsPage();
  window.close();
}
