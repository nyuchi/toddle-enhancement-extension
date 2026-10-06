/**
 * What the Attendance dashboard shows under a name, and whether it shows
 * anything at all. Pure: tested in lines.test.ts.
 */
import { type LicenceState, shouldRun } from "@/features/define";
import { feature, pagePath } from "@/features/registry";
import type { NowClass, Row, Rows } from "@/toddle/attendance/page-channel";
import type { ClassTeachers } from "@/toddle/attendance/teachers";
import { formatClock } from "@/toddle/attendance/time";

/** The line with the class now: what it says, and what the sidebar needs
    to open that class in its block. */
export interface NowView {
  /** "Now: Chemistry 1 · Ian Page" */
  text: string;
  /** The primary teachers with their Display Titles, on hover. */
  hover: string;
  /** The sidebar is on: the line opens its class view. */
  linked: boolean;
  now: NowClass;
}

/** A row's lines; null leaves Toddle's own line as it is. */
export interface RowView {
  /** "Grade 12 · Class of 2027", or null when Toddle has neither. */
  yearGroup: string | null;
  now: NowView | null;
  /** Outside the student's class: what the day holds instead ("Next:
      Biology 2 at 11:30 am", "After school · …"), in the muted colour.
      null while a class is on, and whenever it cannot be said for sure. */
  state: string | null;
}

/** "Grade 12 · Class of 2027". */
export function yearGroupLine(row: Pick<Row, "grade" | "yearGroup">): string {
  return [row.grade, row.yearGroup].filter(Boolean).join(" · ");
}

/** "Now: Chemistry 1 · Ian Page". */
export function nowLine(title: string, teacher: string): string {
  return `Now: ${[title, teacher].filter(Boolean).join(" · ")}`;
}

/** The day, as the dashboard's clock has it. */
export type DayClock = Pick<Rows, "today" | "minutes" | "noSchool">;

/**
 * Where the student's day is, when they are not in a class now:
 *
 *   No school today                        a weekend, or a day the routine
 *                                          lists as off
 *   Next: Biology 2 at 11:30 am            a class of theirs later today
 *   Before school · first class 8:00 am    before the first block, none of
 *                                          theirs later
 *   No more classes today · school day ends 3:00 pm
 *   After school · school day ended 3:00 pm
 *
 * null when the dashboard shows another day, when the day's blocks are not
 * known yet, and while the student is in a class (the Now line says so):
 * nothing rather than something wrong. Pure; `clock.minutes` is the page's
 * clock.
 */
export function dayLine(row: Row, clock: DayClock): string | null {
  if (!row.known || !clock.today || row.now) return null;
  if (clock.noSchool) return "No school today";
  const plan = row.plan;
  if (!plan?.length) return null;
  const at = clock.minutes;
  const first = Math.min(...plan.map((b) => b.start));
  const last = Math.max(...plan.map((b) => b.end));
  if (at >= last) return `After school · school day ended ${formatClock(last)}`;
  const next = plan.find((b) => b.start > at && (b.classId || b.title));
  if (next)
    return `Next: ${next.title || next.label || "class"} at ${formatClock(next.start)}`;
  if (at < first) return `Before school · first class ${formatClock(first)}`;
  return `No more classes today · school day ends ${formatClock(last)}`;
}

/** What one row shows: its year group, and the class it is in now with
    that class's primary teacher (once known); outside a class, where the
    day is (dayLine). */
export function rowView(
  row: Row,
  teachers: ReadonlyMap<string, ClassTeachers>,
  linked: boolean,
  clock?: DayClock,
): RowView | null {
  if (!row.known) return null;
  const yg = yearGroupLine(row);
  const t = row.now ? teachers.get(row.now.classId) : undefined;
  const now: NowView | null = row.now
    ? {
        text: nowLine(row.now.title, t?.names ?? ""),
        hover: t?.titles ?? "",
        linked,
        now: row.now,
      }
    : null;
  const state = clock ? dayLine(row, clock) : null;
  if (!yg && !now && !state) return null;
  return { yearGroup: yg || null, now, state };
}

/* ---------- the one decision ---------- */

/** app/lib/licence.ts's state, as far as this reads it. */
export interface LicenceView {
  ready?: unknown;
  features?: unknown;
}

/** A licensed feature's licence, failing closed: "valid" only when the
    licence check has finished and allows it; "unknown" while it has not
    finished; "none" otherwise, and when there is no licence check at all. */
export function licenceFor(
  state: LicenceView | null | undefined,
  key: string,
): LicenceState {
  if (!state || typeof state !== "object") return "none";
  if (state.ready !== true) return "unknown";
  const f = state.features;
  return f &&
    typeof f === "object" &&
    (f as Record<string, unknown>)[key] === true
    ? "valid"
    : "none";
}

export interface Decision {
  /** The dashboard's details are shown. */
  on: boolean;
  /** The sidebar is on: the Now line opens its class view. */
  linked: boolean;
}

/**
 * Run or not, by shouldRun() alone: the master switch, the attendance
 * switch, its licence, the page. `settings` null (not read yet) is off.
 * The sidebar's own decision says whether the Now line is a button.
 */
export function decide(
  settings: Readonly<Record<string, boolean | undefined>> | null,
  licence: LicenceView | null | undefined,
  path: string,
): Decision {
  if (!settings) return { on: false, linked: false };
  /* as Toddle's router reads it: percent-decoded, so an encoded admin
     portal is the admin portal */
  path = pagePath(path);
  const on = shouldRun(feature("attendance-now"), {
    settings,
    licence: licenceFor(licence, "attendance"),
    path,
  }).run;
  const linked =
    on &&
    shouldRun(feature("student-sidebar"), {
      settings,
      licence: licenceFor(licence, "sidebar"),
      path,
    }).run;
  return { on, linked };
}
