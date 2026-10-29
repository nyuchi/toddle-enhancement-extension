/**
 * Shapes, never data: the masking behind Toddle compatibility reports.
 *
 * A compatibility check says what Toddle's page looked like where a
 * feature relies on it: a React key's format, a class name, which fields
 * a GraphQL answer had. What it saw is masked here before it is kept,
 * shown or sent, so a report can never carry a student's name, an email, a
 * mark, a comment, an id or free text:
 *
 *  - every run of digits is `<digits>`, a UUID `<uuid>`, an email `<email>`,
 *    a hash-like run (letters and digits mixed) `<hash>`;
 *  - a word is kept only if it is a structural word: in the vocabulary
 *    below (assessment, evaluationStatus, RUBRIC…), or camelCase or
 *    PascalCase with two humps or more (StudentAlerts, gradebookTable).
 *    Any other word, a name above all, is `<word>` (`<WORD>` in capitals);
 *  - anything with a space in it is `<text>`: free text is never kept;
 *  - the result is bounded (80 characters, a few tokens) and made of a
 *    fixed alphabet only.
 *
 * Pure, and run again in the extension's world on anything the page world
 * says: what comes from Toddle's world is never trusted to be masked.
 * Tested hard in mask.test.ts, with names, emails and marks.
 */

/** Words a key, a class name or a path may keep as they are. */
const VOCABULARY = new Set(
  [
    "assessment",
    "assessments",
    "assignment",
    "assignments",
    "attendance",
    "dashboard",
    "student",
    "students",
    "staff",
    "teacher",
    "tool",
    "tools",
    "header",
    "cell",
    "cells",
    "column",
    "columns",
    "col",
    "row",
    "rows",
    "group",
    "groups",
    "leaf",
    "node",
    "nodes",
    "edges",
    "item",
    "items",
    "key",
    "id",
    "ids",
    "uid",
    "type",
    "data",
    "list",
    "table",
    "grid",
    "container",
    "wrapper",
    "text",
    "label",
    "title",
    "name",
    "value",
    "status",
    "evaluation",
    "learning",
    "goal",
    "goals",
    "rubric",
    "checklist",
    "score",
    "comment",
    "grade",
    "scale",
    "standard",
    "total",
    "platform",
    "gradebook",
    "courses",
    "course",
    "class",
    "classes",
    "profile",
    "overview",
    "settings",
    "homeroom",
    "journal",
    "school",
    "excusals",
    "excusal",
    "periods",
    "period",
    "tab",
    "tabs",
    "feed",
    "home",
    "avatar",
    "icon",
    "icons",
    "alerts",
    "alert",
    "flags",
    "flag",
    "popover",
    "relative",
    "filter",
    "th",
    "td",
    "tr",
    "div",
    "span",
    "gdg",
    "dvn",
    "scroller",
    "test",
    "button",
    "react",
    "fiber",
    "props",
    "missing",
    "added",
    "edge",
    "query",
    "field",
    "fields",
    "root",
    "with",
    "subtext",
    "details",
    "detail",
    "duration",
    "date",
    "nametext",
    "inner",
    "outer",
    "content",
    "body",
    "head",
    "main",
    "section",
    "info",
    "action",
    "actions",
    "menu",
    "modal",
    "card",
    "panel",
    "line",
    "base",
    "small",
    "large",
    "primary",
    "secondary",
    "enabled",
    "disabled",
    "hover",
    "selected",
    "active",
    "focus",
    "border",
    "color",
    "width",
    "height",
    "size",
    "left",
    "right",
    "top",
    "bottom",
    "view",
    "page",
    "app",
    "editor",
    "footer",
    "subtitle",
    "description",
    "count",
    "index",
    "order",
    "sort",
    "search",
    "select",
    "option",
    "options",
    "values",
    "labels",
    "entity",
    "entities",
    "map",
    "user",
    "users",
    "person",
    "people",
    "created",
    "updated",
    "at",
    "by",
    "in",
    "of",
    "on",
    "is",
    "has",
    "max",
    "min",
    "display",
    "sequence",
    "descriptor",
    "descriptors",
    "criteria",
    "criterias",
    "criterion",
    "response",
    "responses",
    "submitted",
    "evaluated",
    "assigned",
    "first",
    "last",
    "middle",
    "preferred",
    "content",
    "contents",
    "typename",
    "enrolled",
    "slot",
    "slots",
    "year",
    "day",
    "days",
    "time",
    "start",
    "end",
    "source",
    "email",
    "image",
    "abbreviation",
    "category",
    "homeroom",
    "subjects",
    "subject",
    "grades",
    "collaborator",
    "designation",
    "role",
    "learner",
    "benchmark",
    "benchmarks",
    "checklist",
    "remarks",
    "ratings",
    "element",
    "elements",
    "reason",
    "partial",
    "multiple",
    "single",
    "draggable",
    "sticky",
    "cursor",
    "pointer",
    "flex",
    "box",
    "next",
    "prev",
    "more",
    "less",
    "show",
    "hide",
    "hidden",
    "open",
    "close",
    "badge",
    "tag",
    "tags",
    "chip",
    "chips",
    "new",
    "surface",
    "decorative",
    "subtle",
    "blue",
    "interactive",
    "neutral",
    "semantic",
    "error",
    "success",
    "link",
    "font",
    "weight",
    "radius",
    "space",
    "elevation",
    "invalid",
    "adopted",
    "old",
    "v",
    "x",
  ].map((w) => w.toLowerCase()),
);

/** Toddle's enum words (tool types and the like), kept in capitals. */
const ENUMS = new Set([
  "RUBRIC",
  "CHECKLIST",
  "SCORE",
  "COMMENT",
  "GRADE",
  "SCALE",
  "STANDARD",
  "BASED",
  "GENERIC",
  "SINGLE",
  "POINT",
  "LEARNING",
  "GOAL",
  "GOALS",
  "TOOL",
  "ASSIGNMENT",
  "STUDENT",
  "COURSE",
  "STAFF",
  "ID",
  "UID",
  "LG",
  "ATL",
  "SA",
  "FA",
]);

export const MAX_TOKEN = 80;

/** What the masks themselves look like: masking a mask again keeps it. */
const MASKS = new Set(
  [
    "digits",
    "uuid",
    "email",
    "hash",
    "word",
    "WORD",
    "text",
    "x",
    "none",
    "empty",
    "long",
    "number",
    "deep",
    "tag",
  ].map((m) => `<${m}>`),
);

const EMAIL = /[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** One word (no delimiter in it), masked. */
function maskWord(w: string): string {
  if (!w) return "";
  if (/^\d+$/.test(w)) return "<digits>";
  /* letters and digits mixed: a hash, an id, a generated suffix */
  if (/\d/.test(w))
    return /^[A-Za-z]+\d+$/.test(w) &&
      VOCABULARY.has(w.replace(/\d+$/, "").toLowerCase())
      ? w.replace(/\d+$/, "") + "<digits>"
      : "<hash>";
  if (!/^[A-Za-z]+$/.test(w)) return "<x>";
  if (w.length > 40) return "<word>";
  if (VOCABULARY.has(w.toLowerCase()) && /^[a-z]+$|^[A-Z][a-z]+$/.test(w))
    return w;
  if (/^[A-Z]+$/.test(w)) return ENUMS.has(w) ? w : "<WORD>";
  /* camelCase or PascalCase: kept only when every hump is a structural
     word (StudentAlerts, evaluationStatus, AssessmentGradebookDataGrid);
     one unknown hump (a name run into a word) and the whole is <word> */
  const humps = w.match(/[A-Z]?[a-z]+/g) ?? [];
  if (
    humps.length >= 2 &&
    humps.join("") === w &&
    humps.slice(1).every((h) => /^[A-Z]/.test(h)) &&
    humps.every((h) => VOCABULARY.has(h.toLowerCase()))
  )
    return w;
  return "<word>";
}

/**
 * A string as its shape: a React key, a class name, a path segment, a
 * field name. Delimiters (`_ - : . / $ # [ ] ( ) , = @`) are kept; every
 * word between them goes through the rules above. Free text (a space in
 * it) is `<text>`. At most MAX_TOKEN characters, of a fixed alphabet.
 */
export function maskToken(v: unknown): string {
  if (typeof v === "number") return Number.isFinite(v) ? "<digits>" : "<x>";
  if (typeof v !== "string") return v == null ? "<none>" : "<x>";
  let s = v.trim();
  if (!s) return "<empty>";
  if (s.length > 400) return "<long>";
  /* free text: a sentence, a name with a space, a mark like "7 / 10" */
  if (/\s/.test(s)) return "<text>";
  s = s.replace(EMAIL, "\uE000").replace(UUID, "\uE001");
  const parts = s.split(/([_\-:./$#[\](),=@+]+)/);
  let out = "";
  for (const p of parts) {
    if (!p) continue;
    if (/^[_\-:./$#[\](),=@+]+$/.test(p)) {
      out += p.slice(0, 4);
      continue;
    }
    out += p
      .split(/(\uE000|\uE001|<[a-zA-Z]{1,8}>)/)
      .map((q) =>
        q === "\uE000"
          ? "<email>"
          : q === "\uE001"
            ? "<uuid>"
            : MASKS.has(q)
              ? q /* masked already: a mask is kept as it is */
              : maskWord(q),
      )
      .join("");
  }
  /* repeated masks read as one: <digits><digits> */
  out = out.replace(/(<[a-zA-Z]+>)(\1)+/g, "$1");
  if (out.length > MAX_TOKEN) out = out.slice(0, MAX_TOKEN - 1) + "…";
  return safe(out);
}

/** The fixed alphabet a mask is made of: anything else becomes `?`. */
function safe(s: string): string {
  return s.replace(/[^A-Za-z0-9<>_\-:./$#[\](),=@+…]/g, "?");
}

/** A CSS class name as its shape: Toddle's CSS-module suffixes
    (`StudentAlerts__container___t3X9a`) masked as `<hash>`. */
export function maskClass(v: unknown): string {
  if (typeof v !== "string") return maskToken(v);
  /* the CSS module's generated suffix, after its triple underscore */
  const m = /^(.*?___)([A-Za-z0-9_-]+)$/.exec(v.trim());
  if (m && m[1]) return maskToken(m[1].slice(0, -3)) + "___<hash>";
  return maskToken(v);
}

/** A page address as its pattern: the path only (never the query or the
    fragment, never the host), each segment masked: `/platform/<digits>/
    gradebook/assessments`. */
export function maskPath(v: unknown): string {
  if (typeof v !== "string") return "/";
  /* the path only: no scheme, no host, no query, no fragment */
  const path =
    v.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "").split(/[?#]/)[0] ?? "/";
  const segs = path
    .split("/")
    .filter(Boolean)
    .slice(0, 8)
    .map((seg) => {
      let s = seg;
      try {
        s = decodeURIComponent(seg);
      } catch {
        /* as it is */
      }
      return maskToken(s);
    });
  return safe("/" + segs.join("/")).slice(0, 160);
}

/** What a DOM element looks like, as a shape: its tag, its classes
    masked (four at most) and how many children it has. Never its text,
    its attributes' values or its id. */
export interface DomShape {
  tag: string;
  cls: string[];
  kids: number;
}

export function domShape(el: Element | null | undefined): DomShape | null {
  if (!el || typeof el.tagName !== "string") return null;
  const tag = /^[a-z][a-z0-9-]{0,20}$/i.test(el.tagName)
    ? el.tagName.toLowerCase()
    : "<tag>";
  const raw =
    typeof el.className === "string"
      ? el.className
      : (el.getAttribute?.("class") ?? "");
  const cls = raw.split(/\s+/).filter(Boolean).slice(0, 4).map(maskClass);
  return { tag: safe(tag), cls, kids: Math.min(el.children?.length ?? 0, 999) };
}

/** The field names an object has, masked (an object keyed by ids gives
    `<digits>`), sorted, deduplicated, at most `max`. Never a value. */
export function fieldNames(v: unknown, max = 40): string[] {
  if (!v || typeof v !== "object" || Array.isArray(v)) return [];
  return [...new Set(Object.keys(v).map(maskToken))].sort().slice(0, max);
}

/** A GraphQL answer against the fields a feature reads: which expected
    field names are missing and which unexpected ones were added, as
    names only. Pure. */
export function fieldDiff(
  expected: readonly string[],
  observed: unknown,
): { missing: string[]; added: string[] } {
  const seen = new Set(
    observed && typeof observed === "object" && !Array.isArray(observed)
      ? Object.keys(observed)
      : [],
  );
  const want = new Set(expected);
  return {
    missing: expected.filter((f) => !seen.has(f)).map(maskToken),
    added: [...seen]
      .filter((f) => !want.has(f))
      .map(maskToken)
      .sort()
      .slice(0, 20),
  };
}

/** What Toddle's GraphQL said when it refused a field: the field's and
    the type's names, as Toddle's error message names them ("Cannot query
    field \"x\" on type \"Y\"."). Nothing else of the message is kept. */
export function refusedFields(
  errors: unknown,
): { field: string; type: string }[] {
  const out: { field: string; type: string }[] = [];
  for (const e of Array.isArray(errors) ? errors.slice(0, 10) : []) {
    const msg =
      e && typeof e === "object" ? (e as { message?: unknown }).message : null;
    if (typeof msg !== "string") continue;
    const m =
      /Cannot query field "([A-Za-z_][A-Za-z0-9_]{0,60})" on type "([A-Za-z_][A-Za-z0-9_]{0,60})"/.exec(
        msg,
      );
    if (m) out.push({ field: maskToken(m[1]), type: maskToken(m[2]) });
  }
  return out;
}

/** Any shape a check reports, cleaned again: plain objects, arrays,
    strings (masked), small integers and booleans only, bounded in depth
    and size. Run on everything before it is kept or sent. */
export type ShapeValue =
  | string
  | number
  | boolean
  | null
  | ShapeValue[]
  | { [k: string]: ShapeValue };

export function cleanShape(v: unknown, depth = 0): ShapeValue {
  if (depth > 4) return "<deep>";
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean") return v;
  if (typeof v === "number")
    /* counts only: a small whole number; anything else could be a mark */
    return Number.isInteger(v) && v >= 0 && v <= 9999 ? v : "<number>";
  if (typeof v === "string") return maskToken(v);
  if (Array.isArray(v))
    return v.slice(0, 12).map((x) => cleanShape(x, depth + 1));
  if (typeof v === "object") {
    const out: { [k: string]: ShapeValue } = {};
    for (const k of Object.keys(v).slice(0, 16)) {
      const key = /^[a-z][a-zA-Z]{0,15}$/.test(k) ? k : maskToken(k);
      out[key] = cleanShape((v as Record<string, unknown>)[k], depth + 1);
    }
    return out;
  }
  return "<x>";
}
