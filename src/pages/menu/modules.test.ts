// @vitest-environment node
import { describe, expect, it } from "vitest";

import { modulesOf } from "./Menu";

describe("the menu's modules", () => {
  it("each module row, then the settings rows under it", () => {
    const row = (id: string, sub = false) =>
      ({ id, name: id, description: "", sub }) as Parameters<
        typeof modulesOf
      >[0][number];
    const got = modulesOf([
      row("gradebook"),
      row("gradebookExport", true),
      row("attendance"),
      row("attendanceStudents", true),
      row("attendanceExcusals", true),
      row("sidebar"),
    ]);
    expect(got.map((m) => [m.module.id, m.parts.map((p) => p.id)])).toEqual([
      ["gradebook", ["gradebookExport"]],
      ["attendance", ["attendanceStudents", "attendanceExcusals"]],
      ["sidebar", []],
    ]);
  });
});
