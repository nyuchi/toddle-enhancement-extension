/**
 * The gradebook's state, and everything drawn from it: which assessments
 * show, which tools are open, what the canvas and the table get, what the
 * toolbar says, the table view's grid (tableGrid) and the CSV's rows. Pure: no DOM, no messages (ported from
 * src/content.js unchanged in behaviour).
 */
import {
  EMPTY_FG,
  NEUTRAL,
  STATUS,
  type StatusPaint,
} from "@/tokens/gradebook";

import {
  type Assignment,
  type Open,
  type Selection,
  allOpen,
  anyOpen,
  columnId,
  inkOn,
  kindOf,
  openAll,
  openGroups,
  parseColumnId,
  taskTypeOf,
  toolColumns,
  typeVisible,
} from "./core";
import {
  type Assessment,
  type Cell,
  type Column,
  type Group,
  type Student,
  KIND_LABELS,
  TASK_LABELS,
  TOOLS,
  DASH,
  isKnownTool,
  toolLabel,
  toolWidth,
  typeLabel,
} from "./parse";

export interface GradebookState {
  /** the master switch and the gradebook switch both on */
  readonly on: boolean;
  /** The export (Excel and CSV), a part of the gradebook module with its
      own switch: off, its buttons are not drawn. */
  readonly exportOn: boolean;
  /** the teacher may save grades (issue 208): the "Edit grades" switch */
  readonly editOn: boolean;
  readonly assignments: readonly Assignment[];
  /** assignmentId: what its getAssignmentBasicDetails answer held */
  readonly data: Readonly<Record<string, Assessment>>;
  /** the tools expanded: { columnId: true } */
  readonly open: Open;
  /** "" all, else one assignmentId */
  readonly focus: string;
  /** task types shown (null: all) */
  readonly tasks: Selection;
  /** summative/formative, for assessments only (null: both) */
  readonly kinds: Selection;
  /** what the teacher asked for */
  readonly prefer: "inline" | "table";
  /** the grid's column ids, as gradebook-grid.js reports them */
  readonly columnIds: readonly string[] | null;
  /** can the page world patch the canvas grid? */
  readonly gridOk: boolean | null;
  /** did the canvas actually take the injected columns? */
  readonly applied: boolean | null;
  /** bumps whenever loaded data changes */
  readonly version: number;
  /** Toddle's header no longer gives the ids the controls need
      (src/features/gradebook/compat.ts): nothing of ours is drawn until
      it does again. */
  readonly paused?: boolean;
}

export const INITIAL: GradebookState = {
  on: false,
  exportOn: false,
  editOn: false,
  assignments: [],
  data: {},
  open: {},
  focus: "",
  tasks: null,
  kinds: null,
  prefer: "inline",
  columnIds: null,
  gridOk: null,
  applied: null,
  version: 0,
};

const dataOf = (s: GradebookState, aid: string): Assessment | undefined =>
  Object.hasOwn(s.data, aid) ? s.data[aid] : undefined;
export { dataOf };

export function statusOf(status: unknown): StatusPaint | undefined {
  return typeof status === "string" && Object.hasOwn(STATUS, status)
    ? STATUS[status]
    : undefined;
}

/* ---------- which assessments, which tools ---------- */

function hasLgColumn(s: GradebookState, a: Assignment): boolean {
  return (
    !!s.columnIds &&
    s.columnIds.includes(columnId(a.assignmentId, "learningGoals"))
  );
}

function expandableTools(s: GradebookState, a: Assignment): string[] {
  const list = (a.tools ?? []).filter(isKnownTool);
  if (a.learningGoals || hasLgColumn(s, a)) list.push("LEARNING_GOALS");
  return list;
}

function isExpandable(s: GradebookState, a: Assignment): boolean {
  if (expandableTools(s, a).length) return true;
  return !!dataOf(s, a.assignmentId)?.groups.length;
}

/** Every expandable tool column of an assignment: the tools Toddle lists,
    plus any group its loaded data has. */
export function toolCols(s: GradebookState, a: Assignment): string[] {
  const cols = toolColumns(a, TOOLS, hasLgColumn(s, a)).map((t) => t.column);
  const d = dataOf(s, a.assignmentId);
  if (d && !d.error)
    for (const g of d.groups) {
      const c = columnId(a.assignmentId, g.anchor);
      if (!cols.includes(c)) cols.push(c);
    }
  return cols;
}

export function openGroupsOf(s: GradebookState, a: Assignment): Group[] {
  const d = dataOf(s, a.assignmentId);
  return d && !d.error ? openGroups(s.open, a.assignmentId, d.groups) : [];
}

export function expandableAssignments(s: GradebookState): Assignment[] {
  return s.assignments.filter((a) => isExpandable(s, a));
}

export function visibleAssignments(s: GradebookState): Assignment[] {
  return expandableAssignments(s).filter((a) =>
    s.focus
      ? a.assignmentId === s.focus
      : typeVisible(a.assessmentType, s.tasks, s.kinds),
  );
}

export function activeAssignments(s: GradebookState): Assignment[] {
  return visibleAssignments(s).filter((a) => anyOpen(s.open, toolCols(s, a)));
}

/** The columns the toolbar's Expand all / Collapse all acts on. */
export function visibleCols(s: GradebookState): string[] {
  return visibleAssignments(s).flatMap((a) => toolCols(s, a));
}

/** An assessment opened whole: every column it has open, the ones its
    loaded data showed included. Opened before its data came, only the
    header's tools are known; the gradebook calls this again when the data
    arrives, so the columns found then open too (issue 172: Expand all and an
    assessment's » left those shut, and the toggles then disagreed with
    what was drawn). */
export function openWhole(s: GradebookState, aid: string): Open {
  const a = findAssignment(s, aid);
  return a ? openAll(s.open, toolCols(s, a)) : s.open;
}

/** What the export holds: every column of the assessments in view (the
    focus and the filter chips), whatever is expanded on screen (issue 172:
    export worked only once Expand all was open). */
export function exportState(s: GradebookState): GradebookState {
  return { ...s, open: openAll(s.open, visibleCols(s)) };
}

/** The assessments in view whose data the export still needs. */
export function unloadedInView(s: GradebookState): string[] {
  return visibleAssignments(s)
    .map((a) => a.assignmentId)
    .filter((aid) => !dataOf(s, aid));
}

export function findAssignment(
  s: GradebookState,
  aid: string,
): Assignment | undefined {
  return s.assignments.find((a) => a.assignmentId === aid);
}

/** Every student of the visible assessments, by surname. */
export function roster(s: GradebookState): Student[] {
  const seen = new Set<string>();
  const list: Student[] = [];
  for (const a of visibleAssignments(s)) {
    const r = dataOf(s, a.assignmentId);
    if (!r) continue;
    for (const st of r.students)
      if (!seen.has(st.email)) {
        seen.add(st.email);
        list.push(st);
      }
  }
  const key = (x: Student) => `${x.last} ${x.first}`.trim().toLowerCase();
  return list.sort((a, b) => {
    const x = key(a);
    const y = key(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

export function nameOf(st: Student): string {
  return (
    ((st.last || "") + (st.first ? ", " + st.first : ""))
      .replace(/^,\s*/, "")
      .trim() ||
    st.addr ||
    st.sourceId ||
    ""
  );
}

/* ---------- a cell: its colours and its tooltip ---------- */

export interface CellPaint {
  t: string;
  bg: string;
  fg: string;
  /** the grade scale's colour from Toddle, when it has one */
  badge?: string;
  ink?: string;
  /** nothing assessed: the dash keeps its own colour on the canvas */
  empty?: true;
}

/** The cell's background is the submission status, as everywhere in
    Toddle's gradebook. A level whose grade scale has a colour in Toddle
    sits in a badge of that colour, so the two never share one signal. */
export function paintFor(
  rub: Assessment,
  email: string,
  cell: Cell | undefined,
): CellPaint {
  const col = statusOf(rub.status[email]) ?? NEUTRAL;
  if (!cell) return { t: DASH, bg: col.bg, fg: EMPTY_FG, empty: true };
  const out: CellPaint = { t: cell.t, bg: col.bg, fg: col.fg };
  const ink = cell.badge ? inkOn(cell.badge) : "";
  if (ink && cell.badge) {
    out.badge = cell.badge;
    out.ink = ink;
  }
  return out;
}

export function tipFor(
  cell: Cell | undefined,
  col: Column,
  grp: Group,
  rub: Assessment,
  email: string,
): string {
  let t = cell ? cell.tip || cell.t : "Not assessed";
  const st = statusOf(rub.status[email]);
  if (st) t += "\n" + st.label;
  return (
    t + "\n—\n" + toolLabel(grp.toolType) + " · " + (col.label || col.code)
  );
}

/** Every loaded column, by key: for the canvas's hover and the header. */
export function columnIndex(
  s: GradebookState,
): Map<string, { col: Column; grp: Group; rub: Assessment }> {
  const ix = new Map<string, { col: Column; grp: Group; rub: Assessment }>();
  for (const aid of Object.keys(s.data)) {
    const rub = s.data[aid]!;
    for (const grp of rub.groups)
      for (const col of grp.cols) ix.set(col.key, { col, grp, rub });
  }
  return ix;
}

/* ---------- in the grid, or a table ---------- */

export function useInline(s: GradebookState): boolean {
  return (
    s.prefer === "inline" &&
    s.gridOk === true &&
    !!s.columnIds &&
    s.applied !== false
  );
}

export interface InlineGroup {
  afterColumnId: string;
  assignmentId: string;
  toolType: string;
  columns: { key: string; title: string; width: number }[];
}

/** What the canvas gets: only tools whose own column is on screen (Toddle
    can hide columns), so the width check never waits for columns that
    have nowhere to go. Cells are filed under each student's key and
    student ID, as the grid may show either. */
export function inlineGroups(s: GradebookState): {
  groups: InlineGroup[];
  cells: Record<string, Record<string, CellPaint>>;
  count: number;
} {
  const groups: InlineGroup[] = [];
  const cells: Record<string, Record<string, CellPaint>> = {};
  let count = 0;
  for (const a of activeAssignments(s)) {
    const rub = dataOf(s, a.assignmentId);
    if (!rub || rub.error) continue;
    for (const g of openGroupsOf(s, a)) {
      const after = columnId(a.assignmentId, g.anchor);
      if ((s.columnIds?.indexOf(after) ?? -1) < 1) continue;
      const w = toolWidth(g.toolType);
      const columns = g.cols.map((c) => {
        const byStudent: Record<string, CellPaint> = {};
        for (const st of rub.students) {
          const v = paintFor(rub, st.email, c.cells[st.email]);
          byStudent[st.email] = v;
          if (st.sourceId) byStudent[st.sourceId.trim().toLowerCase()] = v;
          if (st.toddleId) byStudent[st.toddleId] = v;
        }
        cells[c.key] = byStudent;
        return { key: c.key, title: c.code, width: w };
      });
      count += columns.length;
      groups.push({
        afterColumnId: after,
        assignmentId: a.assignmentId,
        toolType: g.toolType,
        columns,
      });
    }
  }
  return { groups, cells, count };
}

/** The canvas columns, as one string: "nothing changed" is the same string. */
export function groupsSig(groups: readonly InlineGroup[]): string {
  return groups.map((x) => x.afterColumnId + ":" + x.columns.length).join("|");
}

/* ---------- the toolbar ---------- */

export interface ChipRow {
  which: "tasks" | "kinds";
  label: string;
  chips: { key: string; text: string; on: boolean; disabled: boolean }[];
}

const TASK_ORDER = ["assessment", "le", "QT", "worksheet"];

/** The filter: task types, then summative / formative for assessments,
    each row only where there is a choice to make. None while one
    assessment is picked. */
export function chipRows(s: GradebookState): {
  rows: ChipRow[];
  taskKeys: string[];
  kindKeys: string[];
} {
  const exp = expandableAssignments(s);
  const taskKeys: string[] = [];
  const kindKeys: string[] = [];
  for (const a of exp) {
    const t = taskTypeOf(a.assessmentType ?? "");
    if (!taskKeys.includes(t)) taskKeys.push(t);
    const k = kindOf(a.assessmentType);
    if (k && !kindKeys.includes(k)) kindKeys.push(k);
  }
  const rank = (x: string) => {
    const i = TASK_ORDER.indexOf(x);
    return i === -1 ? 99 : i;
  };
  taskKeys.sort((x, y) => rank(x) - rank(y));
  kindKeys.sort().reverse(); // summative first, as Toddle lists them
  const rows: ChipRow[] = [];
  if (s.focus) return { rows, taskKeys, kindKeys };
  if (taskKeys.length > 1)
    rows.push({
      which: "tasks",
      label: "Task type",
      chips: taskKeys.map((t) => ({
        key: t,
        text: (Object.hasOwn(TASK_LABELS, t) && TASK_LABELS[t]) || typeLabel(t),
        on: !s.tasks || !!s.tasks[t],
        disabled: false,
      })),
    });
  if (kindKeys.length > 1) {
    const assessmentsOff = !!(s.tasks && !s.tasks.assessment);
    rows.push({
      which: "kinds",
      label: "Assessments",
      chips: kindKeys.map((k) => ({
        key: k,
        text: KIND_LABELS[k] ?? k,
        on: !s.kinds || !!s.kinds[k],
        disabled: assessmentsOff,
      })),
    });
  }
  return { rows, taskKeys, kindKeys };
}

/** The list of assessments to pick one from. */
export function focusOptions(
  s: GradebookState,
): { value: string; text: string }[] {
  return [
    { value: "", text: "All assessments" },
    ...expandableAssignments(s).map((a) => ({
      value: a.assignmentId,
      text: (a.title || "Untitled") + " · " + typeLabel(a.assessmentType),
    })),
  ];
}

/** The toolbar's quiet line: what is open, loading, failed or not shown. */
export function note(s: GradebookState): string {
  const act = activeAssignments(s);
  const loaded = act.filter((a) => dataOf(s, a.assignmentId)).length;
  const bits: string[] = [];
  if (act.length) bits.push(act.length + " expanded");
  if (loaded < act.length) bits.push("loading…");
  const skipped = new Set<string>();
  let failed = 0;
  for (const a of act) {
    const d = dataOf(s, a.assignmentId);
    if (!d) continue;
    if (d.error) failed++;
    for (const t of d.skipped) skipped.add(t);
  }
  if (failed) bits.push(failed + " could not be loaded");
  if (skipped.size) bits.push("not expandable: " + [...skipped].join(", "));
  if (s.applied === false)
    bits.push(
      "in-grid columns not accepted by Toddle’s table — showing them below",
    );
  else if (s.prefer === "inline" && s.gridOk === false)
    bits.push("in-grid columns unavailable — showing table");
  return bits.join(" · ");
}

export function allVisibleOpen(s: GradebookState): boolean {
  return allOpen(s.open, visibleCols(s));
}

/* ---------- CSV ---------- */

export const CSV_HEADER = [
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
] as const;

/** One row per student, open tool item and visible assessment. */
export function csvRows(s: GradebookState): string[][] {
  const rows: string[][] = [[...CSV_HEADER]];
  const visible = visibleAssignments(s);
  for (const st of roster(s))
    for (const a of visible) {
      const r = dataOf(s, a.assignmentId);
      if (!r || r.error) continue;
      if (r.students.every((x) => x.email !== st.email)) continue;
      for (const g of openGroupsOf(s, a))
        for (const c of g.cols) {
          const cell = c.cells[st.email];
          rows.push([
            nameOf(st),
            st.addr || "",
            st.sourceId,
            a.title || "",
            typeLabel(a.assessmentType),
            toolLabel(g.toolType),
            c.label && c.label !== c.code ? c.code + " — " + c.label : c.code,
            cell ? cell.value : "",
            cell ? cell.label : "",
            r.status[st.email] || "",
          ]);
        }
    }
  return rows;
}

/* ---------- the table view, and the workbook made from it ---------- */

/** A cell of the table's first header row: an assessment's tool, over its
    columns, or an assessment with nothing open, over one. */
export interface GridHead {
  key: string;
  text: string;
  span: number;
  tip?: string;
}

/** A column of the table: its second header row, and what fills it. */
export interface GridCol {
  key: string;
  /** the criterion's code, or what an assessment with no columns says */
  text: string;
  /** the criterion in full ("" for a column with no criterion) */
  label: string;
  /** an assessment with nothing to show: "Loading…", "Unavailable" */
  muted?: true;
  /** the tool's width on screen, in px */
  width?: number;
  tip?: string;
  /** the tool, where the column is one's */
  toolType?: string;
}

/** One student's cell in one column. */
export interface GridCell {
  key: string;
  paint: CellPaint;
  /** nothing assessed */
  empty: boolean;
  /** a written comment: left-aligned, wrapped */
  text: boolean;
  /** a comment's whole text, which the table clips and the workbook shows */
  full?: string;
  tip: string;
}

export interface GridRow {
  key: string;
  name: string;
  /** the student's email, else student ID */
  sub: string;
  /** one per column; null under an assessment with no columns */
  cells: (GridCell | null)[];
}

export interface TableGrid {
  top: GridHead[];
  cols: GridCol[];
  rows: GridRow[];
  /** an assessment's students and results are still on their way */
  stillLoading: boolean;
}

/** The table view as data: what TableView draws and what the workbook's
    Table sheet holds, from one function so the two never differ. */
export function tableGrid(s: GradebookState): TableGrid {
  const list = activeAssignments(s);
  const top: GridHead[] = [];
  const cols: GridCol[] = [];
  const slots: ({ rub: Assessment; g: Group; c: Column } | null)[] = [];
  for (const a of list) {
    const rub = dataOf(s, a.assignmentId);
    const groups = openGroupsOf(s, a);
    const title = a.title || "Untitled";
    if (!rub || !groups.length) {
      top.push({ key: a.assignmentId, text: title, span: 1 });
      cols.push({
        key: a.assignmentId,
        text: rub
          ? rub.error
            ? "Unavailable"
            : "Nothing to expand"
          : "Loading…",
        label: "",
        muted: true,
      });
      slots.push(null);
      continue;
    }
    for (const grp of groups) {
      const tool = toolLabel(grp.toolType);
      top.push({
        key: a.assignmentId + grp.anchor,
        text: title + " · " + tool,
        span: grp.cols.length,
        tip:
          title +
          "\n" +
          tool +
          (grp.title && grp.title !== tool ? " · " + grp.title : ""),
      });
      const width = toolWidth(grp.toolType);
      for (const c of grp.cols) {
        cols.push({
          key: c.key,
          text: c.code,
          label: c.label || c.code,
          width,
          tip: c.label || c.code,
          toolType: grp.toolType,
        });
        slots.push({ rub, g: grp, c });
      }
    }
  }
  const rows: GridRow[] = roster(s).map((st) => ({
    key: st.email,
    name: nameOf(st),
    sub: st.addr || st.sourceId || "",
    cells: slots.map((slot) => {
      if (!slot) return null;
      const cell = slot.c.cells[st.email];
      return {
        key: slot.c.key,
        paint: paintFor(slot.rub, st.email, cell),
        empty: !cell,
        text: slot.g.toolType === "COMMENT",
        ...(slot.g.toolType === "COMMENT" && cell ? { full: cell.value } : {}),
        tip: tipFor(cell, slot.c, slot.g, slot.rub, st.email),
      };
    }),
  }));
  return {
    top,
    cols,
    rows,
    stillLoading: list.some((a) => !dataOf(s, a.assignmentId)),
  };
}

/* ---------- the header controls ---------- */

/** What a tool's toggle says. */
export function toolTitle(a: Assignment, anchor: string, on: boolean): string {
  let type = "LEARNING_GOALS";
  if (anchor !== "learningGoals") {
    const i = (a.toolIds ?? []).indexOf(anchor);
    type = i !== -1 ? (a.tools?.[i] ?? "") : "";
  }
  return (
    (on ? "Collapse " : "Expand ") +
    (toolLabel(type) || "this tool") +
    " into columns"
  );
}

export function allTitle(a: Assignment, count: number, on: boolean): string {
  return (
    (on ? "Collapse all " : "Expand all ") +
    count +
    " tools of " +
    (a.title || "this assessment")
  );
}

/** What one header toggle shows, or null when its cell has nothing of ours
    to expand (the cell is not an assignment, or its tool is not one this
    extension expands). */
export function toggleView(
  s: GradebookState,
  kind: "tool" | "all",
  target: string,
): { on: boolean; glyph: string; title: string } | null {
  if (kind === "tool") {
    const p = parseColumnId(target);
    const a = p && findAssignment(s, p.assignmentId);
    if (!p || !a || !toolCols(s, a).includes(target)) return null;
    const on = !!s.open[target];
    return { on, glyph: on ? "‹" : "›", title: toolTitle(a, p.anchor, on) };
  }
  const a = findAssignment(s, target);
  const cols = a ? toolCols(s, a) : [];
  if (!a || cols.length < 2) return null;
  const on = allOpen(s.open, cols);
  return { on, glyph: on ? "«" : "»", title: allTitle(a, cols.length, on) };
}
