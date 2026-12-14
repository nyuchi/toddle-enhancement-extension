/**
 * Setting one mark from the gradebook's criterion columns: what a click on a
 * cell is about, what Toddle's own save is sent, and what a fresh read says
 * about it. Pure: no DOM, no messages (the flow is in index.tsx, the card in
 * MarkEditor.tsx).
 *
 * One student, one row (a rubric criterion, a checklist item), one level,
 * after the teacher confirmed it: never a free text, never a delete, never
 * more than one mark at a time.
 */
import { type GradebookState, columnIndex, nameOf } from "./model";
import type { Assessment, Column, Edit, Level } from "./parse";

/** What a click on one of our cells is about, when its mark can be set. */
export interface Target {
  aid: string;
  /** the column's key (model.ts columnIndex) */
  key: string;
  /** the student's key (email, student ID or "id:<id>") */
  email: string;
  student: string;
  /** the column's heading and its full name */
  code: string;
  label: string;
  edit: Edit;
  /** the student's own assessment record in Toddle */
  record: string;
  /** the level set now ("" for none) */
  current: string;
}

/** The assessment a column belongs to. */
function assessmentOf(s: GradebookState, key: string): string | null {
  for (const aid of Object.keys(s.data)) {
    const d = s.data[aid]!;
    for (const g of d.groups) if (g.cols.some((c) => c.key === key)) return aid;
  }
  return null;
}

/** The target of a click, or null when that cell's mark cannot be set
    here (a score, a comment, a tool the gate does not take, a student with
    no record). Pure. */
export function targetOf(
  s: GradebookState,
  key: string,
  email: string,
  editable: readonly string[],
): Target | null {
  const ix = columnIndex(s).get(key);
  const aid = assessmentOf(s, key);
  if (!ix || !aid || !email) return null;
  const edit = ix.col.edit;
  if (!edit || !editable.includes(edit.toolType) || !edit.levels.length)
    return null;
  const record = ix.rub.records?.[email];
  const st = ix.rub.students.find((x) => x.email === email);
  if (!record || !st) return null;
  return {
    aid,
    key,
    email,
    student: nameOf(st),
    code: ix.col.code,
    label: ix.col.label || ix.col.code,
    edit,
    record,
    current: ix.col.cells[email]?.col ?? "",
  };
}

/** The level set now for this target in a fresh read of its assessment
    ("" for none), or null when the read no longer has that column or
    student. Pure. */
export function currentIn(d: Assessment, t: Target): string | null {
  let col: Column | undefined;
  for (const g of d.groups) col ??= g.cols.find((c) => c.key === t.key);
  if (!col || !d.records?.[t.email]) return null;
  return col.cells[t.email]?.col ?? "";
}

export function levelName(t: Target, id: string): string {
  if (!id) return "nothing";
  return t.edit.levels.find((l) => l.id === id)?.label ?? "another level";
}

/** Toddle's own save's variables for one level, as its own app sends them
    (queries.js writeAllowed), but for who makes it: the page world adds
    the signed-in staff member. Pure. */
export function saveVariables(
  t: Target,
  level: Level,
): Record<string, unknown> {
  return {
    parentId: t.record,
    parentType: "STUDENT_ASSIGNMENT",
    rowId: t.edit.rowId,
    columnId: level.id,
    subjectiveResponse: "",
    studentAssessmentEvaluationId: 123,
    type: t.edit.toolType,
    creatorType: "STAFF",
    assessmentToolId: t.edit.toolId,
  };
}

/** Why a save failed, in a teacher's words. */
export function whyFailed(error: string): string {
  switch (error) {
    case "blocked":
      return "Toddle refused the extension's request. Set this mark in Toddle itself for now.";
    case "offline":
      return "Toddle could not be reached. Check the connection and try again.";
    case "not-staff":
      return "Only a signed-in teacher can set marks.";
    case "timeout":
      return "Toddle did not answer in time.";
    case "not-ready":
    case "no channel":
      return "The page is still loading. Try again in a moment.";
    default:
      return "Toddle did not save it (" + error + ").";
  }
}
