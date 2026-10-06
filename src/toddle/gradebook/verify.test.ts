// @vitest-environment node
/**
 * Did the canvas take the columns? (verify.ts) The verdict from the page
 * world's raw measurements, and the schedule of checks and nudges, as
 * src/page-world/hook.js ran it before the split.
 */
import { describe, expect, it } from "vitest";

import { studentsFrom, type Measured } from "./bridge";
import {
  CHECKS_MS,
  PENDING_TRIES,
  SECOND_NUDGE_MS,
  type GridGroup,
  verdict,
  verifier,
} from "./verify";

const groups: GridGroup[] = [
  { afterColumnId: "a1", columns: [{ width: 100 }, {}] }, // 100 + 92
  { afterColumnId: "missing", columns: [{ width: 50 }] },
];
const m = (over: Partial<Measured>): Measured => ({
  seq: 1,
  tag: "check",
  own: 0,
  laid: 0,
  scroller: 0,
  base: 0,
  ids: ["a1"],
  ...over,
});

describe("the verdict", () => {
  it("nothing to take is taken", () => {
    expect(verdict([], m({}))).toEqual({ ok: true, wanted: 0, injectedPx: 0 });
  });

  it("by what the grid laid out, against only the groups whose anchor is there", () => {
    expect(verdict(groups, m({ own: 1000, laid: 1192 })).ok).toBe(true);
    expect(verdict(groups, m({ own: 1000, laid: 1190 })).ok).toBe(true); // 2px slack
    expect(verdict(groups, m({ own: 1000, laid: 1100 }))).toMatchObject({
      ok: false,
      wanted: 242,
    });
    /* laid out narrower than Toddle's own columns: no verdict yet */
    expect(verdict(groups, m({ own: 1000, laid: 900 })).pending).toBe(true);
  });

  it("else by the scroller's growth since before any column, or no verdict", () => {
    expect(verdict(groups, m({ scroller: 1242, base: 1000 })).ok).toBe(true);
    expect(verdict(groups, m({ scroller: 1100, base: 1000 })).ok).toBe(false);
    expect(verdict(groups, m({ scroller: 1100 })).pending).toBe(true);
  });
});

/** The schedule, with timers run by hand and the page world played. */
function run(answers: (n: number) => Partial<Measured>, nudged = true) {
  const due: { fn: () => void; ms: number }[] = [];
  const sent: [string, unknown][] = [];
  const verdicts: unknown[] = [];
  let n = 0;
  const v = verifier(
    (type, payload) => {
      sent.push([type, payload]);
      if (type === "GBX_MEASURE") {
        const p = payload as { seq: number; tag: string };
        const a = p.tag === "check" ? answers(n++) : answers(-1);
        queue.push(() =>
          v.hear({ type: "GBX_MEASURED", ...m(a), seq: p.seq, tag: p.tag }),
        );
      }
    },
    (x) => verdicts.push(x),
    (fn, ms) => void due.push({ fn, ms }),
  );
  const queue: (() => void)[] = [];
  v.start(1, groups);
  v.hear({ type: "GBX_GRID_SET", seq: 1, nudged });
  for (let i = 0; i < 200 && (due.length || queue.length); i++) {
    while (queue.length) queue.shift()!();
    due.shift()?.fn();
  }
  return { sent, verdicts, v };
}

describe("the schedule", () => {
  it("success is reported as soon as it is seen; a nudge that took is not repeated", () => {
    const r = run(() => ({ own: 1000, laid: 1192 }));
    expect(r.verdicts).toEqual([
      expect.objectContaining({ ok: true, wanted: 242 }),
    ]);
    expect(r.sent.filter(([t]) => t === "GBX_REDRAW")).toHaveLength(0);
  });

  it("failure only after every check, each followed by a nudge", () => {
    const r = run(() => ({ own: 1000, laid: 1000 }));
    expect(r.verdicts).toEqual([expect.objectContaining({ ok: false })]);
    expect(
      r.sent.filter(
        ([t, p]) =>
          t === "GBX_MEASURE" && (p as { tag: string }).tag === "check",
      ),
    ).toHaveLength(CHECKS_MS.length);
    /* the second nudge (it did not take), and one after each check but the last */
    expect(r.sent.filter(([t]) => t === "GBX_REDRAW")).toHaveLength(
      CHECKS_MS.length,
    );
  });

  it("a grid with no verdict yet is looked at again, but not for ever", () => {
    const r = run(() => ({ own: 1000, laid: 10 }), false);
    expect(r.verdicts).toEqual([]);
    expect(r.sent.filter(([t]) => t === "GBX_MEASURE").length).toBe(
      PENDING_TRIES,
    );
    expect(SECOND_NUDGE_MS).toBe(250);
  });

  it("a newer hand-over supersedes an older one; nothing to take is not looked at", () => {
    const sent: string[] = [];
    const verdicts: unknown[] = [];
    const v = verifier(
      (t) => void sent.push(t),
      (x) => verdicts.push(x),
      () => 0,
    );
    v.start(1, groups);
    v.start(2, []);
    v.hear({ type: "GBX_GRID_SET", seq: 1, nudged: true });
    v.hear({ type: "GBX_GRID_SET", seq: 2, nudged: true });
    v.hear({ type: "GBX_MEASURED", ...m({ own: 1, laid: 999 }), seq: 1 });
    expect(sent).toEqual([]);
    expect(verdicts).toEqual([]);
  });
});

describe("the students, for the student column's click", () => {
  it("by email, lower case, with Toddle's id and the name; no id or no email, left out", () => {
    expect(
      studentsFrom({
        assignedStudents: [
          {
            student: {
              id: "8002",
              firstName: "Bo",
              lastName: "Chen",
              email: " Bo.Chen@School.example ",
            },
          },
          { student: { id: "8003", email: null } },
          { student: { id: "x", email: "a@b.c" } },
          null,
        ],
      }),
    ).toEqual([
      { email: "bo.chen@school.example", id: "8002", name: "Bo Chen" },
    ]);
    expect(studentsFrom(null)).toEqual([]);
  });
});
