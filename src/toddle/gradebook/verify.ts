/**
 * Did Toddle's canvas take the gradebook's columns? (ISOLATED world; was
 * the end of src/page-world/hook.js's GBX_SET_GRID.)
 *
 * The page world (src/page-world/gradebook-grid.js) only measures and nudges; this
 * decides. It must not trust the patched props (they are ours and would
 * always agree): the width glide-data-grid actually laid out is the signal.
 *
 * Success is reported as soon as it is seen; failure only after several
 * nudged checks. A grid that cannot be measured yet (not mounted, still
 * loading, laid out narrower than its own columns) gives no verdict at all,
 * and is looked at again for a while instead of guessing "no", which would
 * flip the page into table mode for nothing.
 */
import type { Measured } from "./bridge";

/** A group of columns as the gradebook hands them over. */
export interface GridGroup {
  afterColumnId: string;
  columns: { width?: number }[];
}

export interface Verdict {
  ok: boolean;
  /** no verdict yet: the grid has not caught up */
  pending?: boolean;
  /** the width the columns want, in total */
  wanted: number;
  injectedPx: number;
}

const width = (c: { width?: number }) =>
  typeof c.width === "number" && c.width > 0 ? c.width : 92;

/** The verdict from one measurement. Pure. */
export function verdict(groups: GridGroup[], m: Measured): Verdict {
  let want = 0;
  for (const g of groups) for (const c of g.columns) want += width(c);
  if (!want) return { ok: true, wanted: 0, injectedPx: 0 };
  if (m.own && m.laid) {
    /* only groups whose anchor column is in the grid can be injected */
    const ids = new Set(m.ids);
    let expect = 0;
    for (const g of groups)
      if (ids.has(g.afterColumnId))
        for (const c of g.columns) expect += width(c);
    /* laid out narrower than Toddle's own columns: the grid has not caught
       up with its props yet (still loading, mid-update) */
    if (m.laid < m.own - 2)
      return {
        ok: false,
        pending: true,
        wanted: want,
        injectedPx: m.laid - m.own,
      };
    return {
      ok: m.laid - m.own >= expect - 2,
      wanted: want,
      injectedPx: m.laid - m.own,
    };
  }
  if (!m.base || !m.scroller)
    return { ok: false, pending: true, wanted: want, injectedPx: 0 };
  const gained = m.scroller - m.base;
  return { ok: gained >= want - 2, wanted: want, injectedPx: gained };
}

/* The checks after the columns are handed over: the first at 120 ms, then
   at these gaps, about six seconds in all; while there is no verdict, once
   a second, 30 times at most. 250 ms after a nudge, a second nudge if the
   first did not take (it may have landed mid-render). */
export const CHECKS_MS = [120, 580, 900, 1400, 3000];
export const PENDING_MS = 1000;
export const PENDING_TRIES = 30;
export const SECOND_NUDGE_MS = 250;

export interface Verifier {
  /** Columns handed over (GBX_SET_GRID with this seq). */
  start(seq: number, groups: GridGroup[]): void;
  /** What the page world said: GBX_GRID_SET or GBX_MEASURED. */
  hear(
    m:
      | { type: "GBX_GRID_SET"; seq: number; nudged: boolean }
      | ({ type: "GBX_MEASURED" } & Measured),
  ): void;
}

/**
 * The schedule. `send` talks to the page world (GBX_MEASURE, GBX_REDRAW);
 * `report` gets the verdict once, as GBX_GRID_APPLIED used to say it. A
 * newer hand-over supersedes an older one.
 */
export function verifier(
  send: (type: string, payload?: unknown) => void,
  report: (v: Verdict) => void,
  set: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
): Verifier {
  let seq = -1;
  let groups: GridGroup[] = [];
  let real = 0;
  let waits = 0;
  /* what a measurement is for (the page world says it back): the second
     nudge, or a check */
  const measure = (why: "nudge" | "check") =>
    send("GBX_MEASURE", { seq, tag: why });
  const check = (mine: number) => () => {
    if (mine === seq) measure("check");
  };
  return {
    start(next, list) {
      seq = next;
      groups = list;
      real = 0;
      waits = 0;
    },
    hear(m) {
      if (m.seq !== seq) return; // superseded by a newer hand-over
      const mine = seq;
      if (m.type === "GBX_GRID_SET") {
        let want = 0;
        for (const g of groups) want += g.columns.length;
        if (!want) return; // nothing to take: nothing to report
        if (m.nudged)
          set(() => {
            if (mine === seq) measure("nudge");
          }, SECOND_NUDGE_MS);
        set(check(mine), CHECKS_MS[0]!);
        return;
      }
      const v = verdict(groups, m);
      if (m.tag === "nudge") {
        if (!v.ok) send("GBX_REDRAW");
        return;
      }
      if (m.tag !== "check") return;
      if (v.ok) return report(v);
      if (v.pending) {
        /* a loading grid re-renders by itself */
        if (++waits < PENDING_TRIES) set(check(mine), PENDING_MS);
        return;
      }
      if (++real >= CHECKS_MS.length) return report(v);
      send("GBX_REDRAW");
      set(check(mine), CHECKS_MS[real]!);
    },
  };
}
