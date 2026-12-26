/**
 * One assessment, as Toddle answers getAssignmentBasicDetails, read into columns (ported
 * from src/content.js unchanged in behaviour).
 *
 * Every descriptor, rubric level, grade scale, score maximum and colour comes
 * from Toddle's answer, per assessment: nothing here names any school's
 * scheme. Short cell texts are only made to fit (short()), never invented.
 * Toddle's rich text is read as text in an inert document (textFromHtml).
 */
import { asText, gradeColour, textFromHtml } from "./core";

/* ---------- labels ---------- */

/** The type of each task, worded exactly as Toddle words it (its own
    English strings). Toddle keeps this in the content's `assessmentType`. */
const TYPE_LABELS: Readonly<Record<string, string>> = {
  SA: "Summative assessment",
  FA: "Formative assessment",
  le: "Learning experience",
  QT: "Quick task",
  worksheet: "Worksheet",
};
/** The filter's own labels: task types, and the two kinds of assessment. */
export const TASK_LABELS: Readonly<Record<string, string>> = {
  assessment: "Assessment",
  le: "Learning experience",
  QT: "Quick task",
  worksheet: "Worksheet",
};
export const KIND_LABELS: Readonly<Record<string, string>> = {
  summative: "Summative",
  formative: "Formative",
};

const own = <T>(map: Readonly<Record<string, T>>, k: unknown): T | undefined =>
  typeof k === "string" && Object.hasOwn(map, k) ? map[k] : undefined;

export function typeLabel(v: unknown): string {
  const known = own(TYPE_LABELS, v);
  if (known) return known;
  if (!v) return "Other";
  /* A type Toddle adds later: "PROJECT_TASK" reads "Project task". */
  const s = asText(v).replace(/[_-]+/g, " ").toLowerCase().trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Tool types this extension expands, with a display name and column width. */
export const TOOLS: Readonly<Record<string, { label: string; w: number }>> = {
  STANDARD_BASED_RUBRIC: { label: "Standards-based rubric", w: 92 },
  SCORE_BASED_RUBRIC: { label: "Score-based rubric", w: 92 },
  RUBRIC: { label: "Rubric", w: 100 },
  SINGLE_POINT_RUBRIC: { label: "Single-point rubric", w: 110 },
  CHECKLIST: { label: "Checklist", w: 92 },
  SCORE: { label: "Score", w: 80 },
  COMMENT: { label: "Comment", w: 170 },
  GRADE_SCALE_TOOL: { label: "Grade", w: 84 },
  STANDARD_TOOL: { label: "Standards", w: 92 },
  LEARNING_GOAL_TOOL: { label: "Learning goals", w: 92 },
  LEARNING_GOALS: { label: "Learning goals", w: 92 },
};

export function toolLabel(t: unknown): string {
  return own(TOOLS, t)?.label || asText(t);
}
export function toolWidth(t: unknown): number {
  return own(TOOLS, t)?.w || 92;
}
export function isKnownTool(t: unknown): boolean {
  return !!own(TOOLS, t);
}

/* ---------- text ---------- */

export const DASH = "–";

/** Many schools prefix a standard's label with its own code in brackets,
    "(ABC.1.2) Uses evidence…": where they do, the code is the column
    heading. Where not, the label is used as it is. */
export function codeOf(label: unknown): string {
  const s = typeof label === "string" ? label : "";
  const m = /^\s*\(([^)]{1,24})\)/.exec(s);
  return m ? m[1]! : s;
}

/** Short text for a cell: whatever a school calls its levels, made to fit.
    A long level of two to five words becomes its initials; anything else
    long is cut. No scale or abbreviation is defined here. */
export function short(value: unknown, n = 12): string {
  const s = asText(value).replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const w = s.split(" ");
  if (w.length > 1 && w.length <= 5)
    return w.map((x) => x.charAt(0).toUpperCase()).join("");
  return s.slice(0, n - 1) + "…";
}

export function clip(value: unknown, n: number): string {
  const s = asText(value).replace(/\s+/g, " ").trim();
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

function yesNo(label: unknown): string | null {
  const l = asText(label).trim().toLowerCase();
  if (/^(yes|y|true|done|complete|completed|met|achieved|present)$/.test(l))
    return "✓";
  if (/^(no|n|false|not done|incomplete|not met|not yet|absent)$/.test(l))
    return "✗";
  return null;
}

/* ---------- what parse() makes ---------- */

export interface Cell {
  /** what the cell shows */
  t: string;
  /** a grade-scale colour from Toddle, made safe (gradeColour) */
  badge?: string;
  /** CSV: Value */
  value: string;
  /** CSV: Value label */
  label: string;
  tip: string;
}

export interface Column {
  key: string;
  code: string;
  label: string;
  cells: Record<string, Cell>;
  /** How this column is saved, when it can be (issue 208): the tool cell
      or the score, and the choices. Absent: read only. */
  edit?: ColumnEdit;
  /** Each student's current value as it is saved: a level's id, or a
      score; absent when the cell is empty. */
  raw?: Record<string, string>;
}

/** One choice in a column's drop-down: a rubric level, a checklist option
    or a single-point column, worded and coloured as Toddle shows it. */
export interface EditOption {
  /** the tool response's columnId */
  id: string;
  label: string;
  abbr: string;
  colour?: string;
  /** the grade scale value behind it, for the linked standard's rating */
  valueId?: string;
}

/** What it takes to save one column, from the assessment itself. */
export type ColumnEdit =
  | {
      kind: "level";
      toolType: string;
      /** assessmentToolId: the tool item's own id */
      toolId: string;
      /** the criterion, indicator, item or standard */
      rowId: string;
      options: EditOption[];
      /** a standards-based rubric also rates its criterion's standard */
      standard?: { elementId: string; setId: string };
    }
  | { kind: "score"; max: string };

export interface Group {
  /** the Toddle column-id suffix after __evaluationStatus__ */
  anchor: string;
  toolType: string;
  title: string;
  cols: Column[];
}

export interface Student {
  /** the student's key: email, else student ID, else "id:<id>" */
  email: string;
  /** Toddle's own ids, for a save: the student, and their copy of the
      assessment (the student assignment) */
  studentId?: string;
  parentId?: string;
  addr: string;
  first: string;
  last: string;
  sourceId: string;
  /** Toddle's own id for the student, as "id:<id>": a row's tooltip
      gives it when the name shows neither email nor student ID */
  toddleId?: string;
}

export interface Assessment {
  error: string | null;
  groups: Group[];
  status: Record<string, string>;
  students: Student[];
  skipped: string[];
  assessmentType?: string;
}

export function failed(error: string): Assessment {
  return { error, groups: [], status: dict(), students: [], skipped: [] };
}

/* Toddle's answer is untrusted input: read through these, never assumed. */
type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";

/* Keys come from Toddle's answer: maps without a prototype, so no id can
   reach one ("__proto__", "constructor"). */
const dict = <T>(): Record<string, T> =>
  Object.create(null) as Record<string, T>;

function sorted(list: unknown): Json[] {
  const seq = (x: Json) => Number(x.displaySequence) || 0;
  return arr(list)
    .slice()
    .sort((a, b) => seq(a) - seq(b));
}

interface Item {
  key: string;
  id?: string;
  entityId?: string;
  code: string;
  label: string;
}

interface Row {
  col: string;
  text: string;
}

/**
 * Read one assessment. `aid` is its id; `lgUids` the learning-goal field
 * ids, in order (queries.js LG_UIDS); `Parser` the browser's DOMParser.
 * Returns the columns, and each student's other keys (student ID, address)
 * for the grid's rows: the canvas shows one or the other under a name.
 */
export function parseAssessment(
  aid: string,
  nodeIn: unknown,
  lgUids: readonly string[],
  Parser: (new () => DOMParser) | undefined,
): { data: Assessment; alias: Record<string, string> } {
  const node = obj(nodeIn);
  const content = obj(node.content);
  const alias = dict<string>();
  const stripHtml = (s: unknown) => textFromHtml(s, Parser);
  const out: Assessment = {
    error: null,
    groups: [],
    status: dict<string>(),
    students: [],
    skipped: [],
    assessmentType: str(obj(content.assessmentType).value),
  };

  const resp = dict<Record<string, Record<string, Row>>>();
  const ratings = dict<Json[]>();
  const remarks = dict<Json[]>();
  for (const s of arr(node.assignedStudents)) {
    /* Each student's key: their email, or, for a student without one,
       their student ID. Toddle's grid shows one or the other under the
       name (a school setting), and the hook matches rows by it. */
    const st = obj(s.student);
    const addr = str(st.email).trim().toLowerCase();
    const sid = str(st.sourceId).trim().toLowerCase();
    const tid = str(st.id) ? "id:" + str(st.id) : "";
    const email = addr || sid || tid;
    if (!email) continue;
    if (sid) alias[sid] = email;
    if (addr) alias[addr] = email;
    if (tid) alias[tid] = email;
    out.students.push({
      email,
      addr,
      first: str(st.firstName),
      last: str(st.lastName),
      sourceId: str(st.sourceId),
      ...(tid ? { toddleId: tid } : {}),
      ...(str(st.id) ? { studentId: str(st.id) } : {}),
      ...(str(s.id) ? { parentId: str(s.id) } : {}),
    });
    out.status[email] = str(s.status);
    const byTool = dict<Record<string, Row>>();
    for (const t of arr(s.toolResponses)) {
      const tid = str(t.toolId);
      const rows = (byTool[tid] ??= dict<Row>());
      for (const r of arr(t.toolResponses)) {
        if (r.isDeleted) continue;
        rows[str(r.rowId)] = {
          col: str(r.columnId),
          text: str(r.subjectiveResponse),
        };
      }
    }
    resp[email] = byTool;
    ratings[email] = arr(s.ibPYPElementRatings).filter((r) => !r.isDeleted);
    remarks[email] = arr(s.elementRemarks).filter((r) => !r.isDeleted);
  }
  const rowsFor = (email: string, toolId: string): Record<string, Row> =>
    resp[email]?.[toolId] ?? {};
  const anyRow = (email: string, toolId: string): Row | null => {
    const rows = rowsFor(email, toolId);
    const k = Object.keys(rows);
    return k.length ? rows[k[0]!]! : null;
  };

  function group(
    anchor: string,
    toolType: string,
    title: string,
    items: Item[],
    valueFn: (it: Item, email: string) => Cell | null,
    editFn?: (it: Item) => ColumnEdit | undefined,
    rawFn?: (it: Item, email: string) => string,
  ) {
    const cols = items.map((it): Column => {
      const cells = dict<Cell>();
      const raw = dict<string>();
      for (const s of out.students) {
        const v = valueFn(it, s.email);
        if (v && v.t !== "" && v.t != null) cells[s.email] = v;
        const r = rawFn ? rawFn(it, s.email) : "";
        if (r) raw[s.email] = r;
      }
      const edit = editFn?.(it);
      const code = String(it.code ?? "")
        .replace(/\s+/g, " ")
        .trim();
      const label =
        String(it.label || "")
          .replace(/\s+/g, " ")
          .trim() || code;
      return {
        key: aid + "_" + it.key,
        code,
        label,
        cells,
        ...(edit ? { edit, raw } : {}),
      };
    });
    if (cols.length)
      out.groups.push({
        anchor,
        toolType,
        title: title || toolLabel(toolType),
        cols,
      });
    else out.skipped.push(toolType + " (no items)");
  }

  function ratingCell(r: Json): Cell | null {
    const a = r.academicCriteriaValue ? obj(r.academicCriteriaValue) : null;
    if (a)
      return {
        t: short(str(a.abbreviation) || str(a.label)),
        value: str(a.abbreviation) || str(a.label),
        label: str(a.label),
        tip: str(a.label) || str(a.abbreviation),
      };
    const v = str(r.value);
    if (r.value != null && v !== "")
      return { t: short(v), value: v, label: v, tip: v };
    return null;
  }

  for (const e of arr(obj(content.assessmentTools).edges)) {
    const n = obj(e.node);
    const type = str(n.assessmentToolType);
    const item = obj(n.assessmentToolItem);
    const anchor = str(n.id);
    const toolId = str(item.id) || anchor.split("_")[0] || "";
    const tkey = toolId;

    if (type === "STANDARD_BASED_RUBRIC" || type === "SCORE_BASED_RUBRIC") {
      const crits = Array.isArray(item.standardRubricCriterias)
        ? item.standardRubricCriterias
        : item.genericRubricCriterias;
      const desc = dict<{
        abbr: string;
        name: string;
        colour: string;
        desc: string;
        score: string;
      }>();
      /* each criterion's levels, in order, and its standard: for a save */
      const levelsOf = dict<EditOption[]>();
      const standardOf = dict<string>();
      const setId = str(obj(item.gradeScale).id);
      const items: Item[] = sorted(crits).map((c) => {
        const list = Array.isArray(c.standardRubricDescriptors)
          ? c.standardRubricDescriptors
          : c.descriptors;
        const opts: EditOption[] = [];
        for (const d of sorted(list)) {
          const g = obj(d.gradeScaleValue);
          desc[str(d.id)] = {
            abbr: str(g.abbreviation) || str(d.label) || str(g.label) || "?",
            name: str(g.label) || str(d.label),
            colour: gradeColour(g.color),
            desc: str(d.description),
            score: d.score == null ? "" : str(d.score),
          };
          if (str(d.id))
            opts.push({
              id: str(d.id),
              label: desc[str(d.id)]!.name || desc[str(d.id)]!.abbr,
              abbr: desc[str(d.id)]!.abbr,
              ...(desc[str(d.id)]!.colour
                ? { colour: desc[str(d.id)]!.colour }
                : {}),
              ...(str(g.id) ? { valueId: str(g.id) } : {}),
            });
        }
        levelsOf[str(c.id)] = opts;
        const std = obj(c.standard ?? c.benchmark);
        if (str(obj(c.standard).id))
          standardOf[str(c.id)] = str(obj(c.standard).id);
        return {
          key: tkey + "_" + str(c.id),
          id: str(c.id),
          code: str(std.code) || codeOf(c.label) || "Criterion",
          label: str(std.label) || str(c.label),
        };
      });
      group(
        anchor,
        type,
        str(item.label),
        items,
        (it, email) => {
          const r = rowsFor(email, toolId)[it.id ?? ""];
          const d = r ? desc[r.col] : undefined;
          if (!d) return null;
          const scored = type === "SCORE_BASED_RUBRIC" && d.score !== "";
          return {
            t: scored ? d.score : short(d.abbr),
            badge: d.colour,
            value: scored ? d.score : d.abbr,
            label: d.name || d.abbr,
            tip:
              (scored ? d.score + " · " : "") +
              (d.name || d.abbr) +
              (d.desc ? "\n" + d.desc : ""),
          };
        },
        /* a standards-based rubric is saved as Toddle saves it: the level,
         and its standard's rating with the same grade scale value. A
         score-based rubric (issue 210) saves the level only, the one tool
         response a generic rubric saves too: no standard's rating is
         written for it, and its cells show the level's score, so a change
         not saved yet does too. */
        (it) => {
          if (!it.id || !toolId) return;
          const options = levelsOf[it.id] ?? [];
          if (!options.length) return;
          if (type === "SCORE_BASED_RUBRIC")
            return {
              kind: "level",
              toolType: type,
              toolId,
              rowId: it.id,
              options: options.map((o) => {
                const score = desc[o.id]?.score ?? "";
                return score === "" ? o : { ...o, abbr: score };
              }),
            };
          const elementId = standardOf[it.id];
          return {
            kind: "level",
            toolType: type,
            toolId,
            rowId: it.id,
            options,
            ...(elementId && setId ? { standard: { elementId, setId } } : {}),
          };
        },
        (it, email) => rowsFor(email, toolId)[it.id ?? ""]?.col ?? "",
      );
      continue;
    }

    if (type === "RUBRIC") {
      const levels = dict<string>();
      for (const c of arr(item.criterias)) levels[str(c.id)] = str(c.label);
      const cellText = dict<string>();
      for (const d of arr(item.descriptors)) {
        const crit = obj(d.criteria);
        const ind = obj(d.indicator);
        if (d.criteria && d.indicator)
          cellText[str(ind.id) + "|" + str(crit.id)] = stripHtml(d.label);
      }
      const items: Item[] = sorted(item.indicators).map((ind) => ({
        key: tkey + "_" + str(ind.id),
        id: str(ind.id),
        code: codeOf(ind.label) || "Criterion",
        label: str(ind.label),
      }));
      group(
        anchor,
        type,
        str(item.title),
        items,
        (it, email) => {
          const r = rowsFor(email, toolId)[it.id ?? ""];
          if (!r || !Object.hasOwn(levels, r.col)) return null;
          const lv = levels[r.col]!;
          const dt = cellText[(it.id ?? "") + "|" + r.col];
          return {
            t: short(lv),
            value: lv,
            label: lv,
            tip: lv + (dt ? "\n" + dt : "") + (r.text ? "\n" + r.text : ""),
          };
        },
        (it) => {
          const options = sorted(item.criterias)
            .filter((c) => str(c.id))
            .map((c) => ({
              id: str(c.id),
              label: str(c.label),
              abbr: short(str(c.label)),
            }));
          return it.id && toolId && options.length
            ? { kind: "level", toolType: type, toolId, rowId: it.id, options }
            : undefined;
        },
        (it, email) => rowsFor(email, toolId)[it.id ?? ""]?.col ?? "",
      );
      continue;
    }

    if (type === "SINGLE_POINT_RUBRIC") {
      const spCols = dict<Json>();
      for (const c of arr(item.criterias)) spCols[str(c.id)] = c;
      const items: Item[] = sorted(item.standards).map((st) => ({
        key: tkey + "_" + str(st.id),
        id: str(st.id),
        code: codeOf(st.title) || "Criterion",
        label:
          str(st.title) + (str(st.subTitle) ? " — " + str(st.subTitle) : ""),
      }));
      group(
        anchor,
        type,
        str(item.title),
        items,
        (it, email) => {
          const r = rowsFor(email, toolId)[it.id ?? ""];
          if (!r) return null;
          const c = Object.hasOwn(spCols, r.col) ? spCols[r.col]! : {};
          const lv = str(c.title);
          const text = stripHtml(r.text);
          if (!lv && !text) return null;
          return {
            t: short(lv || text, 14),
            value: text || lv,
            label: lv,
            tip: (lv ? lv : "") + (text ? (lv ? "\n" : "") + text : ""),
          };
        },
        (it) => {
          /* its columns (the standard column holds the criterion's words,
           not a mark) */
          const options = arr(item.criterias)
            .filter((c) => str(c.id) && c.isCriteriaStandardColumn !== true)
            .map((c) => ({
              id: str(c.id),
              label: str(c.title),
              abbr: short(str(c.title)),
            }));
          return it.id && toolId && options.length
            ? { kind: "level", toolType: type, toolId, rowId: it.id, options }
            : undefined;
        },
        (it, email) => rowsFor(email, toolId)[it.id ?? ""]?.col ?? "",
      );
      continue;
    }

    if (type === "CHECKLIST") {
      const opts = dict<string>();
      for (const o of arr(item.checklistOptionItems))
        opts[str(o.id)] = str(o.label);
      const items: Item[] = sorted(item.checklistItems).map((ci) => ({
        key: tkey + "_" + str(ci.id),
        id: str(ci.id),
        code: str(ci.label) || "Item",
        label: str(ci.label),
      }));
      group(
        anchor,
        type,
        str(item.title),
        items,
        (it, email) => {
          const r = rowsFor(email, toolId)[it.id ?? ""];
          if (!r || !Object.hasOwn(opts, r.col)) return null;
          const lab = opts[r.col]!;
          return {
            t: yesNo(lab) || short(lab),
            value: lab,
            label: lab,
            tip: lab,
          };
        },
        (it) => {
          const options = sorted(item.checklistOptionItems)
            .filter((o) => str(o.id))
            .map((o) => ({
              id: str(o.id),
              label: str(o.label),
              abbr: yesNo(o.label) || short(str(o.label)),
            }));
          return it.id && toolId && options.length
            ? { kind: "level", toolType: type, toolId, rowId: it.id, options }
            : undefined;
        },
        (it, email) => rowsFor(email, toolId)[it.id ?? ""]?.col ?? "",
      );
      continue;
    }

    if (type === "SCORE") {
      const maxRaw = obj(item.scoreToolData).maxScore;
      const max = maxRaw ? str(maxRaw) : "";
      const scoreCode = max ? "Score /" + max : "Score";
      group(
        anchor,
        type,
        "",
        [{ key: tkey + "_v", code: scoreCode, label: scoreCode }],
        (_it, email) => {
          let sc: string | null = null;
          for (const r of ratings[email] ?? [])
            if (
              r.ibPYPElementType === "SCORE" &&
              r.value != null &&
              str(r.value) !== ""
            )
              sc = str(r.value);
          if (sc == null) {
            const r0 = anyRow(email, toolId);
            if (r0?.text) sc = r0.text;
          }
          if (sc == null) return null;
          const t = max ? sc + "/" + max : sc;
          return { t, value: sc, label: t, tip: "Score " + t };
        },
        () => ({ kind: "score", max }),
        (_it, email) => {
          let sc = "";
          for (const r of ratings[email] ?? [])
            if (r.ibPYPElementType === "SCORE" && r.value != null)
              sc = str(r.value);
          return sc;
        },
      );
      continue;
    }

    if (type === "COMMENT") {
      group(
        anchor,
        type,
        "",
        [{ key: tkey + "_v", code: "Comment", label: "Comment" }],
        (_it, email) => {
          const r0 = anyRow(email, toolId);
          let text = r0?.text ? stripHtml(r0.text) : "";
          if (!text)
            for (const m of remarks[email] ?? [])
              if (
                !text &&
                m.ibPYPElementType === "STUDENT_ASSIGNMENT" &&
                str(m.message)
              )
                text = stripHtml(m.message);
          text = text.trim();
          if (!text) return null;
          return { t: clip(text, 26), value: text, label: "", tip: text };
        },
      );
      continue;
    }

    if (type === "GRADE_SCALE_TOOL") {
      const gsv = dict<Json>();
      const fromDetail = obj(
        obj(item.gradeScaleToolData).gradeScaleEntityDetail,
      ).gradeScaleValues;
      const vals = Array.isArray(fromDetail)
        ? fromDetail
        : item.gradeScaleValues;
      for (const v of arr(vals)) gsv[str(v.id)] = v;
      group(
        anchor,
        type,
        "",
        [{ key: tkey + "_v", code: "Grade", label: "Grade" }],
        (_it, email) => {
          let v: Json | null = null;
          const r0 = anyRow(email, toolId);
          if (r0 && Object.hasOwn(gsv, r0.col)) v = gsv[r0.col]!;
          if (!v)
            for (const r of ratings[email] ?? []) {
              if (v || !/GRADE/i.test(str(r.ibPYPElementType))) continue;
              if (r.academicCriteriaValue) v = obj(r.academicCriteriaValue);
              else if (Object.hasOwn(gsv, str(r.value))) v = gsv[str(r.value)]!;
              else if (r.value != null && str(r.value) !== "")
                v = { label: str(r.value) };
            }
          if (!v && r0?.text) v = { label: r0.text };
          if (!v) return null;
          const lab = str(v.label) || str(v.abbreviation);
          return {
            t: short(str(v.abbreviation) || lab),
            badge: gradeColour(v.color),
            value: str(v.abbreviation) || lab,
            label: lab,
            tip: lab,
          };
        },
      );
      continue;
    }

    if (type === "STANDARD_TOOL" || type === "LEARNING_GOAL_TOOL") {
      const items: Item[] = sorted(item.toolData).map((td) => {
        const st = obj(td.standard ?? td.benchmark);
        return {
          key: tkey + "_" + str(td.id),
          id: str(td.id),
          entityId: str(td.entityId),
          code: str(st.code) || codeOf(st.label) || "Goal",
          label: str(st.label),
        };
      });
      group(anchor, type, str(item.label), items, (it, email) => {
        const rows = rowsFor(email, toolId);
        const r = rows[it.id ?? ""] ?? rows[it.entityId ?? ""];
        let v: Json | null = null;
        for (const x of ratings[email] ?? []) {
          const el = str(x.ibPYPElementId);
          if (!v && el && (el === it.entityId || el === it.id)) v = x;
        }
        if (v) return ratingCell(v);
        if (r && (r.text || r.col))
          return {
            t: short(r.text || DASH),
            value: r.text,
            label: r.text,
            tip: r.text,
          };
        return null;
      });
      continue;
    }

    out.skipped.push(type || "UNKNOWN");
  }

  /* Learning goals are not an assessment tool: the goals come from the
     assessment's planner fields, ratings from ibPYPElementRatings. */
  if (content.isLearningGoalsEvaluationEnabled) {
    const goals: Item[] = [];
    const seen = new Set<string>();
    const rank = (f: Json) => lgUids.indexOf(str(f.uid));
    for (const f of arr(content.fields)
      .slice()
      .sort((x, y) => rank(x) - rank(y))) {
      // standards before ATLs
      const t = obj(f.resolvedMinimalTree);
      const list = t.nodes ?? t.benchmarks ?? t.atls ?? t.learnerProfiles;
      for (const g of sorted(list)) {
        const id = str(g.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        goals.push({
          key: "lg_" + id,
          id,
          code: str(g.code) || codeOf(g.label) || "Goal",
          label: str(g.label) || str(g.code),
        });
      }
    }
    if (goals.length)
      group(
        "learningGoals",
        "LEARNING_GOALS",
        "Learning goals",
        goals,
        (it, email) => {
          let v: Json | null = null;
          for (const x of ratings[email] ?? [])
            if (str(x.ibPYPElementId) === it.id) v = x;
          return v ? ratingCell(v) : null;
        },
      );
    else out.skipped.push("LEARNING_GOALS (no goals found)");
  }
  return { data: out, alias };
}
