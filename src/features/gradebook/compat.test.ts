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

  it("new assignment keys and nothing to read the ids from: paused, and the new format reported, masked", () => {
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

  /* Issue #225 (18 Dec 2026): one assessment marked with a score only, and
     two totals. Row 2 has no evaluationStatus column, because there is no
     tool to expand. Keys as the report gave them, unmasked by hand. */
  const scoreOnly = (): GridCompat => ({
    header: {
      page: true,
      container: true,
      table: true,
      rows: 2,
      known: 1,
      r0: 4,
      r1: 3,
      aidKey: 1,
      aidProps: 0,
      colKey: 0,
      colProps: 0,
      r0keys: ["student", "5100", "5100-total", "5200-total"],
      r1keys: [
        "5100__5100-TOTAL_SCORE",
        "5100-total__TOTAL_SCORE",
        "5200-total__TOTAL_SCORE",
      ],
    },
    grid: {
      host: true,
      editor: true,
      columns: 4,
      toolCols: 0,
      sample: [
        "student",
        "5100__5100-TOTAL_SCORE",
        "5100-total__TOTAL_SCORE",
        "5200-total__TOTAL_SCORE",
      ],
    },
    lists: { pages: 1, refused: 0, fields: [] },
  });
  const of = (c: GridCompat, expected?: number) =>
    Object.fromEntries(
      gradebookVerdicts(c, expected).verdicts.map((v) => [v.id, v]),
    );

  it("no tool to expand in Toddle's list and no tool column: fine, ok, not paused (#225)", () => {
    const r = gradebookVerdicts(scoreOnly(), 0);
    expect(r.pause).toBe(false);
    expect(r.verdicts.every((v) => v.status === "ok")).toBe(true);
    expect(
      of(scoreOnly(), 0)["gradebook.header.tool-key"]!.shape,
    ).toMatchObject({
      keyed: 0,
      expected: 0,
      keys: [
        "<digits>__<digits>-<WORD>_SCORE",
        "<digits>-total__<WORD>_SCORE",
        "<digits>-total__<WORD>_SCORE",
      ],
    });
    expect(of(scoreOnly(), 0)["gradebook.grid.column-id"]).toMatchObject({
      status: "ok",
      shape: { toolColumns: 0, expected: 0 },
    });
  });

  it("a tool Toddle lists but no tool column for it: changed and reported, never paused (#225)", () => {
    const r = gradebookVerdicts(scoreOnly(), 2);
    expect(r.pause).toBe(false);
    expect(of(scoreOnly(), 2)["gradebook.header.tool-key"]).toMatchObject({
      status: "changed",
      recovered: false,
    });
    expect(of(scoreOnly(), 2)["gradebook.grid.column-id"]!.status).toBe(
      "changed",
    );
  });

  it("before the gradebook knows its assessments' tools, no tool column is reported as changed, and still nothing pauses", () => {
    expect(gradebookVerdicts(scoreOnly()).pause).toBe(false);
    expect(of(scoreOnly())["gradebook.grid.column-id"]!.status).toBe("changed");
  });

  it("tool columns found are ok whatever the list says", () => {
    expect(gradebookVerdicts(base(), 0).pause).toBe(false);
    expect(
      gradebookVerdicts(base(), 0).verdicts.every((v) => v.status === "ok"),
    ).toBe(true);
  });

  it("tool keys with nothing to read the ids from, assignment keys fine: not paused", () => {
    const c = base({ colKey: 0, colProps: 0, r1keys: ["col_a7Xk2LmQ"] });
    expect(gradebookVerdicts(c).pause).toBe(false);
    expect(by(c)["gradebook.header.tool-key"]).toMatchObject({
      status: "changed",
      recovered: false,
    });
  });
});
