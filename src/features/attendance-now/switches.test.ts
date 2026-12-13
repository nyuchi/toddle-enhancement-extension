/* jsdom at Toddle's address (vite.config.ts): what runs depends on the
   page's LMS (src/lms/active.ts) */
import { describe, expect, it } from "vitest";

import { switchesFor } from "./switches";

const DASH = "/platform/1/attendance-dashboard";

describe("what the dashboard's page-world half is told is on", () => {
  it("before the switches are read: the request extended, nothing about a student handed over", () => {
    expect(switchesFor(null, DASH)).toEqual({
      extend: null,
      answers: false,
      now: false,
    });
  });

  it("extended while the dashboard's details or the sidebar is switched on", () => {
    expect(switchesFor({}, DASH).extend).toBe(true);
    expect(switchesFor({ attendance: false }, DASH).extend).toBe(true);
    expect(
      switchesFor({ attendance: false, sidebar: false }, DASH).extend,
    ).toBe(false);
    expect(switchesFor({ enabled: false }, DASH).extend).toBe(false);
  });

  it("the module's two parts: either tab's details hands the answers over; the Students tab's alone extends the request", () => {
    const sidebarOff = { sidebar: false };
    /* the Excusals tab alone */
    expect(
      switchesFor({ ...sidebarOff, attendanceStudents: false }, DASH),
    ).toEqual({ extend: false, answers: true, now: false });
    /* the Students tab alone */
    expect(
      switchesFor({ ...sidebarOff, attendanceExcusals: false }, DASH),
    ).toEqual({ extend: true, answers: true, now: false });
    /* both parts off, or the module off whatever the parts say */
    expect(
      switchesFor(
        { ...sidebarOff, attendanceStudents: false, attendanceExcusals: false },
        DASH,
      ),
    ).toEqual({ extend: false, answers: false, now: false });
    expect(
      switchesFor(
        {
          ...sidebarOff,
          attendance: false,
          attendanceStudents: true,
          attendanceExcusals: true,
        },
        DASH,
      ),
    ).toEqual({ extend: false, answers: false, now: false });
  });

  it("everything read only while the dashboard's details run; one student's own copy while the sidebar runs", () => {
    expect(switchesFor({}, DASH)).toMatchObject({
      answers: true,
      now: true,
    });
    /* the sidebar alone: its "Now", one student at a time, nothing else */
    expect(switchesFor({ attendance: false }, DASH)).toMatchObject({
      answers: false,
      now: true,
    });
    /* the dashboard's details off the dashboard: nothing of theirs */
    expect(
      switchesFor({ sidebar: false }, "/platform/1/classes"),
    ).toMatchObject({ answers: false, now: false });
    expect(
      switchesFor({ attendance: false, sidebar: false }, DASH),
    ).toMatchObject({ answers: false, now: false });
    expect(switchesFor({ enabled: false }, DASH)).toMatchObject({
      answers: false,
      now: false,
    });
    /* School setup: no sidebar there; the dashboard's details only on the
       dashboard */
    expect(
      switchesFor({ attendance: false }, "/platform/school/1/setup").now,
    ).toBe(false);
    /* nor an encoded one: the path as Toddle's router reads it */
    expect(
      switchesFor({ attendance: false }, "/platform/%73chool/1/setup").now,
    ).toBe(false);
  });
});
