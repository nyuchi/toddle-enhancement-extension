/**
 * What the Excusals tab shows for one excusal, from its data. Pure: tested
 * in view.test.ts.
 *
 *  - Under the date (Duration): the excusal's type. "Whole day",
 *    "Multi-day", or "Periods · P1, P2, Adv" with the periods in timetable
 *    order.
 *  - Time out (a column of the extension's own, after Duration): how long
 *    the student is out. "1 day"; "3 days" (school days, start to end); or
 *    the periods' real times, back-to-back periods merged, gaps listed
 *    apart, and the total: "8:00 – 10:50 am (2h 50m)".
 *
 * A period's times come from the day's timetable (the bell schedule Toddle
 * loaded, or the Students tab's column headers). Only when the timetable
 * does not have it are the excusal's own times used, marked "~": they were
 * seen to disagree with the timetable.
 */
import type {
  BellPeriod,
  DurationType,
  Excusal,
  ExcusalData,
} from "@/toddle/attendance/excusals-data";
import { type Rotation, schoolDays } from "@/toddle/attendance/school-days";
import { formatRange, formatSpan } from "@/toddle/attendance/time";

import { yearGroupLine } from "../attendance-now/lines";

/** Back-to-back periods: a gap this short or shorter (passing time) is
    one span. */
export const MERGE_GAP = 10;

export const APPROX_TITLE = "from excusal, not the day's timetable";

/** "Whole day", "Multi-day", "Periods". */
export function typeLabel(type: DurationType | ""): string {
  switch (type) {
    case "SINGLE_DAY":
      return "Whole day";
    case "MULTIPLE_DAYS":
      return "Multi-day";
    case "PARTIAL_DAY":
      return "Periods";
    default:
      return "";
  }
}

/** The timetable a period's times are looked up in. */
export type Timetable = Pick<ExcusalData, "bell" | "headers">;

export interface ResolvedPeriod {
  /** What Toddle shows for it: its abbreviation, else its label. */
  name: string;
  label: string;
  start: number | null;
  end: number | null;
  /** The times are the excusal's own, not the timetable's. */
  approx: boolean;
}

function norm(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

function find(
  periods: readonly BellPeriod[],
  p: { id: string; label: string },
): BellPeriod[] {
  const byId = p.id ? periods.filter((b) => b.id && b.id === p.id) : [];
  if (byId.length) return byId;
  const l = norm(p.label);
  return l ? periods.filter((b) => norm(b.label) === l) : [];
}

/** One time for the period, or null: every match agrees, or there is
    one. */
function agreed(found: BellPeriod[]): BellPeriod | null {
  const [first] = found;
  if (!first) return null;
  return found.every((b) => b.start === first.start && b.end === first.end)
    ? first
    : null;
}

/**
 * Each of the excusal's periods, with its times, in timetable order (by
 * start; periods with no time last, in the excusal's order). In order of
 * trust: the Students tab's headers when they show the excusal's own day;
 * the bell schedule (when it gives the period one time); the headers of
 * another day; the bell schedule's first time; the excusal's own (marked
 * approximate).
 */
export function resolvePeriods(ex: Excusal, tt: Timetable): ResolvedPeriod[] {
  const sameDay = !!tt.headers.day && tt.headers.day === ex.startDate;
  const out = ex.periods.map((p, i) => {
    const fromHead = find(tt.headers.blocks, p);
    const fromBell = find(tt.bell, p);
    const hit =
      (sameDay ? agreed(fromHead) : null) ??
      agreed(fromBell) ??
      agreed(fromHead) ??
      fromBell[0] ??
      fromHead[0] ??
      null;
    const name = p.abbreviation || p.label || hit?.abbreviation || hit?.label;
    const r: ResolvedPeriod & { i: number } = hit
      ? {
          name: name ?? "",
          label: p.label || hit.label,
          start: hit.start,
          end: hit.end,
          approx: false,
          i,
        }
      : {
          name: name ?? "",
          label: p.label,
          start: p.start,
          end: p.end,
          approx: p.start != null,
          i,
        };
    return r;
  });
  out.sort((a, b) => {
    if (a.start == null || b.start == null)
      return a.start == null ? (b.start == null ? a.i - b.i : 1) : -1;
    return a.start - b.start || (a.end ?? 0) - (b.end ?? 0) || a.i - b.i;
  });
  return out.map(({ i: _i, ...r }) => r);
}

export interface Span {
  start: number;
  end: number;
  approx: boolean;
}

/** Periods with times, in order, as spans: back-to-back ones (a gap of
    `gap` minutes or less, or an overlap) merged into one. */
export function mergeSpans(
  periods: readonly { start: number; end: number; approx: boolean }[],
  gap = MERGE_GAP,
): Span[] {
  const sorted = [...periods].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last && p.start - last.end <= gap) {
      last.end = Math.max(last.end, p.end);
      last.approx = last.approx || p.approx;
    } else out.push({ start: p.start, end: p.end, approx: p.approx });
  }
  return out;
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** One piece of the Time out cell. */
export interface TimePart {
  text: string;
  /** Grey: an estimate (~) or a period with no time. */
  muted: boolean;
  /** On hover. */
  title: string;
}

export interface TimeOut {
  parts: TimePart[];
  /** "(2h 50m)", or "" */
  total: string;
}

/** The Time out cell's content, or null when the type is not known. */
export function timeOut(
  ex: Excusal,
  tt: Timetable,
  rotation: Rotation | null,
): TimeOut | null {
  switch (ex.durationType) {
    case "SINGLE_DAY":
      return { parts: [{ text: days(1), muted: false, title: "" }], total: "" };
    case "MULTIPLE_DAYS": {
      const n = schoolDays(ex.startDate, ex.endDate, rotation);
      if (n == null) return null;
      return {
        parts: [{ text: days(n), muted: false, title: "School days" }],
        total: "",
      };
    }
    case "PARTIAL_DAY": {
      const periods = resolvePeriods(ex, tt);
      const timed = periods.filter(
        (p): p is ResolvedPeriod & { start: number; end: number } =>
          p.start != null && p.end != null,
      );
      const spans = mergeSpans(timed);
      const parts: TimePart[] = spans.map((s) => ({
        text: `${s.approx ? "~" : ""}${formatRange(s.start, s.end)}`,
        muted: s.approx,
        title: s.approx ? APPROX_TITLE : "",
      }));
      for (const p of periods)
        if (p.start == null)
          parts.push({
            text: p.name || p.label || "?",
            muted: true,
            title: `No time for ${p.label || p.name || "this period"} in the timetable`,
          });
      const total = spans.reduce((t, s) => t + (s.end - s.start), 0);
      return parts.length
        ? { parts, total: spans.length ? `(${formatSpan(total)})` : "" }
        : null;
    }
    default:
      return null;
  }
}

/** The line under the date: "Whole day", "Multi-day", or
    "Periods · P1, P2, Adv" (timetable order). "" when the type is not
    known. */
export function typeLine(ex: Excusal, tt: Timetable): string {
  const label = typeLabel(ex.durationType);
  if (ex.durationType !== "PARTIAL_DAY") return label;
  const names = resolvePeriods(ex, tt)
    .map((p) => p.name)
    .filter(Boolean);
  return names.length ? `${label} · ${names.join(", ")}` : label;
}

/** "Grade 11 · Class of 2028": the Students tab's line, by the same
    helper. */
export function nameLine(ex: Excusal): string {
  return yearGroupLine(ex.student);
}
