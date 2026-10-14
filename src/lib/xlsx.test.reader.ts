/**
 * Tests only: reads back a workbook src/lib/xlsx.ts wrote, the way a
 * spreadsheet would, independently of the writer. Never imported by the
 * extension.
 *
 *   unzip()      every entry of a ZIP, its CRC-32 checked (computed bit by
 *                bit here, not with the writer's table)
 *   readSheet()  a worksheet's cells, merges, panes and filter, read with a
 *                real XML parser (DOMParser), which fails on bad XML
 */

export function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /* the end record: the last 22 bytes, there being no comment */
  const end = bytes.length - 22;
  if (view.getUint32(end, true) !== 0x06054b50) throw new Error("no ZIP end");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder("utf-8", { fatal: true });
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50)
      throw new Error("bad central directory");
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    if (method !== 0) throw new Error(name + ": not stored");
    if (view.getUint32(local, true) !== 0x04034b50)
      throw new Error(name + ": bad local header");
    if (view.getUint32(local + 14, true) !== crc)
      throw new Error(name + ": local and central CRC differ");
    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    if (bitCrc(data) !== crc) throw new Error(name + ": CRC mismatch");
    out.set(name, data);
    at += 46 + nameLen + extra + comment;
  }
  return out;
}

function bitCrc(data: Uint8Array): number {
  let c = ~0;
  for (const b of data) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/** A part as an XML document; throws on XML that is not well-formed. */
export function xmlOf(bytes: Uint8Array | undefined): Document {
  if (!bytes) throw new Error("no such part");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const err = doc.getElementsByTagName("parsererror")[0];
  if (err) throw new Error("not well-formed: " + err.textContent);
  return doc;
}

export interface ReadCell {
  /** what the cell holds: text as text, a number as a number */
  v: string | number;
  /** "inlineStr", "n" (a number), or "" (styled, empty) */
  t: string;
  s: number;
  /** a formula, which this writer must never write */
  f: boolean;
}

export interface ReadSheet {
  /** "A1": cell */
  cells: Map<string, ReadCell>;
  /** the grid of values, rows by columns, "" where there is nothing */
  grid: (string | number)[][];
  merges: string[];
  pane: Record<string, string> | null;
  autoFilter: string | null;
  widths: number[];
}

const at = (ref: string) => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  let c = 0;
  for (const ch of m[1]!) c = c * 26 + ch.charCodeAt(0) - 64;
  return { r: Number(m[2]) - 1, c: c - 1 };
};

export function readSheet(bytes: Uint8Array | undefined): ReadSheet {
  const doc = xmlOf(bytes);
  const cells = new Map<string, ReadCell>();
  const grid: (string | number)[][] = [];
  for (const c of doc.getElementsByTagName("c")) {
    const ref = c.getAttribute("r")!;
    const t = c.getAttribute("t") ?? "";
    const f = c.getElementsByTagName("f").length > 0;
    let v: string | number = "";
    if (t === "inlineStr")
      v = [...c.getElementsByTagName("t")].map((x) => x.textContent).join("");
    else if (c.getElementsByTagName("v")[0])
      v = Number(c.getElementsByTagName("v")[0]!.textContent);
    const cell: ReadCell = {
      v,
      t: t || (typeof v === "number" ? "n" : ""),
      s: Number(c.getAttribute("s") ?? 0),
      f,
    };
    cells.set(ref, cell);
    const p = at(ref);
    while (grid.length <= p.r) grid.push([]);
    const row = grid[p.r]!;
    while (row.length < p.c) row.push("");
    row[p.c] = v;
  }
  const pane = doc.getElementsByTagName("pane")[0];
  return {
    cells,
    grid,
    merges: [...doc.getElementsByTagName("mergeCell")].map((m) =>
      m.getAttribute("ref")!,
    ),
    pane: pane
      ? Object.fromEntries([...pane.attributes].map((a) => [a.name, a.value]))
      : null,
    autoFilter:
      doc.getElementsByTagName("autoFilter")[0]?.getAttribute("ref") ?? null,
    widths: [...doc.getElementsByTagName("col")].map((c) =>
      Number(c.getAttribute("width")),
    ),
  };
}

/** A cell format's font and fill, from styles.xml, as "#rrggbb". */
export function styleOf(
  styles: Document,
  s: number,
): {
  bold: boolean;
  italic: boolean;
  color: string;
  fill: string;
  align: string;
  wrap: boolean;
  border: boolean;
} {
  const xf = styles
    .getElementsByTagName("cellXfs")[0]!
    .getElementsByTagName("xf")[s]!;
  const font =
    styles.getElementsByTagName("font")[Number(xf.getAttribute("fontId"))]!;
  const fill =
    styles.getElementsByTagName("fill")[Number(xf.getAttribute("fillId"))]!;
  const rgb = (el: Element | undefined) => {
    const v = el?.getAttribute("rgb");
    return v ? "#" + v.slice(2).toLowerCase() : "";
  };
  const al = xf.getElementsByTagName("alignment")[0];
  return {
    bold: font.getElementsByTagName("b").length > 0,
    italic: font.getElementsByTagName("i").length > 0,
    color: rgb(font.getElementsByTagName("color")[0]),
    fill: rgb(fill.getElementsByTagName("fgColor")[0]),
    align: al?.getAttribute("horizontal") ?? "",
    wrap: al?.getAttribute("wrapText") === "1",
    border: Number(xf.getAttribute("borderId")) > 0,
  };
}
