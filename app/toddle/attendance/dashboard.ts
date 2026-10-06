/**
 * The Attendance dashboard's Students tab, as Toddle draws it: the one
 * place that knows its markup.
 *
 * Each row's first cells hold the avatar (the "Show profile details" element)
 * and, beside it, the name with Toddle's own line under it ("Biology 1+3
 * more"). The column headers carry the blocks' times. CSS-module hashes
 * change per release, so classes are matched on their stable prefix.
 *
 * What the extension changes on Toddle's own elements, and nothing else: an
 * attribute that hides Toddle's line while ours stands in for it (never
 * removed, still there on hover), and classes that draw a border round the
 * current block's column (a border, not a fill: Toddle's attendance colours
 * stay as they are). The rules for both are one stylesheet.
 */
import { type TimeRange, parseTimeRange } from "./blocks";

/** A row's avatar and name, side by side. */
export const DASH =
  '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
const TRIGGER = '[aria-label^="Show profile details for"]';
/** Our hosts, to tell them apart from Toddle's own children. */
const OURS = '[data-tee-feature="attendance-now"]';

const HIDDEN_ATTR = "data-tee-sub";
const NOW_COL = "tee-now-col";
const NOW_TOP = "tee-now-top";
const NOW_BOTTOM = "tee-now-bottom";
const STYLE_ID = "tee-attendance-style";

export function dashRows(doc: ParentNode = document): HTMLElement[] {
  return [...doc.querySelectorAll<HTMLElement>(DASH)];
}

/** The avatar's label ("Show profile details for Moyo, Alex"): which row
    this is, as the page-world half names it. */
export function rowLabel(container: Element): string {
  return (
    container.querySelector(TRIGGER)?.getAttribute("aria-label") ?? ""
  ).slice(0, 300);
}

export interface NameBox {
  /** Toddle's name and line, where our lines go. */
  box: HTMLElement;
  /** Toddle's own line under the name. */
  theirs: HTMLElement;
}

/** Where a row's lines go: the box beside the avatar, holding the name
    and, last, Toddle's line. null when Toddle's line is not there. */
export function nameBox(container: Element): NameBox | null {
  const box = container.children[1];
  if (!(box instanceof HTMLElement)) return null;
  const kids = [...box.children].filter((k) => !k.matches(OURS));
  const theirs = kids.length > 1 ? kids[kids.length - 1] : null;
  return theirs instanceof HTMLElement ? { box, theirs } : null;
}

/** Toddle's line, hidden while ours stands in for it, or shown again. */
export function hideTheirs(theirs: Element, hidden: boolean): void {
  if (hidden) {
    if (theirs.getAttribute(HIDDEN_ATTR) !== "hidden")
      theirs.setAttribute(HIDDEN_ATTR, "hidden");
  } else if (theirs.hasAttribute(HIDDEN_ATTR))
    theirs.removeAttribute(HIDDEN_ATTR);
}

/** Toddle's line's own words, for hover over ours. */
export function theirText(theirs: Element): string {
  return (theirs.textContent ?? "").trim();
}

/* A header's words, spaced: "Block 1" and "8:30 - 9:50 am" sit in separate
   elements, and textContent would run them into "18:30". */
export function textOf(cell: Node): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export interface HeaderBlock extends TimeRange {
  /** Its column (colspans counted). */
  key: number;
  cell: HTMLTableCellElement;
}

/** The table's blocks: each header cell with a time range, and its
    column. */
export function blocksOf(table: HTMLTableElement): HeaderBlock[] {
  const rows = (table.tHead ?? table).querySelectorAll("tr");
  const row = rows[rows.length - 1];
  if (!row) return [];
  const out: HeaderBlock[] = [];
  let col = 0;
  for (const cell of row.cells) {
    const range = parseTimeRange(textOf(cell));
    if (range) out.push({ ...range, key: col, cell });
    col += cell.colSpan || 1;
  }
  return out;
}

function cellAt(tr: HTMLTableRowElement, col: number) {
  let at = 0;
  for (const cell of tr.cells) {
    if (at === col) return cell;
    at += cell.colSpan || 1;
    if (at > col) return null;
  }
  return null;
}

function mark(cell: Element, top: boolean, bottom: boolean) {
  cell.classList.add(NOW_COL);
  cell.classList.toggle(NOW_TOP, top);
  cell.classList.toggle(NOW_BOTTOM, bottom);
}

/** The border round each table's current block (`blocks`: the table and
    its block, or null for none), header to last row; every other cell
    marked before is unmarked. */
export function markNow(
  blocks: readonly { table: HTMLTableElement; block: HeaderBlock | null }[],
  doc: Document = document,
): void {
  const keep = new Set<Element>();
  for (const { table, block } of blocks) {
    if (!block) continue;
    const body = [...table.rows].filter((tr) => !table.tHead?.contains(tr));
    mark(block.cell, true, !body.length);
    keep.add(block.cell);
    body.forEach((tr, i) => {
      const cell = cellAt(tr, block.key);
      if (!cell) return;
      mark(cell, false, i === body.length - 1);
      keep.add(cell);
    });
  }
  for (const cell of doc.querySelectorAll(`.${NOW_COL}`))
    if (!keep.has(cell)) cell.classList.remove(NOW_COL, NOW_TOP, NOW_BOTTOM);
}

/** Everything we changed on Toddle's elements, undone: its lines shown,
    no border. */
export function restoreToddle(doc: Document = document): void {
  for (const el of doc.querySelectorAll(`[${HIDDEN_ATTR}]`))
    el.removeAttribute(HIDDEN_ATTR);
  markNow([], doc);
}

/** The rules for the hidden line and the border, once on the page. */
export function ensurePageStyle(css: string, doc: Document = document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = css;
  (doc.head || doc.documentElement).appendChild(style);
}
