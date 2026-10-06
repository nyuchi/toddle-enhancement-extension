// @vitest-environment node
/**
 * The switches, defined once (settings.ts): defaults, what is read from
 * storage, and the master switch. The page world's own copy of the rule
 * (src/page-settings.js) is tested in test/page-settings.test.mjs; the two
 * must agree.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULTS,
  KEY,
  FLAGS_KEY,
  MIRROR,
  installSettings,
  normalise,
  settings,
  switchedOn,
} from "./settings";

afterEach(() => vi.unstubAllGlobals());

describe("the switches", () => {
  it("their keys keep their names: an update needs no migration", () => {
    expect(KEY).toBe("teeSettings");
    expect(FLAGS_KEY).toBe("gbxHideFlags");
    expect(MIRROR).toBe("tee-settings");
  });

  it("unknown or missing switches fall back to on", () => {
    expect(normalise(null)).toEqual({
      enabled: true,
      myClasses: true,
      sidebar: true,
      teacherNames: true,
      gradebook: true,
      attendance: true,
    });
    expect(normalise({ sidebar: false, teacherNames: "yes", junk: 1 })).toEqual(
      {
        enabled: true,
        myClasses: true,
        sidebar: false,
        teacherNames: true,
        gradebook: true,
        attendance: true,
      },
    );
    expect(Object.isFrozen(DEFAULTS)).toBe(true);
  });

  it("teacher names off before 0.8.4 keeps the attendance details off", () => {
    expect(normalise({ teacherNames: false }).attendance).toBe(false);
    expect(normalise({ teacherNames: true }).attendance).toBe(true);
    /* once chosen, the attendance switch is its own */
    expect(
      normalise({ teacherNames: false, attendance: true }).attendance,
    ).toBe(true);
    expect(
      normalise({ teacherNames: true, attendance: false }).attendance,
    ).toBe(false);
  });

  it("switchedOn: the master switch beats every other answer, and agrees with the page-world copy", () => {
    expect(switchedOn({ enabled: false, sidebar: true }, "sidebar")).toBe(
      false,
    );
    expect(switchedOn({ enabled: false }, "enabled")).toBe(false);
    expect(switchedOn({}, "enabled")).toBe(true);
    expect(switchedOn({ sidebar: false }, "sidebar")).toBe(false);
    expect(switchedOn({}, "sidebar")).toBe(true);
    expect(switchedOn(null, "sidebar")).toBe(true);
  });

  it("is on the window once, read-only, and an element of the page cannot stand in for it", () => {
    const win = {} as Record<string, unknown>;
    vi.stubGlobal("window", win);
    installSettings();
    expect(win.TEESettings).toBe(settings);
    installSettings();
    expect(Object.getOwnPropertyDescriptor(win, "TEESettings")).toMatchObject({
      writable: false,
      configurable: false,
    });
    expect(Object.isFrozen(settings)).toBe(true);
  });
});
