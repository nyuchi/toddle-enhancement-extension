// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  type DayAsk,
  REFRESH_MS,
  classBlock,
  createTimetable,
  nowFrom,
} from "./timetable";
import type { Day, LmsData, Slot } from "@/lms/data";
import type { Block } from "./types";

const slot = (over: Partial<Slot>): Slot => ({
  id: "s",
  periodId: "p1",
  label: "Block 1",
  start: 510,
  end: 590,
  course: { id: "7001", title: "Biology 1" },
  room: "Room 4",
  teachers: [],
  ...over,
});
const day = (slots: Slot[]): Day => ({
  slots,
  marks: {},
  byCourse: {},
  daily: null,
});
const ask = (over: Partial<DayAsk> = {}): DayAsk => ({
  studentId: "8001",
  date: "2026-10-06",
  year: "9001",
  programme: "1",
  v3: false,
  ...over,
});

/** A roster whose answers the test gives, one by one, by student. */
function controlled() {
  const pending: {
    id: string;
    resolve: (d: Day) => void;
    reject: (e: Error) => void;
  }[] = [];
  const roster = {
    studentDay: (id: string) =>
      new Promise<Day>((resolve, reject) =>
        pending.push({ id, resolve, reject }),
      ),
  } as unknown as LmsData;
  return { roster, pending };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("today's timetable: asked only by its components", () => {
  it("no programme in the address, or no academic year yet: nothing is asked", () => {
    const { roster, pending } = controlled();
    const t = createTimetable(roster);
    expect(t.read(ask({ programme: null }))).toEqual({ kind: "no-programme" });
    expect(t.read(ask({ year: null }))).toEqual({ kind: "no-year" });
    expect(pending.length).toBe(0);
  });

  it("asked once per student and date, loading until it comes, then the day", async () => {
    const { roster, pending } = controlled();
    const t = createTimetable(roster);
    expect(t.read(ask())).toEqual({ kind: "loading" });
    expect(t.read(ask())).toEqual({ kind: "loading" });
    expect(pending.length).toBe(1);
    const v = t.version.get();
    pending[0]!.resolve(day([]));
    await settle();
    expect(t.version.get()).toBe(v + 1);
    expect(t.read(ask())).toEqual({ kind: "day", day: day([]) });
    expect(pending.length).toBe(1);
  });

  it("a slow answer for one student is never shown for the next", async () => {
    const { roster, pending } = controlled();
    const t = createTimetable(roster);
    t.read(ask({ studentId: "8001" }));
    t.read(ask({ studentId: "8002" }));
    const bo = day([slot({ course: { id: "7002", title: "Biology 2" } })]);
    pending[1]!.resolve(bo);
    await settle();
    /* Alex's answer comes late, after Bo's */
    pending[0]!.resolve(day([slot({})]));
    await settle();
    expect(t.read(ask({ studentId: "8002" }))).toEqual({
      kind: "day",
      day: bo,
    });
    expect(t.read(ask({ studentId: "8001" }))).toMatchObject({
      kind: "day",
      day: { slots: [{ course: { id: "7001" } }] },
    });
  });

  it("an older request's answer never overwrites a newer one's", async () => {
    const { roster, pending } = controlled();
    let at = 0;
    const t = createTimetable(roster, () => at);
    t.read(ask());
    pending[0]!.resolve(day([]));
    await settle();
    at = REFRESH_MS;
    t.read(ask()); // a refresh for fresh marks
    expect(pending.length).toBe(2);
    t.retry(ask()); // forgotten: asked afresh
    t.read(ask());
    expect(pending.length).toBe(3);
    pending[2]!.resolve(day([slot({})]));
    await settle();
    pending[1]!.resolve(day([]));
    await settle();
    expect(t.read(ask())).toMatchObject({
      kind: "day",
      day: { slots: [{ id: "s" }] },
    });
  });

  it("a failed first answer is an error, and Retry asks again; a failed refresh keeps the day", async () => {
    const { roster, pending } = controlled();
    let at = 0;
    const t = createTimetable(roster, () => at);
    t.read(ask());
    pending[0]!.reject(new Error("Toddle said no"));
    await settle();
    expect(t.read(ask())).toEqual({ kind: "error", reason: "refused" });
    expect(pending.length).toBe(1);
    t.retry(ask());
    expect(t.read(ask())).toEqual({ kind: "loading" });
    pending[1]!.resolve(day([]));
    await settle();
    at = REFRESH_MS;
    t.read(ask());
    pending[2]!.reject(new Error("offline"));
    await settle();
    expect(t.read(ask())).toEqual({ kind: "day", day: day([]) });
  });

  it("another academic year or timetable model is asked afresh", () => {
    const { roster, pending } = controlled();
    const t = createTimetable(roster);
    t.read(ask());
    t.read(ask({ v3: true }));
    t.read(ask({ year: "9002" }));
    expect(pending.length).toBe(3);
  });

  it("without the roster: an error, never a request", () => {
    const t = createTimetable(null);
    expect(t.read(ask())).toEqual({ kind: "error", reason: "unsupported" });
  });
});

describe("what the components draw", () => {
  const DASH: Block = {
    label: "Block 3",
    time: "11:30",
    start: 690,
    end: 770,
    course: { id: "7004", title: "Chemistry 1" },
    room: "",
    teachers: [],
    mark: null,
  };

  it("the Now card: a day's block, no classes, or the timetable's own state", () => {
    expect(
      nowFrom({ kind: "day", day: day([slot({})]) }, 520, null),
    ).toMatchObject({ kind: "now", block: { label: "Block 1" } });
    expect(nowFrom({ kind: "day", day: day([]) }, 520, null)).toEqual({
      kind: "none",
    });
    for (const kind of ["loading", "none-set", "no-programme"] as const)
      expect(nowFrom({ kind }, 520, DASH)).toEqual({ kind });
    /* a failed day keeps its reason, for "not found: <why>" */
    expect(nowFrom({ kind: "error", reason: "blocked" }, 520, DASH)).toEqual({
      kind: "error",
      reason: "blocked",
    });
    /* the dashboard's own "Now" only while the academic year is unknown */
    expect(nowFrom({ kind: "no-year" }, 700, DASH)).toMatchObject({
      kind: "now",
      fromDashboard: true,
    });
    expect(nowFrom({ kind: "no-year" }, 700, null)).toEqual({
      kind: "no-year",
    });
  });

  it("a class view's block: the line's own, its room filled; or the one now from the full list", () => {
    const d = day([
      slot({}),
      slot({
        id: "s3",
        periodId: "p3",
        label: "Block 3",
        start: 690,
        end: 770,
        course: { id: "7004", title: "Chemistry 1" },
        room: "Lab 2",
      }),
    ]);
    const line = {
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
      today: true,
    };
    expect(classBlock(line, "7004", d, 700)).toMatchObject({ room: "Lab 2" });
    expect(classBlock(line, "7004", null, 700)).toBe(line);
    expect(classBlock(null, "7004", d, 700)).toMatchObject({
      label: "Block 3",
      room: "Lab 2",
      today: true,
    });
    /* not the class they are in now: no block */
    expect(classBlock(null, "7001", d, 700)).toBeNull();
    expect(classBlock(null, "7004", null, 700)).toBeNull();
  });
});
