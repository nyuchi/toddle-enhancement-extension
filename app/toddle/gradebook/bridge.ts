/**
 * The gradebook's line to the page world (src/hook.js), from the isolated
 * world: the same messages src/content.js used, unchanged.
 *
 *  - hook.js tells: GBX_ASSIGNMENTS (Toddle's own list of assessments, as
 *    it loaded), GBX_COLUMNS (the grid's column ids), GBX_GRID_STATUS (can
 *    the canvas be patched), GBX_GRID_APPLIED (did it take the columns),
 *    GBX_HEADER_LABELS (header cells relabelled), GBX_HOVER (an injected
 *    canvas cell under the mouse).
 *  - this sends: GBX_PING, GBX_SET_GRID (the columns and cells to splice
 *    into the canvas), and GBX_QUERY (one allowed query, answered on a
 *    private MessageChannel port).
 *
 * Any script on Toddle's page can post the first list too (see "What the
 * page world cannot promise", docs/security-review.md), so every message
 * is shape-checked here and read as data only: none of them can unlock a
 * licensed feature or make the extension ask Toddle for anything.
 */
import type { Assignment } from "@/features/gradebook/core";

export type PageMessage =
  | { type: "GBX_ASSIGNMENTS"; assignments: Assignment[] }
  | { type: "GBX_COLUMNS"; columnIds: string[] | null }
  | { type: "GBX_GRID_STATUS"; ok: boolean }
  | { type: "GBX_GRID_APPLIED"; ok: boolean; wanted: number }
  | { type: "GBX_HEADER_LABELS" }
  | { type: "GBX_HOVER"; key: string; email: string };

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : []);

/** One assessment as hook.js lists it, with only the fields used, as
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
  };
}

/** A window message, read as one of the page world's, or null. */
export function readPageMessage(data: unknown): PageMessage | null {
  const d = obj(data);
  if (d.source !== "GBX_PAGE") return null;
  const p = obj(d.payload);
  switch (d.type) {
    case "GBX_ASSIGNMENTS":
      return {
        type: d.type,
        assignments: (Array.isArray(p.assignments) ? p.assignments : [])
          .map(readAssignment)
          .filter((a): a is Assignment => a !== null),
      };
    case "GBX_COLUMNS":
      return {
        type: d.type,
        columnIds: Array.isArray(p.columnIds) ? strs(p.columnIds) : null,
      };
    case "GBX_GRID_STATUS":
      return { type: d.type, ok: !!p.ok };
    case "GBX_GRID_APPLIED":
      return {
        type: d.type,
        ok: !!p.ok,
        wanted: typeof p.wanted === "number" ? p.wanted : -1,
      };
    case "GBX_HEADER_LABELS":
      return { type: d.type };
    case "GBX_HOVER":
      return { type: d.type, key: str(p.key), email: str(p.email) };
    default:
      return null;
  }
}

/** Listen to the page world. Only this window's own messages, from its
    own origin. Returns the way to stop. */
export function listen(fn: (m: PageMessage) => void): () => void {
  const on = (ev: MessageEvent) => {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    const m = readPageMessage(ev.data);
    if (m) fn(m);
  };
  window.addEventListener("message", on);
  return () => window.removeEventListener("message", on);
}

export function send(type: string, payload?: unknown): void {
  try {
    window.postMessage(
      payload === undefined
        ? { source: "GBX_CONTENT", type }
        : { source: "GBX_CONTENT", type, payload },
      window.location.origin,
    );
  } catch {
    /* no page to tell */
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

let qid = 0;

/**
 * One query, through hook.js. The answer comes back on this channel only:
 * no page script can read it. One already listening can still answer first
 * (the port travels in a window message): SECURITY.md, "The honest limit".
 * Resolves to { error: "timeout" } after 25 seconds.
 */
export function ask(
  opName: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<QueryAnswer> {
  return new Promise((resolve) => {
    const id = "q" + ++qid;
    let done = false;
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      channel.port1.close();
      resolve({ error: "timeout" });
    }, 25000);
    channel.port1.onmessage = (ev: MessageEvent) => {
      channel.port1.close();
      const p = obj(ev.data);
      if (done || p.id !== id) return;
      done = true;
      clearTimeout(timer);
      resolve(p as QueryAnswer);
    };
    window.postMessage(
      {
        source: "GBX_CONTENT",
        type: "GBX_QUERY",
        id,
        opName,
        query,
        variables,
      },
      window.location.origin,
      [channel.port2],
    );
  });
}
