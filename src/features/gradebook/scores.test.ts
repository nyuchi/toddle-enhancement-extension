// @vitest-environment node
import { describe, expect, it } from "vitest";

import { scoreRows } from "./scores";

describe("the score export of a class with no tool to expand (issue 225)", () => {
  const sc = {
    columns: [
      { id: "5100__5100-TOTAL_SCORE", title: "Unit test" },
      { id: "5100-total__TOTAL_SCORE", title: "" },
    ],
    rows: [
      { key: "a@x.test", name: "Al Ant", cells: ["7", "70%"] },
      { key: "id:123", name: "Bo Bee", cells: ["9"] },
      { key: "", name: "", cells: ["", ""] },
    ],
  };

  it("one row per student: name, email or student ID, then each column the grid shows", () => {
    expect(scoreRows(sc)).toEqual([
      [
        "Student",
        "Email or student ID",
        "Unit test",
        "5100-total__TOTAL_SCORE",
      ],
      ["Al Ant", "a@x.test", "7", "70%"],
      /* Toddle's own id is no address a teacher knows; a missing cell is empty */
      ["Bo Bee", "", "9", ""],
    ]);
  });

  it("nothing to export without a column or a student, or without an answer", () => {
    expect(scoreRows({ columns: [], rows: sc.rows })).toHaveLength(1);
    expect(scoreRows({ columns: sc.columns, rows: [] })).toHaveLength(1);
    expect(scoreRows(null)).toHaveLength(1);
  });
});
