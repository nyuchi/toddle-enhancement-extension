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

  it("answers only while a feature that shows them runs, licence included, failing closed", () => {
    expect(switchesFor({}, licensed, DASH).answers).toBe(true);
    expect(switchesFor({}, unlicensed, DASH).answers).toBe(false);
    expect(switchesFor({}, { ready: false }, DASH).answers).toBe(false);
    expect(switchesFor({}, null, DASH).answers).toBe(false);
    /* the sidebar alone (its "Now") */
    expect(switchesFor({ attendance: false }, licensed, DASH).answers).toBe(
      true,
    );
    expect(
      switchesFor({ attendance: false, sidebar: false }, licensed, DASH)
        .answers,
    ).toBe(false);
    expect(switchesFor({ enabled: false }, licensed, DASH).answers).toBe(false);
    /* School setup: no sidebar there; the dashboard's details only on the
       dashboard */
    expect(
      switchesFor({ attendance: false }, licensed, "/platform/school/1/setup")
        .answers,
    ).toBe(false);
  });
});
