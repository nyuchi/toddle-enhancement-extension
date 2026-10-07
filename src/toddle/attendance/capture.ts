/**
 * What the Attendance dashboard's page-world half (src/page-world/attendance-page.js)
 * captured of Toddle's answers, checked, and what it means (ISOLATED world).
 *
 * The page half only copies fields out of Toddle's answers, as plain
 * strings and booleans, and hands them over on its private channel
 * (page-channel.ts). Everything they are taken to mean is worked out here:
 * which day the Students tab shows, each student's class in each block that
 * day and their mark, the period labels, the grades' names, which days the
 * routine has off. All of it is pure: tested in capture.test.ts.
 *
 * Everything heard is checked for shape first, because the page half shares
 * Toddle's world (docs/security-review.md, "What the page world cannot
 * promise"): ids by pattern, text capped, unknown shapes dropped.
 */

const MAX_STUDENTS = 5000;
const MAX_EXCUSALS = 5000;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null;
const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.slice(0, max) : "";
const id = (v: unknown) =>
  typeof v === "string" && /^[\w-]{1,60}$/.test(v) ? v : "";
const studentId = (v: unknown) =>
  typeof v === "string" && /^\d{1,30}$/.test(v) ? v : "";
const day = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
const bool = (v: unknown) => v === true;
const flag = (v: unknown): boolean | null =>
  typeof v === "boolean" ? v : null;
function list<T>(v: unknown, max: number, each: (x: unknown) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v.slice(0, max)) {
    const y = each(x);
    if (y != null) out.push(y);
  }
  return out;
}

/* ---------- the capture, as the page half sent it ---------- */

export interface RawMark {
  label: string;
  abbreviation: string;
  color: string;
}
export interface RawAttendance {
  periodId: string;
  periodLabel: string;
  date: string;
  courseId: string;
  courseTitle: string;
  homeroom: boolean;
  mark: RawMark;
}
export interface RawEnrolled {
  periodId: string;
  periodLabel: string;
  selected: boolean;
  courseId: string;
  courseTitle: string;
}
export interface RawStudent {
  id: string;
  /** The days the answer it came in asked for. */
  asked: string[];
  gradeId: string;
  gradeName: string;
  yearGroupId: string;
  yearGroup: string;
  attendance: RawAttendance[];
  enrolled: RawEnrolled[];
}
export interface RawRotationDay {
  date: string;
  isHoliday: boolean | null;
  holiday: boolean | null;
  isOff: boolean | null;
  isWorkingDay: boolean | null;
  isSchoolDay: boolean | null;
  noRotationDay: boolean;
  noRotationDayId: boolean;
}
export interface Capture {
  version: number;
  students: RawStudent[];
  yearGroups: { id: string; grade: string; yearGroup: string }[];
  /** The latest Students tab answer: the days it asked for, and the
      days its attendance names. */
  last: { asked: string[]; dates: string[] };
  /** Each Excusals list as read, plain (excusals-data.ts checks them). */
  excusals: { all: unknown[]; active: unknown[] };
  bell: unknown[];
  rotation: { asked: string[]; days: RawRotationDay[] }[];
}

function mark(v: unknown): RawMark {
  const m = obj(v) ?? {};
  return {
    label: text(m["label"], 100),
    abbreviation: text(m["abbreviation"], 40),
    color: text(m["color"], 60),
  };
}

function attendance(v: unknown): RawAttendance | null {
  const a = obj(v);
  const periodId = id(a?.["periodId"]);
  if (!a || !periodId) return null;
  return {
    periodId,
    periodLabel: text(a["periodLabel"], 100),
    date: day(a["date"]),
    courseId: id(a["courseId"]),
    courseTitle: text(a["courseTitle"], 300),
    homeroom: bool(a["homeroom"]),
    mark: mark(a["mark"]),
  };
}

function enrolled(v: unknown): RawEnrolled | null {
  const p = obj(v);
  const periodId = id(p?.["periodId"]);
  if (!p || !periodId) return null;
  return {
    periodId,
    periodLabel: text(p["periodLabel"], 100),
    selected: bool(p["selected"]),
    courseId: id(p["courseId"]),
    courseTitle: text(p["courseTitle"], 300),
  };
}

function student(v: unknown): RawStudent | null {
  const s = obj(v);
  const sid = studentId(s?.["id"]);
  if (!s || !sid) return null;
  return {
    id: sid,
    asked: list(s["asked"], 20, (d) => day(d) || null),
    gradeId: id(s["gradeId"]),
    gradeName: text(s["gradeName"], 100),
    yearGroupId: id(s["yearGroupId"]),
    yearGroup: text(s["yearGroup"], 100),
    attendance: list(s["attendance"], 200, attendance),
    enrolled: list(s["enrolled"], 100, enrolled),
  };
}

function rotationDay(v: unknown): RawRotationDay | null {
  const d = obj(v);
  const date = day(d?.["date"]);
  if (!d || !date) return null;
  return {
    date,
    isHoliday: flag(d["isHoliday"]),
    holiday: flag(d["holiday"]),
    isOff: flag(d["isOff"]),
    isWorkingDay: flag(d["isWorkingDay"]),
    isSchoolDay: flag(d["isSchoolDay"]),
    noRotationDay: bool(d["noRotationDay"]),
    noRotationDayId: bool(d["noRotationDayId"]),
  };
}

/** The page half's capture answer, checked: null unless it is one, for
    this question; "same" when nothing changed since the version asked
    with. Pure. */
export function parseCapture(
  data: unknown,
  askId: string,
): Capture | "same" | null {
  const d = obj(data);
  if (!d || d["t"] !== "data" || d["id"] !== askId) return null;
  const version = d["version"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0)
    return null;
  if (d["same"] === true) return "same";
  const x = obj(d["data"]);
  if (!x) return null;
  const last = obj(x["last"]) ?? {};
  const ex = obj(x["excusals"]) ?? {};
  return {
    version,
    students: list(x["students"], MAX_STUDENTS, student),
    yearGroups: list(x["yearGroups"], MAX_STUDENTS, (v) => {
      const y = obj(v);
      const sid = studentId(y?.["id"]);
      return y && sid
        ? {
            id: sid,
            grade: text(y["grade"], 100),
            yearGroup: text(y["yearGroup"], 100),
          }
        : null;
    }),
    last: {
      asked: list(last["asked"], 20, (v) => day(v) || null),
      dates: list(last["dates"], 50, (v) => day(v) || null),
    },
    excusals: {
      all: Array.isArray(ex["all"]) ? ex["all"].slice(0, MAX_EXCUSALS) : [],
      active: Array.isArray(ex["active"])
        ? ex["active"].slice(0, MAX_EXCUSALS)
        : [],
    },
    bell: Array.isArray(x["bell"]) ? x["bell"].slice(0, 500) : [],
    rotation: list(x["rotation"], 20, (v) => {
      const r = obj(v);
      return r
        ? {
            asked: list(r["asked"], 10, (a) => day(a) || null),
            days: list(r["days"], 2000, rotationDay),
          }
        : null;
    }),
  };
}

/** One avatar on the page: its label, and the student React holds above
    it ("" for none). */
export interface Avatar {
  name: string;
  student: string;
}

/** The page's clock. */
export interface PageClock {
  /** "YYYY-MM-DD" */
  date: string;
  /** Minutes after midnight. */
  minutes: number;
}

/** The page half's answer about the avatars and its clock, checked. */
export function parseAvatars(
  data: unknown,
  askId: string,
): { clock: PageClock; avatars: Avatar[] } | null {
  const d = obj(data);
  if (!d || d["t"] !== "rows" || d["id"] !== askId) return null;
  const c = obj(d["clock"]);
  const n = (v: unknown, lo: number, hi: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi
      ? v
      : null;
  const year = n(c?.["year"], 1970, 9999);
  const month = n(c?.["month"], 1, 12);
  const date = n(c?.["day"], 1, 31);
  const minutes = n(c?.["minutes"], 0, 1439);
  if (year == null || month == null || date == null || minutes == null)
    return null;
  const p = (x: number) => String(x).padStart(2, "0");
  return {
    clock: { date: `${year}-${p(month)}-${p(date)}`, minutes },
    avatars: list(d["avatars"], 2000, (v) => {
      const a = obj(v);
      return a
        ? { name: text(a["name"], 300), student: studentId(a["student"]) }
        : null;
    }),
  };
}

/* ---------- what it means ---------- */

/** An attendance mark: its words, short form and colour. */
export interface Mark {
  label: string;
  abbreviation: string;
  color: string;
}

/** The chip's colour as Toddle draws it: the attendance category's colour
    (a CSS variable of Toddle's, e.g. var(--teal-600), or a hex colour);
    anything else, Toddle's neutral. Pure. */
export function toddleColor(c: unknown): string {
  const s = typeof c === "string" ? c.trim() : "";
  return /^var\(--[a-z]+-\d{3}\)$/.test(s) || /^#[0-9a-f]{3,8}$/i.test(s)
    ? s
    : "var(--neutral-600)";
}

/** A mark as shown: none without words. Pure. */
export function markOf(m: RawMark): Mark | null {
  const label = m.label || m.abbreviation;
  if (!label) return null;
  return {
    label,
    abbreviation: m.abbreviation,
    color: toddleColor(m.color),
  };
}

/** The one day a list of days names, when they all agree; null for none,
    or a range. Pure. */
export function oneDay(days: readonly string[]): string | null {
  if (!days.length) return null;
  return days.every((d) => d === days[0]) ? days[0]! : null;
}

/** A student, as the dashboard knows them. */
export interface Student {
  grade: string;
  yearGroup: string;
  /** periodId → the class in that block that day */
  periods: Map<string, { id: string; title: string }>;
  /** periodId → the mark that day (a block's own over homeroom's) */
  marks: Map<string, Mark>;
}

export interface Known {
  students: Map<string, Student>;
  /** period label → period id */
  labels: Map<string, string>;
  /** the grade's name by grade id ("g…") and year group id ("y…") */
  grades: Map<string, string>;
  /** The day the Students tab shows, when it is one day. */
  day: string | null;
}

function knownStudent(s: RawStudent, labels: Map<string, string>): Student {
  const on = oneDay(s.asked);
  const periods = new Map<string, { id: string; title: string }>();
  const marks = new Map<string, Mark>();
  /* The day's own attendance first: it says which class each block was on
     that date. */
  for (const a of s.attendance) {
    if (a.periodLabel) labels.set(a.periodLabel.trim(), a.periodId);
    const sameDay = !on || !a.date || a.date === on;
    if (a.courseId && sameDay)
      periods.set(a.periodId, { id: a.courseId, title: a.courseTitle });
    /* the mark (a homeroom mark gives way to the block's own) */
    const m = markOf(a.mark);
    if (m && sameDay && (!marks.has(a.periodId) || !a.homeroom))
      marks.set(a.periodId, m);
  }
  /* Then the timetable: the blocks Toddle marks selected for the day. */
  for (const p of s.enrolled) {
    if (p.periodLabel) labels.set(p.periodLabel.trim(), p.periodId);
    if (p.selected && p.courseId && !periods.has(p.periodId))
      periods.set(p.periodId, { id: p.courseId, title: p.courseTitle });
  }
  return { grade: s.gradeName, yearGroup: s.yearGroup, periods, marks };
}

/** Everything the capture says about students, periods and grades. A
    year group from another answer fills in what the Students tab did not
    say; it never replaces it. Pure. */
export function knownFrom(c: Capture): Known {
  const students = new Map<string, Student>();
  const labels = new Map<string, string>();
  const grades = new Map<string, string>();
  for (const s of c.students) {
    students.set(s.id, knownStudent(s, labels));
    if (s.gradeName && s.gradeId) grades.set(`g${s.gradeId}`, s.gradeName);
    if (s.gradeName && s.yearGroupId)
      grades.set(`y${s.yearGroupId}`, s.gradeName);
  }
  for (const y of c.yearGroups) {
    const s = students.get(y.id);
    if (!s)
      students.set(y.id, {
        grade: y.grade,
        yearGroup: y.yearGroup,
        periods: new Map(),
        marks: new Map(),
      });
    else {
      if (!s.grade) s.grade = y.grade;
      if (!s.yearGroup) s.yearGroup = y.yearGroup;
    }
  }
  return {
    students,
    labels,
    grades,
    day: oneDay(c.last.asked) ?? oneDay(c.last.dates),
  };
}

/** The rotation days, each with whether Toddle marks it off (a holiday,
    no rotation day), as school-days.ts reads them. Pure. */
export function rotationOf(
  c: Pick<Capture, "rotation">,
): { asked: string[]; days: { date: string; off: boolean }[] }[] {
  return c.rotation.map((r) => ({
    asked: [...r.asked],
    days: r.days.map((d) => ({
      date: d.date,
      off:
        d.isHoliday === true ||
        d.holiday === true ||
        d.isOff === true ||
        d.isWorkingDay === false ||
        d.isSchoolDay === false ||
        d.noRotationDay ||
        d.noRotationDayId,
    })),
  }));
}
