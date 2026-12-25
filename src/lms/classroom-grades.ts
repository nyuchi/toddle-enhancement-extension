/**
 * Google Classroom's grades export (issue 200, docs/lms-adapters.md step 7):
 * a class's returned grades, one row per student and one column per piece
 * of published coursework, as an Excel workbook or a CSV, written in the
 * teacher's browser with the same writer as Toddle's export
 * (src/lib/xlsx.ts). Pure.
 *
 * Only a grade returned to the student (Classroom's assignedGrade) is
 * exported, never a draft the teacher has not returned. Classroom gives a
 * student's name and no email to this extension, so the rows are by name.
 */
import { csvCell } from "@/features/gradebook/core";
import type { CellInput, SheetSpec } from "@/lib/xlsx";

import type { ClassGrades } from "./classroom-data";

export const CLASSROOM_XLSX_FILE = "classroom-grades.xlsx";
export const CLASSROOM_CSV_FILE = "classroom-grades.csv";

/** A column's heading: the work's title, and what it is out of. */
export function workHeading(w: { title: string; maxPoints: number | null }) {
  const title = w.title.trim() || "Untitled";
  return w.maxPoints === null ? title : `${title} (out of ${w.maxPoints})`;
}

/**
 * The rows, header first: "Student", then a column per piece of published
 * coursework in Classroom's order, each cell the returned grade or empty.
 * Students in name order; a grade for work or a student not in the class
 * (no longer published, or no longer enrolled) is left out. Only a header
 * when the class has no students.
 */
export function gradeRows(g: ClassGrades): string[][] {
  const head = ["Student", ...g.work.map(workHeading)];
  const col = new Map(g.work.map((w, i) => [w.id, i]));
  const byStudent = new Map<string, string[]>();
  for (const s of g.students)
    byStudent.set(
      s.id,
      g.work.map(() => ""),
    );
  for (const x of g.grades) {
    const row = byStudent.get(x.userId);
    const i = col.get(x.workId);
    if (!row || i === undefined || x.grade === null) continue;
    row[i] = String(x.grade);
  }
  const students = [...g.students].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  return [
    head,
    ...students.map((s) => [s.name, ...(byStudent.get(s.id) ?? [])]),
  ];
}

const HEAD = { bold: true, wrap: true, vAlign: "top" as const };

/** The rows as one sheet: the grades as numbers, the header held in view
    with the student's name, and a filter on the header. */
export function gradesSheet(rows: string[][]): SheetSpec {
  const cols = rows[0]?.length ?? 0;
  return {
    name: "Grades",
    rows: rows.map((row, r) =>
      r === 0
        ? row.map((v): CellInput => ({ v, s: HEAD }))
        : row.map((v, c) => {
            if (c === 0 || v === "") return v;
            const n = Number(v);
            return Number.isFinite(n) ? n : v;
          }),
    ),
    maxWidth: 40,
    freeze: { rows: 1, cols: 1 },
    autoFilter:
      rows.length > 1 && cols
        ? { r1: 0, c1: 0, r2: rows.length - 1, c2: cols - 1 }
        : undefined,
  };
}

/** The rows as a CSV, for Excel: a byte order mark, CRLF, every cell
    quoted and kept from being read as a formula (csvCell). */
export function gradesCsv(rows: string[][]): string {
  return "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
