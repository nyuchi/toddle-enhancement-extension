// @vitest-environment node
import { describe, expect, it } from "vitest";

import { switchesFor } from "./switches";

const licensed = { ready: true, features: { attendance: true, sidebar: true } };
const unlicensed = { ready: true, features: {} };
const DASH = "/platform/1/attendance-dashboard";

describe("what the dashboard's page-world half is told is on", () => {
  it("before the switches are read: the request extended, nothing about a student handed over", () => {
    expect(switchesFor(null, licensed, DASH)).toEqual({
      extend: null,
      answers: false,
      now: false,
    });
  });

  it("extended while the dashboard's details or the sidebar is switched on, licence or not", () => {
    expect(switchesFor({}, unlicensed, DASH).extend).toBe(true);
    expect(switchesFor({ attendance: false }, null, DASH).extend).toBe(true);
    expect(
      switchesFor({ attendance: false, sidebar: false }, licensed, DASH).extend,
    ).toBe(false);
    expect(switchesFor({ enabled: false }, licensed, DASH).extend).toBe(false);
  });

  it("the module's two parts: either tab's details hands the answers over; the Students tab's alone extends the request", () => {
    const sidebarOff = { sidebar: false };
    /* the Excusals tab alone */
    expect(
      switchesFor({ ...sidebarOff, attendanceStudents: false }, licensed, DASH),
    ).toEqual({ extend: false, answers: true, now: false });
    /* the Students tab alone */
    expect(
      switchesFor({ ...sidebarOff, attendanceExcusals: false }, licensed, DASH),
    ).toEqual({ extend: true, answers: true, now: false });
    /* both parts off, or the module off whatever the parts say */
    expect(
      switchesFor(
        { ...sidebarOff, attendanceStudents: false, attendanceExcusals: false },
        licensed,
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
        licensed,
        DASH,
      ),
    ).toEqual({ extend: false, answers: false, now: false });
  });

  it("everything read only while the dashboard's details run; one student's own copy while the sidebar runs; licence included, failing closed", () => {
    expect(switchesFor({}, licensed, DASH)).toMatchObject({
      answers: true,
      now: true,
    });
    for (const l of [unlicensed, { ready: false }, null])
      expect(switchesFor({}, l, DASH)).toMatchObject({
        answers: false,
        now: false,
      });
    /* the sidebar alone: its "Now", one student at a time, nothing else */
    expect(switchesFor({ attendance: false }, licensed, DASH)).toMatchObject({
      answers: false,
      now: true,
    });
    /* the dashboard's details off the dashboard: nothing of theirs */
    expect(
      switchesFor({ sidebar: false }, licensed, "/platform/1/classes"),
    ).toMatchObject({ answers: false, now: false });
    expect(
      switchesFor({ attendance: false, sidebar: false }, licensed, DASH),
    ).toMatchObject({ answers: false, now: false });
    expect(switchesFor({ enabled: false }, licensed, DASH)).toMatchObject({
      answers: false,
      now: false,
    });
    /* School setup: no sidebar there; the dashboard's details only on the
       dashboard */
    expect(
      switchesFor({ attendance: false }, licensed, "/platform/school/1/setup")
        .now,
    ).toBe(false);
    /* nor an encoded one: the path as Toddle's router reads it */
    expect(
      switchesFor({ attendance: false }, licensed, "/platform/%73chool/1/setup")
        .now,
    ).toBe(false);
  });
});
