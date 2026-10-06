import { describe, expect, it } from "vitest";

import { excusal } from "@/features/attendance-excusals/fixtures";

import {
  matchRows,
  nameMatches,
  parseDisplayDate,
  parseDisplayDates,
  tableLists,
} from "./excusals-match";

const one = excusal();
const two = excusal({
  id: "9002",
  durationType: "MULTIPLE_DAYS",
  startDate: "2026-10-15",
  endDate: "2026-10-16",
  reason: "Family event",
  student: {
    ...one.student,
    id: "8102",
    firstName: "Student",
    lastName: "Two",
  },
});
const oneAgain = excusal({ id: "9003", reason: "Illness" });

describe("what a row shows", () => {
  it("reads Toddle's dates", () => {
    expect(parseDisplayDate("6 Oct 26")).toBe("2026-10-06");
    expect(parseDisplayDate("6 Oct 2026")).toBe("2026-10-06");
    expect(parseDisplayDate("Oct 6, 2026")).toBe("2026-10-06");
    expect(parseDisplayDate("31 Feb 26")).toBe(null);
    expect(parseDisplayDates("15 Oct 26 – 16 Oct 26")).toEqual({
      start: "2026-10-15",
      end: "2026-10-16",
    });
    expect(parseDisplayDates("6 Oct 26")).toEqual({
      start: "2026-10-06",
      end: "2026-10-06",
    });
    expect(parseDisplayDates("")).toBe(null);
  });

  it("knows a student's name written either way, with a preferred name", () => {
    const s = { ...one.student, middleName: "Middle", preferredName: "Stu" };
    expect(nameMatches("Student One", s)).toBe(true);
    expect(nameMatches("One, Student", s)).toBe(true);
    expect(nameMatches("Stu One", s)).toBe(true);
    expect(nameMatches("Student Middle One", s)).toBe(true);
    expect(nameMatches("Student Two", s)).toBe(false);
    expect(nameMatches("One", s)).toBe(false);
    expect(nameMatches("", s)).toBe(false);
  });
});

describe("a row's excusal", () => {
  const lists = { all: [one, two, oneAgain], active: [] };

  it("by name, dates and reason", () => {
    const rows = [
      {
        name: "Student Two",
        date: "15 Oct 26 – 16 Oct 26",
        reason: "Family event",
      },
      { name: "Student One", date: "6 Oct 26", reason: "Illness" },
      { name: "Student One", date: "6 Oct 26", reason: "Appointment" },
    ];
    expect(matchRows(rows, null, lists).map((e) => e?.id)).toEqual([
      "9002",
      "9003",
      "9001",
    ]);
  });

  it("a row that matches nothing it shows is left alone", () => {
    expect(
      matchRows(
        [{ name: "Student Nine", date: "6 Oct 26", reason: "" }],
        null,
        lists,
      ),
    ).toEqual([null]);
    expect(
      matchRows(
        [{ name: "Student One", date: "7 Oct 26", reason: "" }],
        null,
        lists,
      ),
    ).toEqual([null]);
  });

  it("two rows alike take two excusals, in order", () => {
    const rows = [
      { name: "Student One", date: "6 Oct 26", reason: "" },
      { name: "Student One", date: "6 Oct 26", reason: "" },
    ];
    expect(matchRows(rows, null, lists).map((e) => e?.id)).toEqual([
      "9001",
      "9003",
    ]);
  });

  it("without a name to read, by its place in the list (unless the date says otherwise)", () => {
    const rows = [
      { name: "", date: "", reason: "" },
      { name: "", date: "15 Oct 26 – 16 Oct 26", reason: "" },
      { name: "", date: "1 Jan 26", reason: "" },
    ];
    expect(matchRows(rows, null, lists).map((e) => e?.id ?? null)).toEqual([
      "9001",
      "9002",
      null,
    ]);
  });

  it("Upcoming & Ongoing: the first table is the ongoing list, the second the upcoming", () => {
    expect(tableLists(2)).toEqual(["active", "all"]);
    expect(tableLists(1)).toEqual([null]);
    const ongoing = excusal({ id: "9100", reason: "Appointment" });
    const both = { all: [one], active: [ongoing] };
    const row = [
      { name: "Student One", date: "6 Oct 26", reason: "Appointment" },
    ];
    expect(matchRows(row, "active", both)[0]?.id).toBe("9100");
    expect(matchRows(row, "all", both)[0]?.id).toBe("9001");
  });
});
