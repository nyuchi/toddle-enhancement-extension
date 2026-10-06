/**
 * The Attendance dashboard's rows, from the page-world half
 * (src/attendance-page.js), which alone can read Toddle's answer and the
 * student id React holds above each avatar.
 *
 * The two talk on a private MessageChannel that src/sidebar-bridge.js sets
 * up at document_start, before Toddle's own scripts run: nothing is posted
 * on the window, so no script that arrives later can hear the question or
 * the answer, or answer first. One that was in this window first could (a
 * same-origin opener: SECURITY.md, "The honest limit"), and the page-world
 * half reads what Toddle's page shows it, so every answer is shape-checked
 * here before anything is drawn from it, and is only ever drawn as text.
 */
import { type ExcusalData, parseExcusals } from "./excusals-data";
import { dayIn, isSchoolDay, rotationFrom } from "./school-days";

/** The class a student is in now, and its block. */
export interface NowClass {
  classId: string;
  title: string;
  /** "Block 3" */
  label: string;
  /** "11:30 - 12:50 pm" */
  time: string;
  start: number;
  end: number;
}

/** A block of the day, and the student's class in it ("" when none). */
export interface PlanBlock {
  label: string;
  time: string;
  start: number;
  end: number;
  classId: string;
  title: string;
}

/** One row of the dashboard (the Students or the Excusals tab), as the
    page-world half read it. */
export interface Row {
  /** The avatar's label ("Show profile details for Moyo, Alex"): which
      row this was read for. */
  name: string;
  /** Whether the dashboard's answers had this student. */
  known: boolean;
  grade: string;
  yearGroup: string;
  now: NowClass | null;
  /** Today's blocks with the student's class in each, in time order, while
      the dashboard shows today; null otherwise. */
  plan: PlanBlock[] | null;
}

export interface Rows {
  /** The dashboard shows today. */
  today: boolean;
  /** Today (the page's clock) is not a school day: a weekend, or, where
      the routine was loaded for it, not one of its rotation days. Worked
      out here from the page's date and the rotation days it read. */
  noSchool: boolean;
  /** The page's clock, in minutes after midnight. */
  minutes: number;
  rows: Row[];
}

const MAX_ROWS = 2000;

function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function minute(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1440
    ? v
    : null;
}

function nowClass(v: unknown): NowClass | null {
  if (!v || typeof v !== "object") return null;
  const n = v as Record<string, unknown>;
  const start = minute(n["start"]);
  const end = minute(n["end"]);
  const classId = n["classId"];
  if (
    typeof classId !== "string" ||
    !/^\d{1,30}$/.test(classId) ||
    start == null ||
    end == null ||
    start >= end
  )
    return null;
  return {
    classId,
    title: text(n["title"], 300),
    label: text(n["label"], 100),
    time: text(n["time"], 100),
    start,
    end,
  };
}

function planBlock(v: unknown): PlanBlock | null {
  if (!v || typeof v !== "object") return null;
  const b = v as Record<string, unknown>;
  const start = minute(b["start"]);
  const end = minute(b["end"]);
  if (start == null || end == null || start >= end) return null;
  const classId = b["classId"];
  return {
    label: text(b["label"], 100),
    time: text(b["time"], 100),
    start,
    end,
    classId:
      typeof classId === "string" && /^\d{1,30}$/.test(classId) ? classId : "",
    title: text(b["title"], 300),
  };
}

function plan(v: unknown): PlanBlock[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .slice(0, 40)
    .map(planBlock)
    .filter((b): b is PlanBlock => !!b)
    .sort((a, b) => a.start - b.start);
}

function row(v: unknown): Row {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const name = text(r["name"], 300);
  if (r["known"] !== true)
    return {
      name,
      known: false,
      grade: "",
      yearGroup: "",
      now: null,
      plan: null,
    };
  return {
    name,
    known: true,
    grade: text(r["grade"], 200),
    yearGroup: text(r["yearGroup"], 200),
    now: nowClass(r["now"]),
    plan: plan(r["plan"]),
  };
}

function noSchool(date: unknown, rotation: unknown): boolean {
  const day = dayIn(date);
  return !!day && !isSchoolDay(day, rotationFrom(rotation));
}

/** The answer, checked: null unless it is one, for this question. Pure. */
export function parseRows(data: unknown, id: string): Rows | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const minutes = minute(d["minutes"]);
  if (
    d["t"] !== "rows" ||
    d["id"] !== id ||
    typeof d["today"] !== "boolean" ||
    minutes == null ||
    !Array.isArray(d["rows"])
  )
    return null;
  return {
    today: d["today"],
    noSchool: noSchool(d["date"], d["rotation"]),
    minutes,
    rows: (d["rows"] as unknown[]).slice(0, MAX_ROWS).map(row),
  };
}

declare global {
  interface Window {
    /** src/sidebar-bridge.js: this world's end of the dashboard's channel. */
    __TEE_ATTENDANCE_PORT__?: unknown;
  }
}

/** The private channel to the page-world half: asking for the rows, and
    hearing that they changed. */
export interface PageChannel {
  /** The rows, or null when the page-world half does not answer in time
      (not loaded, or the answer is not one). */
  askRows(timeoutMs?: number): Promise<Rows | null>;
  /** The Excusals tab's data: "same" when it has not changed since
      version `have`; null when the page-world half does not answer in
      time (or the feature is off there). */
  askExcusals(
    have: number,
    timeoutMs?: number,
  ): Promise<ExcusalData | "same" | null>;
  /** Call `fn` when the page-world half says the rows changed (Toddle's
      answer came in, a switch moved, a minute passed). Returns a way to
      stop. */
  onRowsChanged(fn: () => void): () => void;
}

/**
 * The channel, on `port`: this world's end, which src/sidebar-bridge.js
 * kept at document_start (an element with that id on Toddle's page is not
 * a MessagePort, and is never taken for one). Without a port, nothing is
 * ever asked and every question comes back null.
 */
export function pageChannel(
  port: MessagePort | null = window.__TEE_ATTENDANCE_PORT__ instanceof
  MessagePort
    ? window.__TEE_ATTENDANCE_PORT__
    : null,
): PageChannel {
  let seq = 0;
  const waiting = new Map<string, (d: unknown) => void>();
  const listeners = new Set<() => void>();
  if (port)
    port.onmessage = (ev: MessageEvent) => {
      const d: unknown = ev.data;
      if (!d || typeof d !== "object") return;
      const t = (d as { t?: unknown }).t;
      if (t === "changed") {
        for (const fn of listeners) fn();
        return;
      }
      if (t !== "rows" && t !== "excusals") return;
      const id = (d as { id?: unknown }).id;
      if (typeof id !== "string") return;
      const done = waiting.get(id);
      if (!done) return;
      waiting.delete(id);
      done(d);
    };
  /* One question on the port, and its answer checked by `parse`. */
  function ask<T>(
    question: Record<string, unknown>,
    parse: (d: unknown, id: string) => T | null,
    timeoutMs: number,
  ): Promise<T | null> {
    return new Promise((resolve) => {
      if (!port) return resolve(null);
      const id = `tee-att-${++seq}`;
      const timer = setTimeout(() => {
        waiting.delete(id);
        resolve(null);
      }, timeoutMs);
      waiting.set(id, (d) => {
        clearTimeout(timer);
        resolve(parse(d, id));
      });
      try {
        port.postMessage({ ...question, id });
      } catch {
        clearTimeout(timer);
        waiting.delete(id);
        resolve(null);
      }
    });
  }
  return {
    askRows(timeoutMs = 5000) {
      return ask({ t: "rows?" }, parseRows, timeoutMs);
    },
    askExcusals(have, timeoutMs = 5000) {
      return ask({ t: "excusals?", have }, parseExcusals, timeoutMs);
    },
    onRowsChanged(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
