/**
 * Reads back the gradebook's .xlsx in the e2e run, the way a spreadsheet
 * would, without the extension's own code: the ZIP's stored entries (each
 * CRC-32 checked with node:zlib's own), then each sheet's cells and merges.
 * The writer (src/lib/xlsx.ts) writes one shape of XML, so a few patterns
 * read it; anything else is reported as not read.
 */
import { crc32 as zlibCrc } from "node:zlib";

function crc32(data) {
  if (typeof zlibCrc === "function") return zlibCrc(data) >>> 0;
  let c = ~0;
  for (const b of data) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/** Every entry, by name, as text. Throws on anything not a stored ZIP. */
export function unzip(buf) {
  const end = buf.length - 22;
  if (buf.readUInt32LE(end) !== 0x06054b50) throw new Error("no ZIP end");
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error("bad directory");
    const method = buf.readUInt16LE(at + 10);
    const crc = buf.readUInt32LE(at + 16);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const skip = buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + nameLen);
    if (method !== 0) throw new Error(`${name}: not stored`);
    const start =
      local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`${name}: CRC mismatch`);
    out.set(name, data.toString("utf8"));
    at += 46 + nameLen + skip;
  }
  return out;
}

const unescape = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/_x005F_/g, "_");

const cellAt = (ref) => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  let c = 0;
  for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
  return { r: Number(m[2]) - 1, c: c - 1 };
};

/** A sheet as a grid of values (text, or a number), its merges, frozen pane,
    filter, and whether any cell is a formula. */
export function readSheet(xml) {
  const grid = [];
  const re =
    /<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>(?:<is><t[^>]*>([\s\S]*?)<\/t><\/is>|<v>([^<]*)<\/v>)<\/c>)/g;
  for (const m of xml.matchAll(re)) {
    const { r, c } = cellAt(m[1]);
    while (grid.length <= r) grid.push([]);
    while (grid[r].length < c) grid[r].push("");
    grid[r][c] =
      m[2] !== undefined
        ? unescape(m[2])
        : m[3] !== undefined
          ? Number(m[3])
          : "";
  }
  return {
    grid,
    merges: [...xml.matchAll(/<mergeCell ref="([^"]+)"\/>/g)].map((m) => m[1]),
    frozen: /<pane [^>]*state="frozen"/.test(xml),
    pane: /<pane [^>]*topLeftCell="([A-Z]+\d+)"/.exec(xml)?.[1] ?? null,
    autoFilter: /<autoFilter ref="([^"]+)"/.exec(xml)?.[1] ?? null,
    formulas: /<f[ >]/.test(xml),
  };
}

/** The workbook's sheets, by name, read. */
export function readWorkbook(buf) {
  const parts = unzip(buf);
  const names = [
    ...parts.get("xl/workbook.xml").matchAll(/<sheet name="([^"]*)"/g),
  ].map((m) => unescape(m[1]));
  const sheets = new Map();
  names.forEach((n, i) =>
    sheets.set(n, readSheet(parts.get(`xl/worksheets/sheet${i + 1}.xml`))),
  );
  return { parts, sheets };
}
