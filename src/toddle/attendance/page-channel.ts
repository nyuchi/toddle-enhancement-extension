/**
 * The Attendance dashboard's rows and the Excusals tab's data (ISOLATED
 * world), from what the page-world half (src/page-world/attendance-page.js) captured:
 * it alone can read Toddle's answers, the student id React holds above
 * each avatar, and the page's clock. It only copies; everything is worked
 * out here (capture.ts for what the answers mean, the dashboard's header
 * blocks from its markup, dashboard.ts).
 *
 * The two talk on a private MessageChannel that src/content/channels.ts sets
 * up at document_start, before Toddle's own scripts run: nothing is posted
 * on the window, so no script that arrives later can hear the question or
 * the answer, or answer first. One that was in this window first could (a
 * same-origin opener: SECURITY.md, "The honest limit"), and the page-world
 * half reads what Toddle's page shows it, so every answer is shape-checked
 * here before anything is drawn from it, and is only ever drawn as text.
 */
import { currentBlock } from "./blocks";
import {
  type Avatar,
  type Capture,
  type Known,
  type Mark,
  type PageClock,
  type Student,
  knownFrom,
  parseAvatars,
  parseCapture,
  rotationOf,
} from "./capture";
import {
  AVATARS,
  DASH,
  type PeriodBlock,
  dashRows,
  periodBlocks,
  rowLabel,
} from "./dashboard";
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

/** One row of the dashboard (the Students or the Excusals tab), as worked
    out here from what the page-world half captured. */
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
  /** Today (the page's clock) is not a school day: a weekend, or a day
      the rotation days read list as off. Worked out here from the page's
      date and the rotation days it read. */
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
    /** src/content/channels.ts: this world's end of the dashboard's channel. */
    __TEE_ATTENDANCE_PORT__?: unknown;
  }
}

/* ---------- what each row says (pure, given the page) ---------- */

/** What one row's lines say: the student's year group, and the class in
    `block` (the block happening now, or null); and today's blocks with the
    student's class in each (null when the dashboard shows another day). */
export function rowOf(
  name: string,
  student: Student | undefined,
  block: PeriodBlock | null,
  blocks: PeriodBlock[] | null,
): Record<string, unknown> {
  if (!student) return { name, known: false };
  const cls = block?.period ? student.periods.get(block.period) : undefined;
  return {
    name,
    known: true,
    grade: student.grade,
    yearGroup: student.yearGroup,
    now: cls
      ? {
          classId: cls.id,
          title: cls.title,
          label: block!.label,
          time: block!.time,
          start: block!.start,
          end: block!.end,
        }
      : null,
    plan: blocks ? planOf(blocks, student) : null,
  };
}

/** Today's blocks with the student's class in each. */
export function planOf(
  blocks: readonly PeriodBlock[],
  student: Student | undefined,
): Record<string, unknown>[] {
  return blocks.map((b) => {
    const cls = b.period ? student?.periods.get(b.period) : undefined;
    return {
      label: b.label,
      time: b.time,
      start: b.start,
      end: b.end,
      classId: cls?.id ?? "",
      title: cls?.title ?? "",
    };
  });
}

/** A student's "Now" on the dashboard, for the sidebar: the block, its
    class and the mark; null outside a block. */
export interface DashboardNow {
  label: string;
  time: string;
  start: number;
  end: number;
  course: { id: string; title: string } | null;
  mark: Mark | null;
}

/** The private channel to the page-world half. */
export interface PageChannel {
  /** Say what is on: whether Toddle's request is extended (null: not known
      yet, so it is); whether everything read may be handed over
      (`answers`: the dashboard's details run); whether one student's own
      copy may be, asked for by id (`now`: the sidebar runs). */
  tell(switches: {
    extend: boolean | null;
    answers: boolean;
    now: boolean;
  }): void;
  /** The rows, or null when the page-world half does not answer in time
      (not loaded, the feature off there, or the answer is not one). */
  askRows(timeoutMs?: number): Promise<Rows | null>;
  /** The Excusals tab's data: "same" when it has not changed since
      version `have`; null when the page-world half does not answer in
      time (or the feature is off there). */
  askExcusals(
    have: number,
    timeoutMs?: number,
  ): Promise<ExcusalData | "same" | null>;
  /** The student's "Now" from what the dashboard loaded: undefined when
      it knows nothing of them (or does not answer), null outside a block
      or on another day. */
  nowFor(studentId: string): Promise<DashboardNow | null | undefined>;
  /** Call `fn` when the page-world half says the rows changed (Toddle's
      answer came in, a switch moved, a minute passed). Returns a way to
      stop. */
  onRowsChanged(fn: () => void): () => void;
}

/**
 * The channel, on `port`: this world's end, which src/content/channels.ts
 * kept at document_start (an element with that id on Toddle's page is not
 * a MessagePort, and is never taken for one). Without a port, nothing is
 * ever asked and every question comes back null. `doc` and `path`: the
 * page the rows are found on.
 */
export function pageChannel(
  port: MessagePort | null = window.__TEE_ATTENDANCE_PORT__ instanceof
  MessagePort
    ? window.__TEE_ATTENDANCE_PORT__
    : null,
  doc: Document = document,
  path: () => string = () => location.pathname,
): PageChannel {
  let seq = 0;
  const waiting = new Map<string, (d: unknown) => void>();
  const listeners = new Set<() => void>();
  /* what was captured, as last heard, and what it means */
  let capture: Capture | null = null;
  let known: Known | null = null;
  /* The Students tab's blocks, as its header last showed them: a tab
     without block columns (the Excusals tab) is told the class now by
     these, while they are today's. */
  let lastBlocks: PeriodBlock[] = [];
  /* The Students tab's header blocks and their day, for the Excusals
     tab's period times; and the version of the Excusals data, which moves
     on with the capture's and with these. */
  let headers = {
    day: null as string | null,
    blocks: [] as unknown[],
    key: "",
  };
  let exVersion = 0;
  let exFrom = -1;
  if (port)
    port.onmessage = (ev: MessageEvent) => {
      const d: unknown = ev.data;
      if (!d || typeof d !== "object") return;
      const t = (d as { t?: unknown }).t;
      if (t === "changed") {
        for (const fn of listeners) fn();
        return;
      }
      if (t !== "rows" && t !== "data") return;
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

  /* The capture, asked for again only when it changed. */
  async function current(timeoutMs: number): Promise<Known | null> {
    const got = await ask(
      { t: "data?", have: capture?.version ?? -1 },
      parseCapture,
      timeoutMs,
    );
    if (!got) return null;
    if (got !== "same") {
      capture = got;
      known = knownFrom(got);
    }
    return known;
  }

  function noteHeaders(blocks: readonly PeriodBlock[], k: Known) {
    const list = blocks
      .filter((b) => b.period || b.label)
      .map((b) => ({
        id: b.period ?? "",
        label: b.label,
        start: b.start,
        end: b.end,
      }));
    const key = (k.day ?? "") + JSON.stringify(list);
    if (key === headers.key) return;
    headers = { day: k.day, blocks: list, key };
    exVersion++;
  }

  /* Today's blocks for a row in `table`, or null when the dashboard does
     not show today: the table's own block columns, else the ones the
     Students tab last showed. */
  function dayBlocks(
    table: HTMLTableElement | null,
    k: Known,
    clock: PageClock,
  ): PeriodBlock[] | null {
    let blocks = table ? periodBlocks(table, k.labels) : [];
    const students = !!(blocks.length && table?.querySelector(DASH));
    if (students) noteHeaders(blocks, k);
    if (!k.day || k.day !== clock.date) return null;
    if (students) lastBlocks = blocks;
    if (!blocks.length) blocks = lastBlocks;
    return blocks;
  }

  function studentsTable(): HTMLTableElement | null {
    return doc.querySelector(DASH)?.closest("table") ?? null;
  }

  return {
    tell(switches) {
      try {
        port?.postMessage({
          t: "switches",
          extend: switches.extend,
          answers: switches.answers === true,
          now: switches.now === true,
        });
      } catch {
        /* no page half to tell */
      }
    },
    async askRows(timeoutMs = 5000) {
      const k = await current(timeoutMs);
      if (!k) return null;
      const got = await ask({ t: "rows?" }, parseAvatars, timeoutMs);
      if (!got) return null;
      /* each row of the dashboard's tabs, by its avatar's place among all
         the avatars the page half read (the label checks it is the same) */
      const all = [...doc.querySelectorAll(AVATARS)];
      const tables: (HTMLTableElement | null)[] = [];
      const plans: (PeriodBlock[] | null)[] = [];
      const nows: (PeriodBlock | null)[] = [];
      const rows = dashRows(doc, path()).map((r) => {
        const a: Avatar | undefined = got.avatars[all.indexOf(r.trigger)];
        const name = a?.name ?? "";
        const table = r.container.closest("table");
        let at = tables.indexOf(table);
        if (at === -1) {
          at = tables.push(table) - 1;
          const blocks = dayBlocks(table, k, got.clock);
          plans.push(blocks);
          nows.push(blocks ? currentBlock(blocks, got.clock.minutes) : null);
        }
        const student =
          a && name === rowLabel(r) && a.student
            ? k.students.get(a.student)
            : undefined;
        return rowOf(name, student, nows[at] ?? null, plans[at] ?? null);
      });
      const id = "rows";
      return parseRows(
        {
          t: "rows",
          id,
          today: !!k.day && k.day === got.clock.date,
          date: got.clock.date,
          minutes: got.clock.minutes,
          rotation: capture ? rotationOf(capture) : [],
          rows,
        },
        id,
      );
    },
    async askExcusals(have, timeoutMs = 5000) {
      const k = await current(timeoutMs);
      if (!k || !capture) return null;
      const got = await ask({ t: "rows?" }, parseAvatars, timeoutMs);
      if (!got) return null;
      /* the Students tab's header blocks, if its table is on the page now */
      const table = studentsTable();
      if (table) dayBlocks(table, k, got.clock);
      if (exFrom !== capture.version) {
        exFrom = capture.version;
        exVersion++;
      }
      if (have === exVersion) return "same";
      const c = capture;
      const students = [...c.excusals.all, ...c.excusals.active]
        .map((e) => {
          const sid = (e as { student?: { id?: unknown } })?.student?.id;
          const s = typeof sid === "string" ? k.students.get(sid) : undefined;
          return s ? { id: sid, grade: s.grade, yearGroup: s.yearGroup } : null;
        })
        .filter(Boolean);
      const id = "excusals";
      return parseExcusals(
        {
          t: "excusals",
          id,
          version: exVersion,
          same: false,
          data: {
            all: c.excusals.all,
            active: c.excusals.active,
            grades: [...k.grades].map(([key, name]) => ({ key, name })),
            students,
            bell: c.bell,
            headers: { day: headers.day, blocks: headers.blocks },
            rotation: rotationOf(c),
          },
        },
        id,
      );
    },
    async nowFor(studentId) {
      if (!/^\d{1,30}$/.test(studentId)) return undefined;
      /* that student's own copy only (the sidebar may run without the
         dashboard's details: then nothing else is handed over) */
      const one = await ask(
        { t: "student?", student: studentId },
        parseCapture,
        3000,
      );
      if (!one || one === "same") return undefined;
      const k = knownFrom(one);
      const student = k.students.get(studentId);
      if (!student) return undefined;
      const got = await ask({ t: "rows?" }, parseAvatars, 3000);
      if (!got) return undefined;
      /* today's blocks, as the Students tab shows them (else as it last
         did); read only: the Excusals tab's header blocks are not touched
         by a reading made with one student's labels */
      if (!k.day || k.day !== got.clock.date) return null;
      const table = studentsTable();
      let blocks = table ? periodBlocks(table, k.labels) : [];
      if (!blocks.length) blocks = lastBlocks;
      const block = currentBlock(blocks, got.clock.minutes);
      if (!block) return null;
      return {
        label: block.label,
        time: block.time,
        start: block.start,
        end: block.end,
        course: (block.period && student.periods.get(block.period)) || null,
        mark: (block.period && student.marks.get(block.period)) || null,
      };
    },
    onRowsChanged(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
