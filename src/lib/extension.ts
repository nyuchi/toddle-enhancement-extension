/**
 * The extension's own pages, and what they share with the content scripts.
 *
 * The switch definitions (src/lib/settings.ts) are the same module on
 * every extension page (src/pages/shared/install.ts) and on Toddle
 * (build/content/start.js), so the menu can never disagree with Toddle
 * about a switch. They are put on the window as TEESettings; this file
 * gives the pages typed access.
 */

/** The feature switches (src/lib/settings.ts DEFAULTS). */
export interface Settings {
  enabled: boolean;
  flagVisibility: boolean;
  myClasses: boolean;
  sidebar: boolean;
  sidebarFamily: boolean;
  sidebarTimetable: boolean;
  sidebarClassLists: boolean;
  sidebarFlags: boolean;
  teacherNames: boolean;
  teacherNamesHome: boolean;
  teacherNamesProfile: boolean;
  gradebook: boolean;
  gradebookExport: boolean;
  gradebookEdit: boolean;
  attendance: boolean;
  attendanceStudents: boolean;
  attendanceExcusals: boolean;
  classroomExport: boolean;
  classroomAttendance: boolean;
}
export type SwitchKey = keyof Settings;

export interface SettingsApi {
  readonly KEY: string;
  readonly FLAGS_KEY: string;
  readonly DEFAULTS: Readonly<Settings>;
  normalise(stored: unknown): Settings;
}

declare global {
  interface Window {
    TEESettings?: SettingsApi;
  }
}

export function settingsApi(): SettingsApi {
  const api = window.TEESettings;
  if (!api) throw new Error("the switches are not installed on this page");
  return api;
}

/* ---------- chrome.storage.local, as promises ---------- */

export function readLocal(keys: string[]): Promise<Record<string, unknown>> {
  return chrome.storage.local.get(keys);
}

export function writeLocal(items: Record<string, unknown>): Promise<void> {
  return chrome.storage.local.set(items);
}

/** Does Chrome let the extension run on all of these hosts now? */
export function hasHosts(origins: string[]): Promise<boolean> {
  return chrome.permissions.contains({ origins });
}

/** Ask Chrome for optional hosts (Chrome asks the teacher): on a click
    only. Resolves to whether they were granted. */
export function requestHosts(origins: string[]): Promise<boolean> {
  return chrome.permissions.request({ origins });
}

/** Give optional hosts back. Resolves to whether they were removed. */
export function removeHosts(origins: string[]): Promise<boolean> {
  return chrome.permissions.remove({ origins });
}

/** The hosts every install has (the manifest's host_permissions). */
export function requiredHosts(): string[] {
  return [...(chrome.runtime.getManifest().host_permissions ?? [])];
}

export function version(): string {
  return chrome.runtime.getManifest().version;
}

/** Open a page in a new tab, and close the toolbar menu. */
export function openTab(url: string): void {
  void chrome.tabs.create({ url });
  window.close();
}

/** Open the settings page (the manifest's options page), at one of its
    sections (its #fragment: "general", "compatibility", "about"...), and
    close the toolbar menu. */
export function openSettings(section = "general"): void {
  const page = chrome.runtime.getManifest().options_page;
  if (page) openTab(chrome.runtime.getURL(`${page}#${section}`));
  else {
    void chrome.runtime.openOptionsPage();
    window.close();
  }
}

/** The settings page's About section. */
export function openAboutPage(): void {
  openSettings("about");
}
