// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { GridCompat } from "@/toddle/gradebook/bridge";

import { gradebookVerdicts } from "./compat";

const base = (h: Partial<GridCompat["header"]> = {}): GridCompat => ({
  header: {
    page: true,
    container: true,
    table: true,
    rows: 2,
    known: 4,
    r0: 6,
    r1: 7,
    aidKey: 5,
    aidProps: 0,
    colKey: 6,
    colProps: 0,
    r0keys: ["student", "9100", "4001"],
    r1keys: ["9100__9100-GRADE_SCALE-1", "4001__evaluationStatus__71_RUBRIC"],
    ...h,
  },
  grid: { host: false, editor: false, columns: 0, toolCols: 0, sample: [] },
  lists: { pages: 1, refused: 0, fields: [] },
});
const by = (c: GridCompat) =>
  Object.fromEntries(gradebookVerdicts(c).verdicts.map((v) => [v.id, v]));

describe("the gradebook's compatibility verdicts", () => {
  it("Toddle as it was: every contract ok, nothing paused", () => {
    const r = gradebookVerdicts(base());
    expect(r.pause).toBe(false);
    expect(r.verdicts.every((v) => v.status === "ok")).toBe(true);
    expect(by(base())["gradebook.header.tool-key"]!.shape).toMatchObject({
      keys: [
        "<digits>__<digits>-GRADE_SCALE-<digits>",
        "<digits>__evaluationStatus__<digits>_RUBRIC",
      ],
    });
  });

  it("new keys, ids still in the props: changed, recovered, not paused", () => {
    const c = base({
      aidKey: 0,
      aidProps: 4,
      colKey: 0,
      colProps: 6,
      r0keys: ["hc-0", "hc-1"],
    });
    const r = gradebookVerdicts(c);
    expect(r.pause).toBe(false);
    expect(by(c)["gradebook.header.assignment-key"]).toMatchObject({
      status: "changed",
      recovered: true,
    });
  });

  it("new keys and nothing to read the ids from: paused, and the new format reported, masked", () => {
    const c = base({
      aidKey: 0,
      colKey: 0,
      r0keys: ["header:550e8400-e29b-41d4-a716-446655440000", "Alex Moyo"],
      r1keys: ["col_a7Xk2LmQ"],
    });
    const r = gradebookVerdicts(c);
    expect(r.pause).toBe(true);
    expect(by(c)["gradebook.header.assignment-key"]).toMatchObject({
      status: "changed",
      recovered: false,
      shape: { keys: ["header:<uuid>", "<text>"] },
    });
    expect(by(c)["gradebook.header.tool-key"]!.shape).toMatchObject({
      keys: ["col_<hash>"],
    });
  });

  it("before Toddle's list is in, an unlabelled header says nothing yet; off the gradebook, nothing at all", () => {
    expect(
      gradebookVerdicts(base({ known: 0, aidKey: 0, colKey: 0 })).pause,
    ).toBe(false);
    expect(
      gradebookVerdicts(base({ page: false, table: false })).verdicts,
    ).toEqual([]);
    const noHeader = base({ table: false, rows: 0 });
    expect(by(noHeader)["gradebook.header.table"]!.status).toBe("missing");
    expect(gradebookVerdicts(noHeader).pause).toBe(false);
  });

  it("a class whose assessments have nothing to expand (a score only): no tool columns is no change, and nothing pauses", () => {
    /* the shape of the 18 December report, from 0.38.0: one assessment
       and two totals, each with its own score column, no tool column */
    const c: GridCompat = {
      ...base({
        known: 1,
        r0: 4,
        r1: 3,
        aidKey: 1,
        colKey: 0,
        r0keys: ["student", "4001", "4001-total", "4002-total"],
        r1keys: ["4001__4001-FINAL_SCORE", "4001-total__FINAL_SCORE"],
      }),
      grid: {
        host: true,
        editor: true,
        columns: 4,
        toolCols: 0,
        sample: ["student", "4001__4001-FINAL_SCORE"],
      },
    };
    const off = gradebookVerdicts(c, { tools: false });
    expect(off.pause).toBe(false);
    const ids = off.verdicts.map((v) => v.id);
    expect(ids).not.toContain("gradebook.header.tool-key");
    expect(ids).not.toContain("gradebook.grid.column-id");
    expect(off.verdicts.every((v) => v.status === "ok")).toBe(true);
    /* the same page where an assessment has a rubric to expand: Toddle
       changed its keys, and it pauses as before */
    const on = gradebookVerdicts(c, { tools: true });
    expect(on.pause).toBe(true);
    expect(
      on.verdicts.find((v) => v.id === "gradebook.grid.column-id")?.status,
    ).toBe("changed");
    expect(gradebookVerdicts(c).pause).toBe(true);
  });
});
