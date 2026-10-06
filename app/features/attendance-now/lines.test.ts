import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import type { Row } from "@/toddle/attendance/page-channel";

import {
  dayLine,
  decide,
  licenceFor,
  nowLine,
  rowView,
  yearGroupLine,
} from "./lines";

const now = {
  classId: "7004",
  title: "Chemistry 1",
  label: "Block 3",
  time: "11:30 - 12:50 pm",
  start: 690,
  end: 770,
};
const row = (over: Partial<Row> = {}): Row => ({
  name: "Show profile details for Moyo, Alex",
  known: true,
  grade: "Grade 12",
  yearGroup: "Class of 2027",
  now,
  plan: null,
  ...over,
});
const teachers = new Map([
  ["7004", { names: "Ian Page", titles: "Ian Page — Head of Science" }],
]);

/* src/settings.js, as every part of the extension reads the switches */
const settingsWindow: {
  TEESettings?: { normalise(s: unknown): Record<string, boolean> };
} = {};
runInNewContext(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "../../../src/settings.js"),
    "utf8",
  ),
  { window: settingsWindow },
);
const normalise = (s: unknown) => settingsWindow.TEESettings!.normalise(s);

const LICENSED = {
  ready: true,
  features: { attendance: true, sidebar: true, teacherNames: true },
};
const DASHBOARD = "/platform/1/attendance-dashboard";

describe("the lines under a name", () => {
  it("say the year group, then the class now and its primary teacher", () => {
    expect(
      yearGroupLine({ grade: "Grade 12", yearGroup: "Class of 2027" }),
    ).toBe("Grade 12 · Class of 2027");
    expect(yearGroupLine({ grade: "Grade 9", yearGroup: "" })).toBe("Grade 9");
    expect(yearGroupLine({ grade: "", yearGroup: "" })).toBe("");
    expect(nowLine("Chemistry 1", "Ian Page")).toBe(
      "Now: Chemistry 1 · Ian Page",
    );
    expect(nowLine("Chemistry 1", "")).toBe("Now: Chemistry 1");
  });

  it("a row: both lines, the teacher's Display Title on hover, the class for the sidebar", () => {
    expect(rowView(row(), teachers, true)).toEqual({
      yearGroup: "Grade 12 · Class of 2027",
      now: {
        text: "Now: Chemistry 1 · Ian Page",
        hover: "Ian Page — Head of Science",
        linked: true,
        now,
      },
      state: null,
    });
  });

  it("before the teacher is known, the class alone", () => {
    expect(rowView(row(), new Map(), false)?.now).toMatchObject({
      text: "Now: Chemistry 1",
      hover: "",
      linked: false,
    });
  });

  it("no class now: the year group alone; neither, or a student the tab did not load: Toddle's line", () => {
    expect(rowView(row({ now: null }), teachers, true)).toEqual({
      yearGroup: "Grade 12 · Class of 2027",
      now: null,
      state: null,
    });
    expect(
      rowView(row({ grade: "", yearGroup: "" }), teachers, true)?.yearGroup,
    ).toBe(null);
    expect(
      rowView(row({ grade: "", yearGroup: "", now: null }), teachers, true),
    ).toBe(null);
    expect(rowView(row({ known: false }), teachers, true)).toBe(null);
  });
});

/* A school day: 8:00 – 9:20, 9:30 – 10:50, 12:10 – 1:30, 1:40 – 3:00;
   the student has a class in Block 1 and Block 3 only. */
const plan = [
  {
    label: "Block 1",
    start: 480,
    end: 560,
    classId: "7001",
    title: "Biology 1",
  },
  { label: "Block 2", start: 570, end: 650, classId: "", title: "" },
  {
    label: "Block 3",
    start: 730,
    end: 810,
    classId: "7004",
    title: "Chemistry 1",
  },
  { label: "Block 4", start: 820, end: 900, classId: "", title: "" },
].map((b) => ({ time: "", ...b }));
const at = (h: number, m: number) => ({
  today: true,
  noSchool: false,
  minutes: h * 60 + m,
});

describe("the line under a name outside a class (a fake clock)", () => {
  const free = row({ now: null, plan });

  it("before the first block: the student's first class and its time", () => {
    expect(dayLine(free, at(7, 30))).toBe("Next: Biology 1 at 8:00 am");
    /* no class of theirs today: when school starts */
    const none = row({
      now: null,
      plan: plan.map((b) => ({ ...b, classId: "", title: "" })),
    });
    expect(dayLine(none, at(7, 30))).toBe(
      "Before school · first class 8:00 am",
    );
  });

  it("during a class: the Now line says it, nothing else", () => {
    expect(dayLine(row({ plan }), at(8, 30))).toBe(null);
    const v = rowView(row({ plan }), teachers, true, at(8, 30));
    expect(v?.now?.text).toBe("Now: Chemistry 1 · Ian Page");
    expect(v?.state).toBe(null);
  });

  it("between blocks, or a block with no class of theirs: the next class", () => {
    expect(dayLine(free, at(9, 25))).toBe("Next: Chemistry 1 at 12:10 pm");
    expect(dayLine(free, at(10, 0))).toBe("Next: Chemistry 1 at 12:10 pm");
    /* no class of theirs left, school still on */
    expect(dayLine(free, at(13, 35))).toBe(
      "No more classes today · school day ends 3:00 pm",
    );
  });

  it("after the last block: after school", () => {
    expect(dayLine(free, at(15, 0))).toBe(
      "After school · school day ended 3:00 pm",
    );
    expect(dayLine(free, at(18, 45))).toBe(
      "After school · school day ended 3:00 pm",
    );
    expect(rowView(free, teachers, true, at(16, 0))).toEqual({
      yearGroup: "Grade 12 · Class of 2027",
      now: null,
      state: "After school · school day ended 3:00 pm",
    });
  });

  it("a weekend, or not a rotation day: no school today", () => {
    expect(dayLine(free, { ...at(10, 0), noSchool: true })).toBe(
      "No school today",
    );
  });

  it("no data yet, another day, or a student not loaded: no line rather than a wrong one", () => {
    expect(dayLine(row({ now: null, plan: null }), at(10, 0))).toBe(null);
    expect(dayLine(row({ now: null, plan: [] }), at(10, 0))).toBe(null);
    expect(dayLine(free, { ...at(16, 0), today: false })).toBe(null);
    expect(dayLine(free, { ...at(16, 0), today: false, noSchool: true })).toBe(
      null,
    );
    expect(dayLine(row({ known: false, plan }), at(16, 0))).toBe(null);
  });
});

describe("whether it runs: one decision, failing closed", () => {
  it("runs with its switch, the master switch and a licence, on the dashboard", () => {
    expect(decide(normalise({}), LICENSED, DASHBOARD)).toEqual({
      on: true,
      linked: true,
    });
  });

  it("the master switch off is off", () => {
    expect(decide(normalise({ enabled: false }), LICENSED, DASHBOARD).on).toBe(
      false,
    );
  });

  it("its own switch off is off; the sidebar's switch only unlinks the line", () => {
    expect(
      decide(normalise({ attendance: false }), LICENSED, DASHBOARD).on,
    ).toBe(false);
    expect(decide(normalise({ sidebar: false }), LICENSED, DASHBOARD)).toEqual({
      on: true,
      linked: false,
    });
  });

  it("teacher names off before 0.8.4 keeps it off, until the attendance switch is chosen", () => {
    expect(
      decide(normalise({ teacherNames: false }), LICENSED, DASHBOARD).on,
    ).toBe(false);
    expect(
      decide(
        normalise({ teacherNames: false, attendance: true }),
        LICENSED,
        DASHBOARD,
      ).on,
    ).toBe(true);
  });

  it("no licence, a licence still being checked, or no licence check at all: off", () => {
    for (const licence of [
      { ready: true, features: { attendance: false, sidebar: true } },
      { ready: false, features: { attendance: true } },
      { ready: true },
      { ready: "yes", features: { attendance: true } },
      { ready: true, features: { attendance: "true" } },
      null,
      undefined,
    ])
      expect(decide(normalise({}), licence, DASHBOARD).on).toBe(false);
    expect(licenceFor({ ready: false }, "attendance")).toBe("unknown");
    expect(licenceFor(null, "attendance")).toBe("none");
  });

  it("the sidebar unlicensed: the line is text, not a button", () => {
    expect(
      decide(
        normalise({}),
        { ready: true, features: { attendance: true, sidebar: false } },
        DASHBOARD,
      ),
    ).toEqual({ on: true, linked: false });
  });

  it("settings not read yet, or another page: off", () => {
    expect(decide(null, LICENSED, DASHBOARD).on).toBe(false);
    expect(
      decide(normalise({}), LICENSED, "/platform/1/gradebook/grid").on,
    ).toBe(false);
  });
});
