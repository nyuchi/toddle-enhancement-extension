/**
 * What is expanded in the gradebook: pure rules, no DOM (ported from
 * src/gradebook-core.js unchanged in behaviour, now typed).
 *
 * Expansion is per assessment TOOL, not per assignment. An assignment can use
 * several tools (a rubric and learning goals, say); each has its own column
 * in Toddle's grid, whose id is
 *
 *   <assignmentId>__evaluationStatus__<anchor>
 *
 * where the anchor is the tool's node id (or "learningGoals"). That column id
 * is the key of everything here: the toggle on a tool's header opens that
 * tool only; the toggle on an assignment's header opens or closes all of its
 * tools at once.
 *
 * `open` is a plain object: { columnId: true }. Functions return a new object
 * rather than changing the one given.
 */
import { BADGE_INK } from "@/tokens/gradebook";

export type Open = Readonly<Record<string, true>>;

const SEP = "__evaluationStatus__";

/** A value as text: strings as they are, numbers and booleans written
    out, anything else (an object, null) empty. Toddle's answers and the
    page's messages are read through this, never stringified blind. */
export function asText(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

export function columnId(assignmentId: string, anchor: string): string {
  return String(assignmentId) + SEP + String(anchor);
}

/** "<aid>__evaluationStatus__<anchor>" to { assignmentId, anchor }, or null. */
export function parseColumnId(
  col: unknown,
): { assignmentId: string; anchor: string } | null {
  const s = asText(col);
  const i = s.indexOf(SEP);
  if (i < 1) return null;
  const anchor = s.slice(i + SEP.length);
  return anchor ? { assignmentId: s.slice(0, i), anchor } : null;
}

/** An assessment as Toddle's gradebook lists it (gradebook-grid.js GBX_ASSIGNMENTS). */
export interface Assignment {
  assignmentId: string;
  title?: string;
  assessmentType?: string;
  tools?: string[];
  toolIds?: string[];
  learningGoals?: boolean;
  /** the assessment's academic term, for a save (issue 208) */
  termId?: string;
  /** Toddle has locked the term's grades: nothing is offered to edit */
  termLocked?: boolean;
}

export interface ToolColumn {
  column: string;
  anchor: string;
  type: string;
}

/**
 * The expandable tools of an assignment, in the order Toddle lists them.
 * `known` is the map of tool types this extension can expand (parse.ts
 * TOOLS). Learning goals come last when the assignment evaluates them (or
 * `hasLgColumn` says the grid shows them).
 */
export function toolColumns(
  a: Assignment | null | undefined,
  known: Readonly<Record<string, unknown>>,
  hasLgColumn: boolean,
): ToolColumn[] {
  const out: ToolColumn[] = [];
  const types = a?.tools ?? [];
  const ids = a?.toolIds ?? [];
  types.forEach((type, i) => {
    const anchor = ids[i];
    if (!a || !anchor || !Object.hasOwn(known, type) || !known[type]) return;
    out.push({ column: columnId(a.assignmentId, anchor), anchor, type });
  });
  if (a && (a.learningGoals || hasLgColumn))
    out.push({
      column: columnId(a.assignmentId, "learningGoals"),
      anchor: "learningGoals",
      type: "LEARNING_GOALS",
    });
  return out;
}

function copy(open: Open | null | undefined): Record<string, true> {
  const o: Record<string, true> = {};
  for (const k of Object.keys(open ?? {})) if (open?.[k]) o[k] = true;
  return o;
}

/** Open or close ONE tool. */
export function toggleTool(open: Open, column: string): Open {
  const o = copy(open);
  if (o[column]) delete o[column];
  else o[column] = true;
  return o;
}

/** Every listed tool open: close them all; otherwise open them all. */
export function toggleAll(open: Open, columns: readonly string[]): Open {
  const o = copy(open);
  const all = columns.length > 0 && columns.every((c) => o[c]);
  for (const c of columns) {
    if (all) delete o[c];
    else o[c] = true;
  }
  return o;
}

export function openAll(open: Open, columns: readonly string[]): Open {
  const o = copy(open);
  for (const c of columns) o[c] = true;
  return o;
}

export function anyOpen(
  open: Open | null | undefined,
  columns: readonly string[],
): boolean {
  return columns.some((c) => !!open?.[c]);
}

export function allOpen(
  open: Open | null | undefined,
  columns: readonly string[],
): boolean {
  return columns.length > 0 && columns.every((c) => !!open?.[c]);
}

/** The loaded groups of an assignment that are open. */
export function openGroups<G extends { anchor: string }>(
  open: Open | null | undefined,
  assignmentId: string,
  groups: readonly G[] | null | undefined,
): G[] {
  return (groups ?? []).filter(
    (g) => !!open?.[columnId(assignmentId, g.anchor)],
  );
}

/* ---------- the type filter ----------
 *
 * Toddle keeps one code per task in `assessmentType`: SA and FA are both
 * ASSESSMENTS (summative and formative); le, QT and worksheet are other
 * task types. The filter has two levels to match: which task types to
 * show, and, for assessments only, summative, formative or both.
 */
export type Selection = Readonly<Record<string, boolean>> | null;

const KIND: Readonly<Record<string, string>> = {
  SA: "summative",
  FA: "formative",
};

/** The task type of a code: "assessment" for SA and FA, else the code. */
export function taskTypeOf(code: unknown): string {
  const c = asText(code);
  return Object.hasOwn(KIND, c) ? "assessment" : c;
}

/** "summative" / "formative" for an assessment, else null. */
export function kindOf(code: unknown): string | null {
  const c = asText(code);
  return Object.hasOwn(KIND, c) ? (KIND[c] ?? null) : null;
}

/**
 * Is a task of this code shown? `tasks` is null (all) or { taskType: bool };
 * `kinds` is null (both) or { summative: bool, formative: bool } and only
 * ever applies to assessments.
 */
export function typeVisible(
  code: unknown,
  tasks: Selection,
  kinds: Selection,
): boolean {
  const t = taskTypeOf(code);
  if (tasks && !tasks[t]) return false;
  const k = kindOf(code);
  if (k && kinds && !kinds[k]) return false;
  return true;
}

/** Flip one key of a selection; a selection with everything on is null. */
export function flip(
  selection: Selection,
  keys: readonly string[],
  key: string,
): Selection {
  const sel: Record<string, boolean> = {};
  for (const k of keys) sel[k] = selection ? !!selection[k] : true;
  sel[key] = !sel[key];
  return keys.every((k) => sel[k]) ? null : sel;
}

type ParserCtor = new () => {
  parseFromString(s: string, type: DOMParserSupportedType): Document;
};

const ENTITY: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  nbsp: " ",
  amp: "&",
};

/** Rich text as plain text. With a DOMParser (the browser), parsed into
    an inert document, where nothing runs or loads; without one, tags
    dropped and the common entities read. */
export function textFromHtml(
  value: unknown,
  Parser: ParserCtor | undefined,
): string {
  if (value == null || value === "") return "";
  const s = asText(value);
  if (!s.includes("<") && !s.includes("&")) return s;
  if (typeof Parser === "function") {
    try {
      const doc = new Parser().parseFromString(s, "text/html");
      return doc?.body?.textContent ?? "";
    } catch {
      /* fall through to the plain reading */
    }
  }
  /* Strip tags until none are left, so a nested `<scr<b>ipt>` cannot leave
     one behind; then decode the entities in a single pass, so `&amp;lt;`
     stays `&lt;`. The result is plain text, never markup. */
  let text = s;
  for (let prev = ""; prev !== text;) {
    prev = text;
    text = text.replace(/<[^<>]*>/g, "");
  }
  text = text.replace(/[<>]/g, "");
  return text.replace(
    /&(lt|gt|quot|#39|nbsp|amp);/g,
    (_, e: string) => ENTITY[e]!,
  );
}

/** A cell a spreadsheet could run as a formula: one that starts with =,
    +, - or @ (or their full-width forms, which some spreadsheets read the
    same), after any spaces, tabs, returns or other control characters a
    spreadsheet may skip; or one that starts with a tab or a line break. */
const FORMULA =
  // oxlint-disable-next-line no-control-regex
  /^[\s\u0000-\u001f\u007f  -​　﻿]*[=+\-@＝＋－＠]|^[\t\r\n]/;

/** One CSV cell: quoted, and a value a spreadsheet would run as a
    formula made plain text with '. */
export function csvCell(v: unknown): string {
  let t = asText(v);
  if (FORMULA.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}

/** A grade scale level's colour, as Toddle stores it, made safe to paint:
    a three- or six-digit hex colour (lower case, six digits), else "". The
    colour is the school's, set on its grade scale in Toddle; none is ever
    chosen here. */
export function gradeColour(c: unknown): string {
  let s = typeof c === "string" ? c.trim() : "";
  if (/^#[0-9a-f]{3}$/i.test(s))
    s = "#" + s[1]! + s[1]! + s[2]! + s[2]! + s[3]! + s[3]!;
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : "";
}

/* WCAG relative luminance of a safe colour */
function lum(hex: string): number {
  const v = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
}

/** Text on a badge of that colour: dark on a light colour, white on a dark
    one, whichever has the higher contrast. "" when it is no colour. */
export function inkOn(colour: unknown): string {
  const hex = gradeColour(colour);
  if (!hex) return "";
  const L = lum(hex);
  const dark = (L + 0.05) / (lum(BADGE_INK.dark) + 0.05);
  const light = 1.05 / (L + 0.05);
  return dark >= light ? BADGE_INK.dark : BADGE_INK.light;
}
