// @vitest-environment node
import { describe, expect, it } from "vitest";

import { NEUTRAL, STATUS } from "@/tokens/gradebook";

import type { Assignment } from "./core";
import {
  type GradebookState,
  INITIAL,
  activeAssignments,
  chipRows,
  csvRows,
  exportState,
  focusOptions,
  inlineGroups,
  nameOf,
  note,
  openWhole,
  paintFor,
  roster,
  tipFor,
  toggleView,
  toolCols,
  unloadedInView,
  useInline,
  visibleAssignments,
} from "./model";
import type { Assessment } from "./parse";

const essay: Assignment = {
  assignmentId: "4001",
  title: "Essay",
  assessmentType: "SA",
  tools: ["STANDARD_BASED_RUBRIC", "CHECKLIST"],
  toolIds: ["71_RUBRIC", "72_CHECKLIST"],
  learningGoals: false,
};
const sheet: Assignment = {
  assignmentId: "4002",
  title: "Lab worksheet",
  assessmentType: "worksheet",
  tools: ["SCORE"],
  toolIds: ["73_SCORE"],
};
const quiz: Assignment = {
  assignmentId: "4004",
  title: "Quiz",
  assessmentType: "FA",
  tools: ["SCORE"],
  toolIds: ["75_SCORE"],
};
const plain: Assignment = {
  assignmentId: "4009",
  title: "Nothing to expand",
  assessmentType: "SA",
  tools: ["SOMETHING_NEW"],
  toolIds: ["9_NEW"],
};

const essayData: Assessment = {
  error: null,
  skipped: [],
  status: { "a@x.test": "NOT_SUBMITTED", "b@x.test": "" },
  students: [
    {
      email: "b@x.test",
      addr: "b@x.test",
      first: "Bea",
      last: "Zed",
      sourceId: "S2",
    },
    {
      email: "a@x.test",
      addr: "a@x.test",
      first: "Al",
      last: "Ant",
      sourceId: "S1",
      toddleId: "id:8001",
    },
  ],
  groups: [
    {
      anchor: "71_RUBRIC",
      toolType: "STANDARD_BASED_RUBRIC",
      title: "Essay rubric",
      cols: [
        {
          key: "4001_71_c1",
          code: "ARG.1",
          label: "Argument 1",
          cells: {
            "a@x.test": {
              t: "L3",
              badge: "#1b5e20",
              value: "L3",
              label: "Level 3",
              tip: "Level 3",
            },
            "b@x.test": {
              t: "=1+1",
              value: "=1+1",
              label: "=1+1",
              tip: "=1+1",
            },
          },
        },
      ],
    },
    {
      anchor: "72_CHECKLIST",
      toolType: "CHECKLIST",
      title: "Checklist",
      cols: [{ key: "4001_72_i1", code: "Step 1", label: "Step 1", cells: {} }],
    },
  ],
};

const state = (p: Partial<GradebookState> = {}): GradebookState => ({
  ...INITIAL,
  on: true,
  assignments: [essay, sheet, quiz, plain],
  ...p,
});
const rubricCol = "4001__evaluationStatus__71_RUBRIC";
const checklistCol = "4001__evaluationStatus__72_CHECKLIST";

describe("which assessments show", () => {
  it("only those with something to expand, filtered by type, or the one picked", () => {
    expect(visibleAssignments(state()).map((a) => a.title)).toEqual([
      "Essay",
      "Lab worksheet",
      "Quiz",
    ]);
    expect(
      visibleAssignments(
        state({ kinds: { summative: true, formative: false } }),
      ).map((a) => a.title),
    ).toEqual(["Essay", "Lab worksheet"]);
    expect(
      visibleAssignments(state({ focus: "4002" })).map((a) => a.title),
    ).toEqual(["Lab worksheet"]);
  });

  it("active: those with an open tool", () => {
    const s = state({ open: { [checklistCol]: true } });
    expect(activeAssignments(s).map((a) => a.title)).toEqual(["Essay"]);
  });

  it("an assessment's tools include any group its answer had", () => {
    const s = state({
      data: {
        "4002": {
          ...essayData,
          groups: [{ anchor: "99_X", toolType: "X", title: "", cols: [] }],
        },
      },
    });
    expect(toolCols(s, sheet)).toEqual([
      "4002__evaluationStatus__73_SCORE",
      "4002__evaluationStatus__99_X",
    ]);
  });
});

describe("the toolbar", () => {
  it("lists every expandable assessment, labelled as Toddle labels it", () => {
    expect(focusOptions(state()).map((o) => o.text)).toEqual([
      "All assessments",
      "Essay · Summative assessment",
      "Lab worksheet · Worksheet",
      "Quiz · Formative assessment",
    ]);
  });

  it("the filter: task types, then Summative / Formative, Summative first", () => {
    const { rows } = chipRows(state());
    expect(rows.map((r) => [r.label, ...r.chips.map((c) => c.text)])).toEqual([
      ["Task type", "Assessment", "Worksheet"],
      ["Assessments", "Summative", "Formative"],
    ]);
  });

  it("Assessment off greys out Summative and Formative; none while one is picked", () => {
    const off = chipRows(
      state({ tasks: { assessment: false, worksheet: true } }),
    );
    expect(off.rows[1]!.chips.every((c) => c.disabled)).toBe(true);
    expect(off.rows[0]!.chips[0]!.on).toBe(false);
    expect(chipRows(state({ focus: "4001" })).rows).toEqual([]);
  });

  it("says what is open, loading and not accepted", () => {
    const s = state({ open: { [rubricCol]: true } });
    expect(note(s)).toBe("1 expanded · loading…");
    expect(
      note({
        ...s,
        data: { "4001": { ...essayData, skipped: ["NEW"] } },
        applied: false,
      }),
    ).toBe(
      "1 expanded · not expandable: NEW · in-grid columns not accepted by Toddle’s table — showing them below",
    );
  });
});

describe("a cell", () => {
  it("its background is the submission status; a level with a colour sits in a badge", () => {
    const col = essayData.groups[0]!.cols[0]!;
    const v = paintFor(essayData, "a@x.test", col.cells["a@x.test"]);
    expect(v).toEqual({
      t: "L3",
      bg: STATUS.NOT_SUBMITTED!.bg,
      fg: STATUS.NOT_SUBMITTED!.fg,
      badge: "#1b5e20",
      ink: "#ffffff",
    });
    expect(paintFor(essayData, "b@x.test", undefined)).toMatchObject({
      t: "–",
      bg: NEUTRAL.bg,
    });
  });

  it("a status named like an object's property is no status", () => {
    const rub = { ...essayData, status: { "a@x.test": "constructor" } };
    expect(paintFor(rub, "a@x.test", undefined).bg).toBe(NEUTRAL.bg);
  });

  it("its tooltip: the level, the status, the tool and criterion", () => {
    const g = essayData.groups[0]!;
    const c = g.cols[0]!;
    expect(tipFor(c.cells["a@x.test"], c, g, essayData, "a@x.test")).toBe(
      "Level 3\nNot submitted\n—\nStandards-based rubric · Argument 1",
    );
  });
});

describe("in the grid", () => {
  const s = state({
    open: { [rubricCol]: true },
    data: { "4001": essayData },
    columnIds: ["student", rubricCol, checklistCol],
    gridOk: true,
  });

  it("columns go after their own tool's column, cells under each student's key and ID", () => {
    expect(useInline(s)).toBe(true);
    const L = inlineGroups(s);
    expect(L.count).toBe(1);
    expect(L.groups).toEqual([
      {
        afterColumnId: rubricCol,
        assignmentId: "4001",
        toolType: "STANDARD_BASED_RUBRIC",
        columns: [{ key: "4001_71_c1", title: "ARG.1", width: 92 }],
      },
    ]);
    expect(L.cells["4001_71_c1"]!["s1"]!.t).toBe("L3");
    expect(L.cells["4001_71_c1"]!["a@x.test"]!.t).toBe("L3");
    /* and under Toddle's own id, for a row that shows neither */
    expect(L.cells["4001_71_c1"]!["id:8001"]!.t).toBe("L3");
  });

  it("not where the tool's own column is off screen", () => {
    expect(
      inlineGroups({ ...s, columnIds: ["student", checklistCol] }).count,
    ).toBe(0);
  });

  it("a table instead when the canvas refused, or the teacher asked", () => {
    expect(useInline({ ...s, applied: false })).toBe(false);
    expect(useInline({ ...s, prefer: "table" })).toBe(false);
    expect(useInline({ ...s, gridOk: false })).toBe(false);
  });
});

describe("the CSV", () => {
  it("a row per student and open item, by surname; formulas are the cell's business", () => {
    const s = state({
      open: { [rubricCol]: true },
      data: { "4001": essayData },
    });
    expect(roster(s).map(nameOf)).toEqual(["Ant, Al", "Zed, Bea"]);
    expect(csvRows(s)).toEqual([
      [
        "Student",
        "Email",
        "Student ID",
        "Assessment",
        "Type",
        "Tool",
        "Item/criterion",
        "Value",
        "Value label",
        "Submission status",
      ],
      [
        "Ant, Al",
        "a@x.test",
        "S1",
        "Essay",
        "Summative assessment",
        "Standards-based rubric",
        "ARG.1 — Argument 1",
        "L3",
        "Level 3",
        "NOT_SUBMITTED",
      ],
      [
        "Zed, Bea",
        "b@x.test",
        "S2",
        "Essay",
        "Summative assessment",
        "Standards-based rubric",
        "ARG.1 — Argument 1",
        "=1+1",
        "=1+1",
        "",
      ],
    ]);
  });

  it("only the header when nothing is open", () => {
    expect(csvRows(state({ data: { "4001": essayData } }))).toHaveLength(1);
  });
});

describe("the header toggles", () => {
  it("a tool's: its own state and words; none on a tool or cell not ours", () => {
    const s = state({ open: { [checklistCol]: true } });
    expect(toggleView(s, "tool", checklistCol)).toEqual({
      on: true,
      glyph: "‹",
      title: "Collapse Checklist into columns",
    });
    expect(toggleView(s, "tool", rubricCol)).toMatchObject({
      on: false,
      glyph: "›",
    });
    expect(toggleView(s, "tool", "4009__evaluationStatus__9_NEW")).toBeNull();
    expect(toggleView(s, "tool", "9100__9100-GRADE_SCALE-1")).toBeNull();
  });

  it("an assignment's: only with two or more tools", () => {
    const s = state();
    expect(toggleView(s, "all", "4001")).toEqual({
      on: false,
      glyph: "»",
      title: "Expand all 2 tools of Essay",
    });
    expect(toggleView(s, "all", "4002")).toBeNull();
    expect(toggleView(s, "all", "9100")).toBeNull();
  });
});

describe("#172: opened whole, and the export", () => {
  /* the essay's data shows a tool the header did not list */
  const extra: Assessment = {
    ...essayData,
    groups: [
      ...essayData.groups,
      {
        anchor: "79_EXTRA",
        toolType: "CHECKLIST",
        title: "Second checklist",
        cols: [{ key: "4001_79_x", code: "X", label: "X", cells: {} }],
      },
    ],
  };
  const extraCol = "4001__evaluationStatus__79_EXTRA";

  it("opened whole before its data came: the tools found on loading open too", () => {
    /* the click: only the header's tools are known */
    const before = state();
    const clicked = openWhole(before, "4001");
    expect(Object.keys(clicked).sort()).toEqual(
      [rubricCol, checklistCol].sort(),
    );
    /* the data arrives with a third: opened whole again, it opens */
    const loaded = state({ open: clicked, data: { "4001": extra } });
    expect(toolCols(loaded, essay)).toContain(extraCol);
    const after = openWhole(loaded, "4001");
    expect(after[extraCol]).toBe(true);
    /* and the assessment's toggle now says all open (« ) */
    expect(
      toggleView(state({ ...loaded, open: after }), "all", "4001")?.on,
    ).toBe(true);
  });

  it("the export holds every column in view, whatever is expanded", () => {
    const loaded = state({ data: { "4001": essayData }, focus: "4001" });
    /* nothing expanded: the screen shows no columns ... */
    expect(csvRows(loaded)).toHaveLength(1);
    /* ... the export has them all, as if all were expanded */
    const all = csvRows(exportState(loaded));
    const expanded = csvRows(
      state({
        data: { "4001": essayData },
        focus: "4001",
        open: { [rubricCol]: true, [checklistCol]: true },
      }),
    );
    expect(all.length).toBeGreaterThan(1);
    expect(all).toEqual(expanded);
  });

  it("the export asks only for the assessments in view it has not loaded", () => {
    const s = state({ data: { "4001": essayData } });
    expect(unloadedInView(s)).not.toContain("4001");
    expect(unloadedInView(s)).toEqual(
      visibleAssignments(s)
        .map((a) => a.assignmentId)
        .filter((id) => id !== "4001"),
    );
  });
});
