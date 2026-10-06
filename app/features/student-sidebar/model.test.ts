import { describe, expect, it } from "vitest";

import { createStore } from "@/lib/store";
import type { Icons } from "@/toddle/shape";

import { createModel } from "./model";
import type { FromPage, OpenRequest, PageHalf, ToPage } from "./page";
import type { RosterApi } from "./types";

function fakePage() {
  const said: ToPage[] = [];
  let hear: (m: FromPage) => void = () => {};
  const page: PageHalf = {
    say: (m) => void said.push(m),
    listen: (fn) => void (hear = fn),
    chat: () => Promise.resolve(true),
    icons: createStore<Icons>(null),
    wantIcons: () => void said.push({ t: "icons?" }),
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
    expect(said).toContainEqual({ t: "context?", id: "8001" });
    expect(said).toContainEqual({ t: "icons?" });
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
    expect(model.state.get().open?.view).toMatchObject({
      kind: "class",
      classId: "7004",
      back: true,
    });
  });

  it("a teacher: their row's class with no Back, or their own card", () => {
    const { model } = setup();
    model.openFromPage({
      kind: "staff",
      id: "5004",
      name: "Ian Page",
      cls: { classId: "7004", title: "Chemistry 1", block: null },
    });
    expect(model.state.get().open?.view).toMatchObject({
      kind: "class",
      back: false,
    });
    model.openFromPage({ kind: "staff", id: "5005", name: "Tari", cls: null });
    expect(model.state.get().open?.view).toEqual({
      kind: "staff",
      id: "5005",
      name: "Tari",
    });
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

  it("switched off: closed, and the page half is told; nothing opens while off", () => {
    const { model, said, tell } = setup();
    model.openFromPage(student("8001"));
    model.setOn(false);
    expect(model.state.get().open).toBeNull();
    expect(said).toContainEqual({ t: "on", on: false });
    tell({ t: "open", open: student("8002") });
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
    /* without the timetable (no roster here), the dashboard's own data */
    expect(model.nowState()).toMatchObject({
      kind: "now",
      fromDashboard: true,
      block: { label: "Block 1", room: "" },
    });
  });

  it("the clock's tick draws again and asks again", () => {
    const { model, said, tell } = setup();
    model.openFromPage(student("8001"));
    const v = model.state.get().version;
    said.length = 0;
    tell({ t: "tick" });
    expect(model.state.get().version).toBe(v + 1);
    expect(said).toEqual([{ t: "context?", id: "8001" }]);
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

describe("the student's day, asked of the roster", () => {
  it("only once the academic year and the programme are known, and once per two minutes", async () => {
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
    } as unknown as RosterApi;
    const f = fakePage();
    const model = createModel(f.page, roster, () => "/platform/1/attendance");
    model.setOn(true);
    model.openFromPage(student("8001"));
    expect(model.nowState()).toEqual({ kind: "unknown" });
    expect(asked).toBe(0);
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
    expect(model.nowState()).toEqual({ kind: "loading" });
    expect(model.nowState()).toEqual({ kind: "loading" });
    expect(asked).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(model.nowState()).toEqual({ kind: "none" });
  });
});
