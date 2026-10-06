import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import type { Row } from "@/toddle/attendance/page-channel";

import { decide, licenceFor, nowLine, rowView, yearGroupLine } from "./lines";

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
