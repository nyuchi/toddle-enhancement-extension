// @vitest-environment node
import { describe, expect, it } from "vitest";

import { blockIn, currentBlock, labelIn, parseTimeRange } from "./blocks";

const t = (h: number, m: number) => h * 60 + m;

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

  /* One reading for the class under a name, the border round its column,
     the Excusals tab's times and the sidebar's "Now": the header's label
     and time as written, and its minutes. */
  it("a header's block: its label, its time, its minutes", () => {
    expect(blockIn("Block 3  11:30 - 12:50 pm")).toEqual({
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
    });
    expect(blockIn("8:30 - 9:50 am")).toEqual({
      label: "",
      time: "8:30 - 9:50 am",
      start: 510,
      end: 590,
    });
    for (const text of NONE) expect(blockIn(text), String(text)).toBe(null);
    for (const [text, want] of Object.entries(RANGES))
      expect(blockIn(text), text).toMatchObject(want);
  });

  it("a header's period: the longest label it starts with", () => {
    const labels = ["Block 1", "Block 10", "Advisory"];
    expect(labelIn("Block 10 2:00 - 3:00 pm", labels)).toBe("Block 10");
    expect(labelIn("Block 18:30 - 9:50 am", labels)).toBe("Block 1");
    expect(labelIn("Lunch", labels)).toBe(null);
    expect(labelIn("Block 1", [])).toBe(null);
  });
});
