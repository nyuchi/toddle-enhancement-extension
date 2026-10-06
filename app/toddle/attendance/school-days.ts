/**
 * School days: a weekday that Toddle's routine (getRoutineRotationDays,
 * read by the page-world half) does not mark off. Only a date the answer
 * lists as off is taken off: the answer's shape is not captured, and a
 * date it does not mention is not guessed to be a holiday. Pure: tested
 * in features/attendance-excusals/view.test.ts and page-channel.test.ts.
 */

export interface Rotation {
  /** The date ranges the answers read covered. */
  ranges: { from: string; to: string }[];
  /** The dates within them listed as school days. */
  days: string[];
  /** The dates within them listed as off (a holiday, no rotation day). */
  off: string[];
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** "2026-10-06", or "" when the text does not start with a date. */
export function dayIn(v: unknown): string {
  const m = typeof v === "string" ? DAY.exec(v) : null;
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

/**
 * The rotation days, from what the page-world half read: per answer, the
 * dates the request asked about (its range; else the dates listed) and
 * each date listed with whether Toddle marks it off. A later answer's word
 * on a date wins. null when nothing was read.
 */
export function rotationFrom(raw: unknown): Rotation | null {
  if (!Array.isArray(raw)) return null;
  const ranges: Rotation["ranges"] = [];
  const school = new Map<string, boolean>();
  for (const a of raw.slice(-20)) {
    if (!a || typeof a !== "object") continue;
    const r = a as { asked?: unknown; days?: unknown };
    const listed = (Array.isArray(r.days) ? r.days.slice(0, 2000) : [])
      .map((d) => {
        const o =
          d && typeof d === "object" ? (d as Record<string, unknown>) : {};
        return { date: dayIn(o["date"]), off: o["off"] === true };
      })
      .filter((d) => d.date);
    if (!listed.length) continue;
    const asked = (Array.isArray(r.asked) ? r.asked.slice(0, 10) : [])
      .map(dayIn)
      .filter(Boolean);
    const span = (asked.length ? asked : listed.map((d) => d.date)).sort();
    const from = span[0]!;
    const to = span[span.length - 1]!;
    ranges.push({ from, to });
    for (const k of school.keys()) if (k >= from && k <= to) school.delete(k);
    for (const d of listed)
      school.set(d.date, (school.get(d.date) ?? false) || !d.off);
  }
  if (!ranges.length) return null;
  return {
    ranges,
    days: [...school]
      .filter(([, on]) => on)
      .map(([d]) => d)
      .sort(),
    off: [...school]
      .filter(([, on]) => !on)
      .map(([d]) => d)
      .sort(),
  };
}

function utc(dayText: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayText);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Is `dayText` a school day: a weekday the rotation days read do not
    list as off. */
export function isSchoolDay(dayText: string, rotation: Rotation | null) {
  const d = utc(dayText);
  if (!d) return false;
  const wd = d.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  return !rotation?.off.includes(dayText);
}

/** School days from `start` to `end`, both included. Friday to Monday is
    2. null when either date is missing, the range runs backwards, or it
    is longer than about three years. */
export function schoolDays(
  start: string,
  end: string,
  rotation: Rotation | null,
): number | null {
  const a = utc(start);
  const b = utc(end || start);
  if (!a || !b || b < a) return null;
  /* a range of more than ~3 years is not counted */
  if (b.getTime() - a.getTime() > 1200 * 86400000) return null;
  let n = 0;
  for (let d = a; d <= b; d = new Date(d.getTime() + 86400000))
    if (isSchoolDay(d.toISOString().slice(0, 10), rotation)) n++;
  return n;
}
