// @vitest-environment node
import { describe, expect, it } from "vitest";

import { SCHOOL_TEXT, menuView } from "./model";

const ALL_ON = {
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
  gradebookEdit: true,
  attendance: true,
  attendanceStudents: true,
  attendanceExcusals: true,
  classroomExport: true,
  classroomAttendance: true,
};
const FEATURE_KEYS = [
  "sidebar",
  "teacherNames",
  "gradebook",
  "gradebookExport",
  "attendance",
  "attendanceStudents",
  "attendanceExcusals",
  "classroomExport",
  "classroomAttendance",
] as const;

describe("menuView", () => {
  it("a module the school set: shown as the school set it, locked, and says so", () => {
    const v = menuView({ ...ALL_ON, sidebar: true, myClasses: true }, true, {
      sidebar: false,
      myClasses: false,
      gradebookExport: true,
    });
    expect(v.sidebar).toEqual({
      checked: false,
      disabled: true,
      lock: SCHOOL_TEXT,
    });
    expect(v.myClasses).toEqual({
      checked: false,
      disabled: true,
      lock: SCHOOL_TEXT,
    });
    expect(v.gradebookExport.lock).toBe(SCHOOL_TEXT);
    /* the rest stay the teacher's */
    expect(v.teacherNames).toEqual({
      checked: true,
      disabled: false,
      lock: "",
    });
  });

  it("the school turning a module off makes its parts inert", () => {
    const v = menuView(ALL_ON, true, { attendance: false });
    expect(v.attendanceStudents.disabled).toBe(true);
    expect(v.attendanceStudents.lock).toBe("");
    const off = menuView({ ...ALL_ON, flagVisibility: true }, true, {
      flagVisibility: false,
    });
    expect(off.flags.disabled).toBe(true);
  });

  it("a module off: its parts keep their choice but cannot be changed", () => {
    const v = menuView(
      { ...ALL_ON, gradebook: false, attendance: false },
      true,
    );
    for (const k of [
      "gradebookExport",
      "attendanceStudents",
      "attendanceExcusals",
    ] as const)
      expect(v[k]).toEqual({ checked: true, disabled: true, lock: "" });
    expect(v.gradebook).toEqual({ checked: false, disabled: false, lock: "" });
    expect(v.sidebar.disabled).toBe(false);
  });

  it("on: every switch is live and on, none locked: every feature is free", () => {
    const v = menuView(ALL_ON, true);
    for (const k of ["flags", "myClasses", ...FEATURE_KEYS] as const)
      expect(v[k]).toEqual({ checked: true, disabled: false, lock: "" });
    expect(v.dimmed).toBe(false);
  });

  it("keeps the teacher's own choice", () => {
    const off = { ...ALL_ON, sidebar: false };
    expect(menuView(off, true).sidebar.checked).toBe(false);
    expect(menuView(ALL_ON, true).sidebar.checked).toBe(true);
  });

  it("master off: every other switch is inert, flags included, and dimmed", () => {
    const v = menuView({ ...ALL_ON, enabled: false }, true);
    expect(v.enabled).toEqual({ checked: false, disabled: false, lock: "" });
    for (const k of ["flags", "myClasses", ...FEATURE_KEYS] as const)
      expect(v[k].disabled).toBe(true);
    expect(v.dimmed).toBe(true);
  });

  it("flags follow their own key: Show student flags is off while they are concealed", () => {
    expect(menuView(ALL_ON, false).flags.checked).toBe(false);
    expect(menuView(ALL_ON, true).flags.checked).toBe(true);
  });
});
