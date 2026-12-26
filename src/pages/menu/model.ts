/**
 * What the toolbar menu shows, worked out from what is stored: pure
 * functions, tested in model.test.ts. Menu.tsx only draws it.
 */
import type { Settings, SwitchKey } from "@/lib/extension";
import type { SchoolModules } from "@/lib/school-modules";

/** Each part's module: a part's switch is inert while its module is off
    (src/features/registry.ts, where each part names its module). */
export const PART_OF: Readonly<Partial<Record<SwitchKey, SwitchKey>>> = {
  sidebarFamily: "sidebar",
  sidebarTimetable: "sidebar",
  sidebarClassLists: "sidebar",
  sidebarFlags: "sidebar",
  teacherNamesHome: "teacherNames",
  teacherNamesProfile: "teacherNames",
  gradebookExport: "gradebook",
  gradebookEdit: "gradebook",
  attendanceStudents: "attendance",
  attendanceExcusals: "attendance",
};

export const SCHOOL_TEXT = "Set by your school";

export interface SwitchView {
  checked: boolean;
  disabled: boolean;
  /** Words beside a locked switch; "" when it is not locked. */
  lock: string;
}

export interface MenuView {
  enabled: SwitchView;
  flagVisibility: SwitchView;
  flags: SwitchView;
  myClasses: SwitchView;
  sidebar: SwitchView;
  sidebarFamily: SwitchView;
  sidebarTimetable: SwitchView;
  sidebarClassLists: SwitchView;
  sidebarFlags: SwitchView;
  teacherNames: SwitchView;
  teacherNamesHome: SwitchView;
  teacherNamesProfile: SwitchView;
  gradebook: SwitchView;
  gradebookExport: SwitchView;
  gradebookEdit: SwitchView;
  attendance: SwitchView;
  attendanceStudents: SwitchView;
  attendanceExcusals: SwitchView;
  classroomExport: SwitchView;
  classroomAttendance: SwitchView;
  /** Off: every switch but the master is inert, and drawn dimmed. */
  dimmed: boolean;
}

/**
 * The switches as they are drawn.
 *
 * The master switch decides: off, every other switch is inert, the flags
 * switch included (off means off, src/lib/settings.ts), because a menu that let
 * you flip a switch with no effect would be lying about what it does.
 * A part is inert while its module is off, and a switch the school set
 * shows the school's choice, locked. Every feature is free (from 0.22.0).
 */
export function menuView(
  settings: Settings,
  flagsShown: boolean,
  /** The modules the school set by Chrome policy (src/lib/school-modules.ts):
      shown as set, and locked. */
  school: SchoolModules = {},
): MenuView {
  const on = settings.enabled !== false;
  const bySchool = (k: SwitchKey) =>
    typeof school[k as keyof SchoolModules] === "boolean";
  /* what is stored, unless the school says otherwise */
  const value = (k: SwitchKey) =>
    bySchool(k)
      ? school[k as keyof SchoolModules] === true
      : settings[k] !== false;
  /* a part waits on its module: off, the part does nothing */
  const moduleOff = (k: SwitchKey) => {
    const module = PART_OF[k];
    return module ? !value(module) : false;
  };
  const toggle = (k: SwitchKey): SwitchView => ({
    checked: value(k),
    disabled: !on || bySchool(k) || moduleOff(k),
    lock: bySchool(k) ? SCHOOL_TEXT : "",
  });
  return {
    enabled: { checked: on, disabled: false, lock: "" },
    /* the flag visibility module; off, flags are Toddle's alone */
    flagVisibility: toggle("flagVisibility"),
    /* "Show student flags": on unless the teacher conceals them; part of
       the module, so inert while it is off */
    flags: {
      checked: flagsShown,
      disabled: !on || !value("flagVisibility"),
      lock: "",
    },
    myClasses: toggle("myClasses"),
    sidebar: toggle("sidebar"),
    sidebarFamily: toggle("sidebarFamily"),
    sidebarTimetable: toggle("sidebarTimetable"),
    sidebarClassLists: toggle("sidebarClassLists"),
    sidebarFlags: toggle("sidebarFlags"),
    teacherNames: toggle("teacherNames"),
    teacherNamesHome: toggle("teacherNamesHome"),
    teacherNamesProfile: toggle("teacherNamesProfile"),
    gradebook: toggle("gradebook"),
    gradebookExport: toggle("gradebookExport"),
    gradebookEdit: toggle("gradebookEdit"),
    attendance: toggle("attendance"),
    attendanceStudents: toggle("attendanceStudents"),
    attendanceExcusals: toggle("attendanceExcusals"),
    classroomExport: toggle("classroomExport"),
    classroomAttendance: toggle("classroomAttendance"),
    dimmed: !on,
  };
}
