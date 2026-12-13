import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { StyledCell } from "@/lib/xlsx";
import { readSheet, styleOf, unzip, xmlOf } from "@/lib/xlsx.test.reader";
import { EXPORT_STYLE, STATUS } from "@/tokens/gradebook";

import type { Assignment } from "./core";
import { realisticState } from "./gradebook.test.fixture";
import {
  type GradebookState,
  type TableGrid,
  INITIAL,
  csvRows,
  tableGrid,
} from "./model";
import type { Assessment } from "./parse";
import { TableView } from "./TableView";
import {
  TABLE_HEAD_ROWS,
  TABLE_STUDENT_COLS,
  XLSX_FILE,
  detailsSheet,
  gradebookWorkbook,
  tableSheet,
} from "./workbook";

afterEach(cleanup);

/* ---------- the table view's own fixtures (components.test.tsx) ---------- */

const essay: Assignment = {
  assignmentId: "4001",
  title: "Essay",
  assessmentType: "SA",
  tools: ["CHECKLIST"],
  toolIds: ["72_CHECKLIST"],
};
const sheet: Assignment = {
  assignmentId: "4002",
  title: "Lab",
  assessmentType: "worksheet",
  tools: ["SCORE"],
  toolIds: ["73_SCORE"],
};
const essayData: Assessment = {
  error: null,
  skipped: [],
  status: { "a@x.test": "NOT_SUBMITTED" },
  students: [
    { email: "a@x.test", addr: "", first: "Al", last: "Ant", sourceId: "S1" },
  ],
  groups: [
    {
      anchor: "72_CHECKLIST",
      toolType: "CHECKLIST",
      title: "Checklist",
      cols: [
        {
          key: "k1",
          code: "Step 1",
          label: "Step 1",
          cells: {
            "a@x.test": {
              t: "✓",
              badge: "#1b5e20",
              value: "Yes",
              label: "Yes",
              tip: "Yes",
            },
          },
        },
      ],
    },
  ],
};
/* the essay open and loaded, the lab open and still loading */
const small = (p: Partial<GradebookState> = {}): GradebookState => ({
  ...INITIAL,
  on: true,
  assignments: [essay, sheet],
  open: {
    "4001__evaluationStatus__72_CHECKLIST": true,
    "4002__evaluationStatus__73_SCORE": true,
  },
  data: { "4001": essayData },
  ...p,
});

/* ---------- reading the table view as drawn ---------- */

const rgb = (hex: string) => {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${n.join(", ")})`;
};

/** What TableView draws, cell by cell, as a teacher sees it. */
function drawn(s: GradebookState) {
  const { container } = render(<TableView state={s} showTip={() => {}} />);
  const table = container.querySelector(".gbx-table")!;
  const [r1, r2] = [...table.querySelectorAll("thead tr")];
  return {
    corner: r1!.querySelector(".gbx-corner")!.textContent,
    top: [...r1!.querySelectorAll("th.gbx-group")].map((th) => ({
      text: th.textContent,
      span: (th as HTMLTableCellElement).colSpan,
    })),
    second: [...r2!.querySelectorAll("th")].map((th) => ({
      text: th.textContent,
      muted: th.classList.contains("gbx-muted"),
    })),
    rows: [...table.querySelectorAll("tbody tr")].map((tr) => ({
      name: tr.querySelector(".gbx-name-main")?.textContent ?? null,
      sub: tr.querySelector(".gbx-name-sub")?.textContent ?? null,
      cells: [...tr.querySelectorAll(".gbx-cell")].map((td) => {
        const chip = td.querySelector<HTMLElement>(".gbx-chip");
        const badge = td.querySelector<HTMLElement>(".gbx-badge");
        return chip
          ? {
              text: chip.textContent,
              bg: chip.style.background,
              fg: chip.style.color,
              badge: badge?.style.background ?? null,
              ink: badge?.style.color ?? null,
              comment: chip.classList.contains("gbx-chip-text"),
            }
          : null;
      }),
      message: tr.querySelector(".gbx-empty")?.textContent ?? null,
    })),
  };
}

/** The same, from tableGrid. */
function fromGrid(g: TableGrid) {
  return {
    corner: "Students",
    top: g.top.map((h) => ({ text: h.text, span: h.span })),
    second: g.cols.map((c) => ({ text: c.text, muted: !!c.muted })),
    rows: g.rows.map((r) => ({
      name: r.name,
      sub: r.sub,
      cells: r.cells.map((c) =>
        c
          ? {
              text: c.paint.t,
              bg: rgb(c.paint.bg),
              fg: rgb(c.paint.fg),
              badge: c.paint.badge ? rgb(c.paint.badge) : null,
              ink: c.paint.ink ? rgb(c.paint.ink) : null,
              comment: c.text,
            }
          : null,
      ),
      message: null,
    })),
  };
}

describe("tableGrid is the table view", () => {
  for (const [what, s] of [
    ["the table view's fixture: a level, a column still loading", small()],
    [
      "a realistic gradebook: rubric, comment, score, every status",
      realisticState(),
    ],
    [
      "an assessment that failed and one with nothing to expand",
      small({
        data: {
          "4001": essayData,
          "4002": { ...essayData, error: "nope", groups: [] },
        },
      }),
    ],
  ] as const)
    it(what, () => {
      const g = tableGrid(s);
      expect(g.cols.length).toBeGreaterThan(0);
      expect(drawn(s)).toEqual(fromGrid(g));
    });

  it("says what it is waiting for, with no students yet", () => {
    const s = small({ data: {} });
    const g = tableGrid(s);
    expect(g.rows).toEqual([]);
    expect(g.stillLoading).toBe(true);
    expect(g.cols.map((c) => c.text)).toEqual(["Loading…", "Loading…"]);
    expect(drawn(s).rows[0]!.message).toBe("Loading students and results…");
  });

  it("the realistic one, column by column", () => {
    const g = tableGrid(realisticState());
    expect(g.top).toMatchObject([
      { text: "Persuasive essay · Standards-based rubric", span: 3 },
      { text: "Persuasive essay · Comment", span: 1 },
      { text: "Lab report: pendulums · Score", span: 1 },
      { text: "Lab report: pendulums · Standards-based rubric", span: 1 },
    ]);
    expect(g.cols.map((c) => c.text)).toEqual([
      "ARG.1",
      "EVD.2",
      "ORG.3",
      "Comment",
      "Score /20",
      "INQ.1",
    ]);
    expect(g.rows.map((r) => r.name)).toEqual([
      "Banda, Noah",
      "Chen, Liam",
      "Garcia, Sofia",
      "Moyo, Tendai",
      "Ndlovu, Zara",
      "Okafor, Amara",
    ]);
    /* Zara has no email: her student ID instead */
    expect(g.rows[4]!.sub).toBe("S-1006");
  });
});

/* ---------- the workbook ---------- */

const NS = TABLE_STUDENT_COLS;
const asText = (v: string | number) => String(v);

function open(s: GradebookState) {
  const files = unzip(gradebookWorkbook(s));
  return {
    files,
    table: readSheet(files.get("xl/worksheets/sheet1.xml")),
    details: readSheet(files.get("xl/worksheets/sheet2.xml")),
    styles: xmlOf(files.get("xl/styles.xml")),
    book: xmlOf(files.get("xl/workbook.xml")),
  };
}

describe("the workbook's Table sheet is the table view", () => {
  const s = realisticState();
  const g = tableGrid(s);
  const w = open(s);

  it("two sheets, Table then Details", () => {
    expect(
      [...w.book.getElementsByTagName("sheet")].map((x) =>
        x.getAttribute("name"),
      ),
    ).toEqual(["Table", "Details"]);
    expect(XLSX_FILE).toBe("gradebook-expanded.xlsx");
  });

  it("its headers: each tool over its columns, the codes, the criteria in full", () => {
    const top: string[] = ["Students", ""];
    for (const h of g.top) top.push(h.text, ...Array(h.span - 1).fill(""));
    expect(w.table.grid[0]!.map(asText)).toEqual(top);
    expect(w.table.grid[1]!.map(asText)).toEqual([
      "",
      "",
      ...g.cols.map((c) => c.text),
    ]);
    expect(w.table.grid[2]!.map(asText)).toEqual([
      "Student",
      "Email / ID",
      ...g.cols.map((c) => c.label),
    ]);
    expect(w.table.grid[2]![2]).toBe(
      "(ARG.1) States a clear claim and sustains it",
    );
    expect(w.table.merges).toEqual(["A1:B2", "C1:E1"]);
  });

  it("its rows: every student, every cell as the screen shows it", () => {
    const body = w.table.grid.slice(TABLE_HEAD_ROWS);
    expect(body).toHaveLength(g.rows.length);
    body.forEach((row, r) => {
      const want = g.rows[r]!;
      expect(row.map(asText)).toEqual([
        want.name,
        want.sub,
        ...want.cells.map((c) => (c ? (c.text && c.full) || c.paint.t : "")),
      ]);
    });
    /* the dash, the level, the score, the comment in full, the formula as text */
    const moyo = body[3]!;
    expect(moyo.slice(NS)).toEqual([
      "L4",
      "L3",
      "L4",
      "A compelling argument; tighten the conclusion.",
      "–",
      "–",
    ]);
    const banda = w.table.cells.get("F4")!;
    expect(banda).toMatchObject({ t: "inlineStr", f: false });
    expect(banda.v).toBe('=HYPERLINK(A1,"Click")');
  });

  it("a comment is written in full, wrapped, its row tall enough to show it", () => {
    const moyo = w.table.cells.get(
      String.fromCharCode(65 + NS + 3) + (TABLE_HEAD_ROWS + 4),
    )!;
    expect(moyo.v).toBe("A compelling argument; tighten the conclusion.");
    /* the screen still clips it */
    expect(g.rows[3]!.cells[3]!.paint.t).toBe("A compelling argument; ti…");
    const long = Array.from({ length: 40 }, (_, i) => "word" + i).join(" ");
    const sheet = tableSheet({
      top: [{ key: "a", text: "Essay · Comment", span: 1 }],
      cols: [
        { key: "c", text: "Comment", label: "Comment", toolType: "COMMENT" },
      ],
      rows: [
        {
          key: "s",
          name: "Student",
          sub: "s@x",
          cells: [
            {
              key: "c",
              paint: {
                t: long.slice(0, 25) + "…",
                bg: "#ffffff",
                fg: "#000000",
              },
              empty: false,
              text: true,
              full: long,
              tip: long,
            },
          ],
        },
      ],
      stillLoading: false,
    } as unknown as TableGrid);
    const written = sheet.rows[TABLE_HEAD_ROWS]![
      TABLE_STUDENT_COLS
    ] as StyledCell;
    expect(written.v).toBe(long);
    expect(written.s?.wrap).toBe(true);
    expect(sheet.heights![TABLE_HEAD_ROWS]!).toBeGreaterThan(20);
  });

  it("each cell in its colours: the status's, or the level's where it has one", () => {
    g.rows.forEach((row, r) =>
      row.cells.forEach((cell, i) => {
        const ref =
          String.fromCharCode(65 + NS + i) + (TABLE_HEAD_ROWS + r + 1);
        const got = styleOf(w.styles, w.table.cells.get(ref)!.s);
        if (!cell) return;
        const p = cell.paint;
        expect({ fill: got.fill, color: got.color }, ref).toEqual({
          fill: (p.badge ?? p.bg).toLowerCase(),
          color: (p.badge ? p.ink! : p.fg).toLowerCase(),
        });
        expect(got.align, ref).toBe(cell.text ? "left" : "center");
        expect(got.wrap, ref).toBe(cell.text);
        expect(got.border, ref).toBe(true);
      }),
    );
    /* Liam's essay: not submitted, red, nothing assessed */
    const liam = styleOf(w.styles, w.table.cells.get("C5")!.s);
    expect(liam.fill).toBe(STATUS.NOT_SUBMITTED!.bg.toLowerCase());
    /* the level's own colour, white on the dark green */
    const tendai = styleOf(w.styles, w.table.cells.get("C7")!.s);
    expect(tendai).toMatchObject({
      fill: "#1b5e20",
      color: "#ffffff",
      bold: true,
    });
  });

  it("the header bold on grey; frozen below the headers and right of the students", () => {
    expect(styleOf(w.styles, w.table.cells.get("A1")!.s)).toMatchObject({
      bold: true,
      fill: EXPORT_STYLE.headFill.toLowerCase(),
      border: true,
    });
    expect(w.table.pane).toMatchObject({
      xSplit: "2",
      ySplit: "3",
      topLeftCell: "C4",
      state: "frozen",
    });
    /* the filter on the last header row, under the merged ones */
    expect(w.table.autoFilter).toBe("A3:H9");
  });

  it("widths from the content, capped; the comment column wider", () => {
    const [name, sub, ...cols] = w.table.widths;
    expect(name).toBeGreaterThanOrEqual(12);
    expect(sub).toBeGreaterThanOrEqual("tendai.moyo@school.example".length);
    for (const x of w.table.widths) expect(x).toBeLessThanOrEqual(60);
    expect(cols[3]).toBeGreaterThanOrEqual(30); // the comment
    expect(cols[0]).toBeLessThanOrEqual(24);
  });

  it("numbers are numbers: a score with no maximum, never a code", () => {
    const sh = tableSheet({
      top: [{ key: "a", text: "A · Score", span: 1 }],
      cols: [{ key: "c", text: "Score", label: "Score", toolType: "SCORE" }],
      rows: [
        {
          key: "x",
          name: "X",
          sub: "007",
          cells: [
            {
              key: "c",
              paint: { t: "7", bg: "#FFFFFF", fg: "#2B333B" },
              empty: false,
              text: false,
              tip: "",
            },
          ],
        },
      ],
      stillLoading: false,
    });
    expect((sh.rows[3]![2] as { v: unknown }).v).toBe(7);
    expect((sh.rows[3]![1] as { v: unknown }).v).toBe("007");
  });
});

describe("the workbook's Details sheet is the CSV's rows", () => {
  it("the same rows, header bold and frozen, filtered", () => {
    const s = realisticState();
    const w = open(s);
    const rows = csvRows(s);
    expect(w.details.grid.map((r) => r.map(asText))).toEqual(
      rows.map((r) => {
        /* trailing empty cells are not written */
        const out = [...r];
        while (out.length && out[out.length - 1] === "") out.pop();
        return out;
      }),
    );
    expect(w.details.pane).toMatchObject({ ySplit: "1", topLeftCell: "A2" });
    expect(w.details.autoFilter).toBe(`A1:J${rows.length}`);
    expect(styleOf(w.styles, w.details.cells.get("A1")!.s).bold).toBe(true);
    /* the Value column: a score is a number, a level its code */
    const value = rows[0]!.indexOf("Value");
    const kinds = new Set(w.details.grid.slice(1).map((r) => typeof r[value]));
    expect(kinds).toEqual(new Set(["string", "number"]));
  });

  it("only its header when nothing is open", () => {
    const sh = detailsSheet([["Student", "Value"]]);
    expect(sh.rows).toHaveLength(1);
    expect(sh.autoFilter).toBeUndefined();
  });
});

describe("a table with no students yet", () => {
  it("says so across the table, and has nothing to filter", () => {
    const w = open(small({ data: {} }));
    expect(w.table.grid[TABLE_HEAD_ROWS]![0]).toBe(
      "Loading students and results…",
    );
    expect(w.table.merges).toContain("A4:D4");
    expect(w.table.autoFilter).toBeNull();
  });
});
