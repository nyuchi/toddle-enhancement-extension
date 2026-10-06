/**
 * The sidebar's state and what changes it, outside React: who is open, in
 * which view, what the page half last said, and the requests to it. The
 * panel (Sidebar.tsx) draws from this; the page half, the keyboard and the
 * clock change it. Tested in model.test.ts.
 *
 * One panel: a click on the student who is open closes it, a click on
 * another switches to them. In it, the student; or a class (its teachers,
 * the block it is in); or a teacher's card.
 */
import { createStore, type Store } from "@/lib/store";

import { now } from "@/toddle/clock";
import { type DayState, type ViewBlock, dayState, minutesOf } from "./logic";
import type {
  ClassAt,
  DashNow,
  OpenRequest,
  PageContext,
  PageHalf,
} from "./page";
import { sidebarData, type SidebarData } from "./data";
import type { Block, Person, RosterApi } from "./types";

export type View =
  | null
  | {
      kind: "class";
      classId: string;
      title: string;
      block: ViewBlock | null;
      /* opened from a student: Back returns to them */
      back: boolean;
    }
  | { kind: "staff"; id: string; name: string };

export interface Opened {
  /* one more for every panel opened, to start each one afresh */
  n: number;
  /* "student:<id>" or "staff:<id>": the same one again closes it */
  key: string;
  /* the page it was opened on: another page closes it */
  path: string;
  student: { id: string; name: string; href: string } | null;
  view: View;
}

export type Tab = "today" | "all";

/** Where focus goes once the panel has drawn. */
export type FocusTo =
  | { n: number; to: "close" }
  | { n: number; to: "view" }
  | { n: number; to: "class"; classId: string };

export interface SidebarState {
  /* the sidebar's switch, the master switch and the licence agree */
  on: boolean;
  open: Opened | null;
  /* what the page half last said about the page (the academic year,
     Toddle's settings and chat) */
  page: Omit<PageContext, "id" | "dashNow">;
  /* what the dashboard already loaded about the open student */
  dashNow: DashNow | null;
  /* the Classes tab, remembered while the page is open */
  tab: Tab;
  /* flags hidden everywhere (the class on <html>, flags feature) */
  flagsHidden: boolean;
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

/** The Now card's state; a block from the dashboard's own data has no room
    or timetabled teacher. */
export type NowState = DayState & { fromDashboard?: boolean };

export interface SidebarModel {
  readonly state: Store<SidebarState>;
  readonly data: SidebarData;
  readonly page: PageHalf;
  /** A request from the page half to open (or close) the panel. */
  openFromPage(req: OpenRequest): void;
  close(): void;
  /** Show a class, from the student (Back returns) or on its own. */
  showClass(cv: ClassAt): void;
  /** From a class back to its student, focus on that class. */
  back(): void;
  /** Esc: back to the student from a class, else close. */
  escape(): void;
  setTab(tab: Tab): void;
  setOn(on: boolean): void;
  setFlagsHidden(hidden: boolean): void;
  /** Ask the page half for what it knows now (and the time). */
  refresh(): void;
  /** The clock moved, or data arrived. */
  changed(): void;
  /** What the Now card says for the open student, now. */
  nowState(): NowState;
  /** A class's block, when the student is in it now (for a class opened
      from the full list). */
  blockFor(classId: string): ViewBlock | null;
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
  roster: RosterApi | null,
  where: () => string = () => window.location.pathname,
): SidebarModel {
  let n = 0;
  const state = createStore<SidebarState>({
    on: false,
    open: null,
    page: NO_PAGE,
    dashNow: null,
    tab: "today",
    flagsHidden: false,
    version: 0,
    focus: null,
    groups: { student: null, open: {}, off: {} },
  });
  const set = (patch: Partial<SidebarState>) =>
    state.set((s) => ({ ...s, ...patch }));
  const changed = () => set({ version: state.get().version + 1 });
  const data = sidebarData(roster, changed);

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
    }
  });

  function refresh() {
    const open = state.get().open;
    if (!open) return;
    page.say({ t: "context?", id: open.student?.id ?? null });
  }

  function start(opened: Omit<Opened, "n" | "path">) {
    n++;
    const student = opened.student?.id ?? null;
    const groups = state.get().groups;
    set({
      open: { ...opened, n, path: where() },
      dashNow: null,
      focus: { n, to: "close" },
      groups:
        groups.student === student ? groups : { student, open: {}, off: {} },
    });
    refresh();
    page.wantIcons();
  }

  function close() {
    if (state.get().open) set({ open: null, dashNow: null, focus: null });
  }

  function showClass(cv: ClassAt) {
    const open = state.get().open;
    if (!open) return;
    set({
      open: {
        ...open,
        view: {
          kind: "class",
          classId: cv.classId,
          title: cv.title,
          block: cv.block ? { ...cv.block } : null,
          back: !!open.student,
        },
      },
      focus: { n: ++n, to: "view" },
    });
  }

  function openFromPage(req: OpenRequest) {
    const key = `${req.kind}:${req.id}`;
    const open = state.get().open;
    if (req.kind === "student") {
      if (req.now) {
        /* the "Now:" line under a name: that student, in that class */
        if (open?.key !== key)
          start({
            key,
            student: { id: req.id, name: req.name, href: req.href },
            view: null,
          });
        showClass(req.now);
        return;
      }
      if (open?.key === key) return close();
      start({
        key,
        student: { id: req.id, name: req.name, href: req.href },
        view: null,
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
            back: false,
          }
        : { kind: "staff", id: req.id, name: req.name },
    });
  }

  function nowState(): NowState {
    const s = state.get();
    const id = s.open?.student?.id;
    if (!id) return { kind: "unknown" };
    const at = now();
    const d = data.day(id, at, s.page.year, programmeOf(where()), s.page.v3);
    if (d && typeof d === "object") return dayState(d, minutesOf(at));
    if (d === "loading") return { kind: "loading" };
    /* without today's timetable (the academic year not known yet), on the
       dashboard: from what its Students tab already loaded */
    if (s.dashNow)
      return { kind: "now", block: dashBlock(s.dashNow), fromDashboard: true };
    return { kind: "unknown" };
  }

  function back() {
    const open = state.get().open;
    const view = open?.view;
    if (!open || !view) return;
    set({
      open: { ...open, view: null },
      focus:
        view.kind === "class"
          ? { n: ++n, to: "class", classId: view.classId }
          : { n: ++n, to: "close" },
    });
  }

  return {
    state,
    data,
    page,
    openFromPage,
    close,
    showClass,
    back,
    escape() {
      const open = state.get().open;
      if (!open) return;
      if (open.view?.kind === "class" && open.view.back) back();
      else close();
    },
    setTab: (tab) => set({ tab }),
    setOn(on) {
      if (on === state.get().on) return;
      set({ on, ...(on ? {} : { open: null, dashNow: null, focus: null }) });
      page.say({ t: "on", on });
    },
    setFlagsHidden(hidden) {
      if (hidden !== state.get().flagsHidden) set({ flagsHidden: hidden });
    },
    refresh,
    changed,
    nowState,
    blockFor(classId) {
      const st = nowState();
      const b = st.kind === "now" ? st.block : null;
      if (b?.course?.id === classId)
        return {
          label: b.label,
          time: b.time,
          start: b.start,
          end: b.end,
          room: b.room,
          teachers: b.teachers,
          today: true,
        };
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
  return typeof info === "object" ? info.primaryTeachers : [];
}
