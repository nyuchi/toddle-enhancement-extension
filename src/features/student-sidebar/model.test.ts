import { describe, expect, it } from "vitest";

import { behind, createModel } from "./model";
import {
  CONTEXT_HOLD,
  CONTEXT_SETTINGS,
  type FromPage,
  type OpenRequest,
  type PageHalf,
  type ToPage,
} from "./page";
import type { LmsData } from "@/lms/data";

function fakePage() {
  const said: ToPage[] = [];
  let hear: (m: FromPage) => void = () => {};
  const page: PageHalf = {
    say: (m) => void said.push(m),
    listen: (fn) => void (hear = fn),
    chat: () => Promise.resolve(true),
    popover: () => Promise.resolve(true),
  };
  return { page, said, tell: (m: FromPage) => hear(m) };
}

const student = (id: string): Extract<OpenRequest, { kind: "student" }> => ({
  kind: "student",
  id,
  name: `Student ${id}`,
  href: "",
  now: null,
});

function setup(path = "/platform/1/attendance") {
  const f = fakePage();
  const model = createModel(f.page, null, () => path);
  model.setOn(true);
  return { ...f, model };
}

describe("one panel: open, switch, close", () => {
  it("a student opens it, focus on its close button; the page half is asked what it knows", () => {
    const { model, said } = setup();
    model.openFromPage(student("8001"));
    const s = model.state.get();
    expect(s.open).toMatchObject({
      key: "student:8001",
      path: "/platform/1/attendance",
      student: { id: "8001", name: "Student 8001" },
      view: null,
    });
    expect(s.focus).toMatchObject({ to: "close" });
    expect(said).toContainEqual({
      t: "context?",
      id: "8001",
      settings: CONTEXT_SETTINGS,
      hold: CONTEXT_HOLD,
    });
  });

  it("the same student again closes it; another switches to them", () => {
    const { model } = setup();
    model.openFromPage(student("8001"));
    const first = model.state.get().open!.n;
    model.openFromPage(student("8002"));
    expect(model.state.get().open?.key).toBe("student:8002");
    expect(model.state.get().open!.n).toBeGreaterThan(first);
    model.openFromPage(student("8002"));
    expect(model.state.get().open).toBeNull();
  });

  it("the 'Now:' line under a name: that student, in that class, never closing", () => {
    const { model } = setup();
    const now = {
      classId: "7004",
      title: "Chemistry 1",
      block: {
        label: "Block 3",
        time: "11:30",
        start: 690,
        end: 770,
        today: true,
      },
    };
    model.openFromPage({ ...student("8001"), now });
    model.openFromPage({ ...student("8001"), now });
    const open = model.state.get().open;
    expect(open?.view).toMatchObject({ kind: "class", classId: "7004" });
    /* Back goes to the student, and only to them */
    expect(open?.trail).toEqual([]);
    expect(behind(open)).toEqual({ kind: "student", name: "Student 8001" });
  });

  it("a teacher: their row's class with no Back, or their own card", () => {
    const { model } = setup();
    model.openFromPage({
      kind: "staff",
      id: "5004",
      name: "Ian Page",
      cls: { classId: "7004", title: "Chemistry 1", block: null },
    });
    expect(model.state.get().open?.view).toMatchObject({ kind: "class" });
    expect(behind(model.state.get().open)).toBeNull();
    model.openFromPage({ kind: "staff", id: "5005", name: "Tari", cls: null });
    expect(model.state.get().open?.view).toEqual({
      kind: "staff",
      id: "5005",
      name: "Tari",
      known: null,
    });
    expect(behind(model.state.get().open)).toBeNull();
    /* Esc with nowhere to go back to: closed */
    model.escape();
    expect(model.state.get().open).toBeNull();
  });

  it("Esc: from a class back to the student (focus on that class), then closed", () => {
    const { model } = setup();
    model.openFromPage(student("8001"));
    model.showClass({ classId: "7001", title: "Biology 1", block: null });
    expect(model.state.get().focus).toMatchObject({ to: "view" });
    model.escape();
    expect(model.state.get().open?.view).toBeNull();
    expect(model.state.get().focus).toMatchObject({
      to: "class",
      classId: "7001",
    });
    model.escape();
    expect(model.state.get().open).toBeNull();
  });

  it("a staff member from inside the panel: Back returns the way it came", () => {
    const { model } = setup();
    const ian = {
      id: "5004",
      name: "Ian Page",
      email: "ian.page@school.example",
      title: "Head of Science",
    };
    model.openFromPage(student("8001"));
    model.showClass({ classId: "7004", title: "Chemistry 1", block: null });
    model.showStaff(ian);
    let open = model.state.get().open!;
    expect(open.view).toEqual({
      kind: "staff",
      id: "5004",
      name: "Ian Page",
      known: ian,
    });
    expect(open.trail.map((v) => v.kind)).toEqual(["class"]);
    expect(behind(open)).toMatchObject({ kind: "class", classId: "7004" });
    expect(model.state.get().focus).toMatchObject({ to: "view" });
    /* the same person again: nothing more on the trail */
    model.showStaff(ian);
    expect(model.state.get().open!.trail).toHaveLength(1);
    /* one of their classes: on top of them */
    model.showClass({ classId: "7001", title: "Biology 1", block: null });
    open = model.state.get().open!;
    expect(open.trail.map((v) => v.kind)).toEqual(["class", "staff"]);
    model.back();
    expect(model.state.get().open!.view).toMatchObject({ kind: "staff" });
    expect(model.state.get().focus).toMatchObject({
      to: "class",
      classId: "7001",
    });
    model.back();
    expect(model.state.get().open!.view).toMatchObject({
      kind: "class",
      classId: "7004",
    });
    expect(model.state.get().focus).toMatchObject({
      to: "staff",
      staffId: "5004",
    });
    /* Esc: back to the student, then closed */
    model.escape();
    expect(model.state.get().open!.view).toBeNull();
    expect(model.state.get().open!.trail).toEqual([]);
    expect(behind(model.state.get().open)).toBeNull();
    model.escape();
    expect(model.state.get().open).toBeNull();
  });

  it("the 'Now:' line again, deep in the panel: the class, the student behind it, nothing else", () => {
    const { model } = setup();
    const now = { classId: "7004", title: "Chemistry 1", block: null };
    model.openFromPage(student("8001"));
    model.showClass({ classId: "7001", title: "Biology 1", block: null });
    model.showStaff({ id: "5003", name: "Sam Price", email: "", title: "" });
    model.openFromPage({ ...student("8001"), now });
    expect(model.state.get().open!.trail).toEqual([]);
    expect(model.state.get().open!.view).toMatchObject({ classId: "7004" });
  });

  it("switched off: closed, and the page half is told; nothing opens while off", () => {
    const { model, said, tell } = setup();
    model.openFromPage(student("8001"));
    model.setOn(false);
    expect(model.state.get().open).toBeNull();
    expect(said).toContainEqual({
      t: "on",
      on: false,
      path: window.location.pathname,
      programme: false,
    });
    tell({ t: "open", open: student("8002") });
    expect(model.state.get().open).toBeNull();
  });
});

describe("a class list from the gradebook toolbar (#184)", () => {
  it("opens the class on its Students tab, with no student and no Back; the same class again closes it", () => {
    const { model } = setup(
      "/platform/1/learning-course/9/class/7001/gradebook/assessments",
    );
    model.openClassList("7001");
    const s = model.state.get();
    expect(s.open).toMatchObject({
      key: "class:7001",
      student: null,
      view: { kind: "class", classId: "7001" },
      trail: [],
    });
    expect(s.section.class).toBe("students");
    expect(behind(s.open)).toBeNull();
    model.openClassList("7001");
    expect(model.state.get().open).toBeNull();
  });

  it("nothing while the sidebar or its Class lists part is off", () => {
    const { model } = setup();
    model.setParts({
      family: true,
      timetable: true,
      classLists: false,
      flags: true,
    });
    model.openClassList("7001");
    expect(model.state.get().open).toBeNull();
    model.setParts({
      family: true,
      timetable: true,
      classLists: true,
      flags: true,
    });
    model.setOn(false);
    model.openClassList("7001");
    expect(model.state.get().open).toBeNull();
  });
});

describe("a teacher's own class lists, from the extension's own control (issue 200)", () => {
  const me = { id: "81001", name: "Rudo Moyo", email: "", title: "" };
  it("opens their view on its Class lists section; the same again closes it", () => {
    const { model } = setup();
    model.openStaffLists(me);
    const s = model.state.get();
    expect(s.open).toMatchObject({
      key: "lists:81001",
      student: null,
      view: { kind: "staff", id: "81001", name: "Rudo Moyo" },
      trail: [],
    });
    expect(s.section.staff).toBe("lists");
    expect(behind(s.open)).toBeNull();
    model.openStaffLists(me);
    expect(model.state.get().open).toBeNull();
  });

  it("nothing while the Class lists part is off", () => {
    const { model } = setup();
    model.setParts({
      family: true,
      timetable: true,
      classLists: false,
      flags: true,
    });
    model.openStaffLists(me);
    expect(model.state.get().open).toBeNull();
  });
});

describe("another feature's panel in the sidebar (issue 214)", () => {
  const Body = () => null;
  it("opens as the sidebar's view, with its own title and no Back; the same panel again stays open", () => {
    const { model } = setup(
      "/platform/1/learning-course/9/class/7001/gradebook/grid",
    );
    expect(
      model.openPanel({ id: "edit-grades", title: "Edit grades", Body }),
    ).toBe(true);
    const s = model.state.get();
    expect(s.open).toMatchObject({
      key: "panel:edit-grades",
      student: null,
      view: { kind: "panel", id: "edit-grades", title: "Edit grades" },
      trail: [],
    });
    expect(s.focus).toMatchObject({ to: "close" });
    expect(behind(s.open)).toBeNull();
    const n = s.open!.n;
    expect(
      model.openPanel({ id: "edit-grades", title: "Edit grades", Body }),
    ).toBe(true);
    expect(model.state.get().open!.n).toBe(n);
  });

  it("quiet: focus stays where it is (the cell being edited keeps it)", () => {
    const { model } = setup();
    model.openPanel({ id: "edit-grades", title: "Edit grades", Body }, true);
    expect(model.state.get().focus).toBeNull();
  });

  it("closePanel closes only that panel", () => {
    const { model } = setup();
    model.openFromPage(student("8001"));
    model.closePanel("edit-grades");
    expect(model.state.get().open?.key).toBe("student:8001");
    model.openPanel({ id: "edit-grades", title: "Edit grades", Body });
    model.closePanel("edit-grades");
    expect(model.state.get().open).toBeNull();
  });

  it("nothing while the sidebar is off: the feature is told so", () => {
    const { model } = setup();
    model.setOn(false);
    expect(
      model.openPanel({ id: "edit-grades", title: "Edit grades", Body }),
    ).toBe(false);
    expect(model.state.get().open).toBeNull();
  });
});

describe("what the page half says", () => {
  it("its context is kept; the dashboard's 'Now' only for the student open", () => {
    const { model, tell } = setup();
    model.openFromPage(student("8001"));
    const dashNow = {
      label: "Block 1",
      time: "8:30",
      start: 510,
      end: 590,
      course: null,
      mark: null,
    };
    tell({
      t: "context",
      context: {
        year: "2026",
        v3: true,
        labels: null,
        chat: true,
        id: "8002",
        dashNow,
        dash: null,
      },
    });
    expect(model.state.get().page).toMatchObject({ year: "2026", chat: true });
    expect(model.state.get().dashNow).toBeNull();
    tell({
      t: "context",
      context: {
        year: "2026",
        v3: true,
        labels: null,
        chat: true,
        id: "8001",
        dashNow,
        dash: null,
      },
    });
    expect(model.state.get().dashNow).toEqual(dashNow);
    /* the dashboard's own "Now", as a block with no room or teacher */
    expect(model.dashNowBlock()).toMatchObject({
      label: "Block 1",
      room: "",
      teachers: [],
    });
  });

  it("the clock's tick draws again and asks again", () => {
    const { model, said, tell } = setup();
    model.openFromPage(student("8001"));
    const v = model.state.get().version;
    said.length = 0;
    tell({ t: "tick" });
    expect(model.state.get().version).toBe(v + 1);
    expect(said).toEqual([
      {
        t: "context?",
        id: "8001",
        settings: CONTEXT_SETTINGS,
        hold: CONTEXT_HOLD,
      },
    ]);
  });
});

describe("a class's teacher groups", () => {
  it("open per group, ticks per group; forgotten for another student, kept for the same", () => {
    const { model } = setup();
    model.openFromPage(student("8001"));
    model.setGroupOpen("all:7001", true);
    model.setTicked("7001", "5003", false);
    expect(model.state.get().groups).toEqual({
      student: "8001",
      open: { "all:7001": true },
      off: { "7001": { "5003": true } },
    });
    model.close();
    model.openFromPage(student("8001"));
    expect(model.state.get().groups.open["all:7001"]).toBe(true);
    model.openFromPage(student("8002"));
    expect(model.state.get().groups).toEqual({
      student: "8002",
      open: {},
      off: {},
    });
    model.setTicked("7001", "5003", false);
    model.setTicked("7001", "5003", true);
    expect(model.state.get().groups.off["7001"]).toEqual({});
  });

  it("a double period's two groups keep their own ticks", () => {
    const { model } = setup();
    model.openFromPage(student("8001"));
    model.setTicked("today0:7001", "5003", false);
    expect(model.state.get().groups.off["today0:7001"]).toEqual({
      "5003": true,
    });
    expect(model.state.get().groups.off["today1:7001"]).toBeUndefined();
  });
});

describe("the model never reads today's timetable", () => {
  it("opening a student and a class, the year known, asks Toddle for no day: only the timetable's own components do", () => {
    let asked = 0;
    const roster = {
      studentDay: () => {
        asked++;
        return Promise.resolve({
          slots: [],
          marks: {},
          byCourse: {},
          daily: null,
        });
      },
    } as unknown as LmsData;
    const f = fakePage();
    const model = createModel(f.page, roster, () => "/platform/1/attendance");
    model.setOn(true);
    model.openFromPage(student("8001"));
    f.tell({
      t: "context",
      context: {
        year: "2026",
        v3: false,
        labels: null,
        chat: false,
        id: "8001",
        dashNow: null,
        dash: null,
      },
    });
    model.showClass({ classId: "7001", title: "Biology 1", block: null });
    model.back();
    expect(asked).toBe(0);
    expect(model.dashBlock("7001")).toBeNull();
    expect(model.path()).toBe("/platform/1/attendance");
  });
});
