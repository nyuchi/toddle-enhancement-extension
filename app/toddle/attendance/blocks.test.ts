// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { currentBlock, parseTimeRange } from "./blocks";

const t = (h: number, m: number) => h * 60 + m;

/* The page-world half's own reading (src/attendance-page.js), handed over
   by its test hook before it touches anything. */
let page: {
  parseTimeRange: (s: unknown) => { start: number; end: number } | null;
  currentBlock: (b: unknown[], m: number) => unknown;
} = undefined as never;
runInNewContext(
  readFileSync(
    new URL("../../../src/attendance-page.js", import.meta.url),
    "utf8",
  ),
  { window: { __TEE_TEST_HOOK__: (a: typeof page) => (page = a) } },
);

const RANGES: Record<string, { start: number; end: number }> = {
  "Block 1 8:30 - 9:50 am": { start: t(8, 30), end: t(9, 50) },
  "Block 2 12:10 - 1:30 pm": { start: t(12, 10), end: t(13, 30) },
  "Block 3 11:30 - 12:50 pm": { start: t(11, 30), end: t(12, 50) },
  "Block 4 1:30 – 2:50 pm": { start: t(13, 30), end: t(14, 50) },
  "11:30 am – 12:50 pm": { start: t(11, 30), end: t(12, 50) },
  "10 am - 11 am": { start: t(10, 0), end: t(11, 0) },
  "13:00-14:20": { start: t(13, 0), end: t(14, 20) },
  "2:00 p.m. - 3:15 p.m.": { start: t(14, 0), end: t(15, 15) },
};
const NONE = [
  "Interim",
  "Advisory",
  "Case Mgt",
  "Block 1",
  "",
  null,
  "9 - 10",
  "9:50 - 8:30 am",
];

describe("the dashboard's block times", () => {
  it("reads the times as Toddle's headers write them", () => {
    for (const [text, want] of Object.entries(RANGES))
      expect(parseTimeRange(text), text).toEqual(want);
  });

  it("finds no block in a header without a time range", () => {
    for (const text of NONE)
      expect(parseTimeRange(text), String(text)).toBe(null);
  });

  it("the current block: start counts, end does not, gaps have none", () => {
    const blocks = [
      { key: "a", start: t(8, 30), end: t(9, 50) },
      { key: "b", start: t(10, 0), end: t(11, 20) },
    ];
    expect(currentBlock(blocks, t(8, 30))?.key).toBe("a");
    expect(currentBlock(blocks, t(9, 49))?.key).toBe("a");
    expect(currentBlock(blocks, t(9, 50))).toBe(null);
    expect(currentBlock(blocks, t(10, 5))?.key).toBe("b");
    expect(currentBlock(blocks, t(7, 0))).toBe(null);
    expect(currentBlock([], t(10, 0))).toBe(null);
  });

  /* The page-world half says which class a student is in now; this side
     draws the border round that block. One reading, or they disagree. */
  it("reads every header exactly as the page-world half does", () => {
    for (const text of [...Object.keys(RANGES), ...NONE]) {
      const theirs = page.parseTimeRange(text);
      expect(parseTimeRange(text), String(text)).toEqual(
        theirs ? { start: theirs.start, end: theirs.end } : null,
      );
    }
    const blocks = Object.values(RANGES);
    for (let m = 0; m < 24 * 60; m += 5)
      expect(currentBlock(blocks, m)).toBe(page.currentBlock(blocks, m));
  });
});
