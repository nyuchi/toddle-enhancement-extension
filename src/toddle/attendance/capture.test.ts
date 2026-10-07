// @vitest-environment node
/**
 * What the page-world half captured, checked, and what it means
 * (capture.ts): the day the Students tab shows, each student's class in
 * each block and their mark, the labels, the grades, the routine's days
 * off. The capture itself is tested with src/page-world/attendance-page.js
 * (test/attendance-page.test.mjs).
 */
import { describe, expect, it } from "vitest";

import {
  type Capture,
  type RawStudent,
  knownFrom,
  markOf,
  oneDay,
  parseAvatars,
  parseCapture,
  rotationOf,
  toddleColor,
} from "./capture";

const mark = (label = "", abbreviation = "", color = "") => ({
  label,
  abbreviation,
  color,
});
const student = (over: Partial<RawStudent> = {}): RawStudent => ({
  id: "8001",
  asked: ["2026-10-01"],
  gradeId: "g",
  gradeName: "Grade 12",
  yearGroupId: "y",
  yearGroup: "Class of 2027",
  attendance: [
    {
      periodId: "p2",
      periodLabel: "Block 2",
      date: "2026-10-01",
      courseId: "7002",
      courseTitle: "Biology 2",
      homeroom: false,
      mark: mark(),
    },
    {
      periodId: "p4",
      periodLabel: "Block 4",
      date: "2026-09-30",
      courseId: "7003",
      courseTitle: "Physics 1",
      homeroom: false,
      mark: mark("Absent"),
    },
  ],
  enrolled: [
    {
      periodId: "p1",
      periodLabel: "Block 1",
      selected: true,
      courseId: "7001",
      courseTitle: "Biology 1",
    },
    {
      periodId: "p3",
      periodLabel: "Block 3",
      selected: false,
      courseId: "7009",
      courseTitle: "Art",
    },
    {
      periodId: "p3",
      periodLabel: "Block 3",
      selected: true,
      courseId: "7004",
      courseTitle: "Chemistry 1",
    },
    {
      periodId: "p2",
      periodLabel: "Block 2",
      selected: true,
      courseId: "7999",
      courseTitle: "Not this one",
    },
  ],
  ...over,
});
const capture = (over: Partial<Capture> = {}): Capture => ({
  version: 1,
  students: [student()],
  yearGroups: [],
  last: { asked: ["2026-10-01"], dates: [] },
  excusals: { all: [], active: [] },
  bell: [],
  rotation: [],
  ...over,
});
const plainMap = <V>(m: Map<string, V>) => Object.fromEntries(m);

describe("what the Students tab says", () => {
  it("each student's year group, and the class in each block that day: the day's attendance first, then the timetable's selected blocks", () => {
    const k = knownFrom(capture());
    const s = k.students.get("8001")!;
    expect(s.grade).toBe("Grade 12");
    expect(s.yearGroup).toBe("Class of 2027");
    expect(plainMap(s.periods)).toEqual({
      p2: { id: "7002", title: "Biology 2" },
      p1: { id: "7001", title: "Biology 1" },
      p3: { id: "7004", title: "Chemistry 1" },
    });
    expect(plainMap(k.labels)).toEqual({
      "Block 2": "p2",
      "Block 4": "p4",
      "Block 1": "p1",
      "Block 3": "p3",
    });
    expect(plainMap(k.grades)).toEqual({ gg: "Grade 12", yy: "Grade 12" });
    expect(k.day).toBe("2026-10-01");
  });

  it("the day: the one the request asked for; else the attendance dates, when they agree; else none", () => {
    expect(knownFrom(capture()).day).toBe("2026-10-01");
    expect(
      knownFrom(capture({ last: { asked: [], dates: ["2026-10-02"] } })).day,
    ).toBe("2026-10-02");
    expect(
      knownFrom(
        capture({ last: { asked: [], dates: ["2026-10-02", "2026-10-01"] } }),
      ).day,
    ).toBe(null);
    expect(
      knownFrom(
        capture({
          last: { asked: ["2026-09-28", "2026-10-02"], dates: [] },
        }),
      ).day,
    ).toBe(null);
    expect(oneDay([])).toBe(null);
  });

  it("the day's marks, per block: the block's own over homeroom's, and never another day's", () => {
    const s = student({
      attendance: [
        {
          periodId: "p2",
          periodLabel: "",
          date: "2026-10-01",
          courseId: "",
          courseTitle: "",
          homeroom: false,
          mark: mark("Present", "", "var(--teal-600)"),
        },
        {
          periodId: "p2",
          periodLabel: "",
          date: "2026-10-01",
          courseId: "",
          courseTitle: "",
          homeroom: true,
          mark: mark("Homeroom present"),
        },
        {
          periodId: "p4",
          periodLabel: "",
          date: "2026-09-30",
          courseId: "",
          courseTitle: "",
          homeroom: false,
          mark: mark("Absent"),
        },
      ],
    });
    const k = knownFrom(capture({ students: [s] }));
    expect(plainMap(k.students.get("8001")!.marks)).toEqual({
      p2: { label: "Present", abbreviation: "", color: "var(--teal-600)" },
    });
  });

  it("a year group from another answer fills in what the Students tab did not say, never replaces it", () => {
    const k = knownFrom(
      capture({
        students: [student({ gradeName: "" })],
        yearGroups: [
          { id: "8001", grade: "Grade 11", yearGroup: "planted" },
          { id: "8002", grade: "Grade 10", yearGroup: "Class of 2029" },
        ],
      }),
    );
    expect(k.students.get("8001")).toMatchObject({
      grade: "Grade 11",
      yearGroup: "Class of 2027",
    });
    expect(k.students.get("8002")).toMatchObject({
      grade: "Grade 10",
      yearGroup: "Class of 2029",
    });
    expect(k.students.get("8002")!.periods.size).toBe(0);
  });

  it("a chip's colour is the category's, as Toddle draws it; anything odd is Toddle's neutral", () => {
    expect(toddleColor("var(--teal-600)")).toBe("var(--teal-600)");
    expect(toddleColor("#fa0")).toBe("#fa0");
    for (const bad of [
      "red;background:url(x)",
      "var(--x);color:red",
      "rgb(1, 2, 3)",
      "",
      null,
    ])
      expect(toddleColor(bad)).toBe("var(--neutral-600)");
    expect(markOf(mark("", "P", "#fa0"))).toEqual({
      label: "P",
      abbreviation: "P",
      color: "#fa0",
    });
    expect(markOf(mark())).toBe(null);
  });

  it("the routine's days off: a holiday, no rotation day, a day that is not a working or school day", () => {
    const day = (date: string, more: Record<string, unknown> = {}) => ({
      date,
      isHoliday: null,
      holiday: null,
      isOff: null,
      isWorkingDay: null,
      isSchoolDay: null,
      noRotationDay: false,
      noRotationDayId: false,
      ...more,
    });
    expect(
      rotationOf({
        rotation: [
          {
            asked: ["2026-10-05"],
            days: [
              day("2026-10-05"),
              day("2026-10-06", { noRotationDay: true }),
              day("2026-10-07", { isHoliday: true }),
              day("2026-10-08", { isWorkingDay: false }),
              day("2026-10-09", { isSchoolDay: true, isOff: false }),
            ],
          },
        ],
      } as never),
    ).toEqual([
      {
        asked: ["2026-10-05"],
        days: [
          { date: "2026-10-05", off: false },
          { date: "2026-10-06", off: true },
          { date: "2026-10-07", off: true },
          { date: "2026-10-08", off: true },
          { date: "2026-10-09", off: false },
        ],
      },
    ]);
  });
});

describe("what the page half says, checked before anything is worked out from it", () => {
  const answer = (data: unknown, extra: Record<string, unknown> = {}) => ({
    t: "data",
    id: "q",
    version: 3,
    same: false,
    data,
    ...extra,
  });

  it("for this question only; 'same' when nothing changed; nothing for anything else", () => {
    expect(parseCapture(answer({}), "other")).toBe(null);
    expect(parseCapture(answer(null, { same: true }), "q")).toBe("same");
    for (const bad of [
      null,
      "data",
      answer({}, { t: "rows" }),
      answer({}, { version: -1 }),
      answer({}, { version: 1.5 }),
      answer(null),
    ])
      expect(parseCapture(bad, "q")).toBe(null);
    expect(parseCapture(answer({}), "q")).toMatchObject({
      version: 3,
      students: [],
    });
  });

  it("ids by pattern, days as days, text cut, anything else dropped", () => {
    const got = parseCapture(
      answer({
        students: [
          { id: "8001 OR 1=1" },
          {
            id: "8002",
            asked: ["2026-10-01", "yesterday", 5],
            gradeName: "g".repeat(500),
            attendance: [
              { periodId: "<b>" },
              {
                periodId: "p1",
                date: "2026-10-01T09:00",
                courseId: "7001",
                homeroom: "yes",
                mark: { label: { toString: () => "x" } },
              },
            ],
          },
        ],
        yearGroups: [{ id: "x" }, { id: "8003", grade: "G", yearGroup: 9 }],
        rotation: [{ asked: ["2026-10-01"], days: [{ date: "nope" }] }],
      }),
      "q",
    );
    if (!got || got === "same") throw new Error("no capture");
    expect(got.students.map((s) => s.id)).toEqual(["8002"]);
    const s = got.students[0]!;
    expect(s.asked).toEqual(["2026-10-01"]);
    expect(s.gradeName.length).toBe(100);
    expect(s.attendance).toEqual([
      {
        periodId: "p1",
        periodLabel: "",
        date: "",
        courseId: "7001",
        courseTitle: "",
        homeroom: false,
        mark: { label: "", abbreviation: "", color: "" },
      },
    ]);
    expect(got.yearGroups).toEqual([{ id: "8003", grade: "G", yearGroup: "" }]);
    expect(got.rotation).toEqual([{ asked: ["2026-10-01"], days: [] }]);
  });

  it("the avatars and the page's clock", () => {
    expect(
      parseAvatars(
        {
          t: "rows",
          id: "q",
          clock: { year: 2026, month: 1, day: 5, minutes: 1439 },
          avatars: [
            { name: "Show profile details for Moyo, Alex", student: "8001" },
            { name: "x", student: "8001; drop" },
            "nope",
          ],
        },
        "q",
      ),
    ).toEqual({
      clock: { date: "2026-01-05", minutes: 1439 },
      avatars: [
        { name: "Show profile details for Moyo, Alex", student: "8001" },
        { name: "x", student: "" },
      ],
    });
    for (const clock of [
      { year: 2026, month: 13, day: 1, minutes: 0 },
      { year: 2026, month: 1, day: 1, minutes: 1440 },
      null,
    ])
      expect(parseAvatars({ t: "rows", id: "q", clock }, "q")).toBe(null);
  });
});
