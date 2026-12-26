/**
 * The feature switches, defined once (was src/settings.js).
 *
 * Shared by the extension's own pages (the menu and the welcome page) and
 * the content scripts on Toddle's pages (build/content/start.js and
 * build/content/toddle.js, which decide in the isolated world; the page
 * world is only told what each page half needs, on its own channel). Stored
 * in chrome.storage.local under KEY. Student flags keep their own
 * long-standing key (gbxHideFlags, src/features/flags) and are not part of
 * this object.
 *
 * `installSettings()` puts the same object on the window as `TEESettings`,
 * for the code that reads it there (src/lib/extension.ts and the features).
 */
import type { Settings, SettingsApi } from "./extension";

export const KEY = "teeSettings";
/* Student flags' own key (src/features/flags), kept from when it meant
   "hide" (and then "blur"): it now means "conceal", true only once a
   teacher conceals flags; absent means shown. A teacher who had hidden or
   blurred flags keeps the choice, now as "conceal". */
export const FLAGS_KEY = "gbxHideFlags";

/* Everything is on unless switched off.
 *
 * `enabled` is the master switch, and off means off: no columns, no export, no
 * sidebar, no teacher names, no My classes, and no flag concealing either. A
 * switch labelled "off" that still rewrites the page is a switch nobody
 * trusts, so this one does what it says. The toolbar menu warns about the
 * flags before turning it off, because that part is visible to a room. */
export const DEFAULTS: Readonly<Settings> = Object.freeze({
  enabled: true, // the master switch
  /* the flag visibility module: concealing flags, the top-bar switch and
     the sidebar's reveal. Off leaves student flags to Toddle entirely, as
     the master switch does (Toddle is adding flag visibility of its own). */
  flagVisibility: true,
  myClasses: true, // the My classes filter on the home page
  sidebar: true, // student name click opens the docked sidebar
  sidebarFamily: true, // within it: the Family tab (contacts, family accounts)
  sidebarTimetable: true, // within it: the Now card, Timetable tab, a class's week
  sidebarClassLists: true, // within it: a teacher's class lists
  sidebarFlags: true, // within it: the student's flags in the panel
  teacherNames: true, // primary teacher beside each class
  teacherNamesHome: true, // within it: on the home page
  teacherNamesProfile: true, // within it: on student profiles
  gradebook: true, // the gradebook module: its toolbar, columns, table view
  gradebookExport: true, // within it: Export Excel and CSV
  /* within it: saving grades from the gradebook's columns (issue 208).
     Off until the teacher turns it on: the only switch that lets the
     extension change anything in Toddle. */
  gradebookEdit: false,
  attendance: true, // the Attendance dashboard module
  attendanceStudents: true, // within it: the Students tab's details
  attendanceExcusals: true, // within it: the Excusals tab's details
  classroomExport: true, // Google Classroom: Export Excel and CSV on a class page
  classroomAttendance: true, // Google Classroom: Take attendance, to a Google Sheet
});

/** A complete, known-good settings object from whatever was stored. Pure. */
export function normalise(stored: unknown): Settings {
  const s =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : null;
  const out = {} as Settings;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[])
    out[k] = s && typeof s[k] === "boolean" ? (s[k] as boolean) : DEFAULTS[k];
  /* Until 0.8.4 the Attendance dashboard's details answered to the
     teacher-names switch. A teacher who switched that off had switched
     them off too, and keeps them off until they choose otherwise. */
  if (s && typeof s.attendance !== "boolean" && s.teacherNames === false)
    out.attendance = false;
  return out;
}

/** Is `name` switched on? The master switch beats every other answer, so
    this is the one place that has to be asked. Pure. */
export function switchedOn(settings: unknown, name: string): boolean {
  const s =
    settings && typeof settings === "object"
      ? (settings as Record<string, unknown>)
      : {};
  if (s.enabled === false) return false;
  if (name === "enabled") return s.enabled !== false;
  return s[name] !== false;
}

export const settings: SettingsApi & {
  switchedOn(settings: unknown, name: string): boolean;
} = Object.freeze({
  KEY,
  FLAGS_KEY,
  DEFAULTS,
  normalise,
  switchedOn,
});

/** `window.TEESettings`, once per world, read-only. */
export function installSettings(): void {
  if (Object.getOwnPropertyDescriptor(window, "TEESettings")) return;
  try {
    Object.defineProperty(window, "TEESettings", { value: settings });
  } catch {
    /* a window that will not take it: readers see none, and fail closed */
  }
}
