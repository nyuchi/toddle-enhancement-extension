import { describe, expect, it } from "vitest";

import { formatClock, formatRange, formatSpan } from "./time";

describe("times of day, 12-hour", () => {
  it("a time: hours without a leading zero, am or pm", () => {
    expect(formatClock(570)).toBe("9:30 am");
    expect(formatClock(480)).toBe("8:00 am");
    expect(formatClock(0)).toBe("12:00 am");
    expect(formatClock(720)).toBe("12:00 pm");
    expect(formatClock(900)).toBe("3:00 pm");
  });

  it("a range: the first am/pm dropped when both ends share it", () => {
    expect(formatRange(480, 650)).toBe("8:00 – 10:50 am");
    expect(formatRange(730, 810)).toBe("12:10 – 1:30 pm");
    expect(formatRange(820, 900)).toBe("1:40 – 3:00 pm");
    /* across noon: both kept */
    expect(formatRange(690, 770)).toBe("11:30 am – 12:50 pm");
    expect(formatRange(655, 725)).toBe("10:55 am – 12:05 pm");
  });

  it("a length: hours and minutes", () => {
    expect(formatSpan(170)).toBe("2h 50m");
    expect(formatSpan(45)).toBe("45m");
    expect(formatSpan(120)).toBe("2h");
    expect(formatSpan(0)).toBe("0m");
  });
});
