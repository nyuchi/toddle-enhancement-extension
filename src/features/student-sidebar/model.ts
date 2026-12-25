/**
 * The sidebar's state and what changes it, outside React: who is open, in
 * which view, what the page half last said, and the requests to it. The
 * panel (Sidebar.tsx) draws from this; the page half, the keyboard and the
 * clock change it. Tested in model.test.ts.
 *
 * One panel: a click on the student who is open closes it, a click on
 * another switches to them. In it, the student; or a class (its teachers,
 * the block it is in); or a staff member. A class or a staff member opened
 * from inside the panel goes on a trail, so Back returns the way it came:
 * student → class → staff → Back → class → Back → student.
 */
import type { ComponentType } from "react";

import { createStore, type Store } from "@/lib/store";
import { noteContract } from "@/toddle/compat/record";

import type { ViewBlock } from "./logic";
import type {
  ClassAt,
  DashNow,
  OpenRequest,
  PageContext,
  PageHalf,
} from "./page";
import { CONTEXT_HOLD, CONTEXT_SETTINGS, onFor } from "./page";
import { loaded, sidebarData, type SidebarData } from "./data";
import { createTimetable, type TimetableSource } from "./timetable";

/* Toddle answering the extension's queries (src/toddle/contract.ts) */
const CHANNEL = "sidebar.page-hook.query-channel";
import type { Person, LmsData } from "@/lms/data";
import type { Block } from "./types";

export type View =
  | null
  | {
      kind: "class";
      classId: string;
      title: string;
      block: ViewBlock | null;
    }
  | {
      kind: "staff";
      id: string;
      name: string;
      /* what was known of them where they were clicked (a day's block
         knows their photo; a class, their email), or null */
      known: Person | null;
    }
  | PanelView;

/** Another feature's panel in the sidebar (issue 214: the gradebook's
    Edit grades): its own title on the top bar and its own body. */
export interface PanelView {
  kind: "panel";
  id: string;
  title: string;
  Body: ComponentType;
  /** The panel is gone: closed (×, Esc, another page) or replaced by
      another view (a student clicked). */
  onClose?: (why: "dismissed" | "replaced") => void;
}

export interface Opened {
  /* one more for every panel opened, to start each one afresh */
  n: number;
  /* "student:<id>", "staff:<id>" or "class:<id>" (a class list opened
     from a page's own control): the same one again closes it */
  key: string;
  /* the page it was opened on: another page closes it */
  path: string;
  student: { id: string; name: string; href: string } | null;
  view: View;
  /* the views behind this one, the last the nearest: Back goes there,
     then to the student (if there is one) */
  trail: Exclude<View, null>[];
}

/** A view to go Back to, or the student; null when Back has nowhere to go
    (the panel's first view, opened from the page with no student). */
export function behind(
  open: Opened | null,
): Exclude<View, null> | { kind: "student"; name: string } | null {
  if (!open?.view) return null;
  const last = open.trail[open.trail.length - 1];
  if (last) return last;
  return open.student ? { kind: "student", name: open.student.name } : null;
}

/* Back far enough for anyone: older steps are let go. */
const TRAIL_MAX = 20;

/** The student view's tabs, and the staff view's. */
export type StudentSection = "student" | "family" | "timetable" | "teachers";
/** The staff view's tabs, as the student view's: who they are first. */
export type StaffSection = "educator" | "teaches" | "lists";
/** The class view's tabs. */
export type ClassSection = "class" | "timetable" | "teachers" | "students";

/** Where focus goes once the panel has drawn. */
export type FocusTo =
  | { n: number; to: "close" }
  | { n: number; to: "view" }
  | { n: number; to: "class"; classId: string }
  | { n: number; to: "staff"; staffId: string };

/** The sidebar's parts, each with its own switch (src/lib/settings.ts):
    off, that part is not drawn and nothing is asked of Toddle for it. */
export interface SidebarParts {
  /* the Family tab: contacts and family accounts */
  family: boolean;
  /* the Now card, the day's code, the Timetable tab, a class's week */
  timetable: boolean;
  /* a teacher's class lists */
  classLists: boolean;
  /* the student's flags in the panel */
  flags: boolean;
}
export const ALL_PARTS: SidebarParts = Object.freeze({
  family: true,
  timetable: true,
  classLists: true,
  flags: true,
});

export interface SidebarState {
  /* the sidebar's switch and the master switch agree */
  on: boolean;
  parts: SidebarParts;
  open: Opened | null;
  /* what the page half last said about the page (the academic year,
     Toddle's settings and chat) */
  page: Omit<PageContext, "id" | "dashNow">;
  /* what the dashboard already loaded about the open student */
  dashNow: DashNow | null;
  /* the student and staff views' tabs, remembered while the page is open:
     a teacher who works in Family finds Family on the next student */
  section: {
    student: StudentSection;
    staff: StaffSection;
    class: ClassSection;
  };
  /* the teacher chose to conceal student flags (the flags feature's
     choice, as the extension's own storage says it) */
  flagsConcealed: boolean;
  /* while concealed, the student whose flags the teacher chose to see
     ("Show flags", a person's click): shown in the panel and in Toddle's
     page for them alone (src/features/flags/reveal.ts). Never stored; ends
     when the panel closes, another student or a class view opens, or flags
     are concealed (or shown) again. */
  flagsShownFor: string | null;
  /* bumped when data arrives or the clock moves: draw again */
  version: number;
  focus: FocusTo | null;
  groups: Groups;
}

/** A class's teachers, as a group (TeacherGroup.tsx): which are open (per
    tab, "today:<classId>" or "all:<classId>") and who is unticked (per
    class, shared by both tabs). Kept per student, not only in the page:
    the Today tab redraws as blocks start and end, and the clock must not
    undo a teacher's choices. Forgotten when another student is shown. */
export interface Groups {
  student: string | null;
  open: Record<string, boolean>;
  off: Record<string, Record<string, boolean>>;
}

export interface SidebarModel {
  readonly state: Store<SidebarState>;
  readonly data: SidebarData;
  /** Today's timetable: read only by its own components
      (TodayTimetable.tsx). Nothing else here reads it. */
  readonly timetable: TimetableSource;
  readonly page: PageHalf;
  /** The page's address (location.pathname). */
  path(): string;
  /** A request from the page half to open (or close) the panel. */
  openFromPage(req: OpenRequest): void;
  /** A class's list in one click, from the extension's own control on the
      page (the gradebook toolbar, issue 184): the class, on its Students tab.
      The same class again closes it. Nothing while the sidebar or its
      Class lists part is off. */
  openClassList(classId: string): void;
  /** A teacher's own class lists in one click, from the extension's own
      control on the page (Google Classroom's My classes, issue 200): their
      view, on its Class lists section. The same again closes it. Nothing
      while the sidebar or its Class lists part is off. */
  openStaffLists(person: Person): void;
  close(): void;
  /** Another feature's panel, as the sidebar's view (issue 214). The same
      panel already open stays open. `quiet`: focus stays where it is (the
      feature has its own control on the page focused). False while the
      sidebar is off: nothing opened. */
  openPanel(p: Omit<PanelView, "kind">, quiet?: boolean): boolean;
  /** That panel closed, if it is the one open. */
  closePanel(id: string): void;
  /** Show a class, from what is shown now (Back returns to it). */
  showClass(cv: ClassAt): void;
  /** Show a staff member, from what is shown now (Back returns to it). */
  showStaff(person: Person): void;
  /** Back to the view before (or the student), focus on what was opened. */
  back(): void;
  /** Esc: Back while there is somewhere to go back to, else close. */
  escape(): void;
  /** Choose the student or staff view's tab. */
  setSection(
    which:
      | { student: StudentSection }
      | { staff: StaffSection }
      | { class: ClassSection },
  ): void;
  setOn(on: boolean): void;
  setParts(parts: SidebarParts): void;
  setFlagsConcealed(concealed: boolean): void;
  /** "Show flags" (show) or "Conceal flags" for the student open in the
      panel, while flags are concealed. Called on a person's click only
      (Flags.tsx). Anyone else, or flags shown: nothing. */
  showFlags(studentId: string, show: boolean): void;
  /** The student whose flags are shown in Toddle's page right now: the
      one open in the panel, in their own view, after "Show flags". */
  flagsRevealed(): string | null;
  /** Ask the page half for what it knows now (and the time). */
  refresh(): void;
  /** The clock moved, or data arrived. */
  changed(): void;
  /** The Attendance dashboard's own "Now" for the open student, as a
      block (it has no room or timetabled teacher), or null. */
  dashNowBlock(): Block | null;
  /** A class's block from the open student's dashboard line, or null:
      for a class opened from the full list. Not from the timetable. */
  dashBlock(classId: string): ViewBlock | null;
  /** Open or close a class's group in one tab. */
  setGroupOpen(key: string, open: boolean): void;
  /** Tick or untick a teacher in a class's group. */
  /** A teacher ticked or not in one group (its scope:class key). */
  setTicked(group: string, teacherId: string, ticked: boolean): void;
}

const NO_PAGE: SidebarState["page"] = {
  year: null,
  v3: false,
  labels: null,
  chat: false,
  dash: null,
};

/** A dashboard "Now" as a block (it has no room or timetabled teacher). */
function dashBlock(n: DashNow): Block {
  return {
    label: n.label,
    time: n.time,
    start: n.start,
    end: n.end,
    course: n.course,
    room: "",
    teachers: [],
    mark: n.mark,
  };
}

export function programmeOf(pathname: string): string | null {
  return /^\/platform\/(\d+)/.exec(pathname)?.[1] ?? null;
}

export function createModel(
  page: PageHalf,
  roster: LmsData | null,
  where: () => string = () => window.location.pathname,
): SidebarModel {
  let n = 0;
  /* the address the page half was last told about (setOn) */
  let saidPath: string | null = null;
  const state = createStore<SidebarState>({
    on: false,
    parts: ALL_PARTS,
    open: null,
    page: NO_PAGE,
    dashNow: null,
    section: { student: "student", staff: "educator", class: "class" },
    flagsConcealed: false,
    flagsShownFor: null,
    version: 0,
    focus: null,
    groups: { student: null, open: {}, off: {} },
  });
  const set = (patch: Partial<SidebarState>) =>
    state.set((s) => ({ ...s, ...patch }));
  const changed = () => set({ version: state.get().version + 1 });
  const data = sidebarData(roster, changed, (reason) => {
    if (reason === null) noteContract(CHANNEL, "ok");
    else if (reason === "blocked")
      noteContract(CHANNEL, "changed", { blocked: true });
  });
  const timetable = createTimetable(roster);

  page.listen((msg) => {
    if (msg.t === "context") {
      const { id, dashNow, ...rest } = msg.context;
      const open = state.get().open;
      set({
        page: rest,
        ...(id && open?.student?.id === id ? { dashNow } : {}),
      });
    } else if (msg.t === "tick") {
      changed();
      refresh();
    } else if (msg.t === "open") {
      if (state.get().on) openFromPage(msg.open);
    } else if (msg.t === "intent") {
      /* ahead of a likely click: the student's roster only (one request,
         kept a few minutes), never their flags, homeroom or day */
      if (state.get().on) void data.details(msg.id);
    }
  });

  function refresh() {
    const open = state.get().open;
    if (!open) return;
    page.say({
      t: "context?",
      id: open.student?.id ?? null,
      settings: CONTEXT_SETTINGS,
      hold: CONTEXT_HOLD,
    });
  }

  function start(opened: Omit<Opened, "n" | "path">) {
    n++;
    const student = opened.student?.id ?? null;
    const groups = state.get().groups;
    set({
      open: { ...opened, n, path: where() },
      dashNow: null,
      /* a new panel starts with flags as the teacher chose: concealed */
      flagsShownFor: null,
      focus: { n, to: "close" },
      groups:
        groups.student === student ? groups : { student, open: {}, off: {} },
    });
    refresh();
  }

  function close() {
    if (state.get().open)
      set({ open: null, dashNow: null, focus: null, flagsShownFor: null });
  }

  /** Show a view on top of what is shown now, which goes on the trail. */
  function push(view: Exclude<View, null>) {
    const open = state.get().open;
    if (!open) return;
    const trail = open.view
      ? [...open.trail, open.view].slice(-TRAIL_MAX)
      : open.trail;
    set({
      open: { ...open, view, trail },
      /* the student's flags are not in another view: concealed again */
      flagsShownFor: null,
      focus: { n: ++n, to: "view" },
    });
  }

  function showClass(cv: ClassAt) {
    push({
      kind: "class",
      classId: cv.classId,
      title: cv.title,
      block: cv.block ? { ...cv.block } : null,
    });
  }

  function showStaff(p: Person) {
    const view = state.get().open?.view;
    const id = String(p.id);
    /* already shown: nothing to stack */
    if (view?.kind === "staff" && view.id === id) return;
    push({ kind: "staff", id, name: p.name, known: { ...p, id } });
  }

  function openFromPage(req: OpenRequest) {
    const key = `${req.kind}:${req.id}`;
    const open = state.get().open;
    if (req.kind === "student") {
      if (req.now) {
        /* the "Now:" line under a name: that student, in that class, the
           student behind it and nothing else */
        if (open?.key !== key)
          start({
            key,
            student: { id: req.id, name: req.name, href: req.href },
            view: null,
            trail: [],
          });
        else set({ open: { ...open, view: null, trail: [] } });
        showClass(req.now);
        return;
      }
      if (open?.key === key) return close();
      start({
        key,
        student: { id: req.id, name: req.name, href: req.href },
        view: null,
        trail: [],
      });
      return;
    }
    if (open?.key === key) return close();
    /* a teacher: their row's class, in its block; or just the teacher */
    start({
      key,
      student: null,
      view: req.cls
        ? {
            kind: "class",
            classId: req.cls.classId,
            title: req.cls.title,
            block: req.cls.block,
          }
        : { kind: "staff", id: req.id, name: req.name, known: null },
      trail: [],
    });
  }

  function openPanel(p: Omit<PanelView, "kind">, quiet = false): boolean {
    const s = state.get();
    if (!s.on) return false;
    const key = `panel:${p.id}`;
    if (s.open?.key === key) return true;
    start({
      key,
      student: null,
      view: { kind: "panel", ...p },
      trail: [],
    });
    if (quiet) set({ focus: null });
    return true;
  }

  function closePanel(id: string) {
    if (state.get().open?.key === `panel:${id}`) close();
  }

  function openClassList(classId: string) {
    const s = state.get();
    if (!s.on || !s.parts.classLists) return;
    const key = `class:${classId}`;
    if (s.open?.key === key) return close();
    start({
      key,
      student: null,
      view: { kind: "class", classId, title: "", block: null },
      trail: [],
    });
    set({ section: { ...state.get().section, class: "students" } });
    data.classStudents(classId);
  }

  function openStaffLists(p: Person) {
    const s = state.get();
    if (!s.on || !s.parts.classLists) return;
    const id = String(p.id);
    const key = `lists:${id}`;
    if (s.open?.key === key) return close();
    start({
      key,
      student: null,
      view: { kind: "staff", id, name: p.name, known: { ...p, id } },
      trail: [],
    });
    set({ section: { ...state.get().section, staff: "lists" } });
    data.staffClasses(id);
  }

  function back() {
    const open = state.get().open;
    const view = open?.view;
    if (!open || !view || !behind(open)) return;
    const trail = open.trail.slice(0, -1);
    const to = open.trail[open.trail.length - 1] ?? null;
    set({
      open: { ...open, view: to, trail },
      /* focus on what was opened from there: the class's row, the
         person's name */
      focus:
        view.kind === "class"
          ? { n: ++n, to: "class", classId: view.classId }
          : { n: ++n, to: "staff", staffId: view.id },
    });
  }

  return {
    state,
    data,
    timetable,
    page,
    path: where,
    openFromPage,
    openClassList,
    openStaffLists,
    close,
    openPanel,
    closePanel,
    showClass,
    showStaff,
    back,
    escape() {
      const open = state.get().open;
      if (!open) return;
      if (behind(open)) back();
      else close();
    },
    setSection(which) {
      set({ section: { ...state.get().section, ...which } });
    },
    setParts(parts) {
      const was = state.get().parts;
      if (
        was.family === parts.family &&
        was.timetable === parts.timetable &&
        was.classLists === parts.classLists &&
        was.flags === parts.flags
      )
        return;
      set({ parts: { ...parts } });
    },
    setOn(on) {
      /* said again on every new address, even when unchanged: the page
         half takes clicks only on the address it was told about */
      const path = window.location.pathname;
      if (on === state.get().on && path === saidPath) return;
      saidPath = path;
      if (on !== state.get().on)
        set({
          on,
          ...(on
            ? {}
            : { open: null, dashNow: null, focus: null, flagsShownFor: null }),
        });
      page.say(onFor(on, path));
    },
    setFlagsConcealed(concealed) {
      /* either way, a reveal ends: concealing again conceals everything */
      if (concealed !== state.get().flagsConcealed)
        set({ flagsConcealed: concealed, flagsShownFor: null });
    },
    showFlags(studentId, show) {
      const s = state.get();
      if (!show) {
        if (s.flagsShownFor !== null) set({ flagsShownFor: null });
        return;
      }
      if (
        s.on &&
        s.flagsConcealed &&
        s.open?.student?.id === studentId &&
        !s.open.view
      )
        set({ flagsShownFor: studentId });
    },
    flagsRevealed() {
      const s = state.get();
      const id = s.flagsShownFor;
      return id &&
        s.on &&
        s.flagsConcealed &&
        s.open?.student?.id === id &&
        !s.open.view
        ? id
        : null;
    },
    refresh,
    changed,
    dashNowBlock() {
      const n = state.get().dashNow;
      return n ? dashBlock(n) : null;
    },
    dashBlock(classId) {
      const dash = state.get().page.dash;
      return dash && dash.classId === classId ? dash.block : null;
    },
    setGroupOpen(key, open) {
      const g = state.get().groups;
      set({ groups: { ...g, open: { ...g.open, [key]: open } } });
    },
    setTicked(group, teacherId, ticked) {
      const g = state.get().groups;
      const off = { ...g.off[group] };
      if (ticked) delete off[teacherId];
      else off[teacherId] = true;
      set({ groups: { ...g, off: { ...g.off, [group]: off } } });
    },
  };
}

/** The timetabled teachers of the block now; from the dashboard's data,
    which has none, the class's primary teacher. */
export function slotTeachers(
  data: SidebarData,
  block: Block,
  fromDashboard: boolean,
): Person[] {
  if (block.teachers.length) return block.teachers;
  if (!fromDashboard || !block.course) return [];
  const info = data.classInfo(block.course.id);
  return loaded(info) ? info.primaryTeachers : [];
}
