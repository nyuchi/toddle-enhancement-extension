/**
 * What the Attendance dashboard's page-world half (src/page-world/attendance-page.js)
 * is told is on (ISOLATED world), on its private channel. It decides
 * nothing itself:
 *
 *  - `extend`: whether Toddle's Students-tab request is extended with the
 *    two names (the grade's, a period's), while a feature that uses the
 *    answer is switched on: the dashboard's details or the sidebar (its
 *    "Now"). The switches only, not the licence: the dashboard's first
 *    request goes out before the licence is known, and must not be missed
 *    for a licensed teacher. null until the switches are read: then it is.
 *  - `answers`: whether everything read may be handed over (the rows,
 *    every student, the Excusals tab): only while one of the dashboard's
 *    two parts runs, the Students tab's details or the Excusals tab's
 *    (shouldRun(), licence included, failing closed).
 *  - `now`: whether one student's own copy may be handed over, asked for
 *    by id (the sidebar's "Now" on the dashboard): only while the sidebar
 *    runs, by the same rule.
 *
 * Told again whenever a switch, the licence or the page's address changes.
 */
import type { SettingsApi } from "@/lib/extension";
import type { PageChannel } from "@/toddle/attendance/page-channel";

import { type LicenceView, decide, licenceFor } from "./lines";
import { shouldRun } from "@/features/define";
import { feature, pagePath } from "@/features/registry";

const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY

type Switches = Readonly<Record<string, boolean | undefined>>;

/** The page half's switches from the stored switches, the licence and the
    page. Pure. */
export function switchesFor(
  settings: Switches | null,
  licence: LicenceView | null | undefined,
  path: string,
): { extend: boolean | null; answers: boolean; now: boolean } {
  if (!settings) return { extend: null, answers: false, now: false };
  const on = (k: string) =>
    settings["enabled"] !== false && settings[k] !== false;
  /* as the sidebar decides it (Toddle's router decodes the path: an
     encoded admin portal is the admin portal) */
  const sidebar = shouldRun(feature("student-sidebar"), {
    settings,
    licence: licenceFor(licence, "sidebar"),
    path: pagePath(path),
  }).run;
  return {
    /* the Students tab's details, or the sidebar's "Now" */
    extend: (on("attendance") && on("attendanceStudents")) || on("sidebar"),
    /* either tab's details: the Students tab's rows, or the Excusals tab's */
    answers:
      decide(settings, licence, path).on ||
      shouldRun(feature("attendance-excusals"), {
        settings,
        licence: licenceFor(licence, "attendance"),
        path: pagePath(path),
      }).run,
    now: sidebar,
  };
}

function readSettings(stored: unknown): Switches {
  const S: SettingsApi | undefined = window.TEESettings;
  if (!S || typeof S.normalise !== "function") return { enabled: false };
  return { ...S.normalise(stored) };
}

function licenceState(): LicenceView | null {
  try {
    return (window.TEELicence?.state as LicenceView | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Keep the page half told, from now on. */
export function followSwitches(page: PageChannel): void {
  let settings: Switches | null = null;
  let last = "";
  const tell = () => {
    const s = switchesFor(settings, licenceState(), location.pathname);
    const key = JSON.stringify(s);
    if (key === last) return;
    last = key;
    page.tell(s);
  };
  try {
    window.TEELicence?.onChange(() => tell());
  } catch {
    /* no licence check: nothing licensed is answered */
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    const s = changes[SETTINGS_KEY];
    if (area !== "local" || !s) return;
    settings = readSettings(s.newValue);
    tell();
  });
  void chrome.storage.local.get([SETTINGS_KEY]).then((got) => {
    settings = readSettings(got[SETTINGS_KEY]);
    tell();
  });
  /* the address: Toddle is a single-page app */
  setInterval(tell, 1000);
}
