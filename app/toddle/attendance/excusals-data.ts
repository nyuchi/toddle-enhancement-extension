/**
 * The Excusals tab's data, as the page-world half (src/attendance-page.js)
 * read it from Toddle's own answers and hands it over on the private
 * channel (page-channel.ts):
 *
 *  - getOrganizationAttendanceExcusal: each list's excusals (allExcusals,
 *    activeExcusals), in Toddle's order, page after page;
 *  - getCurriculumProgramPeriodSet: the bell schedule's periods and times;
 *  - getRoutineRotationDays: which dates are school days;
 *  - the Students tab's column headers: the times of the day it showed.
 *
 * Every answer is shape-checked here before anything is drawn from it (the
 * page-world half reads what Toddle's page shows it), and only ever drawn
 * as text. Pure.
 */

import { type Rotation, rotationFrom } from "./school-days";

export type { Rotation };

export type DurationType = "SINGLE_DAY" | "MULTIPLE_DAYS" | "PARTIAL_DAY";

/** A period as the excusal names it, with the excusal's own times (which
    can disagree with the day's timetable). Minutes after midnight. */
export interface ExcusalPeriod {
  id: string;
  label: string;
  abbreviation: string;
  start: number | null;
  end: number | null;
}

export interface ExcusalStudent {
  id: string;
  firstName: string;
  middleName: string;
  lastName: string;
  preferredName: string;
  /** "Grade 11", from what the Students tab read; "" when not known. */
  grade: string;
  /** "Class of 2028" */
  yearGroup: string;
}

export interface Excusal {
  id: string;
  durationType: DurationType | "";
  /** "YYYY-MM-DD" */
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  student: ExcusalStudent;
  periods: ExcusalPeriod[];
}

/** A period of the timetable, with its times. */
export interface BellPeriod {
  id: string;
  label: string;
  abbreviation: string;
  start: number;
  end: number;
}

export interface ExcusalData {
  version: number;
  /** allExcusals, in Toddle's order. */
  all: Excusal[];
  /** activeExcusals (Upcoming & Ongoing's Ongoing table). */
  active: Excusal[];
  /** The bell schedule's periods (getCurriculumProgramPeriodSet). */
  bell: BellPeriod[];
  /** The Students tab's column headers, and the day they showed. */
  headers: { day: string | null; blocks: BellPeriod[] };
  rotation: Rotation | null;
}

const MAX_LIST = 5000;
const MAX_PERIODS = 40;
const MAX_BELL = 500;

const ID = /^[\w-]{1,60}$/;
const TYPES: readonly string[] = ["SINGLE_DAY", "MULTIPLE_DAYS", "PARTIAL_DAY"];

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null;

function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function minute(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1440
    ? v
    : null;
}

function id(v: unknown): string {
  return typeof v === "string" && ID.test(v) ? v : "";
}

function list<T>(v: unknown, max: number, each: (x: unknown) => T | null) {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v.slice(0, max)) {
    const t = each(x);
    if (t) out.push(t);
  }
  return out;
}

const ZONED = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/;

function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A time of day as Toddle's answers write it ("08:00", "08:00:00",
    "8:00 AM", or a date-time) → minutes after midnight, or null. A
    date-time with a zone is read in this browser's zone. */
export function timeOfDay(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (ZONED.test(t)) {
    const d = new Date(t);
    return Number.isNaN(d.getTime())
      ? null
      : d.getHours() * 60 + d.getMinutes();
  }
  const m = /(?:^|t)(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?$/.exec(
    t.toLowerCase(),
  );
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3] === "pm" ? 12 : 0);
  }
  return h * 60 + min;
}

/** A date as Toddle's answers write it → "YYYY-MM-DD", or "". A date-time
    with a zone is this browser's day. */
export function dateOf(v: unknown): string {
  if (typeof v !== "string") return "";
  const t = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  if (ZONED.test(t)) {
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? "" : localDay(d);
  }
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(t);
  return m ? m[1]! : "";
}

function range(start: unknown, end: unknown) {
  const a = timeOfDay(start);
  const b = timeOfDay(end);
  return a != null && b != null && a < b ? { start: a, end: b } : null;
}

function period(v: unknown): ExcusalPeriod | null {
  const p = obj(v);
  if (!p) return null;
  const r = range(p["startTime"], p["endTime"]);
  return {
    id: id(p["id"]),
    label: text(p["label"], 100),
    abbreviation: text(p["abbreviation"], 40),
    start: r ? r.start : null,
    end: r ? r.end : null,
  };
}

function bell(v: unknown): BellPeriod | null {
  const p = obj(v);
  if (!p) return null;
  const r = range(p["startTime"], p["endTime"]);
  if (!r) return null;
  return {
    id: id(p["id"]),
    label: text(p["label"], 100),
    abbreviation: text(p["abbreviation"], 40),
    ...r,
  };
}

/** A Students tab header's block: its times already in minutes. */
function header(v: unknown): BellPeriod | null {
  const p = obj(v);
  if (!p) return null;
  const start = minute(p["start"]);
  const end = minute(p["end"]);
  if (start == null || end == null || start >= end) return null;
  return {
    id: id(p["id"]),
    label: text(p["label"], 100),
    abbreviation: "",
    start,
    end,
  };
}

/** What the Students tab read of grades and students, for the name line:
    the grade's name by grade id ("g…") and year group id ("y…"), and each
    student's grade and year group. */
interface Known {
  grades: Map<string, string>;
  students: Map<string, { grade: string; yearGroup: string }>;
}

function known(x: Obj): Known {
  const grades = new Map<string, string>();
  for (const g of list(x["grades"], 500, obj))
    if (typeof g["key"] === "string" && /^[gy][\w-]{1,60}$/.test(g["key"]))
      grades.set(g["key"], text(g["name"], 100));
  const students = new Map<string, { grade: string; yearGroup: string }>();
  for (const s of list(x["students"], 2 * MAX_LIST, obj)) {
    const sid = id(s["id"]);
    if (sid)
      students.set(sid, {
        grade: text(s["grade"], 100),
        yearGroup: text(s["yearGroup"], 100),
      });
  }
  return { grades, students };
}

function excusal(v: unknown, k: Known): Excusal | null {
  const e = obj(v);
  if (!e) return null;
  const s = obj(e["student"]) ?? {};
  const exId = id(e["id"]);
  if (!exId) return null;
  const type = text(e["durationType"], 20);
  const sid = id(s["id"]);
  const studentTab = sid ? k.students.get(sid) : undefined;
  const gradeId = id(s["gradeId"]);
  const ygId = id(s["yearGroupId"]);
  const startDate = dateOf(e["startDate"]);
  return {
    id: exId,
    durationType: TYPES.includes(type) ? (type as DurationType) : "",
    startDate,
    endDate: dateOf(e["endDate"]) || startDate,
    reason: text(e["reason"], 300),
    status: text(e["status"], 40),
    student: {
      id: sid,
      firstName: text(s["firstName"], 100),
      middleName: text(s["middleName"], 100),
      lastName: text(s["lastName"], 100),
      preferredName: text(s["preferredName"], 100),
      /* the excusal names the grade by id only: its name as the Students
         tab read it (the same "Grade 11" as there) */
      grade:
        text(s["gradeName"], 100) ||
        (gradeId && k.grades.get(`g${gradeId}`)) ||
        (ygId && k.grades.get(`y${ygId}`)) ||
        studentTab?.grade ||
        "",
      yearGroup: text(s["yearGroup"], 100) || studentTab?.yearGroup || "",
    },
    periods: list(e["periods"], MAX_PERIODS, period),
  };
}

/** The page-world half's answer, checked: null unless it is one, for this
    question; "same" when nothing changed since the version asked with. */
export function parseExcusals(
  data: unknown,
  askId: string,
): ExcusalData | "same" | null {
  const d = obj(data);
  if (!d || d["t"] !== "excusals" || d["id"] !== askId) return null;
  const version = d["version"];
  if (typeof version !== "number" || !Number.isInteger(version)) return null;
  if (d["same"] === true) return "same";
  const x = obj(d["data"]);
  if (!x) return null;
  const k = known(x);
  const h = obj(x["headers"]) ?? {};
  return {
    version,
    all: list(x["all"], MAX_LIST, (v) => excusal(v, k)),
    active: list(x["active"], MAX_LIST, (v) => excusal(v, k)),
    bell: list(x["bell"], MAX_BELL, bell),
    headers: {
      day: dateOf(h["day"]) || null,
      blocks: list(h["blocks"], MAX_PERIODS, header),
    },
    rotation: rotationFrom(x["rotation"]),
  };
}
