// @vitest-environment node
import { describe, expect, it } from "vitest";

import { savedText } from "./saved";

describe("savedText", () => {
  it("flags are shown or hidden, the rest switched on or off", () => {
    expect(savedText("flags", false)).toBe("Saved. Student flags hidden.");
    expect(savedText("flags", true)).toBe("Saved. Student flags shown.");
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
      "Saved. Attendance dashboard details switched on.",
    );
  });
});
