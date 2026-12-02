// @vitest-environment node
import { describe, expect, it } from "vitest";

import { savedText } from "./saved";

describe("savedText", () => {
  it("every switch, flag visibility included, is switched on or off", () => {
    expect(savedText("flags", false)).toBe(
      "Saved. Showing student flags switched off.",
    );
    expect(savedText("flags", true)).toBe(
      "Saved. Showing student flags switched on.",
    );
    expect(savedText("sidebar", false)).toBe(
      "Saved. Student sidebar switched off.",
    );
    expect(savedText("teacherNames", true)).toBe(
      "Saved. Primary teacher names switched on.",
    );
    expect(savedText("gradebook", false)).toBe(
      "Saved. Gradebook tools switched off.",
    );
    expect(savedText("attendance", true)).toBe(
      "Saved. Attendance details switched on.",
    );
    /* a part, by its own name */
    expect(savedText("sidebarClassLists", false)).toBe(
      "Saved. Class lists switched off.",
    );
  });
});
