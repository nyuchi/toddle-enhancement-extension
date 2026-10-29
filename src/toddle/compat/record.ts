/**
 * The compatibility record: what each runtime check last saw, kept in
 * chrome.storage.local (`teeCompat`) so the extension's own pages can show
 * it and, when the teacher asks or has opted in, send it.
 *
 * A feature calls `noteContract(id, status, shape)` at the moment it relies
 * on one of Toddle's contracts (src/toddle/contract.ts). The shape is cleaned
 * here again (mask.ts cleanShape), whoever made it: nothing but masked
 * names, small counts and booleans is ever kept. Writes are coalesced and
 * an unchanged check is not written again for a minute.
 *
 * In the extension's isolated world only; never on Toddle's page itself,
 * and nothing here sends anything (sending is the extension pages',
 * src/pages/shared/compat.ts, through the feedback form).
 */
import { contract } from "@/toddle/contract";

import { type ShapeValue, cleanShape, maskPath } from "./mask";

export const COMPAT_KEY = "teeCompat";

export type CheckStatus = "ok" | "missing" | "changed";

export interface Check {
  /** ok, missing or changed */
  s: CheckStatus;
  /** when it was last seen so (ms since 1970) */
  at: number;
  /** the page's path pattern, ids masked */
  p: string;
  /** what was seen, masked */
  shape?: ShapeValue;
  /** changed, but the feature still found what it needed */
  recovered?: boolean;
}

export interface CompatRecord {
  v: 1;
  at: number;
  checks: Record<string, Check>;
}

const STATUSES: readonly CheckStatus[] = ["ok", "missing", "changed"];

/** A stored record, checked: anything else is an empty one. Pure. */
export function readRecord(v: unknown): CompatRecord {
  const empty: CompatRecord = { v: 1, at: 0, checks: {} };
  if (!v || typeof v !== "object") return empty;
  const o = v as { at?: unknown; checks?: unknown };
  const checks: Record<string, Check> = {};
  if (o.checks && typeof o.checks === "object")
    for (const [id, raw] of Object.entries(o.checks as object)) {
      if (!contract(id) || !raw || typeof raw !== "object") continue;
      const c = raw as Record<string, unknown>;
      if (!STATUSES.includes(c.s as CheckStatus)) continue;
      checks[id] = {
        s: c.s as CheckStatus,
        at: typeof c.at === "number" ? c.at : 0,
        p: typeof c.p === "string" ? maskPath(c.p) : "/",
        ...(c.shape !== undefined ? { shape: cleanShape(c.shape) } : {}),
        ...(c.recovered === true ? { recovered: true } : {}),
      };
    }
  return { v: 1, at: typeof o.at === "number" ? o.at : 0, checks };
}

/** One check into a record. Pure. */
export function withCheck(
  rec: CompatRecord,
  id: string,
  check: Check,
): CompatRecord {
  return { v: 1, at: check.at, checks: { ...rec.checks, [id]: check } };
}

/** The same check, apart from when: nothing new to write. */
export function sameCheck(a: Check | undefined, b: Check): boolean {
  return (
    !!a &&
    a.s === b.s &&
    a.p === b.p &&
    !!a.recovered === !!b.recovered &&
    JSON.stringify(a.shape ?? null) === JSON.stringify(b.shape ?? null)
  );
}

/* ---------- the recorder, on Toddle's pages ---------- */

const REWRITE_MS = 60_000;
const pending = new Map<string, Check>();
const written = new Map<string, Check>();
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(id: string, c: Check) => void>();

/** Hear every check as it is noted, in this world (the features' own
    pause decisions; tests). */
export function onCheck(fn: (id: string, c: Check) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * A feature relied on a contract, and this is what it saw. Unknown ids are
 * ignored. The shape is masked again here.
 */
export function noteContract(
  id: string,
  status: CheckStatus,
  shape?: unknown,
  opts: { recovered?: boolean; path?: string } = {},
): void {
  if (!contract(id) || !STATUSES.includes(status)) return;
  let path = "/";
  try {
    path = maskPath(opts.path ?? location.pathname);
  } catch {
    /* no page */
  }
  const check: Check = {
    s: status,
    at: Date.now(),
    p: path,
    ...(shape !== undefined ? { shape: cleanShape(shape) } : {}),
    ...(opts.recovered ? { recovered: true } : {}),
  };
  for (const fn of listeners) fn(id, check);
  const last = written.get(id);
  if (sameCheck(last, check) && check.at - last!.at < REWRITE_MS) return;
  pending.set(id, check);
  timer ??= setTimeout(flush, 500);
}

function flush() {
  timer = null;
  const batch = [...pending];
  pending.clear();
  if (!batch.length) return;
  try {
    chrome.storage.local.get(COMPAT_KEY, (got) => {
      let rec = readRecord(got?.[COMPAT_KEY]);
      for (const [id, c] of batch) {
        rec = withCheck(rec, id, c);
        written.set(id, c);
      }
      void chrome.storage.local.set({ [COMPAT_KEY]: rec });
    });
  } catch {
    /* no extension storage (a test, an extension reloaded): nothing kept */
  }
}

/** For tests. */
export function resetRecorder(): void {
  pending.clear();
  written.clear();
  listeners.clear();
  if (timer) clearTimeout(timer);
  timer = null;
}
