/**
 * The gradebook as an Excel workbook (src/lib/xlsx.ts), two sheets:
 *
 *   Table    the table view as the teacher sees it (model.ts tableGrid, the
 *            same grid TableView draws): a row per student, a column per
 *            open criterion, each assessment's tool over its columns, each
 *            cell in its status colour, a grade-scale level in its own.
 *   Details  the CSV's long list (csvRows), a row per student and item, to
 *            filter or pivot.
 *
 * Pure: the state in, the sheets out. Every text is Toddle's, written as
 * text (never a formula); a value that is a plain number is a number.
 */
import {
  type CellInput,
  type CellStyle,
  type Range,
  type SheetSpec,
  numberOrText,
  xlsx,
} from "@/lib/xlsx";
import { EXPORT_STYLE, STATUS } from "@/tokens/gradebook";

import {
  type GradebookState,
  type GridCell,
  type TableGrid,
  csvRows,
  tableGrid,
} from "./model";

export const XLSX_FILE = "gradebook-expanded.xlsx";

/** The table's lines and header, as Toddle's gradebook draws them. */
const LINE = EXPORT_STYLE.line;
const HEAD_FILL = EXPORT_STYLE.headFill;
const MUTED = STATUS.SUBMISSION_PENDING!.fg;

const HEAD: CellStyle = {
  bold: true,
  fill: HEAD_FILL,
  border: LINE,
  align: "center",
  vAlign: "center",
  wrap: true,
};
const HEAD_LEFT: CellStyle = { ...HEAD, align: "left" };

/** Header rows above the students: assessment · tool, code, criterion. */
export const TABLE_HEAD_ROWS = 3;
/** Columns left of the results: Student, Email / ID. */
export const TABLE_STUDENT_COLS = 2;

const width = (t: string) =>
  Math.max(0, ...t.split(/\r\n|\r|\n/).map((l) => Array.from(l).length));
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

/** What a body cell holds: a comment in full, anything else as on screen. */
const shown = (cell: GridCell) => (cell.text && cell.full) || cell.paint.t;

/** How many lines a text takes, wrapped at `room` characters. */
const wrappedLines = (t: string, room: number) =>
  t
    .split(/\r\n|\r|\n/)
    .reduce((n, line) => n + Math.max(1, Math.ceil(width(line) / room)), 0);

/** Sheet 1: the table view. */
export function tableSheet(grid: TableGrid): SheetSpec {
  const n = TABLE_STUDENT_COLS + grid.cols.length;
  const merges: Range[] = [{ r1: 0, c1: 0, r2: 1, c2: 1 }];

  /* row 1: Students, then each assessment's tool over its columns */
  const r1: CellInput[] = [
    { v: "Students", s: HEAD_LEFT },
    { v: "", s: HEAD },
  ];
  let c = TABLE_STUDENT_COLS;
  for (const h of grid.top) {
    r1.push({ v: h.text, s: HEAD });
    for (let k = 1; k < h.span; k++) r1.push({ v: "", s: HEAD });
    if (h.span > 1) merges.push({ r1: 0, c1: c, r2: 0, c2: c + h.span - 1 });
    c += h.span;
  }
  /* row 2: each column's code; what an assessment with none says */
  const r2: CellInput[] = [
    { v: "", s: HEAD },
    { v: "", s: HEAD },
    ...grid.cols.map((col): CellInput => ({
      v: col.text,
      s: col.muted
        ? { ...HEAD, bold: false, italic: true, color: MUTED }
        : HEAD,
    })),
  ];
  /* row 3: the criterion in full, wrapped; the filter buttons sit here */
  const r3: CellInput[] = [
    { v: "Student", s: HEAD_LEFT },
    { v: "Email / ID", s: HEAD_LEFT },
    ...grid.cols.map((col): CellInput => ({
      v: col.label,
      s: { ...HEAD, bold: false, vAlign: "top" },
    })),
  ];

  const rows: CellInput[][] = [r1, r2, r3];
  const body: CellStyle = { border: LINE, vAlign: "center" };
  for (const row of grid.rows)
    rows.push([
      { v: row.name, s: { ...body, bold: true } },
      { v: row.sub, s: { ...body, color: MUTED } },
      ...row.cells.map((cell): CellInput => {
        if (!cell) return { v: "", s: body };
        const p = cell.paint;
        return {
          /* a comment stays words, in full; a score is a number */
          v: cell.text || cell.empty ? shown(cell) : numberOrText(p.t),
          s: {
            ...body,
            /* a cell cannot hold a badge: the level's colour fills it */
            fill: p.badge ?? p.bg,
            color: p.badge ? p.ink : p.fg,
            bold: !cell.empty && !cell.text,
            align: cell.text ? "left" : "center",
            wrap: cell.text,
          },
        };
      }),
    ]);
  if (!grid.rows.length) {
    rows.push([
      {
        v: grid.stillLoading
          ? "Loading students and results…"
          : "No students found for these assessments.",
        s: { italic: true, color: MUTED },
      },
    ]);
    if (n > 1)
      merges.push({
        r1: TABLE_HEAD_ROWS,
        c1: 0,
        r2: TABLE_HEAD_ROWS,
        c2: n - 1,
      });
  }

  /* widths from the content: a comment wider, everything capped */
  const widths = [
    clamp(Math.max(7, ...grid.rows.map((r) => width(r.name))) + 3, 12, 40),
    clamp(Math.max(10, ...grid.rows.map((r) => width(r.sub))) + 2, 12, 40),
    ...grid.cols.map((col, i) => {
      const most = Math.max(
        width(col.text),
        ...grid.rows.map((r) => {
          const cell = r.cells[i];
          return cell ? width(shown(cell)) : 0;
        }),
      );
      return col.toolType === "COMMENT"
        ? clamp(most + 2, 30, 60)
        : clamp(most + 3, 9, 24);
    }),
  ];
  /* the criterion row tall enough for its longest label, wrapped */
  const lines = Math.max(
    1,
    ...grid.cols.map((col, i) =>
      Math.ceil(
        width(col.label) / Math.max(1, widths[i + TABLE_STUDENT_COLS]! - 1),
      ),
    ),
  );
  /* a group's title wrapped over its columns */
  let at = TABLE_STUDENT_COLS;
  let topLines = 1;
  for (const h of grid.top) {
    const room = widths.slice(at, at + h.span).reduce((a, b) => a + b, 0);
    topLines = Math.max(
      topLines,
      Math.ceil(width(h.text) / Math.max(1, room - 1)),
    );
    at += h.span;
  }
  const heights: (number | undefined)[] = [
    topLines > 1 ? Math.min(60, 15 * topLines + 3) : 20,
    18,
    Math.min(90, 15 * lines + 3),
  ];
  grid.rows.forEach((row, r) => {
    const tall = Math.max(
      1,
      ...row.cells.map((cell, i) =>
        cell?.text
          ? wrappedLines(
              shown(cell),
              Math.max(1, widths[i + TABLE_STUDENT_COLS]! - 1),
            )
          : 1,
      ),
    );
    /* tall enough for the whole comment, up to Excel's 409-point row */
    heights[TABLE_HEAD_ROWS + r] = Math.min(409, Math.max(20, 15 * tall + 3));
  });

  const last = TABLE_HEAD_ROWS - 1 + Math.max(1, grid.rows.length);
  return {
    name: "Table",
    rows,
    widths,
    heights,
    merges,
    freeze: { rows: TABLE_HEAD_ROWS, cols: TABLE_STUDENT_COLS },
    /* on the last header row: the merged rows above it are not in it */
    autoFilter: grid.rows.length
      ? { r1: TABLE_HEAD_ROWS - 1, c1: 0, r2: last, c2: n - 1 }
      : undefined,
  };
}

/** Sheet 2: the CSV's rows, header first. */
export function detailsSheet(rows: string[][]): SheetSpec {
  const head = rows[0] ?? [];
  const value = head.indexOf("Value");
  const cols = head.length;
  return {
    name: "Details",
    rows: rows.map((row, r) =>
      r === 0
        ? row.map((v): CellInput => ({ v, s: { ...HEAD_LEFT, wrap: false } }))
        : row.map((v, c) => (c === value ? numberOrText(v) : v)),
    ),
    maxWidth: 45,
    freeze: { rows: 1, cols: 0 },
    autoFilter:
      rows.length > 1 && cols
        ? { r1: 0, c1: 0, r2: rows.length - 1, c2: cols - 1 }
        : undefined,
  };
}

/** The scores of a class with no tool to expand (scores.ts), as one sheet:
    header first, the marks as numbers where they are numbers. */
export function scoresSheet(rows: string[][]): SheetSpec {
  const cols = rows[0]?.length ?? 0;
  return {
    name: "Scores",
    rows: rows.map((row, r) =>
      r === 0
        ? row.map((v): CellInput => ({ v, s: { ...HEAD_LEFT, wrap: false } }))
        : row.map((v, c) => (c >= 2 ? numberOrText(v) : v)),
    ),
    maxWidth: 45,
    freeze: { rows: 1, cols: 1 },
    autoFilter:
      rows.length > 1 && cols
        ? { r1: 0, c1: 0, r2: rows.length - 1, c2: cols - 1 }
        : undefined,
  };
}

/** The whole workbook, for the state as it is. */
export function gradebookWorkbook(s: GradebookState): Uint8Array {
  return xlsx([tableSheet(tableGrid(s)), detailsSheet(csvRows(s))]);
}
