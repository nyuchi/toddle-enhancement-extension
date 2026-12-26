import { describe, expect, it } from "vitest";

import { classroomData } from "./classroom-data";
import {
  gradeRows,
  gradesCsv,
  gradesSheet,
  workHeading,
} from "./classroom-grades";
import { classroomExportOn } from "./classroom-launch";

const CLASS = {
  students: [
    { id: "2", name: "ben Tanaka" },
    { id: "1", name: "Amara Okafor" },
  ],
  work: [
    { id: "10", title: "Lab report", maxPoints: 20 },
    { id: "11", title: "  ", maxPoints: null },
  ],
  grades: [
    { workId: "10", userId: "1", grade: 18 },
    { workId: "10", userId: "2", grade: 12.5 },
    /* not returned yet: no grade */
    { workId: "11", userId: "1", grade: null },
    /* work no longer published, a student no longer in the class */
    { workId: "99", userId: "1", grade: 5 },
    { workId: "10", userId: "77", grade: 3 },
  ],
};

describe("Google Classroom's grades export", () => {
  it("a column per piece of published work, headed by its title and what it is out of", () => {
    expect(workHeading({ title: "Lab report", maxPoints: 20 })).toBe(
      "Lab report (out of 20)",
    );
    expect(workHeading({ title: " ", maxPoints: null })).toBe("Untitled");
  });

  it("a row per student, by name; returned grades only; nothing from outside the class", () => {
    expect(gradeRows(CLASS)).toEqual([
      ["Student", "Lab report (out of 20)", "Untitled"],
      ["Amara Okafor", "18", ""],
      ["ben Tanaka", "12.5", ""],
    ]);
  });

  it("only a header when the class has no students", () => {
    expect(gradeRows({ ...CLASS, students: [] })).toEqual([
      ["Student", "Lab report (out of 20)", "Untitled"],
    ]);
  });

  it("the sheet: grades as numbers, names as text, the header and names held in view", () => {
    const sheet = gradesSheet(gradeRows(CLASS));
    expect(sheet.name).toBe("Grades");
    expect(sheet.rows[1]).toEqual(["Amara Okafor", 18, ""]);
    expect(sheet.rows[2]).toEqual(["ben Tanaka", 12.5, ""]);
    expect(sheet.freeze).toEqual({ rows: 1, cols: 1 });
    expect(sheet.autoFilter).toEqual({ r1: 0, c1: 0, r2: 2, c2: 2 });
  });

  it("the CSV: quoted cells, CRLF, and a name a spreadsheet would run as a formula made text", () => {
    const csv = gradesCsv([
      ["Student", "Quiz"],
      ["=HYPERLINK(1)", "7"],
    ]);
    expect(csv).toBe('\ufeff"Student","Quiz"\r\n"\'=HYPERLINK(1)","7"');
  });

  it("asks for the coursework first, on the click, then the grades and the students", async () => {
    const sent: { op: string; interactive: boolean }[] = [];
    const answers: Record<string, unknown> = {
      coursework: { ok: true, work: CLASS.work },
      submissions: { ok: true, grades: CLASS.grades },
      students: { ok: true, people: CLASS.students },
    };
    const d = classroomData((msg) => {
      const m = msg as { ask: { op: string }; interactive: boolean };
      sent.push({ op: m.ask.op, interactive: m.interactive });
      return Promise.resolve(answers[m.ask.op]);
    });
    const g = await d.grades("634567");
    expect(sent).toEqual([
      { op: "coursework", interactive: true },
      { op: "submissions", interactive: false },
      { op: "students", interactive: false },
    ]);
    expect(g.work).toEqual(CLASS.work);
    expect(g.grades).toEqual(CLASS.grades);
  });

  it("follows its own switch and the master switch: Toddle's gradebook switches are not Classroom's", () => {
    const path = "/c/NjM0NTY3";
    expect(classroomExportOn(undefined, path)).toBe(true);
    expect(classroomExportOn({ gradebook: false }, path)).toBe(true);
    expect(classroomExportOn({ gradebookExport: false }, path)).toBe(true);
    expect(classroomExportOn({ classroomExport: false }, path)).toBe(false);
    expect(classroomExportOn({ enabled: false }, path)).toBe(false);
  });
});
