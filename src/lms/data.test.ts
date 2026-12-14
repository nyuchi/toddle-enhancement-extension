import { afterEach, describe, expect, it } from "vitest";

import { sidebarData } from "@/features/student-sidebar/data";

import type { LmsData } from "./data";
import { TODDLE } from "./toddle";

/* An LMS that answers only who is in a class and who teaches it, as
   Google Classroom would: no timetable, homeroom or flags. */
const ROSTER_ONLY: LmsData = {
  studentRoster: () =>
    Promise.resolve({
      student: {
        id: "1",
        name: "Ada",
        email: "",
        studentId: "",
        photo: "",
        enrolled: "",
        grade: "",
        yearGroup: "",
        contacts: [],
        familyAccounts: [],
        dob: "",
        additional: [],
      },
      classes: [],
    }),
  classTeachers: () => Promise.resolve({}),
};

describe("what an LMS answers", () => {
  it("an LMS without homeroom or flags: the sidebar leaves them out, and the student still loads", async () => {
    let changes = 0;
    const d = sidebarData(ROSTER_ONLY, () => changes++);
    expect(d.homeroom("1", "2026")).toEqual({ failed: "unsupported" });
    await expect(d.flags("1")).rejects.toThrow(/no flags/);
    expect(d.details("1")).toBe("loading");
    await Promise.resolve();
    await Promise.resolve();
    expect(changes).toBeGreaterThan(0);
    expect(d.details("1")).toMatchObject({ student: { name: "Ada" } });
  });
});

describe("Toddle's answers", () => {
  afterEach(() => {
    delete window.TEE_ROSTER;
    document.getElementById("TEE_ROSTER")?.remove();
  });

  it("are src/toddle/roster.js's, once it is there", () => {
    expect(TODDLE.data()).toBe(null);
    window.TEE_ROSTER = ROSTER_ONLY;
    expect(TODDLE.data()).toBe(ROSTER_ONLY);
  });

  it("an element named TEE_ROSTER on Toddle's page is never taken for them", () => {
    const el = document.createElement("div");
    el.id = "TEE_ROSTER";
    document.body.append(el);
    expect(TODDLE.data()).toBe(null);
  });
});

describe("what the sidebar hears of each answer", () => {
  it("null when the LMS answered, else why not: blocked is told apart", async () => {
    const heard: (string | null)[] = [];
    const lms: LmsData = {
      ...ROSTER_ONLY,
      studentRoster: (id) =>
        id === "1"
          ? ROSTER_ONLY.studentRoster(id)
          : Promise.reject(new Error("blocked")),
    };
    const d = sidebarData(
      lms,
      () => {},
      (r) => heard.push(r),
    );
    d.details("1");
    d.details("2");
    await new Promise((r) => setTimeout(r, 0));
    expect(heard).toHaveLength(2);
    expect(heard).toEqual(expect.arrayContaining(["blocked", null]));
    expect(d.details("2")).toEqual({ failed: "blocked" });
  });
});
