/**
 * The gradebook's line to the page world (src/page-world/gradebook-grid.js), from the isolated
 * world, on a MessageChannel of its own: src/content/channels.ts made it at
 * document_start and handed gradebook-grid.js its end in a synchronous event, before
 * any of Toddle's scripts ran. Nothing goes on the window, either way.
 *
 *  - the page world (src/page-world/gradebook-grid.js) tells: GBX_ASSIGNMENT_PAGES
 *    (Toddle's own getGradebookAssignments answers, as they came, read
 *    here into the list of assessments: assignmentsFromPages), GBX_COLUMNS
 *    (the grid's column ids), GBX_GRID_STATUS (can the canvas be patched),
 *    GBX_GRID_SET (columns handed over, and whether the grid was nudged),
 *    GBX_MEASURED (raw measurements of what the canvas laid out, for
 *    verify.ts), GBX_HEADER_LABELS (header cells relabelled), GBX_HOVER (an
 *    injected canvas cell under the mouse), GBX_ANSWER (the answer to a
 *    query, through src/page-world/hook.js's query channel).
 *  - this sends: GBX_PING, GBX_SET_GRID (the columns, their cells and the
 *    canvas's status colours), GBX_MEASURE, GBX_REDRAW, GBX_STUDENTS (the
 *    students loaded, by email, for the student column's click) and
 *    GBX_QUERY (one allowed query).
 *
 * A script that was in Toddle's window before the extension (a same-origin
 * opener: docs/security-review.md, "What the page world cannot promise")
 * could still have taken gradebook-grid.js's end, so every message is shape-checked
 * here and read as data only: none of them can unlock a licensed feature or
 * make the extension ask Toddle for anything.
 */
import type { Assignment } from "@/features/gradebook/core";

/** Raw measurements of the canvas, from the page world (verify.ts). */
export interface Measured {
  seq: number;
  /** what the measurement was asked for, said back (verify.ts) */
  tag: string;
  /** the width of Toddle's own columns, 0 when any is unknown */
  own: number;
  /** the width the grid laid out, 0 when unknown */
  laid: number;
  /** the scroller's width, 0 when unknown */
  scroller: number;
  /** the scroller's width before any column was added, 0 when unknown */
  base: number;
  /** the grid's own column ids */
  ids: string[];
}

export type PageMessage =
  | { type: "GBX_ASSIGNMENTS"; assignments: Assignment[] }
  | { type: "GBX_GRID_SET"; seq: number; nudged: boolean }
  | ({ type: "GBX_MEASURED" } & Measured)
  | { type: "GBX_COLUMNS"; columnIds: string[] | null }
  | { type: "GBX_GRID_STATUS"; ok: boolean }
  | { type: "GBX_HEADER_LABELS" }
  | { type: "GBX_HOVER"; key: string; email: string }
  | { type: "GBX_CELL_CLICK"; key: string; email: string; box: CellBox | null }
  | ({ type: "GBX_COMPAT" } & GridCompat)
  | { type: "GBX_SCORES"; seq: number; scores: GridScores };

/** Toddle's grid as it shows: every column but the student and the tool
    columns (scores, grades, totals), and what each row shows in them, as
    text, for the export of a class with no tool to expand (issue 225). */
export interface GridScores {
  columns: { id: string; title: string }[];
  rows: { key: string; name: string; cells: string[] }[];
}

/** What gradebook-grid.js saw of Toddle's header and grid, for the
    compatibility checks (src/features/gradebook/compat.ts): counts and a
    few raw keys, which are masked there before anything is kept. */
export interface GridCompat {
  header: {
    page: boolean;
    container: boolean;
    table: boolean;
    rows: number;
    known: number;
    r0: number;
    r1: number;
    aidKey: number;
    aidProps: number;
    colKey: number;
    colProps: number;
    r0keys: string[];
    r1keys: string[];
  };
  grid: {
    host: boolean;
    editor: boolean;
    columns: number;
    toolCols: number;
    sample: string[];
  };
  lists: { pages: number; refused: number; fields: string[] };
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : []);

/** One assessment as gradebook-grid.js lists it, with only the fields used, as
    plain strings. Nothing else of the message is kept. */
export function readAssignment(v: unknown): Assignment | null {
  const a = obj(v);
  const assignmentId = str(a.assignmentId);
  if (!assignmentId) return null;
  return {
    assignmentId,
    title: str(a.title),
    assessmentType: str(a.assessmentType),
    tools: strs(a.tools),
    toolIds: strs(a.toolIds),
    learningGoals: a.learningGoals === true,
    ...(/^\d{1,30}$/.test(str(a.termId)) ? { termId: str(a.termId) } : {}),
    ...(a.termLocked === true ? { termLocked: true } : {}),
  };
}

const num = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

/** One page of Toddle's getGradebookAssignments answer, as assessments
    (the fields used, as gradebook-grid.js used to read them), or null when it holds
    no list. Pure. */
export function assignmentsOf(json: unknown): Assignment[] | null {
  const list = Array.isArray(json) ? json : [json];
  for (const one of list) {
    const conn = obj(obj(obj(obj(one).data).node).assignments);
    if (!Array.isArray(conn.edges)) continue;
    return (conn.edges as unknown[])
      .map((e) => {
        const n = obj(obj(e).node);
        const c = obj(n.content);
        const tools = (
          Array.isArray(obj(c.assessmentTools).edges)
            ? (obj(c.assessmentTools).edges as unknown[])
            : []
        ).map((t) => obj(obj(t).node));
        return readAssignment({
          assignmentId: n.id,
          title: obj(c.title).value ?? "",
          assessmentType: obj(c.assessmentType).value ?? "",
          tools: tools.map((t) => t.assessmentToolType),
          toolIds: tools.map((t) => t.id),
          learningGoals: !!c.isLearningGoalsEvaluationEnabled,
          termId: obj(c.academicTerm).id,
          /* anything but plainly unlocked counts as locked */
          termLocked:
            c.academicTerm != null &&
            obj(c.academicTerm).lockingStatus !== "UNLOCKED",
        });
      })
      .filter((a): a is Assignment => a !== null);
  }
  return null;
}

/** Every page since the first, as one list in Toddle's order: the first
    page's, then each later page's not seen yet. Pure. */
export function assignmentsFromPages(pages: unknown): Assignment[] {
  const out: Assignment[] = [];
  const seen = new Set<string>();
  for (const page of Array.isArray(pages) ? pages : []) {
    for (const a of assignmentsOf(page) ?? []) {
      if (seen.has(a.assignmentId)) continue;
      seen.add(a.assignmentId);
      out.push(a);
    }
  }
  return out;
}

/** The students of one getAssignmentBasicDetails answer, by email (lower case), with
    their Toddle id and name: for the student column's click in the page
    world, which knows a row by its email. Students without both are left
    out. Pure. */
export function studentsFrom(
  node: unknown,
): { email: string; id: string; name: string }[] {
  const list = obj(node).assignedStudents;
  const out: { email: string; id: string; name: string }[] = [];
  for (const a of Array.isArray(list) ? list : []) {
    const s = obj(obj(a).student);
    const id = str(s.id);
    const email = str(s.email).trim().toLowerCase();
    if (!/^\d{1,30}$/.test(id) || !email) continue;
    out.push({
      email,
      id,
      name: [str(s.firstName), str(s.lastName)].filter(Boolean).join(" "),
    });
  }
  return out;
}

/** Where a clicked cell is on screen, in client pixels (issue 214): the
    cell editor is drawn on it. */
export interface CellBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A cell's box as the page world said it, or null: four finite numbers
    of a size a gradebook cell can be. */
export function cellBox(v: unknown): CellBox | null {
  const b = obj(v);
  const n = (k: string) => {
    const x = b[k];
    return typeof x === "number" && Number.isFinite(x) ? x : null;
  };
  const x = n("x"),
    y = n("y"),
    w = n("w"),
    h = n("h");
  if (x === null || y === null || w === null || h === null) return null;
  if (w <= 0 || h <= 0 || w > 2000 || h > 400) return null;
  if (Math.abs(x) > 100000 || Math.abs(y) > 100000) return null;
  return { x, y, w, h };
}

/** A message from the page world, read as one of its own, or null. */
export function readPageMessage(data: unknown): PageMessage | null {
  const d = obj(data);
  if (d.source !== "GBX_PAGE") return null;
  const p = obj(d.payload);
  switch (d.type) {
    case "GBX_ASSIGNMENT_PAGES":
      /* no page that holds a list (an error, junk): nothing to hear, so
         the list the gradebook has stays */
      if (
        !(Array.isArray(p.pages) ? p.pages : []).some(
          (page) => assignmentsOf(page) !== null,
        )
      )
        return null;
      return {
        type: "GBX_ASSIGNMENTS",
        assignments: assignmentsFromPages(p.pages),
      };
    case "GBX_GRID_SET":
      return { type: d.type, seq: num(p.seq), nudged: p.nudged === true };
    case "GBX_MEASURED":
      return {
        type: d.type,
        seq: num(p.seq),
        tag: str(p.tag),
        own: num(p.own),
        laid: num(p.laid),
        scroller: num(p.scroller),
        base: num(p.base),
        ids: strs(p.ids),
      };
    case "GBX_COLUMNS":
      return {
        type: d.type,
        columnIds: Array.isArray(p.columnIds) ? strs(p.columnIds) : null,
      };
    case "GBX_GRID_STATUS":
      return { type: d.type, ok: !!p.ok };
    case "GBX_HEADER_LABELS":
      return { type: d.type };
    case "GBX_HOVER":
      return { type: d.type, key: str(p.key), email: str(p.email) };
    case "GBX_CELL_CLICK":
      /* both, or nothing: a click the editor cannot place is no click */
      return str(p.key) && str(p.email)
        ? {
            type: d.type,
            key: str(p.key),
            email: str(p.email),
            box: cellBox(p.box),
          }
        : null;
    case "GBX_SCORES": {
      /* bounded, and text only: at most 200 columns and 1000 rows */
      const cut = (v: unknown) => str(v).slice(0, 200);
      const columns = (Array.isArray(p.columns) ? p.columns : [])
        .slice(0, 200)
        .map((c) => ({ id: cut(obj(c).id), title: cut(obj(c).title) }));
      const rows = (Array.isArray(p.rows) ? p.rows : [])
        .slice(0, 1000)
        .map((r) => {
          const o = obj(r);
          const cells = Array.isArray(o.cells) ? o.cells : [];
          return {
            key: cut(o.key),
            name: cut(o.name),
            cells: columns.map((_, i) => cut(cells[i])),
          };
        });
      return { type: d.type, seq: num(p.seq), scores: { columns, rows } };
    }
    case "GBX_COMPAT": {
      const h = obj(p.header);
      const g = obj(p.grid);
      const l = obj(p.lists);
      const few = (v: unknown) =>
        strs(v)
          .slice(0, 6)
          .map((x) => x.slice(0, 80));
      return {
        type: d.type,
        header: {
          page: h.page === true,
          container: h.container === true,
          table: h.table === true,
          rows: num(h.rows),
          known: num(h.known),
          r0: num(h.r0),
          r1: num(h.r1),
          aidKey: num(h.aidKey),
          aidProps: num(h.aidProps),
          colKey: num(h.colKey),
          colProps: num(h.colProps),
          r0keys: few(h.r0keys),
          r1keys: few(h.r1keys),
        },
        grid: {
          host: g.host === true,
          editor: g.editor === true,
          columns: num(g.columns),
          toolCols: num(g.toolCols),
          sample: few(g.sample),
        },
        lists: {
          pages: num(l.pages),
          refused: num(l.refused),
          fields: strs(l.fields).slice(0, 20),
        },
      };
    }
    default:
      return null;
  }
}

export interface QueryAnswer {
  id?: string;
  error?: string;
  result?: {
    data?: { node?: unknown } | null;
    errors?: { message?: unknown }[];
  };
}

/** An answer to one of this world's queries, by its id, or null. */
export function readAnswer(data: unknown): QueryAnswer | null {
  const d = obj(data);
  if (d.source !== "GBX_PAGE" || d.type !== "GBX_ANSWER") return null;
  const p = obj(d.payload);
  const id = str(p.id);
  if (!id) return null;
  const out: QueryAnswer = { id };
  if (p.error !== undefined) out.error = str(p.error) || "error";
  if (p.result !== undefined) out.result = obj(p.result);
  return out;
}

declare global {
  interface Window {
    /** src/content/channels.ts: this world's end of the channel. */
    __TEE_GRADEBOOK_PORT__?: unknown;
  }
}

/** The gradebook's end of the channel. */
export interface PageWorld {
  /** Hear gradebook-grid.js. Only this channel's messages, shape-checked. */
  listen(fn: (m: PageMessage) => void): void;
  send(type: string, payload?: unknown): void;
  /** One query, through hook.js, answered on this channel only.
      Resolves to { error: "timeout" } after 25 seconds, and to
      { error: "no channel" } at once without one. */
  ask(
    opName: string,
    query: string,
    variables: Record<string, unknown>,
  ): Promise<QueryAnswer>;
  /** One grade saved, through hook.js's write gate (issue 208), on this
      channel only; refused there unless writing is on. Answered as ask(). */
  write(
    opName: string,
    query: string,
    variables: Record<string, unknown>,
  ): Promise<QueryAnswer>;
  /** Tell hook.js whether the teacher's "Edit grades" switch is on. */
  setWriting(on: boolean): void;
}

/**
 * Connect to gradebook-grid.js on the gradebook's own port. A port that is not a real
 * MessagePort (an element with that id on Toddle's page, made a window
 * property by DOM clobbering) is no port: then nothing is heard, nothing is
 * sent, and every query is refused at once.
 */
export function pageWorld(
  port: MessagePort | null = window.__TEE_GRADEBOOK_PORT__ instanceof
  MessagePort
    ? window.__TEE_GRADEBOOK_PORT__
    : null,
): PageWorld {
  const listeners: ((m: PageMessage) => void)[] = [];
  const waiting = new Map<string, (a: QueryAnswer) => void>();
  let qid = 0;
  if (port)
    port.onmessage = (ev: MessageEvent) => {
      const answer = readAnswer(ev.data);
      if (answer) {
        const resolve = waiting.get(answer.id!);
        waiting.delete(answer.id!);
        resolve?.(answer);
        return;
      }
      const m = readPageMessage(ev.data);
      if (m) for (const fn of listeners) fn(m);
    };
  const send = (type: string, payload?: unknown) => {
    try {
      port?.postMessage(
        payload === undefined
          ? { source: "GBX_CONTENT", type }
          : { source: "GBX_CONTENT", type, payload },
      );
    } catch {
      /* no page world to tell */
    }
  };
  function request(
    type: "GBX_QUERY" | "GBX_WRITE",
    opName: string,
    query: string,
    variables: Record<string, unknown>,
  ): Promise<QueryAnswer> {
    if (!port) return Promise.resolve({ error: "no channel" });
    const id = "q" + ++qid;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (waiting.delete(id)) resolve({ error: "timeout" });
      }, 25000);
      waiting.set(id, (a) => {
        clearTimeout(timer);
        resolve(a);
      });
      try {
        port.postMessage({
          source: "GBX_CONTENT",
          type,
          id,
          opName,
          query,
          variables,
        });
      } catch {
        waiting.delete(id);
        clearTimeout(timer);
        resolve({ error: "no channel" });
      }
    });
  }

  return {
    listen: (fn) => void listeners.push(fn),
    send,
    ask: (opName, query, variables) =>
      request("GBX_QUERY", opName, query, variables),
    write: (opName, query, variables) =>
      request("GBX_WRITE", opName, query, variables),
    setWriting(on) {
      try {
        port?.postMessage({
          source: "GBX_CONTENT",
          type: "GBX_WRITING",
          on: on === true,
        });
      } catch {
        /* no page world to tell */
      }
    },
  };
}
