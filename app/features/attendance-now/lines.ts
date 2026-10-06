/**
 * What the Attendance dashboard shows under a name, and whether it shows
 * anything at all. Pure: tested in lines.test.ts.
 */
import { type LicenceState, shouldRun } from "@/features/define";
import { feature } from "@/features/registry";
import type { NowClass, Row } from "@/toddle/attendance/page-channel";
import type { ClassTeachers } from "@/toddle/attendance/teachers";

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
}

/** "Grade 12 · Class of 2027". */
export function yearGroupLine(row: Pick<Row, "grade" | "yearGroup">): string {
  return [row.grade, row.yearGroup].filter(Boolean).join(" · ");
}

/** "Now: Chemistry 1 · Ian Page". */
export function nowLine(title: string, teacher: string): string {
  return `Now: ${[title, teacher].filter(Boolean).join(" · ")}`;
}

/** What one row shows: its year group, and the class it is in now with
    that class's primary teacher (once known). */
export function rowView(
  row: Row,
  teachers: ReadonlyMap<string, ClassTeachers>,
  linked: boolean,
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
  if (!yg && !now) return null;
  return { yearGroup: yg || null, now };
}

/* ---------- the one decision ---------- */

/** src/licence.js's state, as far as this reads it. */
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
