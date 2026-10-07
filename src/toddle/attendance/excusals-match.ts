/**
 * Which excusal each row of the Excusals tab is. Toddle puts no excusal id
 * on the page, so a row is matched to what its answers held by what the
 * row shows: the student's name, the date (or range), and the reason; and,
 * failing that, by its place in its list. Pure: tested in
 * excusals-match.test.ts.
 */
import type { Excusal } from "./excusals-data";

/** What one row shows, as text. */
export interface RowText {
  /** The student's name, as Toddle writes it. */
  name: string;
  /** "6 Oct 26", or "15 Oct 26 – 16 Oct 26". */
  date: string;
  reason: string;
}

/** Which of Toddle's lists a table shows. */
export type ListKey = "all" | "active";

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

function ymd(y: number, mon: number, d: number): string | null {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, mon, d));
  if (date.getUTCMonth() !== mon || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** "6 Oct 26", "6 Oct 2026", "Oct 6, 2026" → "2026-10-06"; null when
    there is no such date in the text. */
export function parseDisplayDate(text: string): string | null {
  const t = text.replace(/\s+/g, " ").trim().toLowerCase();
  let m = /(\d{1,2}) ([a-z]{3})[a-z]*\.?,? (\d{2}|\d{4})\b/.exec(t);
  if (m) {
    const mon = MONTHS.indexOf(m[2]!);
    return mon < 0 ? null : ymd(Number(m[3]), mon, Number(m[1]));
  }
  m = /([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{2}|\d{4})\b/.exec(t);
  if (m) {
    const mon = MONTHS.indexOf(m[1]!);
    return mon < 0 ? null : ymd(Number(m[3]), mon, Number(m[2]));
  }
  return null;
}

/** The row's dates: "15 Oct 26 – 16 Oct 26" → { start, end }; one date is
    both. null when none can be read. */
export function parseDisplayDates(
  text: string,
): { start: string; end: string } | null {
  const [a, b] = text.split(/\s+(?:–|—|-|to)\s+/);
  const start = parseDisplayDate(a ?? "");
  if (!start) return null;
  const end = b ? parseDisplayDate(b) : start;
  return end ? { start, end } : null;
}

function tokens(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}'-]+/u)
    .filter(Boolean);
}

/** Does the name a row shows belong to this student: every word of it is
    one of theirs, with their last name and their first (or preferred)
    name, in any order ("Moyo, Alex", "Alex Moyo", "Al Moyo"). */
export function nameMatches(shown: string, s: Excusal["student"]): boolean {
  const words = tokens(shown);
  if (!words.length) return false;
  const last = tokens(s.lastName);
  const firsts = [tokens(s.firstName), tokens(s.preferredName)].filter(
    (t) => t.length,
  );
  if (!last.length || !firsts.length) return false;
  const theirs = new Set([...last, ...firsts.flat(), ...tokens(s.middleName)]);
  return (
    words.every((w) => theirs.has(w)) &&
    last.every((w) => words.includes(w)) &&
    firsts.some((f) => f.every((w) => words.includes(w)))
  );
}

function sameText(a: string, b: string): boolean {
  const n = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  return n(a) === n(b);
}

/** Does anything the row shows contradict this excusal? */
function contradicts(row: RowText, ex: Excusal): boolean {
  if (row.name.trim() && !nameMatches(row.name, ex.student)) return true;
  const d = parseDisplayDates(row.date);
  if (d && (d.start !== ex.startDate || d.end !== (ex.endDate || ex.startDate)))
    return true;
  return false;
}

/** The lists each table on the page shows, in order. One table: any list
    (allExcusals first). Upcoming & Ongoing's two: Ongoing (activeExcusals),
    then Upcoming (allExcusals). */
export function tableLists(count: number): (ListKey | null)[] {
  if (count === 2) return ["active", "all"];
  return Array.from({ length: count }, () => null);
}

/**
 * Each row's excusal, or null. A row matches an excusal when the name and
 * the dates agree; among those, one not matched to a row above comes
 * first, then one whose reason agrees, then one from the table's own
 * list. A row nothing matches takes the excusal at its place
 * in the table's list, unless what the row shows contradicts it.
 */
export function matchRows(
  rows: readonly RowText[],
  prefer: ListKey | null,
  lists: { all: readonly Excusal[]; active: readonly Excusal[] },
): (Excusal | null)[] {
  const first = prefer === "active" ? lists.active : lists.all;
  const second = prefer === "active" ? lists.all : lists.active;
  const order = new Map<string, number>();
  const pool: Excusal[] = [];
  for (const ex of [...first, ...second])
    if (!order.has(ex.id)) {
      order.set(ex.id, pool.length);
      pool.push(ex);
    }
  const preferred = new Set(first.map((e) => e.id));
  const byStart = new Map<string, Excusal[]>();
  for (const ex of pool) {
    const at = byStart.get(ex.startDate);
    if (at) at.push(ex);
    else byStart.set(ex.startDate, [ex]);
  }
  const used = new Set<string>();
  const out = rows.map((row): Excusal | null => {
    if (!row.name.trim()) return null;
    const d = parseDisplayDates(row.date);
    const candidates = d ? (byStart.get(d.start) ?? []) : pool;
    let best: Excusal | null = null;
    let bestScore = -1;
    for (const ex of candidates) {
      if (contradicts(row, ex)) continue;
      /* not matched above beats everything; then the reason; then the
         table's own list */
      let score = 0;
      if (!used.has(ex.id)) score += 8;
      if (row.reason.trim() && ex.reason && sameText(row.reason, ex.reason))
        score += 4;
      if (preferred.has(ex.id)) score += 2;
      if (score > bestScore) {
        best = ex;
        bestScore = score;
      }
    }
    if (best) used.add(best.id);
    return best;
  });
  /* by place, for a row nothing matched */
  out.forEach((ex, i) => {
    if (ex) return;
    const at = first[i];
    if (at && !used.has(at.id) && !contradicts(rows[i]!, at)) {
      out[i] = at;
      used.add(at.id);
    }
  });
  return out;
}
