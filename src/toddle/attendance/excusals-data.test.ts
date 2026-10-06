import { describe, expect, it } from "vitest";

import { dateOf, parseExcusals, timeOfDay } from "./excusals-data";

describe("times and dates as Toddle's answers write them", () => {
  it("a time of day", () => {
    expect(timeOfDay("08:00")).toBe(480);
    expect(timeOfDay("08:00:00")).toBe(480);
    expect(timeOfDay("8:00 AM")).toBe(480);
    expect(timeOfDay("1:40 pm")).toBe(820);
    expect(timeOfDay("2026-10-06T13:40:00")).toBe(820);
    expect(timeOfDay("25:00")).toBe(null);
    expect(timeOfDay("")).toBe(null);
    expect(timeOfDay(480)).toBe(null);
  });

  it("a date", () => {
    expect(dateOf("2026-10-06")).toBe("2026-10-06");
    expect(dateOf("2026-10-06T00:00:00")).toBe("2026-10-06");
    /* midnight UTC is that date in every zone */
    expect(dateOf("2026-10-06T00:00:00.000Z")).toBe("2026-10-06");
    expect(dateOf("06/10/2026")).toBe("");
    expect(dateOf(null)).toBe("");
  });
});

const answer = (over: Record<string, unknown> = {}) => ({
  t: "excusals",
  id: "q1",
  version: 3,
  data: {
    all: [
      {
        id: "9001",
        durationType: "PARTIAL_DAY",
        startDate: "2026-10-06",
        endDate: "2026-10-06",
        reason: "Appointment",
        status: "APPROVED",
        student: {
          id: "8101",
          firstName: "Student",
          lastName: "One",
          gradeId: "31",
          yearGroupId: "41",
          yearGroup: "Class of 2028",
        },
        periods: [
          {
            id: "101",
            label: "Block 1",
            abbreviation: "P1",
            startTime: "07:00:00",
            endTime: "07:30:00",
          },
        ],
      },
      {
        id: "9002",
        startDate: "2026-10-07",
        student: {
          id: "8102",
          firstName: "Student",
          lastName: "Two",
          yearGroupId: "42",
        },
      },
    ],
    active: [],
    grades: [
      { key: "g31", name: "Grade 11" },
      { key: "y42", name: "Grade 10" },
      { key: "bad key", name: "x" },
    ],
    students: [{ id: "8102", grade: "", yearGroup: "Class of 2029" }],
    bell: [
      {
        id: "101",
        label: "Block 1",
        abbreviation: "P1",
        startTime: "8:00 AM",
        endTime: "09:20",
      },
    ],
    headers: {
      day: "2026-10-06",
      blocks: [{ id: "101", label: "Block 1", start: 480, end: 560 }],
    },
    rotation: [
      {
        asked: ["2026-10-05", "2026-10-09"],
        days: [{ date: "2026-10-05", off: false }],
      },
    ],
  },
  ...over,
});

describe("the page-world half's Excusals answer, checked", () => {
  it("reads every field it uses", () => {
    const d = parseExcusals(answer(), "q1");
    expect(d).not.toBe("same");
    if (!d || d === "same") throw new Error("no data");
    expect(d.version).toBe(3);
    expect(d.all[0]).toMatchObject({
      id: "9001",
      durationType: "PARTIAL_DAY",
      student: {
        firstName: "Student",
        lastName: "One",
        grade: "Grade 11",
        middleName: "",
      },
      periods: [{ id: "101", abbreviation: "P1", start: 420, end: 450 }],
    });
    /* the grade by the year group's id; the year group as the Students
       tab read it; one date is both start and end */
    expect(d.all[1]).toMatchObject({
      endDate: "2026-10-07",
      student: { grade: "Grade 10", yearGroup: "Class of 2029" },
    });
    expect(d.bell).toEqual([
      { id: "101", label: "Block 1", abbreviation: "P1", start: 480, end: 560 },
    ]);
    expect(d.headers.blocks[0]).toMatchObject({ start: 480, end: 560 });
    expect(d.rotation?.days).toEqual(["2026-10-05"]);
  });

  it("not an answer, or not to this question: nothing", () => {
    expect(parseExcusals(answer({ id: "q2" }), "q1")).toBe(null);
    expect(parseExcusals(answer({ t: "rows" }), "q1")).toBe(null);
    expect(parseExcusals(answer({ version: "3" }), "q1")).toBe(null);
    expect(
      parseExcusals({ t: "excusals", id: "q1", version: 3, same: true }, "q1"),
    ).toBe("same");
    expect(parseExcusals(null, "q1")).toBe(null);
  });

  it("odd values are dropped, never drawn", () => {
    const d = parseExcusals(
      answer({
        data: {
          all: [
            { id: "<b>x</b>", startDate: "2026-10-06" },
            {
              id: "9002",
              durationType: "SOMETHING",
              startDate: "06/10/2026",
              student: { firstName: 5 },
              periods: [{ startTime: "10:00", endTime: "09:00" }],
            },
          ],
          bell: [{ id: "1", startTime: "25:00", endTime: "26:00" }],
        },
      }),
      "q1",
    );
    if (!d || d === "same") throw new Error("no data");
    expect(d.all).toHaveLength(1);
    expect(d.all[0]).toMatchObject({
      id: "9002",
      durationType: "",
      startDate: "",
      student: { firstName: "" },
    });
    expect(d.all[0]!.periods[0]).toMatchObject({ start: null, end: null });
    expect(d.bell).toEqual([]);
    expect(d.rotation).toBe(null);
  });
});
