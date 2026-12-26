/**
 * Every bucket, module and part, defined once: what each switch is called
 * and what it does, for every page that draws switches (the toolbar menu,
 * the welcome page's defaults, the settings page).
 *
 * Owner's rule, 2 December 2026: everything the extension adds goes into a
 * module ("a bucket"), a switch a teacher or a school can set, as granular
 * as it can usefully be. So:
 *
 *  - a bucket is where on Toddle it appears (a settings page section, a
 *    menu group);
 *  - a module is a feature with a switch of its own (src/lib/settings.ts);
 *  - a part is one piece of a module with its own switch, inert while its
 *    module is off (src/pages/menu/model.ts PART_OF).
 *
 * modules.test.ts holds every switch in DEFAULTS to exactly one entry here,
 * and every switch a feature reads (src/features/registry.ts) too, so a new
 * feature cannot ship without a place in a bucket.
 */
import { lmsNames } from "@/lms/active";

import type { SwitchKey } from "./extension";

/** A switch: a settings key, or "flags" (Show student flags, a teacher's
    preference kept under its own key, src/features/flags). */
export type ModuleId = Exclude<SwitchKey, "enabled"> | "flags";

export interface PartDef {
  id: ModuleId;
  name: string;
  /** One short line, for the toolbar menu. */
  short: string;
  /** What it does, in full, for the settings and welcome pages. */
  description: string;
  /** The LMSs it exists on, by adapter id, when it is one LMS's own;
      absent: every LMS (src/features/define.ts lms). */
  lms?: readonly string[];
}

export interface ModuleDef extends PartDef {
  parts: readonly PartDef[];
}

export interface Bucket {
  /** The settings page's section, and the address's #fragment. */
  id: string;
  /** The toolbar menu group's element id (kept from 0.16). */
  menuId: string;
  title: string;
  /** A line under the section's heading. */
  summary: string;
  /** The LMSs it exists on, when it is one LMS's own; absent: every LMS. */
  lms?: readonly string[];
  modules: readonly ModuleDef[];
}

export const BUCKETS: readonly Bucket[] = [
  {
    id: "flags",
    lms: ["toddle"],
    menuId: "group-everywhere",
    title: "Student flags",
    summary:
      "Concealing student flags across Toddle, so a screen can be shown to a class.",
    modules: [
      {
        id: "flagVisibility",
        name: "Flag visibility",
        short: "Conceal flags, top-bar switch. Off: Toddle's own.",
        description:
          "The extension's flag tools: concealing every student flag across Toddle, the switch in Toddle's top bar, and Show flags in the sidebar. Off leaves flags entirely to Toddle.",
        parts: [
          {
            id: "flags",
            name: "Show student flags",
            short: "Off conceals them. Also in the top bar.",
            description:
              "On: flags as Toddle shows them. Off: every flag is concealed while your screen is shown to a class; the sidebar's Show flags shows one student's. The top bar has the same switch.",
          },
        ],
      },
    ],
  },
  {
    id: "sidebar",
    menuId: "group-sidebar",
    title: "Student sidebar",
    summary: `Click a student's name anywhere in ${lmsNames()}: their details, family, timetable and teachers, in a panel beside the page.`,
    modules: [
      {
        id: "sidebar",
        name: "Student sidebar",
        short: "Click a name: details, contacts, classes.",
        description:
          "The panel itself: the student's details, homeroom advisors, and every class with its teachers, their emails and a message button. Off turns off every part below.",
        parts: [
          {
            id: "sidebarFamily",
            name: "Family tab",
            short: "Contacts and family accounts.",
            description:
              "The student's contacts and family accounts, with Email all and Copy emails.",
          },
          {
            id: "sidebarTimetable",
            lms: ["toddle"],
            name: "Timetable",
            short: "The Now card, today and this week.",
            description:
              "The class the student is in now, today's blocks with their attendance, this week's timetable, and a class's room and meeting times.",
          },
          {
            id: "sidebarClassLists",
            name: "Class lists",
            short: "A teacher's classes and their students.",
            description:
              "Open a teacher: their classes and the students on each, to email or copy in one go.",
          },
          {
            id: "sidebarFlags",
            lms: ["toddle"],
            name: "Flags in the sidebar",
            short: "A student's flags in their panel.",
            description:
              "The student's active flags in their panel. Off: the panel does not ask Toddle for them.",
          },
        ],
      },
    ],
  },
  {
    id: "home",
    menuId: "group-home",
    title: "Home page and profiles",
    summary: "Your classes, and who teaches them.",
    modules: [
      {
        id: "myClasses",
        name: "My classes filter",
        short: "Just your classes, in the course filter.",
        description:
          "A choice in the home page's course filter that shows only the classes you teach.",
        parts: [],
      },
      {
        id: "teacherNames",
        name: "Primary teacher names",
        short: "Beside each class, and on profiles.",
        description:
          "Each class's primary teacher, by name. Off turns off both parts below.",
        parts: [
          {
            id: "teacherNamesHome",
            name: "On the home page",
            short: "At the end of each class's row.",
            description: "At the end of each class's row on the home page.",
          },
          {
            id: "teacherNamesProfile",
            name: "On student profiles",
            short: "Beside each of the student's classes.",
            description:
              "Beside each of the student's classes on their profile.",
          },
        ],
      },
    ],
  },
  {
    id: "gradebook",
    lms: ["toddle"],
    menuId: "group-gradebook",
    title: "Gradebook",
    summary: "More from an assessment's gradebook, from its toolbar.",
    modules: [
      {
        id: "gradebook",
        name: "Gradebook tools",
        short: "Criterion columns, table view.",
        description:
          "A column per criterion, standard or checklist item, and a table view of the whole gradebook. Off turns off the export too.",
        parts: [
          {
            id: "gradebookExport",
            name: "Export",
            short: "Excel and CSV buttons in the toolbar.",
            description:
              "The gradebook table as an Excel spreadsheet or a CSV, saved on your computer.",
          },
          {
            id: "gradebookEdit",
            name: "Edit grades",
            short: "Fill a column of grades, then save them to Toddle.",
            description:
              "Grade a whole column in an expanded assessment: a score, a rubric level or a rating for each student, then Save to Toddle after you confirm, with Undo. Off by default: the only part of the extension that changes anything in Toddle.",
          },
        ],
      },
    ],
  },
  {
    id: "attendance",
    lms: ["toddle"],
    menuId: "group-attendance",
    title: "Attendance dashboard",
    summary: "More under each student's name on the Attendance dashboard.",
    modules: [
      {
        id: "attendance",
        name: "Attendance details",
        short: "Details under each student's name.",
        description:
          "Details under each student's name on the Attendance dashboard. Off turns off both tabs below.",
        parts: [
          {
            id: "attendanceStudents",
            name: "Students tab",
            short: "Year group and the class each is in now.",
            description:
              "Each student's year group, and the class and teacher they are with now.",
          },
          {
            id: "attendanceExcusals",
            name: "Excusals tab",
            short: "Year group, excusal type and time out.",
            description:
              "Each student's year group, the excusal's type, and the time out after its duration.",
          },
        ],
      },
    ],
  },
  {
    id: "classroom",
    lms: ["classroom"],
    menuId: "group-classroom",
    title: "Google Classroom",
    summary:
      "More on a class's page in Google Classroom, once it is turned on in Learning platforms.",
    modules: [
      {
        id: "classroomExport",
        name: "Grades export",
        short: "Excel and CSV buttons on a class page.",
        description:
          "A class's returned grades, by student and piece of published coursework, as an Excel spreadsheet or a CSV, saved on your computer. Google asks once for permission to read grades, on the first export.",
        parts: [],
      },
      {
        id: "classroomAttendance",
        name: "Attendance",
        short: "Take attendance, saved to a Google Sheet.",
        description:
          "Take attendance on a class page: each student present, absent, late or excused, saved to the class's own Google Sheet in your Drive, made the first time. Google asks once for permission to make and edit only the files the extension creates.",
        parts: [],
      },
    ],
  },
];

/** What exists on any of these LMSs (adapter ids): the buckets and parts
    of the LMSs the extension supports, for the pages that draw switches.
    Pure. */
export function bucketsFor(lms: readonly string[]): Bucket[] {
  const on = (x: { lms?: readonly string[] }) =>
    !x.lms || x.lms.some((id) => lms.includes(id));
  return BUCKETS.filter(on).map((b) => ({
    ...b,
    modules: b.modules
      .filter(on)
      .map((m) => ({ ...m, parts: m.parts.filter(on) })),
  }));
}

/** Every module and part, in bucket order. */
export function allSwitches(): PartDef[] {
  return BUCKETS.flatMap((b) => b.modules.flatMap((m) => [m, ...m.parts]));
}
