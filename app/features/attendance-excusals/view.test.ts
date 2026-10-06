import { describe, expect, it } from "vitest";

import { BELL, data, excusal, p } from "./fixtures";
import {
  isSchoolDay,
  rotationFrom,
  schoolDays,
} from "@/toddle/attendance/school-days";

import {
  APPROX_TITLE,
  mergeSpans,
  nameLine,
  resolvePeriods,
  timeOut,
  typeLabel,
  typeLine,
} from "./view";

const tt = data();
const text = (t: ReturnType<typeof timeOut>) =>
  t
    ? `${t.parts.map((x) => x.text).join(", ")}${t.total ? ` ${t.total}` : ""}`
    : null;

describe("the duration type", () => {
  it("labels each of Toddle's types", () => {
    expect(typeLabel("SINGLE_DAY")).toBe("Whole day");
    expect(typeLabel("MULTIPLE_DAYS")).toBe("Multi-day");
    expect(typeLabel("PARTIAL_DAY")).toBe("Periods");
    expect(typeLabel("")).toBe("");
  });

  it("periods: listed by their short names, in timetable order", () => {
    const ex = excusal({
      durationType: "PARTIAL_DAY",
      /* Toddle's order, not the day's */
      periods: [
        p("105", "Adv", "Advisory"),
        p("102", "P2", "Block 2"),
        p("101", "P1", "Block 1"),
      ],
    });
    expect(typeLine(ex, tt)).toBe("Periods · P1, P2, Adv");
    expect(typeLine(excusal(), tt)).toBe("Whole day");
    expect(typeLine(excusal({ durationType: "MULTIPLE_DAYS" }), tt)).toBe(
      "Multi-day",
    );
    expect(
      typeLine(excusal({ durationType: "PARTIAL_DAY", periods: [] }), tt),
    ).toBe("Periods");
  });

  it("the name line: the Students tab's", () => {
    expect(nameLine(excusal())).toBe("Grade 11 · Class of 2028");
    expect(
      nameLine(excusal({ student: { ...excusal().student, grade: "" } })),
    ).toBe("Class of 2028");
  });
});

describe("period times", () => {
  it("sorted by the timetable, not by the excusal's order or times", () => {
    const ex = excusal({
      durationType: "PARTIAL_DAY",
      periods: [
        p("102", "P2", "Block 2", 400, 430),
        p("101", "P1", "Block 1", 450, 480),
      ],
    });
    expect(
      resolvePeriods(ex, tt).map((r) => [r.name, r.start, r.end, r.approx]),
    ).toEqual([
      ["P1", 480, 560, false],
      ["P2", 570, 650, false],
    ]);
  });

  it("found by label when the id is not the timetable's", () => {
    const ex = excusal({
      durationType: "PARTIAL_DAY",
      periods: [p("", "P3", "Block 3")],
    });
    expect(resolvePeriods(ex, tt)[0]).toMatchObject({ start: 730, end: 810 });
  });

  it("the Students tab's headers for the excusal's own day come first", () => {
    const ex = excusal({
      durationType: "PARTIAL_DAY",
      periods: [p("101", "P1", "Block 1")],
    });
    const head = data({
      headers: {
        day: "2026-10-06",
        blocks: [
          {
            id: "101",
            label: "Block 1",
            abbreviation: "",
            start: 485,
            end: 565,
          },
        ],
      },
    });
    expect(resolvePeriods(ex, head)[0]).toMatchObject({ start: 485, end: 565 });
    /* another day's headers give way to the bell schedule */
    const other = data({ headers: { ...head.headers, day: "2026-10-05" } });
    expect(resolvePeriods(ex, other)[0]).toMatchObject({
      start: 480,
      end: 560,
    });
  });

  it("not in the timetable: the excusal's own times, marked ~ with why", () => {
    const ex = excusal({
      durationType: "PARTIAL_DAY",
      periods: [p("999", "X1", "Study hall", 420, 450)],
    });
    expect(resolvePeriods(ex, tt)[0]).toMatchObject({
      start: 420,
      end: 450,
      approx: true,
    });
    const t = timeOut(ex, tt, null);
    expect(text(t)).toBe("~7:00 – 7:30 am (30m)");
    expect(t?.parts[0]).toMatchObject({ muted: true, title: APPROX_TITLE });
  });

  it("no time anywhere: the short name, grey, with a tooltip", () => {
    const ex = excusal({
      durationType: "PARTIAL_DAY",
      periods: [
        p("101", "P1", "Block 1"),
        p("998", "Lib", "Library", null, null),
      ],
    });
    const t = timeOut(ex, tt, null)!;
    expect(text(t)).toBe("8:00 – 9:20 am, Lib (1h 20m)");
    expect(t.parts[1]).toMatchObject({
      muted: true,
      title: "No time for Library in the timetable",
    });
  });
});

describe("merging periods", () => {
  it("back-to-back periods (a gap of 10 minutes or less) are one span", () => {
    expect(
      mergeSpans([
        { start: 480, end: 560, approx: false },
        { start: 570, end: 650, approx: false },
      ]),
    ).toEqual([{ start: 480, end: 650, approx: false }]);
    /* 11 minutes apart: two */
    expect(
      mergeSpans([
        { start: 480, end: 560, approx: false },
        { start: 571, end: 650, approx: false },
      ]),
    ).toHaveLength(2);
  });

  it("a gap is listed separately, and the total added", () => {
    const two = excusal({
      durationType: "PARTIAL_DAY",
      periods: [p("101", "P1", "Block 1"), p("102", "P2", "Block 2")],
    });
    expect(text(timeOut(two, tt, null))).toBe("8:00 – 10:50 am (2h 50m)");
    const apart = excusal({
      durationType: "PARTIAL_DAY",
      periods: [p("104", "P4", "Block 4"), p("101", "P1", "Block 1")],
    });
    expect(text(timeOut(apart, tt, null))).toBe(
      "8:00 – 9:20 am, 1:40 – 3:00 pm (2h 40m)",
    );
    /* P2 and Advisory (5 minutes apart), then Block 3 (5 minutes on) */
    const run = excusal({
      durationType: "PARTIAL_DAY",
      periods: [
        p("103", "P3", "Block 3"),
        p("105", "Adv", "Advisory"),
        p("102", "P2", "Block 2"),
      ],
    });
    expect(text(timeOut(run, tt, null))).toBe("9:30 am – 1:30 pm (4h)");
  });
});

describe("school days", () => {
  it("a whole day is 1 day", () => {
    expect(text(timeOut(excusal(), tt, null))).toBe("1 day");
  });

  it("counts weekdays, start to end, both included: Friday to Monday is 2", () => {
    /* 2026-10-09 is a Friday */
    expect(schoolDays("2026-10-09", "2026-10-12", null)).toBe(2);
    expect(schoolDays("2026-10-05", "2026-10-09", null)).toBe(5);
    expect(schoolDays("2026-10-10", "2026-10-11", null)).toBe(0);
    expect(schoolDays("2026-10-12", "2026-10-09", null)).toBe(null);
    expect(
      text(
        timeOut(
          excusal({
            durationType: "MULTIPLE_DAYS",
            startDate: "2026-10-09",
            endDate: "2026-10-12",
          }),
          tt,
          null,
        ),
      ),
    ).toBe("2 days");
  });

  it("a day the rotation days list as off is not one; a day they do not mention is not guessed off", () => {
    const rotation = {
      ranges: [{ from: "2026-10-05", to: "2026-10-09" }],
      days: ["2026-10-05", "2026-10-06", "2026-10-08"],
      off: ["2026-10-07"],
    };
    expect(isSchoolDay("2026-10-07", rotation)).toBe(false);
    /* not listed at all (the answer's shape is not captured): a school day */
    expect(isSchoolDay("2026-10-09", rotation)).toBe(true);
    expect(isSchoolDay("2026-10-12", rotation)).toBe(true);
    expect(schoolDays("2026-10-05", "2026-10-12", rotation)).toBe(5);
    /* a range of years is not counted */
    expect(schoolDays("2020-01-01", "2026-01-01", null)).toBe(null);
  });
});

describe("the rotation days read", () => {
  it("the range asked about, its school days; a date marked off is not one", () => {
    expect(
      rotationFrom([
        {
          asked: ["2026-10-05", "2026-10-09"],
          days: [
            { date: "2026-10-05", off: false },
            { date: "2026-10-06T00:00:00Z", off: false },
            { date: "2026-10-07", off: true },
          ],
        },
      ]),
    ).toEqual({
      ranges: [{ from: "2026-10-05", to: "2026-10-09" }],
      days: ["2026-10-05", "2026-10-06"],
      off: ["2026-10-07"],
    });
    /* no range asked: the dates listed; nothing read: null */
    expect(
      rotationFrom([{ asked: [], days: [{ date: "2026-10-05", off: false }] }])
        ?.ranges,
    ).toEqual([{ from: "2026-10-05", to: "2026-10-05" }]);
    expect(rotationFrom([])).toBe(null);
    expect(rotationFrom("x")).toBe(null);
  });
});

describe("the timetable used", () => {
  it("the bell schedule's times when they agree; another source when they do not", () => {
    const twice = data({
      bell: [...BELL, { ...BELL[0]!, start: 470, end: 550 }],
      headers: {
        day: "2026-10-01",
        blocks: [
          {
            id: "101",
            label: "Block 1",
            abbreviation: "",
            start: 480,
            end: 560,
          },
        ],
      },
    });
    const ex = excusal({
      durationType: "PARTIAL_DAY",
      periods: [p("101", "P1", "Block 1")],
    });
    expect(resolvePeriods(ex, twice)[0]).toMatchObject({
      start: 480,
      approx: false,
    });
  });
});
