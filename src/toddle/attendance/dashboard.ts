/**
 * The Attendance dashboard, as Toddle draws it: the one place in the
 * extension's world that knows its markup.
 *
 * The Students tab: each row's first cells hold the avatar (the "Show
 * profile details" element) and, beside it, the name with Toddle's own line
 * under it ("Biology 1+3 more"), in a container known by its class
 * (CSS-module hashes change per release, so classes are matched on their
 * stable prefix). The column headers carry the blocks' times.
 *
 * The other tabs: a row is a student's avatar in a table cell, beside an
 * element with the student's name (rowBox). The sidebar's page half
 * (src/page-world/student-sidebar.js) finds rows the same way, to take a click on
 * one, so the sidebar opens from the rows the lines are drawn for. The Excusals tab's own markup is known, and only
 * excusals-dom.ts reads it; its rows are drawn by
 * src/features/attendance-excusals.
 *
 * What the extension changes on Toddle's own elements, and nothing else: an
 * attribute that hides the Students tab's line while ours stands in for it
 * (never removed, still there on hover), and classes that draw a border
 * round the current block's column (a border, not a fill: Toddle's
 * attendance colours stay as they are). The rules for both are one
 * stylesheet.
 */
import {
  type TextBlock,
  type TimeRange,
  blockIn,
  labelIn,
  parseTimeRange,
} from "./blocks";

/** The Students tab: a row's avatar and name, side by side. */
export const DASH =
  '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]';
const TRIGGER = '[aria-label^="Show profile details for"]';
const CELL = 'td, th, [role="cell"], [role="gridcell"]';
const ROW = 'tr, [role="row"]';
/** Our hosts, to tell them apart from Toddle's own children. */
const OURS = '[data-tee-feature="attendance-now"]';
/** A name that is itself a control: our lines go after it, not in it. */
const CONTROL = 'a, button, [role="button"], [role="link"]';

const HIDDEN_ATTR = "data-tee-sub";
const NOW_COL = "tee-now-col";
const NOW_TOP = "tee-now-top";
const NOW_BOTTOM = "tee-now-bottom";
const STYLE_ID = "tee-attendance-style";

/** The name in an avatar's label ("Show profile details for Moyo, Alex"
    → "Moyo, Alex"). */
export function labelName(label: string | null | undefined): string {
  return String(label ?? "")
    .replace(/^Show profile details for\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Moyo, Alex" → "Alex Moyo": the other way Toddle writes a name. */
export function flipName(name: string): string {
  const at = name.indexOf(", ");
  return at > 0 ? `${name.slice(at + 2)} ${name.slice(0, at)}` : name;
}

/** Is this the Attendance dashboard (any tab)? */
export function onDashboard(pathname: string): boolean {
  return /\/attendance-dashboard(?:[/?#]|$)/i.test(pathname);
}

function hasName(el: Element, names: readonly string[]): boolean {
  const text = (el.textContent ?? "").replace(/\s+/g, " ");
  return names.some((n) => text.includes(n));
}

/**
 * The avatar-and-name box of a dashboard row around `trigger`, or null.
 * The Students tab's own container; on any other tab of the dashboard, the
 * nearest element in the avatar's table cell (up to four levels up) that
 * holds the avatar and, after it, an element with the student's name.
 * The sidebar's page half (src/page-world/student-sidebar.js) finds a row the same
 * way to take a click on it (dashboard.test.ts runs both on the same
 * pages): the two must agree on which row is which.
 */
export function rowBox(
  trigger: Element,
  dashboard: boolean,
): HTMLElement | null {
  const dash = trigger.closest<HTMLElement>(DASH);
  if (dash) return dash;
  if (!dashboard) return null;
  const cell = trigger.closest(CELL);
  if (!cell?.closest(ROW)) return null;
  const name = labelName(trigger.getAttribute("aria-label"));
  if (!name) return null;
  const names = [name, flipName(name)];
  let el = trigger.parentElement;
  for (let depth = 0; el && depth < 4; depth++, el = el.parentElement) {
    let after = false;
    for (const kid of el.children) {
      if (!after) {
        after = kid.contains(trigger);
        continue;
      }
      if (hasName(kid, names)) return el;
    }
    if (el === cell) return null;
  }
  return null;
}

/** One row: Toddle's avatar, and the box around it and the name. */
export interface DashRow {
  trigger: HTMLElement;
  container: HTMLElement;
}

/** Every row of the dashboard's tabs, in the page's order: each avatar in
    an avatar-and-name box. */
export function dashRows(
  doc: ParentNode = document,
  pathname: string = location.pathname,
): DashRow[] {
  const dashboard = onDashboard(pathname);
  const out: DashRow[] = [];
  for (const trigger of doc.querySelectorAll<HTMLElement>(TRIGGER)) {
    const container = rowBox(trigger, dashboard);
    if (container) out.push({ trigger, container });
  }
  return out;
}

/** The avatar's label ("Show profile details for Moyo, Alex"): which row
    this is, checked against the label the page-world half read the
    avatar's student for. */
export function rowLabel(row: DashRow): string {
  return (row.trigger.getAttribute("aria-label") ?? "").slice(0, 300);
}

export interface NameBox {
  /** Where our lines go: in it, before `before` (or at its end). */
  box: HTMLElement;
  before: Node | null;
  /** Toddle's own line under the name, which ours stand in for (the
      Students tab only), or null. */
  theirs: HTMLElement | null;
}

const ours = (n: Node | null) => n instanceof Element && n.matches(OURS);

/** Where a row's lines go. The Students tab: the box beside the avatar,
    holding the name and, last, Toddle's line (null when that line is not
    there). Another tab: with the name, never hiding anything. */
export function nameBox(row: DashRow): NameBox | null {
  const { container, trigger } = row;
  if (container.matches(DASH)) {
    const box = container.children[1];
    if (!(box instanceof HTMLElement)) return null;
    const kids = [...box.children].filter((k) => !ours(k));
    const theirs = kids.length > 1 ? kids[kids.length - 1] : null;
    return theirs instanceof HTMLElement ? { box, before: null, theirs } : null;
  }
  const name = labelName(trigger.getAttribute("aria-label"));
  const names = [name, flipName(name)];
  const kids = [...container.children];
  const at = kids.findIndex((k) => k.contains(trigger));
  const named = kids.slice(at + 1).find((k) => !ours(k) && hasName(k, names));
  if (!(named instanceof HTMLElement)) return null;
  if (!named.matches(CONTROL))
    return { box: named, before: null, theirs: null };
  /* a link or button: our lines after it, in the same box */
  let before = named.nextSibling;
  while (before && ours(before)) before = before.nextSibling;
  return { box: container, before, theirs: null };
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
export function theirText(theirs: Element | null): string {
  return (theirs?.textContent ?? "").trim();
}

/* A header's words, spaced: "Block 1" and "8:30 - 9:50 am" sit in separate
   elements, and textContent would run them into "18:30". */
export function textOf(cell: Node): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** A block of the day, as a table's header shows it, and its period (by
    the period labels the dashboard's answers name; null when none). */
export interface PeriodBlock extends TextBlock {
  period: string | null;
}

/** The table's blocks with their periods: each header cell with a time
    range. */
export function periodBlocks(
  table: HTMLTableElement,
  labels: ReadonlyMap<string, string>,
): PeriodBlock[] {
  const rows = (table.tHead ?? table).querySelectorAll("tr");
  const row = rows[rows.length - 1];
  if (!row) return [];
  const out: PeriodBlock[] = [];
  for (const cell of row.cells) {
    const t = textOf(cell);
    const b = blockIn(t);
    if (!b) continue;
    const label = labelIn(t, labels.keys());
    out.push({
      ...b,
      label: label || b.label,
      period: label ? (labels.get(label) ?? null) : null,
    });
  }
  return out;
}

/** The avatars' selector: every "Show profile details" element. */
export const AVATARS = TRIGGER;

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

/* Our own <style>, once put on the page. An element of Toddle's page with
   the same id is not ours, and does not stop ours being put there. */
const placed = new WeakMap<Document, HTMLStyleElement>();

/** The rules for the hidden line and the border, on the page once (and
    again, should the page have taken them off). */
export function ensurePageStyle(css: string, doc: Document = document): void {
  const mine = placed.get(doc);
  if (mine?.isConnected) return;
  const style = mine ?? doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = css;
  (doc.head || doc.documentElement).appendChild(style);
  placed.set(doc, style);
}
