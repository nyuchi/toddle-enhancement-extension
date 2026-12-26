/**
 * Saving grades from the gradebook's columns (issue 208), worked out here
 * and nowhere else. Pure: what a teacher changed in one column becomes the
 * writes Toddle's own gradebook would send for the same change (watched on
 * the HS Mock Class, 14 December 2026), and an Undo becomes the same writes
 * back to the values the column had.
 *
 * Every id comes from the assessment as the gradebook read it (parse.ts)
 * and from the page (which class, which term, which teacher). hook.js
 * checks every write again against queries.js allowedWrite before anything
 * is sent.
 */
import { PENDING } from "@/tokens/gradebook";

import type { Column, ColumnEdit, Student } from "./parse";

/** Who, where and when: the same for every write on the page. */
export interface EditContext {
  /** the teacher's own staff id (createdBy) */
  staffId: string;
  /** the assessment's academic term */
  termId: string;
  /** the class (courseId) and its learning course */
  courseId: string;
  learningCourseId: string;
}

/** One write, as hook.js sends it. */
export interface Write {
  opName:
    | "handleAssessmentToolResponse"
    | "createIBPYPElementRatings"
    | "deleteMultipleIBPYPElementRatings";
  variables: Record<string, unknown>;
}

/** A column's changes: each student's new value ("" clears). */
export type Changes = Readonly<Record<string, string>>;

/** What a column's cell shows for a value: the level's short name, or the
    score. Pure. */
export function shown(edit: ColumnEdit, value: string): string {
  if (!value) return "";
  if (edit.kind === "score") return value;
  return edit.options.find((o) => o.id === value)?.abbr ?? "";
}

/** Is `value` one this column may take? "" (cleared) always is. Pure. */
export function validValue(edit: ColumnEdit, value: string): boolean {
  if (value === "") return true;
  if (edit.kind === "level") return edit.options.some((o) => o.id === value);
  if (!/^\d+(\.\d+)?$/.test(value) || value.length > 8) return false;
  const max = Number(edit.max);
  return !edit.max || !Number.isFinite(max) || Number(value) <= max;
}

/** Only real changes: a student whose new value is not what the column
    has now, and is one the column may take. Pure. */
export function realChanges(col: Column, changes: Changes): Changes {
  const out: Record<string, string> = {};
  if (!col.edit) return out;
  for (const [email, v] of Object.entries(changes)) {
    const was = col.raw?.[email] ?? "";
    if (v !== was && validValue(col.edit, v)) out[email] = v;
  }
  return out;
}

const MAX = 200; // queries.js MAX_WRITES

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += MAX) out.push(list.slice(i, i + MAX));
  return out;
}

/**
 * The writes for one column's changes. Students without Toddle's ids, or
 * a column that cannot be saved, give none: nothing is guessed.
 */
export function writesFor(
  col: Column,
  students: readonly Student[],
  changes: Changes,
  ctx: EditContext,
): Write[] {
  const edit = col.edit;
  if (!edit) return [];
  const byEmail = new Map(students.map((s) => [s.email, s]));
  const writes: Write[] = [];
  const ratings: Record<string, unknown>[] = [];
  const cleared: Record<string, unknown>[] = [];

  for (const [email, value] of Object.entries(realChanges(col, changes))) {
    const s = byEmail.get(email);
    if (!s?.studentId || !s.parentId) continue;

    if (edit.kind === "score") {
      ratings.push({
        studentId: s.studentId,
        parentId: s.parentId,
        parentType: "STUDENT_ASSIGNMENT",
        ibPYPElementType: "SCORE",
        isPublished: false,
        academicCriteriaSetId: "-9999",
        academicCriteriaValueId: "-9999",
        academicTermId: ctx.termId,
        value,
        createdBy: ctx.staffId,
        courseId: ctx.courseId,
        source: "GRADEBOOK",
      });
      continue;
    }

    writes.push({
      opName: "handleAssessmentToolResponse",
      variables: {
        parentId: s.parentId,
        parentType: "STUDENT_ASSIGNMENT",
        studentAssessmentEvaluationId: 123,
        rowId: edit.rowId,
        columnId: value || null,
        subjectiveResponse: "",
        type: edit.toolType,
        createdBy: ctx.staffId,
        creatorType: "STAFF",
        assessmentToolId: edit.toolId,
      },
    });
    const std = edit.standard;
    if (!std) continue;
    const valueId = edit.options.find((o) => o.id === value)?.valueId;
    if (value && valueId)
      ratings.push({
        studentId: s.studentId,
        parentId: s.parentId,
        parentType: "STUDENT_ASSIGNMENT",
        academicCriteriaValueId: valueId,
        academicCriteriaSetId: std.setId,
        ibPYPElementId: std.elementId,
        ibPYPElementType: "UBD_LEARNING_STANDARD",
        createdBy: ctx.staffId,
        isPublished: false,
        academicTermId: ctx.termId,
        source: "GRADEBOOK",
        learningCourseId: ctx.learningCourseId,
      });
    else if (!value)
      cleared.push({
        studentId: s.studentId,
        parentId: s.parentId,
        parentType: "STUDENT_ASSIGNMENT",
        academicCriteriaSetId: std.setId,
        ibPYPElementId: std.elementId,
        ibPYPElementType: "UBD_LEARNING_STANDARD",
        academicTermId: ctx.termId,
      });
  }

  for (const list of chunks(ratings))
    writes.push({
      opName: "createIBPYPElementRatings",
      variables: { elementRatings: list },
    });
  for (const list of chunks(cleared))
    writes.push({
      opName: "deleteMultipleIBPYPElementRatings",
      variables: { input: list },
    });
  return writes;
}

/** The students whose grade Toddle has changed since the column was read
    (issue 210): of the ones a save would change, each whose value in a
    fresh read is not the one the save started from. A save goes ahead
    only when this is empty, so it never writes over a grade it has not
    seen. Pure. */
export function changedInToddle(
  before: Column,
  now: Column,
  changes: Changes,
): string[] {
  const out: string[] = [];
  for (const email of Object.keys(realChanges(before, changes)))
    if ((now.raw?.[email] ?? "") !== (before.raw?.[email] ?? ""))
      out.push(email);
  return out;
}

/** The changes that put a column back as it was before `changes`: each
    changed student's old value ("" where the cell was empty). Pure. */
export function undoOf(col: Column, changes: Changes): Changes {
  const out: Record<string, string> = {};
  for (const email of Object.keys(realChanges(col, changes)))
    out[email] = col.raw?.[email] ?? "";
  return out;
}

/** The context from the page: the class and learning course from its
    address, the term and teacher as found; null when anything is missing
    (then nothing can be saved, and the column says so). Pure. */
export function editContext(
  pathname: string,
  termId: string | null,
  staffId: string | null,
): EditContext | null {
  const m =
    /\/learning-course\/+(\d+)\/+class\/+(\d+)(?:\/|$)/i.exec(pathname) ?? [];
  const learningCourseId = m[1] ?? "";
  const courseId = m[2] ?? "";
  const ok = (v: string | null | undefined): v is string =>
    typeof v === "string" && /^\d{1,30}$/.test(v);
  if (!ok(learningCourseId) || !ok(courseId) || !ok(termId) || !ok(staffId))
    return null;
  return { staffId, termId, courseId, learningCourseId };
}

/** The signed-in teacher's own staff id, from Toddle's userInfo in local
    storage: its `id` when `user_type` is "staff", nothing else read from it
    (it also holds Toddle's sign-in, which is never read). Pure over the
    stored text. */
export function staffIdFrom(userInfo: string | null): string | null {
  if (!userInfo) return null;
  try {
    const u = JSON.parse(userInfo) as { id?: unknown; user_type?: unknown };
    const id = typeof u.id === "number" ? String(u.id) : u.id;
    return u.user_type === "staff" &&
      typeof id === "string" &&
      /^\d{1,30}$/.test(id)
      ? id
      : null;
  } catch {
    return null;
  }
}

/** A painted cell, as model.ts CellPaint (kept structural here so this
    file stays pure and free of the model). */
interface Paint {
  t: string;
  bg: string;
  fg: string;
  badge?: string;
  ink?: string;
  empty?: true;
  /** a change not saved yet: drawn as it is, whatever the submission */
  pending?: true;
}

/** The grid's cells with one column's unsaved changes painted in (issue
    214): each changed student, under every key the grid may know them by
    (their key, student ID, Toddle id), shows the new value in the PENDING
    colours, as text, never a grade-scale badge, so a teacher sees at a
    glance what is still to save. The other cells, and the cells passed in,
    are not touched. Pure. */
export function withPending<P extends Paint>(
  cells: Record<string, Record<string, P>>,
  col: Column,
  students: readonly Student[],
  pending: Changes,
): Record<string, Record<string, P | Paint>> {
  const edit = col.edit;
  const mine = cells[col.key];
  if (!edit || !mine) return cells;
  const real = realChanges(col, pending);
  if (!Object.keys(real).length) return cells;
  const next: Record<string, P | Paint> = { ...mine };
  for (const s of students) {
    if (!Object.hasOwn(real, s.email)) continue;
    const p: Paint = {
      t: shown(edit, real[s.email]!) || "–",
      bg: PENDING.bg,
      fg: PENDING.fg,
      pending: true,
    };
    next[s.email] = p;
    if (s.sourceId) next[s.sourceId.trim().toLowerCase()] = p;
    if (s.toddleId) next[s.toddleId] = p;
  }
  return { ...cells, [col.key]: next };
}

/** The unsaved changes as one string: the grid is sent again when it
    changes. Pure. */
export function pendingSig(col: Column | null, pending: Changes): string {
  if (!col) return "";
  const real = realChanges(col, pending);
  const keys = Object.keys(real).sort();
  return keys.length
    ? col.key + "{" + keys.map((k) => k + "=" + real[k]).join(",") + "}"
    : "";
}
