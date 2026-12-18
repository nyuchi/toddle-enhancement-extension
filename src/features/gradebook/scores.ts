/**
 * The export of a class with no rubric or checklist to expand (issue 225,
 * owner, 18 December 2026): the score, grade and total columns as Toddle's
 * grid shows them, one row per student. Read only, from what gradebook-grid.js
 * read of the grid (GBX_SCORES). Pure.
 */
import type { GridScores } from "@/toddle/gradebook/bridge";

export const SCORES_CSV_FILE = "gradebook-scores.csv";
export const SCORES_XLSX_FILE = "gradebook-scores.xlsx";

/** The student's email or student ID; Toddle's own id ("id:<n>") is not
    something a teacher knows a student by, so it is left blank. */
function shownKey(key: string): string {
  return key.startsWith("id:") ? "" : key;
}

/**
 * The rows of the export, header first: the student, their email or
 * student ID, then every column the grid shows, by its title. Rows with no
 * name and no key (an empty row) are left out. Only a header (nothing to
 * export) when the grid has no such column or no student.
 */
export function scoreRows(sc: GridScores | null | undefined): string[][] {
  const columns = sc?.columns ?? [];
  const head = [
    "Student",
    "Email or student ID",
    ...columns.map((c) => c.title || c.id),
  ];
  if (!columns.length) return [head];
  const rows = (sc?.rows ?? [])
    .filter((r) => r.name || shownKey(r.key))
    .map((r) => [
      r.name,
      shownKey(r.key),
      ...columns.map((_, i) => r.cells[i] ?? ""),
    ]);
  return [head, ...rows];
}
