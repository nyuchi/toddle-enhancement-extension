/**
 * The Attendance dashboard's rows, from the page-world half
 * (src/attendance-page.js), which alone can read Toddle's answer and the
 * student id React holds above each avatar.
 *
 * The question goes out as a window message carrying a port of ours
 * (MessageChannel); the answer comes back on that port only, so no other
 * script on the page hears it. A script already listening on the page can
 * answer first (SECURITY.md, "The honest limit"), so every answer is
 * shape-checked here before anything is drawn from it, and is only ever
 * drawn as text.
 */

export const SOURCE = "TEE_ATTENDANCE";
const ASK = "TEE_ATTENDANCE_ROWS";
const CHANGED = "TEE_ATTENDANCE_CHANGED";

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

/** One row of the Students tab, as the page-world half read it. */
export interface Row {
  /** The avatar's label ("Show profile details for Moyo, Alex"): which
      row this was read for. */
  name: string;
  /** Whether the tab's answer had this student. */
  known: boolean;
  grade: string;
  yearGroup: string;
  now: NowClass | null;
}

export interface Rows {
  /** The dashboard shows today. */
  today: boolean;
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

function row(v: unknown): Row {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const name = text(r["name"], 300);
  if (r["known"] !== true)
    return { name, known: false, grade: "", yearGroup: "", now: null };
  return {
    name,
    known: true,
    grade: text(r["grade"], 200),
    yearGroup: text(r["yearGroup"], 200),
    now: nowClass(r["now"]),
  };
}

/** The answer, checked: null unless it is one, for this question. Pure. */
export function parseRows(data: unknown, id: string): Rows | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const minutes = minute(d["minutes"]);
  if (
    d["id"] !== id ||
    typeof d["today"] !== "boolean" ||
    minutes == null ||
    !Array.isArray(d["rows"])
  )
    return null;
  return {
    today: d["today"],
    minutes,
    rows: (d["rows"] as unknown[]).slice(0, MAX_ROWS).map(row),
  };
}

let seq = 0;

/** Ask the page-world half for the rows. null when it does not answer
    (not loaded, or the answer is not one). */
export function askRows(timeoutMs = 5000): Promise<Rows | null> {
  return new Promise((resolve) => {
    const id = `tee-att-${++seq}`;
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, timeoutMs);
    channel.port1.onmessage = (ev: MessageEvent) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(parseRows(ev.data, id));
    };
    window.postMessage({ source: SOURCE, type: ASK, id }, location.origin, [
      channel.port2,
    ]);
  });
}

/** Call `fn` when the page-world half says the rows changed (Toddle's
    answer came in, a switch moved, a minute passed). The message carries
    nothing; a forged one only makes us ask again. Returns a way to stop. */
export function onRowsChanged(fn: () => void): () => void {
  const listener = (ev: MessageEvent) => {
    if (ev.source !== window) return;
    const d: unknown = ev.data;
    if (
      d &&
      typeof d === "object" &&
      (d as { source?: unknown }).source === SOURCE &&
      (d as { type?: unknown }).type === CHANGED
    )
      fn();
  };
  window.addEventListener("message", listener);
  return () => window.removeEventListener("message", listener);
}
