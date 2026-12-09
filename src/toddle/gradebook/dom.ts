/**
 * The gradebook's patch of Toddle's own DOM, from the isolated world: the
 * one place that knows Toddle's gradebook markup (ported from
 * src/content.js unchanged in behaviour).
 *
 * Toddle draws the gradebook body on a canvas (patched in the page world,
 * src/page-world/gradebook-grid.js) and its header as a DOM table. Here:
 *  - where the grid is, and hiding it while the table view stands in;
 *  - header cells (<th class="gbx-th">) for the injected canvas columns,
 *    inserted into Toddle's header table and spanned under their
 *    assignment, and taken out again exactly;
 *  - the cells the expand toggles go in: gradebook-grid.js labels Toddle's header
 *    cells with the key React gives them (data-gbx-aid on an assignment's
 *    cell, data-gbx-col on a tool's), never by counting cells;
 *  - the few page rules those cells need, as one <style> of ours, removed
 *    when the gradebook is switched off.
 *
 * Everything inserted is text and attributes: no markup from strings.
 */
import { HEADER_STYLE } from "@/tokens/gradebook";

export const GRID = '[class*="AssessmentGradebookDataGrid__container"]';
/* Toddle's header table over the canvas: `gradebook-table-header` until
   October 2026, now a CSS-module class `NewDataGridAdapters__headerTable___<hash>`
   (two rows, as before). Either is the header. */
export const HEADER =
  'table.gradebook-table-header, table[class*="NewDataGridAdapters__headerTable"]';

/** Toddle's header table, whichever name it has, or null. */
export function headerTable(doc: Document = document): HTMLTableElement | null {
  return doc.querySelector<HTMLTableElement>(HEADER);
}
const STYLE_ID = "gbx-grid-style";
/** The expand toggles' host elements (runtime/mount.tsx), in header cells. */
export const TOGGLE_HOST = "gbx-arrow-host";

export function gridEl(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(GRID);
}

export function headerEl(doc: Document = document): HTMLTableElement | null {
  const head = headerTable(doc);
  return head?.tHead && head.tHead.rows.length >= 2 ? head : null;
}

/** Show Toddle's grid, or hide it while the table view stands in. */
export function showGrid(shown: boolean, doc: Document = document): void {
  const g = gridEl(doc);
  if (g) g.style.display = shown ? "" : "none";
}

/** The toolbar lines up with the header table's left edge, not the
    container's. The header scrolls with the grid: measured un-scrolled,
    so the toolbar does not jump while scrolling. */
export function barOffset(doc: Document = document): number {
  const head = headerTable(doc);
  const g = gridEl(doc);
  if (!head || !g) return 0;
  const hc = head.parentElement;
  const scrolled = hc ? hc.scrollLeft || 0 : 0;
  const delta = Math.round(
    head.getBoundingClientRect().left +
      scrolled -
      g.getBoundingClientRect().left,
  );
  return delta > 0 && delta < 80 ? delta : 0;
}

/* ---------- our page rules ---------- */

/** The rules for what this patch puts in Toddle's header. Pure. */
export function headerRules(): string {
  const c = HEADER_STYLE;
  return [
    `th.gbx-th{background:${c.cellBg};vertical-align:middle}`,
    /* the end of an expanded tool */
    `th.gbx-th+th:not(.gbx-th){box-shadow:inset 1px 0 0 ${c.divider}}`,
    `.gbx-th-inner{font:600 11px/1.3 "Inter",system-ui,sans-serif;color:${c.text};padding:4px 0;margin:0 auto;box-sizing:border-box;text-align:center;cursor:default;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`,
    /* A toggle sits inside its cell, beside the label, as part of the
       cell's own layout: the label gives up the room, ellipsised. A
       tool's toggle goes on the left: Toddle shows its own column menu on
       the right of the cell on hover. */
    `.gbx-host:not(th){display:flex!important;align-items:center;gap:3px}`,
    `.gbx-host:not(th)>:not(.${TOGGLE_HOST}){flex:1 1 auto;min-width:0}`,
    /* A cell whose label is bare text hosts the toggle itself: it stays a
       table cell (a flexed <th> leaves the table's layout, and on a live
       gradebook stacked two cells and doubled the tool row), the toggle
       inline beside the label. */
    `th.gbx-host{white-space:nowrap}`,
    `th.gbx-host>.${TOGGLE_HOST}{display:inline-flex!important;vertical-align:middle;margin-right:3px}`,
  ].join("\n");
}

export function ensureHeaderStyle(doc: Document = document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const s = doc.createElement("style");
  s.id = STYLE_ID;
  s.textContent = headerRules();
  (doc.head || doc.documentElement).appendChild(s);
}

export function removeHeaderStyle(doc: Document = document): void {
  doc.getElementById(STYLE_ID)?.remove();
}

/* ---------- header cells for the canvas columns ---------- */

/* Each header cell's tooltip, kept here rather than in an attribute on
   Toddle's page: a page script can neither read it nor plant one of its
   own (an element it made is not in this map). */
const tips = new WeakMap<Element, string>();

/** The tooltip of one of our header cells under `target`, or null. */
export function headerTip(target: EventTarget | null): string | null {
  const el = target instanceof Element ? target.closest(".gbx-th-inner") : null;
  return (el && tips.get(el)) ?? null;
}

/* ---------- widths, kept as Toddle set them ---------- */

const KEEP = "data-gbx-style";

/** Remember an element's own inline style once, before we change it. */
function keepStyle(el: HTMLElement): void {
  if (!el.hasAttribute(KEEP))
    el.setAttribute(KEEP, el.getAttribute("style") ?? "");
}

/** Give an element back the inline style it had before we changed it. */
function restoreStyle(el: HTMLElement): void {
  if (!el.hasAttribute(KEEP)) return;
  const was = el.getAttribute(KEEP)!;
  if (was) el.setAttribute("style", was);
  else el.removeAttribute("style");
  el.removeAttribute(KEEP);
}

/** An element's width as the page lays it out, or else its inline width
    (not laid out, as in tests). The laid-out width comes first: Toddle's
    renamed header says 1668px inline while its <col> list lays it out at
    2180px, and starting from the inline width left an expanded header
    512px short of the grid. */
function widthOf(el: HTMLElement): number {
  const laid = Math.round(el.getBoundingClientRect().width) || 0;
  if (laid > 0) return laid;
  const inline = parseInt(el.style.width, 10);
  return inline > 0 ? inline : 0;
}

/** The widths of `n` listed columns from `start`, added up, or 0 when any
    of them has no width of its own. */
function colsWidth(
  cols: readonly HTMLTableColElement[],
  start: number,
  n: number,
): number {
  if (n < 1 || start + n > cols.length) return 0;
  let sum = 0;
  for (let i = start; i < start + n; i++) {
    const w = parseFloat(cols[i]!.style.width);
    if (!(w > 0)) return 0;
    sum += w;
  }
  return Math.round(sum);
}

/** The first column a cell of the header's first row stands over: the
    columns its earlier cells span, the Students cell included. */
function colIndexOf(cell: HTMLElement): number {
  const row = cell.parentElement as HTMLTableRowElement | null;
  if (!row) return -1;
  let i = 0;
  for (const c of row.cells) {
    if (c === cell) return i;
    i += c.colSpan || 1;
  }
  return -1;
}

/** Pin an element to a width: Toddle pins its own cells with min- and
    max-width too, and a fixed-layout table takes the first row's widths. */
function pinWidth(el: HTMLElement, px: number): void {
  el.style.width = px + "px";
  el.style.minWidth = px + "px";
  el.style.maxWidth = px + "px";
}

export interface HeaderGroup {
  afterColumnId: string;
  assignmentId: string;
  toolType: string;
  columns: { key: string; title: string; width: number }[];
}

/** Toddle's assignment header cells, by assignment id, from gradebook-grid.js's
    labels. Not by position: the header has cells that are not
    assignments. */
function cellsByAssignment(head: HTMLTableElement): Map<string, HTMLElement> {
  const map = new Map<string, HTMLElement>();
  for (const c of head.tHead!.rows[0]!.querySelectorAll<HTMLElement>(
    "th[data-gbx-aid]",
  ))
    map.set(c.getAttribute("data-gbx-aid")!, c);
  return map;
}

/** Take our columns out of the header, and give Toddle's cells their own
    spans and the table its own width back. The toggles stay: they are how
    a teacher expands in the first place. */
export function clearHeader(doc: Document = document): void {
  const head = headerTable(doc);
  if (!head) return;
  for (const n of head.querySelectorAll(".gbx-th, col.gbx-col")) n.remove();
  for (const n of head.querySelectorAll<HTMLTableCellElement>(
    "[data-gbx-span]",
  )) {
    n.colSpan = parseInt(n.getAttribute("data-gbx-span")!, 10) || n.colSpan;
    n.removeAttribute("data-gbx-span");
    n.removeAttribute("data-gbx-want");
    restoreStyle(n);
  }
  restoreStyle(head);
  head.removeAttribute("data-gbx-wantwidth");
}

/** Are our cells still where they were put, after Toddle's re-renders? */
export function headerIntact(
  head: HTMLTableElement,
  groups: readonly HeaderGroup[],
  indexOf: (columnId: string) => number,
): boolean {
  const n = groups.reduce((k, g) => k + g.columns.length, 0);
  if (head.querySelectorAll("th.gbx-th").length !== n) return false;
  /* each group's cells must still sit right after its own anchor's cell */
  const row = head.tHead!.rows[1]!;
  let shift = 0;
  const ordered = groups
    .map((g) => ({ g, i: indexOf(g.afterColumnId) }))
    .sort((x, y) => x.i - y.i);
  for (const o of ordered) {
    if (o.i < 1) continue;
    const at = o.i - 1 + shift;
    const ref = row.cells[at];
    if (!ref || ref.classList.contains("gbx-th")) return false;
    for (let k = 1; k <= o.g.columns.length; k++) {
      const c = row.cells[at + k];
      if (!c || !c.classList.contains("gbx-th")) return false;
    }
    shift += o.g.columns.length;
  }
  for (const s of head.querySelectorAll<HTMLTableCellElement>(
    "[data-gbx-span]",
  ))
    if (String(s.colSpan) !== s.getAttribute("data-gbx-want")) return false;
  const want = head.getAttribute("data-gbx-wantwidth");
  return !want || head.style.width === want;
}

/**
 * Insert matching <th> cells into Toddle's header table, right after each
 * tool's own cell. `sig` says what is wanted; when it is what was painted
 * last (`last`) and the header is intact, nothing is touched (each ping
 * re-renders, and rebuilding an intact header is churn). Returns the sig
 * now painted.
 */
export function paintHeader(
  groups: readonly HeaderGroup[],
  opts: {
    sig: string;
    last: string;
    indexOf: (columnId: string) => number;
    /** the tooltip of one column's header cell, or null */
    tipOf: (key: string, toolType: string) => string | null;
  },
  doc: Document = document,
): string {
  const head = headerEl(doc);
  if (!head) return opts.last;
  const toolRow = head.tHead!.rows[1]!;
  const wantSig = groups.length ? opts.sig : "";
  if (
    wantSig &&
    wantSig === opts.last &&
    headerIntact(head, groups, opts.indexOf)
  )
    return wantSig;
  clearHeader(doc);
  if (!groups.length) return "";

  const byAssignment = cellsByAssignment(head);
  /* Toddle's column widths, where it lists them: one <col> per column,
     the Students column first */
  const cols = head.querySelectorAll<HTMLTableColElement>(
    ":scope > colgroup > col",
  );
  /* the widths Toddle laid out, read before anything of ours goes in. Its
     column list, where every column has a width, is the grid's own: the
     header can be laid out wider than its columns (a live gradebook,
     9 December 2026: 1876px over 1356px of columns), and starting from that
     put every header cell out of line with the grid under it. */
  const listed = colsWidth([...cols], 0, cols.length);
  const baseWidth = listed || widthOf(head);
  const groupWidth = new Map<string, number>();
  for (const [aid, gc] of byAssignment) {
    const start = colIndexOf(gc);
    const span = (gc as HTMLTableCellElement).colSpan || 1;
    groupWidth.set(
      aid,
      (start >= 0 && colsWidth([...cols], start, span)) || widthOf(gc),
    );
  }
  let extra = 0;
  const spans = new Map<string, number>();
  const added = new Map<string, number>();
  /* right-most anchor first, so earlier header indices stay valid */
  const ordered = groups
    .map((g) => ({ g, i: opts.indexOf(g.afterColumnId) }))
    .sort((x, y) => y.i - x.i);
  for (const { g: grp, i } of ordered) {
    if (i < 1) continue;
    const ref = toolRow.cells[i - 1]; // the tool row has no Students cell
    if (!ref) continue;
    const after = ref.nextSibling;
    const colAfter = cols.length ? (cols[i]?.nextSibling ?? null) : null;
    /* Toddle's own classes for a cell in this row (its borders, padding
       and type, whatever Toddle names them now), but not ours */
    const toddleClasses = [...ref.classList].filter(
      (c) => !c.startsWith("gbx-"),
    );
    for (const col of grp.columns) {
      const th = doc.createElement("th");
      th.className = [
        ...toddleClasses,
        "gradebook-header-cell",
        "gbx-th",
        "gbx-th-" +
          String(grp.toolType)
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, ""),
      ].join(" ");
      /* Toddle pins its own cells with min- AND max-width; without the max
         a long title would widen the header past the canvas column. */
      pinWidth(th, col.width);
      const inner = doc.createElement("div");
      inner.className = "gbx-th-inner";
      /* th: 8px padding and a 1px border each side */
      inner.style.width = Math.max(20, col.width - 18) + "px";
      inner.textContent = col.title;
      const tip = opts.tipOf(col.key, grp.toolType);
      if (tip) tips.set(inner, tip);
      th.appendChild(inner);
      /* each before the same next node: in order, after the anchor */
      toolRow.insertBefore(th, after);
      if (cols.length && cols[i]) {
        const c = doc.createElement("col");
        c.className = "gbx-col";
        c.style.width = col.width + "px";
        cols[i]!.parentNode!.insertBefore(c, colAfter);
      }
      extra += col.width;
      added.set(
        grp.assignmentId,
        (added.get(grp.assignmentId) ?? 0) + col.width,
      );
    }
    spans.set(
      grp.assignmentId,
      (spans.get(grp.assignmentId) ?? 0) + grp.columns.length,
    );
  }
  for (const [aid, n] of spans) {
    const gc = byAssignment.get(aid) as HTMLTableCellElement | undefined;
    if (!gc) continue;
    gc.setAttribute("data-gbx-span", String(gc.colSpan));
    gc.colSpan = gc.colSpan + n;
    gc.setAttribute("data-gbx-want", String(gc.colSpan));
    /* the assessment's cell widens by exactly what was added under it, so
       the table never shares its old width out among the new columns */
    const w = groupWidth.get(aid) ?? 0;
    if (w > 0) {
      keepStyle(gc);
      pinWidth(gc, w + (added.get(aid) ?? 0));
    }
  }
  /* and the table by all of it, whether Toddle set its width inline or in
     its stylesheet */
  if (baseWidth > 0) {
    keepStyle(head);
    pinWidth(head, baseWidth + extra);
    head.setAttribute("data-gbx-wantwidth", head.style.width);
  }
  return wantSig;
}

/* ---------- where the expand toggles go ---------- */

export interface ToggleCell {
  kind: "tool" | "all";
  /** a tool's column id, or an assignment's id */
  target: string;
  /** the element inside Toddle's cell the toggle sits in */
  host: HTMLElement;
}

/** Every header cell gradebook-grid.js has labelled: tool cells, then assignment
    cells. A cell without a label gets no toggle. */
export function toggleCells(head: HTMLTableElement): ToggleCell[] {
  const out: ToggleCell[] = [];
  const hostOf = (cell: HTMLElement) =>
    (cell.children[0] as HTMLElement | undefined) ?? cell;
  for (const cell of head.tHead!.rows[1]!.querySelectorAll<HTMLElement>(
    "th[data-gbx-col]",
  ))
    out.push({
      kind: "tool",
      target: cell.getAttribute("data-gbx-col")!,
      host: hostOf(cell),
    });
  for (const cell of head.tHead!.rows[0]!.querySelectorAll<HTMLElement>(
    "th[data-gbx-aid]",
  ))
    out.push({
      kind: "all",
      target: cell.getAttribute("data-gbx-aid")!,
      host: hostOf(cell),
    });
  return out;
}

/** The toggle host already in a cell's host element, if any. */
export function toggleHostIn(host: Element): HTMLElement | null {
  return host.querySelector<HTMLElement>(`:scope > .${TOGGLE_HOST}`);
}
