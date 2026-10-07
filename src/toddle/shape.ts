/**
 * Toddle's own icons, as plain shapes. The page half
 * (src/page-world/student-sidebar.js iconShape) reads them from Toddle's icon module
 * and keeps only SVG drawing elements and literal drawing attributes; it
 * shares Toddle's world, so what it sends is checked again here, to the
 * same rules, before the sidebar draws it (icons.tsx). Nothing is ever
 * parsed as markup: React creates each element itself. Pure, tested in
 * shape.test.ts.
 */

/** Which of Toddle's icons each of the sidebar's buttons uses, by the names
    Toddle exports them under (the first it has). */
export const TODDLE_ICONS = {
  close: ["CloseOutlined"],
  /* the icon of the profile button in Toddle's own student popover */
  profile: ["ProfileOutlined", "UserProfileOutlined"],
  message: ["ChatTextOutlined", "ChatOutlined"],
  mail: ["EnvelopePlainOutlined", "EmailOutlined"],
  copy: ["CopyOutlined"],
  people: ["MultipleUsersOutlined"],
  eye: ["EyeOutlined"],
  eyeOff: ["EyeSlashOutlined", "EyeHiddenOutlined"],
} as const;

export type IconRole = keyof typeof TODDLE_ICONS;

const TAGS = [
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
] as const;
export type SvgTag = (typeof TAGS)[number];

/** SVG attribute (as the page half names it) -> React's prop name. */
export const ATTRS: Readonly<Record<string, string>> = {
  viewBox: "viewBox",
  d: "d",
  fill: "fill",
  "fill-rule": "fillRule",
  "clip-rule": "clipRule",
  stroke: "stroke",
  "stroke-width": "strokeWidth",
  "stroke-linecap": "strokeLinecap",
  "stroke-linejoin": "strokeLinejoin",
  cx: "cx",
  cy: "cy",
  r: "r",
  rx: "rx",
  ry: "ry",
  x: "x",
  y: "y",
  x1: "x1",
  y1: "y1",
  x2: "x2",
  y2: "y2",
  width: "width",
  height: "height",
  points: "points",
  transform: "transform",
  opacity: "opacity",
};

export interface Shape {
  tag: SvgTag;
  /* React prop name -> value */
  attrs: Record<string, string>;
  children: Shape[];
}

/** Toddle's icons by role, as far as the page has them; null until found. */
export type Icons = Partial<Record<IconRole, ToddleIcon>> | null;

export interface ToddleIcon {
  /* the name Toddle exports it under */
  name: string;
  shape: Shape;
}

/** One attribute value, or null: plain drawing values only, never a
    reference (url(), a script) or markup. A colour becomes currentColor,
    so the icon takes the sidebar's colour. */
export function svgValue(attr: string, v: unknown): string | null {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : null;
  if (typeof v !== "string" || v.length > 4000) return null;
  if (/url\(|script:|[<>"&\\]/i.test(v)) return null;
  if (attr === "fill" || attr === "stroke")
    return v === "none" ? "none" : "currentColor";
  return v;
}

/** The most elements one shape may have in all. Depth and width alone do
    not bound it: the same child listed many times at every level would. */
export const MAX_SHAPE_NODES = 2000;

/** A shape from the page, checked: SVG drawing elements and attributes
    only, bounded in depth, width and total size. null when it is anything
    else; children past the size budget are dropped. */
export function cleanShape(
  v: unknown,
  depth = 0,
  budget: { left: number } = { left: MAX_SHAPE_NODES },
): Shape | null {
  if (depth > 16 || !v || typeof v !== "object" || Array.isArray(v))
    return null;
  if (budget.left <= 0) return null;
  budget.left--;
  const o = v as { tag?: unknown; attrs?: unknown; children?: unknown };
  if (typeof o.tag !== "string" || !(TAGS as readonly string[]).includes(o.tag))
    return null;
  const attrs: Record<string, string> = {};
  if (o.attrs && typeof o.attrs === "object")
    for (const [k, raw] of Object.entries(o.attrs as Record<string, unknown>)) {
      if (!Object.prototype.hasOwnProperty.call(ATTRS, k)) continue;
      const value = svgValue(k, raw);
      if (value !== null) attrs[ATTRS[k]!] = value;
    }
  const children: Shape[] = [];
  if (Array.isArray(o.children))
    for (const c of o.children.slice(0, 64)) {
      if (budget.left <= 0) break;
      const s = cleanShape(c, depth + 1, budget);
      if (s) children.push(s);
    }
  return { tag: o.tag as SvgTag, attrs, children };
}

/** One role's icon from the page: a name Toddle uses for that role, and an
    <svg> with something in it. null otherwise. */
export function cleanIcon(role: string, v: unknown): ToddleIcon | null {
  if (!Object.prototype.hasOwnProperty.call(TODDLE_ICONS, role)) return null;
  if (!v || typeof v !== "object") return null;
  const { name, shape } = v as { name?: unknown; shape?: unknown };
  const names: readonly string[] = TODDLE_ICONS[role as IconRole];
  if (typeof name !== "string" || !names.includes(name)) return null;
  const s = cleanShape(shape);
  if (!s || s.tag !== "svg" || !s.children.length) return null;
  return { name, shape: s };
}
