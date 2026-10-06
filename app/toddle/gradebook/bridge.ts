/**
 * The gradebook's line to the page world (src/hook.js), from the isolated
 * world, on a MessageChannel of its own: src/gradebook-bridge.js made it at
 * document_start and handed hook.js its end in a synchronous event, before
 * any of Toddle's scripts ran. Nothing goes on the window, either way.
 *
 *  - hook.js tells: GBX_ASSIGNMENTS (Toddle's own list of assessments, as
 *    it loaded), GBX_COLUMNS (the grid's column ids), GBX_GRID_STATUS (can
 *    the canvas be patched), GBX_GRID_APPLIED (did it take the columns),
 *    GBX_HEADER_LABELS (header cells relabelled), GBX_HOVER (an injected
 *    canvas cell under the mouse), GBX_ANSWER (the answer to a query).
 *  - this sends: GBX_PING, GBX_SET_GRID (the columns and cells to splice
 *    into the canvas), and GBX_QUERY (one allowed query).
 *
 * A script that was in Toddle's window before the extension (a same-origin
 * opener: docs/security-review.md, "What the page world cannot promise")
 * could still have taken hook.js's end, so every message is shape-checked
 * here and read as data only: none of them can unlock a licensed feature or
 * make the extension ask Toddle for anything.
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

/** A message from the page world, read as one of hook.js's, or null. */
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
    /** src/gradebook-bridge.js: this world's end of the channel. */
    __TEE_GRADEBOOK_PORT__?: unknown;
  }
}

/** The gradebook's end of the channel. */
export interface PageWorld {
  /** Hear hook.js. Only this channel's messages, shape-checked. */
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
}

/**
 * Connect to hook.js on the gradebook's own port. A port that is not a real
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
  return {
    listen: (fn) => void listeners.push(fn),
    send,
    ask(opName, query, variables) {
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
            type: "GBX_QUERY",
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
    },
  };
}
