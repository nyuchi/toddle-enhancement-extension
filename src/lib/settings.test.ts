// @vitest-environment node
/**
 * The switches, defined once (settings.ts): defaults, what is read from
 * storage, and the master switch. (The page world kept a copy of the rule
 * until the trim; it has none now: nothing there decides.)
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULTS,
  KEY,
  FLAGS_KEY,
  installSettings,
  normalise,
  settings,
  switchedOn,
} from "./settings";

afterEach(() => vi.unstubAllGlobals());

describe("the switches", () => {
  it("their keys keep their names: an update needs no migration", () => {
    expect(KEY).toBe("teeSettings");
    expect(FLAGS_KEY).toBe("gbxHideFlags");
  });

  it("unknown or missing switches fall back to on", () => {
    expect(normalise(null)).toEqual({
      enabled: true,
      flagVisibility: true,
      myClasses: true,
      sidebar: true,
      sidebarFamily: true,
      sidebarTimetable: true,
      sidebarClassLists: true,
      sidebarFlags: true,
      teacherNames: true,
      teacherNamesHome: true,
      teacherNamesProfile: true,
      gradebook: true,
      gradebookExport: true,
      /* the one switch that is off unless set: saving grades */
      gradebookEdit: false,
      attendance: true,
      attendanceStudents: true,
      attendanceExcusals: true,
      classroomExport: true,
      classroomAttendance: true,
    });
    expect(normalise({ sidebar: false, teacherNames: "yes", junk: 1 })).toEqual(
      {
        enabled: true,
        flagVisibility: true,
        myClasses: true,
        sidebar: false,
        sidebarFamily: true,
        sidebarTimetable: true,
        sidebarClassLists: true,
        sidebarFlags: true,
        teacherNames: true,
        teacherNamesHome: true,
        teacherNamesProfile: true,
        gradebook: true,
        gradebookExport: true,
        gradebookEdit: false,
        attendance: true,
        attendanceStudents: true,
        attendanceExcusals: true,
        classroomExport: true,
        classroomAttendance: true,
      },
    );
    expect(Object.isFrozen(DEFAULTS)).toBe(true);
  });

  it("teacher names off before 0.8.4 keeps the attendance details off", () => {
    expect(normalise({ teacherNames: false }).attendance).toBe(false);
    expect(normalise({ teacherNames: true }).attendance).toBe(true);
    /* once chosen, the attendance switch is its own */
    expect(
      normalise({ teacherNames: false, attendance: true }).attendance,
    ).toBe(true);
    expect(
      normalise({ teacherNames: true, attendance: false }).attendance,
    ).toBe(false);
  });

  it("switchedOn: the master switch beats every other answer", () => {
    expect(switchedOn({ enabled: false, sidebar: true }, "sidebar")).toBe(
      false,
    );
    expect(switchedOn({ enabled: false }, "enabled")).toBe(false);
    expect(switchedOn({}, "enabled")).toBe(true);
    expect(switchedOn({ sidebar: false }, "sidebar")).toBe(false);
    expect(switchedOn({}, "sidebar")).toBe(true);
    expect(switchedOn(null, "sidebar")).toBe(true);
  });

  it("is on the window once, read-only, and an element of the page cannot stand in for it", () => {
    const win = {} as Record<string, unknown>;
    vi.stubGlobal("window", win);
    installSettings();
    expect(win.TEESettings).toBe(settings);
    installSettings();
    expect(Object.getOwnPropertyDescriptor(win, "TEESettings")).toMatchObject({
      writable: false,
      configurable: false,
    });
    expect(Object.isFrozen(settings)).toBe(true);
  });
});
