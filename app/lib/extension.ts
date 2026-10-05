/**
 * The extension's own pages, and what they share with the content scripts.
 *
 * The licence check (src/licence.js) and the switch definitions
 * (src/settings.js) are loaded on every extension page as classic scripts,
 * before the page's own module, exactly as the content scripts load them on
 * Toddle: one copy of each, so the menu can never disagree with Toddle about
 * a licence or a switch. This file gives them types.
 */

/** The feature switches (src/settings.js DEFAULTS). */
export interface Settings {
  enabled: boolean;
  myClasses: boolean;
  sidebar: boolean;
  teacherNames: boolean;
  gradebook: boolean;
  attendance: boolean;
}
export type SwitchKey = keyof Settings;

export interface SettingsApi {
  readonly KEY: string;
  readonly FLAGS_KEY: string;
  readonly DEFAULTS: Readonly<Settings>;
  normalise(stored: unknown): Settings;
}

/** src/licence.js's state, as far as the pages read it. */
export interface LicenceState {
  ready: boolean;
  valid: boolean;
  plan?: string;
  expires?: Date | null;
  revoked?: boolean;
  binding?: string;
  reason?: string;
  email?: string;
  /** Who to ask about a revoked key (src/licence.js SUPPORT). */
  support?: string;
}

export interface LicenceApi {
  readonly state: LicenceState;
  onChange(fn: (state: LicenceState) => void): void;
  /** Check a key's signature, store it, and resolve to the new state. */
  activate(key: string): Promise<LicenceState>;
  /** Remove the key from this browser. */
  clear(): void;
  readonly PURCHASE_URL: string;
}

declare global {
  interface Window {
    TEESettings?: SettingsApi;
    TEELicence?: LicenceApi;
  }
}

export function settingsApi(): SettingsApi {
  const api = window.TEESettings;
  if (!api) throw new Error("src/settings.js is not loaded on this page");
  return api;
}

/** null when src/licence.js could not load: the page then shows the free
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
