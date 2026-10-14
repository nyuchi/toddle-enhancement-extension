/**
 * A small Excel (.xlsx) writer, with no dependencies: MV3 runs no remote
 * code, and a spreadsheet library would be the largest thing the extension
 * ships for the little it needs. A workbook is a ZIP of a few XML parts
 * (Office Open XML, ECMA-376); this writes the fewest Excel, LibreOffice,
 * Numbers and Google Sheets all open:
 *
 *   [Content_Types].xml, _rels/.rels, xl/workbook.xml,
 *   xl/_rels/workbook.xml.rels, xl/styles.xml, xl/worksheets/sheetN.xml
 *
 * stored in the ZIP uncompressed ("stored" entries, each with its CRC-32).
 *
 * Safe by construction: every text is an inline string (t="inlineStr"), a
 * value Excel shows and never evaluates, so a cell holding
 * `=HYPERLINK(...)` is that text, not a formula. No formula (<f>) is ever
 * written. Text is escaped for XML, characters XML 1.0 does not allow are
 * dropped, and Excel's own `_xHHHH_` escape is escaped in turn, so what a
 * cell shows is exactly the text it was given.
 */

/** A cell's look. Colours are "#rrggbb". */
export interface CellStyle {
  bold?: boolean;
  italic?: boolean;
  /** the font's colour */
  color?: string;
  /** a solid fill */
  fill?: string;
  align?: "left" | "center";
  vAlign?: "top" | "center";
  wrap?: boolean;
  /** a thin border all round, in this colour */
  border?: string;
}

/** A text is always text; a number (finite) is a number. */
export type CellValue = string | number | null | undefined;
export interface StyledCell {
  v: CellValue;
  s?: CellStyle;
}
export type CellInput = CellValue | StyledCell;

/** A rectangle of cells, 0-based, inclusive. */
export interface Range {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface SheetSpec {
  /** sanitised with sheetName() */
  name: string;
  rows: CellInput[][];
  /** column widths, in Excel's characters; computed from the text when absent */
  widths?: number[];
  /** row heights, in points, where a row needs one (wrapped text) */
  heights?: (number | undefined)[];
  /** the widest a computed column may be (default 50) */
  maxWidth?: number;
  merges?: Range[];
  /** rows above and columns left of the panes stay in view */
  freeze?: { rows: number; cols: number };
  /** the autofilter's range: its first row holds the filter buttons */
  autoFilter?: Range;
}

export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/* ------------------------------ text ------------------------------ */

/** Excel's longest cell text. */
const MAX_TEXT = 32767;

/** What XML 1.0 allows: tab, LF, CR, U+0020-U+D7FF, U+E000-U+FFFD, and
    U+10000 up as a proper surrogate pair. Everything else goes. */
export function xmlSafe(s: string): string {
  /* by code unit, not a regular expression: the ranges stay readable, and
     no formatter can turn their escapes into the characters themselves */
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) out += s.slice(i, ++i + 1);
      continue;
    }
    if (c >= 0xdc00 && c <= 0xdfff) continue;
    if (c === 0x09 || c === 0x0a || c === 0x0d || (c >= 0x20 && c <= 0xfffd))
      out += s[i]!;
  }
  return out;
}

/** Text for an element or an attribute: XML-safe and escaped. */
export function xmlText(s: string): string {
  return xmlSafe(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A cell's text: a line break is Excel's (LF; XML would turn a CR into
    one anyway); Excel reads `_x000D_` in a string as a character, so a
    literal one has its underscore escaped (`_x005F_`); and no longer than
    Excel takes, never cut inside a surrogate pair. */
function cellText(s: string): string {
  let t = xmlSafe(s)
    .replace(/\r\n?/g, "\n")
    .replace(/_(x[0-9A-Fa-f]{4}_)/g, "_x005F_$1");
  if (t.length > MAX_TEXT) {
    t = t.slice(0, MAX_TEXT);
    if (/[\uD800-\uDBFF]$/.test(t)) t = t.slice(0, -1);
  }
  return xmlText(t);
}

/** A number written as text ("7", "-2.5", "10.0"), as a number; anything
    else (a code, an ID with a leading zero, "1e5", more digits than Excel
    keeps) stays the text it is. */
export function numberOrText(s: string): string | number {
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(s)) return s;
  if (s.replace(/[^0-9]/g, "").length > 15) return s;
  const n = Number(s);
  return Number.isFinite(n) ? n : s;
}

/** A sheet name Excel accepts: none of [ ] : * ? / \, no apostrophe at
    either end, not "History", 1-31 characters; `fallback` when nothing
    is left. */
export function sheetName(raw: unknown, fallback = "Sheet1"): string {
  let s = typeof raw === "string" ? xmlSafe(raw) : "";
  s = s
    .replace(/[[\]:*?/\\\t\n\r]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^'+|'+$/g, "")
    .trim();
  if (s.length > 31) {
    s = s.slice(0, 31);
    if (/[\uD800-\uDBFF]$/.test(s)) s = s.slice(0, -1);
    s = s.replace(/'+$/, "").trim();
  }
  if (!s || s.toLowerCase() === "history") return fallback;
  return s;
}

/** Column letters: 0 is A, 25 Z, 26 AA. */
export function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const ref = (r: number, c: number) => colName(c) + (r + 1);
const rangeRef = (g: Range) => ref(g.r1, g.c1) + ":" + ref(g.r2, g.c2);
const absRef = (g: Range) =>
  `$${colName(g.c1)}$${g.r1 + 1}:$${colName(g.c2)}$${g.r2 + 1}`;

/* ------------------------------ styles ------------------------------ */

const argbOf = (hex: string | undefined): string | null =>
  hex && /^#[0-9a-f]{6}$/i.test(hex) ? "FF" + hex.slice(1).toUpperCase() : null;

/** Fonts, fills, borders and the cell formats that combine them, each
    written once however many cells use it. */
class Styles {
  private fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'];
  private fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ];
  private borders = [
    "<border><left/><right/><top/><bottom/><diagonal/></border>",
  ];
  private xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  ];
  private ids = new Map<string, number>();

  private add(list: string[], xml: string): number {
    const at = list.indexOf(xml);
    if (at !== -1) return at;
    list.push(xml);
    return list.length - 1;
  }

  /** The cell format's index (0 for the default). */
  id(s: CellStyle | undefined): number {
    if (!s) return 0;
    const key = JSON.stringify([
      !!s.bold,
      !!s.italic,
      argbOf(s.color),
      argbOf(s.fill),
      s.align ?? "",
      s.vAlign ?? "",
      !!s.wrap,
      argbOf(s.border),
    ]);
    const known = this.ids.get(key);
    if (known !== undefined) return known;
    const color = argbOf(s.color);
    const font = this.add(
      this.fonts,
      "<font>" +
        (s.bold ? "<b/>" : "") +
        (s.italic ? "<i/>" : "") +
        '<sz val="11"/>' +
        (color ? `<color rgb="${color}"/>` : "") +
        '<name val="Calibri"/></font>',
    );
    const fillRgb = argbOf(s.fill);
    const fill = fillRgb
      ? this.add(
          this.fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="${fillRgb}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0;
    const b = argbOf(s.border);
    const side = (n: string) => `<${n} style="thin"><color rgb="${b}"/></${n}>`;
    const border = b
      ? this.add(
          this.borders,
          "<border>" +
            side("left") +
            side("right") +
            side("top") +
            side("bottom") +
            "<diagonal/></border>",
        )
      : 0;
    const align =
      s.align || s.vAlign || s.wrap
        ? "<alignment" +
          (s.align ? ` horizontal="${s.align}"` : "") +
          (s.vAlign ? ` vertical="${s.vAlign}"` : "") +
          (s.wrap ? ' wrapText="1"' : "") +
          "/>"
        : "";
    const xf =
      `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"` +
      (font ? ' applyFont="1"' : "") +
      (fill ? ' applyFill="1"' : "") +
      (border ? ' applyBorder="1"' : "") +
      (align ? ` applyAlignment="1">${align}</xf>` : "/>");
    const id = this.add(this.xfs, xf);
    this.ids.set(key, id);
    return id;
  }

  xml(): string {
    const list = (tag: string, items: string[]) =>
      `<${tag} count="${items.length}">${items.join("")}</${tag}>`;
    return (
      XML_HEAD +
      `<styleSheet xmlns="${NS_MAIN}">` +
      list("fonts", this.fonts) +
      list("fills", this.fills) +
      list("borders", this.borders) +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      list("cellXfs", this.xfs) +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      "</styleSheet>"
    );
  }
}

/* ------------------------------ parts ------------------------------ */

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG_R = "http://schemas.openxmlformats.org/package/2006/relationships";
const REL = NS_R;

const cellOf = (x: CellInput): StyledCell =>
  x !== null && typeof x === "object" ? x : { v: x };

/** The widest line of a text, in characters (code points). */
function textWidth(v: CellValue): number {
  if (v === null || v === undefined) return 0;
  const lines = String(v).split(/\r\n|\r|\n/);
  return Math.max(...lines.map((l) => Array.from(l).length));
}

function sheetXml(sheet: SheetSpec, styles: Styles): string {
  const rows = sheet.rows;
  const nCols = Math.max(1, ...rows.map((r) => r.length));
  const nRows = Math.max(1, rows.length);
  /* a merged cell's text is spread over its columns, not counted in one */
  const merged = new Set<string>();
  for (const m of sheet.merges ?? [])
    if (m.c2 > m.c1)
      for (let r = m.r1; r <= m.r2; r++) merged.add(r + ":" + m.c1);
  const cap = sheet.maxWidth ?? 50;
  const widths = Array.from({ length: nCols }, (_, c) => {
    const given = sheet.widths?.[c];
    if (given) return given;
    let w = 0;
    rows.forEach((row, r) => {
      if (merged.has(r + ":" + c) || row[c] === undefined) return;
      const cell = cellOf(row[c]);
      w = Math.max(w, textWidth(cell.v) + (cell.s?.bold ? 1 : 0));
    });
    return Math.min(cap, Math.max(8, w + 2));
  });

  let out =
    XML_HEAD +
    `<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_R}">` +
    `<dimension ref="A1:${ref(nRows - 1, nCols - 1)}"/>`;
  const f = sheet.freeze;
  if (f && (f.rows > 0 || f.cols > 0)) {
    const pane =
      f.rows > 0 && f.cols > 0
        ? "bottomRight"
        : f.rows > 0
          ? "bottomLeft"
          : "topRight";
    const tl = ref(f.rows, f.cols);
    out +=
      '<sheetViews><sheetView workbookViewId="0">' +
      "<pane" +
      (f.cols > 0 ? ` xSplit="${f.cols}"` : "") +
      (f.rows > 0 ? ` ySplit="${f.rows}"` : "") +
      ` topLeftCell="${tl}" activePane="${pane}" state="frozen"/>` +
      `<selection pane="${pane}" activeCell="${tl}" sqref="${tl}"/>` +
      "</sheetView></sheetViews>";
  } else out += '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  out += '<sheetFormatPr defaultRowHeight="15"/><cols>';
  widths.forEach((w, c) => {
    out += `<col min="${c + 1}" max="${c + 1}" width="${Math.round(w * 100) / 100}" customWidth="1"/>`;
  });
  out += "</cols><sheetData>";
  rows.forEach((row, r) => {
    const ht = sheet.heights?.[r];
    out += ht
      ? `<row r="${r + 1}" ht="${Math.round(ht * 100) / 100}" customHeight="1">`
      : `<row r="${r + 1}">`;
    row.forEach((x, c) => {
      const { v, s } = cellOf(x);
      const st = styles.id(s);
      const sAttr = st ? ` s="${st}"` : "";
      const at = ref(r, c);
      if (typeof v === "number" && Number.isFinite(v))
        out += `<c r="${at}"${sAttr}><v>${v}</v></c>`;
      else if (
        v === null ||
        v === undefined ||
        v === "" ||
        typeof v === "number"
      ) {
        if (st) out += `<c r="${at}"${sAttr}/>`;
      } else
        out += `<c r="${at}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${cellText(String(v))}</t></is></c>`;
    });
    out += "</row>";
  });
  out += "</sheetData>";
  if (sheet.autoFilter)
    out += `<autoFilter ref="${rangeRef(sheet.autoFilter)}"/>`;
  const merges = sheet.merges ?? [];
  if (merges.length)
    out +=
      `<mergeCells count="${merges.length}">` +
      merges.map((m) => `<mergeCell ref="${rangeRef(m)}"/>`).join("") +
      "</mergeCells>";
  out +=
    '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>' +
    "</worksheet>";
  return out;
}

/** The workbook's parts, by path, as text. */
export function workbookParts(sheets: SheetSpec[]): Record<string, string> {
  if (!sheets.length) throw new Error("a workbook needs a sheet");
  const styles = new Styles();
  /* names unique, as Excel requires, ignoring case */
  const used = new Set<string>();
  const names = sheets.map((sh, i) => {
    let n = sheetName(sh.name, "Sheet" + (i + 1));
    for (let k = 2; used.has(n.toLowerCase()); k++) {
      const tail = " (" + k + ")";
      n =
        sheetName(sh.name, "Sheet" + (i + 1)).slice(0, 31 - tail.length) + tail;
    }
    used.add(n.toLowerCase());
    return n;
  });
  const parts: Record<string, string> = {};
  sheets.forEach((sh, i) => {
    parts[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sh, styles);
  });
  const filters = sheets
    .map((sh, i) =>
      sh.autoFilter
        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xmlText(names[i]!.replace(/'/g, "''"))}'!${absRef(sh.autoFilter)}</definedName>`
        : "",
    )
    .join("");
  parts["[Content_Types].xml"] =
    XML_HEAD +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join("") +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    "</Types>";
  parts["_rels/.rels"] =
    XML_HEAD +
    `<Relationships xmlns="${NS_PKG_R}">` +
    `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>` +
    "</Relationships>";
  parts["xl/workbook.xml"] =
    XML_HEAD +
    `<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_R}">` +
    '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
    names
      .map(
        (n, i) =>
          `<sheet name="${xmlText(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
      )
      .join("") +
    "</sheets>" +
    (filters ? `<definedNames>${filters}</definedNames>` : "") +
    "</workbook>";
  parts["xl/_rels/workbook.xml.rels"] =
    XML_HEAD +
    `<Relationships xmlns="${NS_PKG_R}">` +
    sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("") +
    `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/>` +
    "</Relationships>";
  parts["xl/styles.xml"] = styles.xml();
  /* the content types first, as Office writes them */
  const { "[Content_Types].xml": types, ...rest } = parts;
  return { "[Content_Types].xml": types!, ...rest };
}

/* ------------------------------ the ZIP ------------------------------ */

let crcTable: Uint32Array | null = null;
/** CRC-32 (IEEE 802.3), as ZIP wants it. */
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++)
    c = crcTable[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A ZIP of uncompressed ("stored") entries, in the order given. */
export function zipStored(
  files: Record<string, string | Uint8Array>,
): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  /* 1980-01-01 00:00, ZIP's earliest: the same bytes on every export */
  const time = 0;
  const date = (0 << 9) | (1 << 5) | 1;
  const entries = Object.entries(files);
  for (const [name, content] of entries) {
    const nameBytes = enc.encode(name);
    const data = typeof content === "string" ? enc.encode(content) : content;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed: 2.0
    local.setUint16(6, 0x0800, true); // names are UTF-8
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    const head = new Uint8Array(local.buffer);
    chunks.push(head, nameBytes, data);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true); // made by: 2.0
    dir.setUint16(6, 20, true);
    dir.setUint16(8, 0x0800, true);
    dir.setUint16(10, 0, true);
    dir.setUint16(12, time, true);
    dir.setUint16(14, date, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, data.length, true);
    dir.setUint32(24, data.length, true);
    dir.setUint16(28, nameBytes.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), nameBytes);
    offset += head.length + nameBytes.length + data.length;
  }
  const dirSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, dirSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** The .xlsx file's bytes. */
export function xlsx(sheets: SheetSpec[]): Uint8Array {
  return zipStored(workbookParts(sheets));
}
