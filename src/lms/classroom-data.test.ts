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

describe("Google Classroom: the teacher's own classes", () => {
  it("a teacher's class lists: the classes Classroom says they teach, by name and section", async () => {
    const w = worker({
      teacherCourses: { ok: true, courses: [course] },
    });
    const d = classroomData(w.send);
    expect(await d.staffClasses?.("111")).toEqual([
      { id: "634567", title: "Biology 9", course: "Period 2" },
    ]);
    expect(w.sent[0]!.ask).toEqual({ op: "teacherCourses", userId: "111" });
  });

  it("the signed-in teacher: their id and name, asked without a sign-in window", async () => {
    const w = worker({
      profile: { ok: true, person: { id: "111", name: "Ms Moyo" } },
    });
    const d = classroomData(w.send);
    expect(await d.me()).toMatchObject({ id: "111", name: "Ms Moyo" });
    expect(w.sent[0]).toEqual({
      ask: { op: "profile", userId: "me" },
      interactive: false,
    });
  });
});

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

describe("Google Classroom: attendance, to the class's Google Sheet", () => {
  const take = {
    courseId: "634567",
    className: "Biology 9",
    date: "2026-12-26",
    time: "08:05",
    rows: [{ name: "Amara Okafor", mark: "Present" as const }],
  };

  it("sends the marks to the worker on the teacher's click, and says what it saved", async () => {
    const sent: unknown[] = [];
    const d = classroomData((msg) => {
      sent.push(msg);
      return Promise.resolve({
        ok: true,
        saved: 1,
        link: "https://docs.google.com/spreadsheets/d/x/edit",
        created: true,
      });
    });
    expect(await d.takeAttendance(take)).toEqual({
      saved: 1,
      link: "https://docs.google.com/spreadsheets/d/x/edit",
      created: true,
    });
    expect(sent).toEqual([{ t: "tee-classroom", take, interactive: true }]);
  });

  it("says why the worker didn't save it", async () => {
    const d = classroomData(() =>
      Promise.resolve({ ok: false, error: "signed-out" }),
    );
    await expect(d.takeAttendance(take)).rejects.toMatchObject({
      reason: "signed-out",
    });
  });
});
