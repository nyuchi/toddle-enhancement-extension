import { describe, expect, it } from "vitest";

import { classEntry, classroomData, studentOf } from "./classroom-data";
import { courseForSegment, whyNot } from "./classroom-launch";

const course = {
  id: "634567",
  name: "Biology 9",
  section: "Period 2",
  ownerId: "111",
  link: "https://classroom.google.com/c/NjM0NTY3",
};

/** A worker that answers from a table, and the questions it was sent. */
function worker(answers: Record<string, unknown>) {
  const sent: { ask: { op: string }; interactive: boolean }[] = [];
  const send = (msg: unknown) => {
    const m = msg as { t: string; ask: { op: string }; interactive: boolean };
    expect(m.t).toBe("tee-classroom");
    sent.push({ ask: m.ask, interactive: m.interactive });
    return Promise.resolve(answers[m.ask.op]);
  };
  return { send, sent };
}

describe("Google Classroom's answers, as the sidebar reads them", () => {
  it("a class: its name, its section as the course line, its owner the primary teacher", () => {
    const c = classEntry(course, [
      { id: "111", name: "Ms Moyo" },
      { id: "222", name: "Mr Banda" },
    ]);
    expect(c.title).toBe("Biology 9");
    expect(c.course).toBe("Period 2");
    expect(c.primaryTeachers.map((t) => t.name)).toEqual(["Ms Moyo"]);
    expect(c.teachers.map((t) => t.name)).toEqual(["Ms Moyo", "Mr Banda"]);
  });

  it("a student: a name and an id, every other field empty", () => {
    const s = studentOf({ id: "9", name: "Tendai" });
    expect(s).toMatchObject({ id: "9", name: "Tendai", email: "", photo: "" });
    expect(s.contacts).toEqual([]);
  });

  it("a class list: the students' names and ids, no email", async () => {
    const w = worker({
      students: { ok: true, people: [{ id: "9", name: "Tendai" }] },
    });
    const d = classroomData(w.send);
    expect(await d.classStudents?.("634567")).toEqual([
      { id: "9", name: "Tendai", email: "" },
    ]);
    expect(w.sent).toEqual([
      { ask: { op: "students", courseId: "634567" }, interactive: false },
    ]);
  });

  it("Classroom answers no timetable, homeroom, flags or class details: those parts are left out", () => {
    const d = classroomData(worker({}).send);
    for (const q of [
      "studentDay",
      "studentWeek",
      "studentHomeroom",
      "studentAlerts",
      "classDetails",
    ])
      expect(q in d, q).toBe(false);
  });

  it("only a click signs in: signIn asks interactively, and says why not", async () => {
    const ok = worker({
      profile: { ok: true, person: { id: "1", name: "T" } },
    });
    expect(await classroomData(ok.send).signIn()).toBe(null);
    expect(ok.sent[0]?.interactive).toBe(true);
    for (const error of ["not-set-up", "signed-out", "refused"] as const)
      expect(
        await classroomData(
          worker({ profile: { ok: false, error } }).send,
        ).signIn(),
      ).toBe(error);
    expect(
      await classroomData(
        worker({ profile: { ok: false, error: "?" } }).send,
      ).signIn(),
    ).toBe("failed");
    expect(
      await classroomData(() => Promise.reject(new Error("gone"))).signIn(),
    ).toBe("failed");
  });

  it("a refused question rejects, so the sidebar shows its error", async () => {
    const d = classroomData(
      worker({ students: { ok: false, error: "refused" } }).send,
    );
    await expect(d.classStudents?.("1")).rejects.toThrow("refused");
  });
});

describe("the Class list button on a Classroom class page", () => {
  it("finds the class whose address on Classroom has the page's segment", () => {
    const list = [
      { id: "1", link: "https://classroom.google.com/c/AAA" },
      { id: "634567", link: "https://classroom.google.com/u/0/c/NjM0NTY3" },
      { id: "3", link: "" },
    ];
    expect(courseForSegment(list, "NjM0NTY3")).toBe("634567");
    expect(courseForSegment(list, "ZZZ")).toBe(null);
  });

  it("says plainly why it cannot open the list", () => {
    expect(whyNot("not-set-up")).toMatch(/isn't set up/);
    expect(whyNot("not-yours")).toMatch(/isn't one you teach/);
    expect(whyNot("signed-out")).toMatch(/Sign in to Google/);
  });
});
