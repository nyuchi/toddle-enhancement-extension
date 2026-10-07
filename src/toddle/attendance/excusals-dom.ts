/**
 * The Attendance dashboard's Excusals tab, as Toddle draws it: the one
 * place in the extension's world that knows its markup. Every list (New,
 * Upcoming & Ongoing with its two tables, Marked, Rejected) is a table whose
 * rows read:
 *
 *   td  StudentDetails__studentDetailsContainer
 *         … avatar …
 *         StudentDetails__studentTextContainer
 *           StudentDetails__studentNameContainer
 *             StudentDetails__studentNametext        the name
 *             StudentAlerts__container               flags (left alone)
 *           StudentDetails__studentCourseNameText    "AP Biology 3 +13 more"
 *   td  DurationText__durationDateText
 *         div                                        "6 Oct 26"
 *         DurationText__periodText                   "P1, P2, Adv" (partial
 *                                                    days; not on Rejected)
 *   td  the reason
 *   td  attendance codes, or (Rejected) actions
 *
 * Classes are CSS-module hashed (StudentDetails__studentNametext___a1b2c),
 * so they are matched on their stable prefix.
 *
 * What the extension changes on Toddle's own elements, and nothing else:
 * an attribute that hides the course line and the period line while ours
 * stand in for them (never removed: shown again the moment ours go), a
 * marker attribute on each row it has read, and a header cell and a cell
 * per row of its own ("Time out"), right after Duration.
 */

const P = (name: string) => `[class*="${name}"]`;
export const NAME_TEXT = P("StudentDetails__studentNametext");
export const COURSE_TEXT = P("StudentDetails__studentCourseNameText");
export const TEXT_BOX = P("StudentDetails__studentTextContainer");
export const DETAILS = P("StudentDetails__studentDetailsContainer");
export const DATE_BOX = P("DurationText__durationDateText");
export const PERIOD_TEXT = P("DurationText__periodText");

/** A row the extension has read. */
export const ROW_MARK = "data-tee-ex";
/** Toddle's own line, hidden while ours stands in for it. */
export const HIDE_ATTR = "data-tee-ex-hide";
/** Our own header and body cells. */
export const CELL_ATTR = "data-tee-ex-cell";
export const TH_CLASS = "tee-ex-timeout-th";
export const TD_CLASS = "tee-ex-timeout-td";
/** Our hosts (each with a closed shadow root). */
export const FEATURE_ID = "attendance-excusals";
export const OURS = `[data-tee-feature="${FEATURE_ID}"], [${CELL_ATTR}]`;

const ours = (n: Node | null | undefined): boolean =>
  n instanceof Element && n.matches(OURS);

/** Is this node the extension's own (a host, or one of its cells)? */
export function isOurs(n: Node): boolean {
  return ours(n);
}

/** Every Excusals table on the page, in order: a table with a row that
    has Toddle's duration text or student details. */
export function excusalTables(doc: ParentNode = document): HTMLTableElement[] {
  return [...doc.querySelectorAll("table")].filter(
    (t) => !!t.querySelector(`${DATE_BOX}, ${DETAILS}`),
  );
}

/** Is `el` in an Excusals table (the Students tab's lines stay out)? */
export function inExcusalTable(el: Element): boolean {
  const t = el.closest("table");
  return !!t && !!t.querySelector(`${DATE_BOX}, ${DETAILS}`);
}

/** The body rows of an Excusals table: rows with a cell (Toddle's own),
    in order. */
export function bodyRows(table: HTMLTableElement): HTMLTableRowElement[] {
  const head = table.tHead;
  return [...table.rows].filter(
    (tr) =>
      !head?.contains(tr) && !!tr.querySelector(`${DATE_BOX}, ${DETAILS}`),
  );
}

/** The cells of a row that are Toddle's, in order. */
function theirCells(tr: HTMLTableRowElement): HTMLTableCellElement[] {
  return [...tr.cells].filter((c) => !c.hasAttribute(CELL_ATTR));
}

export interface ExRow {
  tr: HTMLTableRowElement;
  /** Where the name line goes: the box with the name, after the course
      line. */
  textBox: HTMLElement | null;
  course: HTMLElement | null;
  nameEl: HTMLElement | null;
  dateBox: HTMLElement | null;
  /** The date (or range) inside dateBox. */
  dateEl: HTMLElement | null;
  periodEl: HTMLElement | null;
  durationCell: HTMLTableCellElement | null;
  reasonCell: HTMLTableCellElement | null;
}

function el<T extends Element = HTMLElement>(
  root: ParentNode | null,
  sel: string,
): T | null {
  return root ? root.querySelector<T>(sel) : null;
}

/** One row's parts, as far as Toddle drew them. */
export function readRow(tr: HTMLTableRowElement): ExRow {
  const nameEl = el(tr, NAME_TEXT);
  const course = el(tr, COURSE_TEXT);
  const textBox =
    (course?.parentElement as HTMLElement | null) ??
    el(tr, TEXT_BOX) ??
    (nameEl?.parentElement?.parentElement as HTMLElement | null) ??
    null;
  const dateBox = el(tr, DATE_BOX);
  const periodEl = el(dateBox, PERIOD_TEXT);
  const dateEl =
    ([...(dateBox?.children ?? [])].find(
      (k) => k !== periodEl && !ours(k) && k instanceof HTMLElement,
    ) as HTMLElement | undefined) ?? null;
  const durationCell = dateBox?.closest("td") ?? null;
  const cells = theirCells(tr);
  const at = durationCell ? cells.indexOf(durationCell) : -1;
  return {
    tr,
    textBox,
    course,
    nameEl,
    dateBox,
    dateEl,
    periodEl,
    durationCell: at >= 0 ? durationCell : null,
    reasonCell: at >= 0 ? (cells[at + 1] ?? null) : null,
  };
}

const words = (e: Element | null) =>
  (e?.textContent ?? "").replace(/\s+/g, " ").trim();

/** What a row shows: its name, date and reason, as text. */
export function rowText(r: ExRow): {
  name: string;
  date: string;
  reason: string;
} {
  return {
    name: words(r.nameEl).slice(0, 300),
    date: words(r.dateEl ?? r.dateBox).slice(0, 100),
    reason: words(r.reasonCell).slice(0, 300),
  };
}

/** Toddle's own element hidden while ours stands in for it, or shown. */
export function hideTheirs(theirs: Element | null, hidden: boolean): void {
  if (!theirs) return;
  if (hidden) {
    if (!theirs.hasAttribute(HIDE_ATTR)) theirs.setAttribute(HIDE_ATTR, "");
  } else if (theirs.hasAttribute(HIDE_ATTR)) theirs.removeAttribute(HIDE_ATTR);
}

/**
 * The "Time out" header cell, once per table, right after Duration's,
 * with Duration's classes. Returns whether the table has one (no header
 * row, or no Duration column in it: none).
 */
export function ensureHeader(
  table: HTMLTableElement,
  durationIndex: number,
): boolean {
  const rows = table.tHead?.rows;
  const row = rows?.[rows.length - 1];
  if (!row) return false;
  const mine = row.querySelector<HTMLTableCellElement>(`.${TH_CLASS}`);
  const cells = [...row.cells].filter((c) => !c.hasAttribute(CELL_ATTR));
  const duration = cells[durationIndex];
  if (!duration) return false;
  if (mine && mine.previousElementSibling === duration) return true;
  mine?.remove();
  const th = table.ownerDocument.createElement("th");
  th.className = duration.className;
  th.classList.add(TH_CLASS);
  th.setAttribute(CELL_ATTR, "th");
  th.setAttribute("scope", "col");
  th.append(headerLabel(duration, "Time out"));
  duration.after(th);
  return true;
}

/**
 * The header's label, laid out the way Toddle lays out Duration's. Toddle's
 * header cells are centred by default and set their real alignment on an
 * inner flex box, so bare text in our cell sat centred over the column,
 * away from its values, and read as a column without a header. A copy of
 * Duration's inner box, stripped of anything interactive (a sort control,
 * an icon), with our label in place of Toddle's text, lines up exactly.
 */
function headerLabel(duration: HTMLTableCellElement, text: string): Node {
  const box = duration.firstElementChild;
  if (!box) return duration.ownerDocument.createTextNode(text);
  const copy = box.cloneNode(true) as Element;
  for (const e of copy.querySelectorAll("svg, img, button, [role='button'], input"))
    e.remove();
  copy.removeAttribute("id");
  for (const e of copy.querySelectorAll("[id]")) e.removeAttribute("id");
  const walker = duration.ownerDocument.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  let first: Text | null = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    if (!first && t.data.trim()) first = t;
    else t.data = "";
  }
  if (first) first.data = text;
  else copy.textContent = text;
  return copy;
}

/** The row's own "Time out" cell, right after Duration, with Duration's
    classes; made when it is not there. */
export function ensureCell(r: ExRow): HTMLTableCellElement | null {
  const duration = r.durationCell;
  if (!duration) return null;
  const next = duration.nextElementSibling;
  if (next instanceof HTMLTableCellElement && next.classList.contains(TD_CLASS))
    return next;
  r.tr.querySelector(`.${TD_CLASS}`)?.remove();
  const td = r.tr.ownerDocument.createElement("td");
  td.className = duration.className;
  td.classList.add(TD_CLASS);
  td.setAttribute(CELL_ATTR, "td");
  duration.after(td);
  return td;
}

/** Index of the Duration column among Toddle's cells in a row. */
export function durationIndex(r: ExRow): number {
  return r.durationCell ? theirCells(r.tr).indexOf(r.durationCell) : -1;
}

/** Everything of ours off the page, and Toddle's own as it was. */
export function restoreExcusals(doc: Document = document): void {
  for (const e of doc.querySelectorAll(`[${CELL_ATTR}]`)) e.remove();
  for (const e of doc.querySelectorAll(`[data-tee-feature="${FEATURE_ID}"]`))
    e.remove();
  for (const e of doc.querySelectorAll(`[${HIDE_ATTR}]`))
    e.removeAttribute(HIDE_ATTR);
  for (const e of doc.querySelectorAll(`[${ROW_MARK}]`))
    e.removeAttribute(ROW_MARK);
}
