/**
 * Google Classroom (classroom.google.com): where each kind of page is, and
 * what it answers about classes and people.
 *
 * Classroom is opt-in: its host is an optional permission
 * (classroom.manifest.json), so the update that adds it asks nothing of a
 * Toddle teacher and disables nothing. A teacher turns it on in Settings,
 * General, Learning platforms; only then does the worker register the
 * Classroom content script (src/background/lms-scripts.ts).
 *
 * Classroom has no gradebook or attendance page the extension draws on, no
 * timetable, homeroom or student flags: those features never run here
 * (FeatureDefinition.lms), and the sidebar leaves those parts out
 * (src/lms/data.ts, the optional questions).
 */
import type { LmsAdapter } from "./adapter";
import type { LmsData } from "./data";
/* its hosts, as the manifest names them (scripts/manifest.mjs) */
import { optional_host_permissions } from "./classroom.manifest.json";

/** A class page's own segment of the address: /c/<segment> (after an
    optional /u/<n> for the signed-in account), or null. Classroom's own
    form of the class's id, matched to a class by the address Classroom's
    API gives for it (alternateLink), never decoded or guessed. Pure. */
export function classSegment(pathname: string): string | null {
  return (
    /^(?:\/u\/\d{1,3})?\/c\/([A-Za-z0-9_-]{1,64})(?:\/|$)/.exec(
      pathname,
    )?.[1] ?? null
  );
}

/* what Classroom answers, set by the Classroom content script alone
   (src/content/classroom.tsx), so the Toddle scripts carry none of it */
let data: LmsData | null = null;

/** The Classroom content script's answers (src/lms/classroom-data.ts). */
export function provideClassroomData(d: LmsData): void {
  data ??= d;
}

export const CLASSROOM: LmsAdapter = Object.freeze({
  id: "classroom",
  name: "Google Classroom",
  hosts: Object.freeze([...optional_host_permissions]),
  pages: Object.freeze({
    any: /^\//,
    /* a teacher works on every Classroom page */
    teaching: /^\//,
    gradebook: null,
    attendance: null,
  }),
  pagePath(pathname: string): string {
    return pathname;
  },
  /** Classroom's API, asked through the extension's worker, which holds
      the teacher's sign-in (src/background/classroom.ts): provided by the
      Classroom content script; anywhere else, nothing. */
  data(): LmsData | null {
    return data;
  },
});
