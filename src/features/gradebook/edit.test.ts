// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import {
  type EditContext,
  editContext,
  pendingSig,
  realChanges,
  shown,
  staffIdFrom,
  undoOf,
  validValue,
  withPending,
  writesFor,
} from "./edit";
import { PENDING } from "@/tokens/gradebook";
import type { Column, Student } from "./parse";

/* queries.js's write gate, as hook.js has it */
const gate = (() => {
  const box: Record<string, unknown> = {};
  runInNewContext(
    readFileSync(
      new URL("../../page-world/queries.js", import.meta.url),
      "utf8",
    ),
    box,
  );
  return box.TEEQueries as {
    allowedWrite(op: string, q: string, v: unknown): boolean;
    WRITE_TOOL_RESPONSE: string;
    WRITE_RATINGS: string;
    WRITE_CLEAR_RATINGS: string;
  };
})();
const textOf = (op: string) =>
  op === "handleAssessmentToolResponse"
    ? gate.WRITE_TOOL_RESPONSE
    : op === "createIBPYPElementRatings"
      ? gate.WRITE_RATINGS
      : gate.WRITE_CLEAR_RATINGS;

/* The HS Mock Class, 14 December 2026: Math 2's standards-based rubric,
   criterion N-RN.1, as the gradebook reads it; HS_Test's ids. */
const CTX: EditContext = {
  staffId: "209361374705453805",
  termId: "391295635883655280",
  courseId: "409400013513408053",
  learningCourseId: "409400011659517667",
};
const HS_TEST: Student = {
  email: "hs_test@example.org",
  addr: "hs_test@example.org",
  first: "",
  last: "HS_Test",
  sourceId: "",
  studentId: "327903826445188989",
  parentId: "447885253055448885",
};
const N_RN_1: Column = {
  key: "a_x",
  code: "N-RN.1",
  label: "N-RN.1",
  cells: {},
  raw: {},
  edit: {
    kind: "level",
    toolType: "STANDARD_BASED_RUBRIC",
    toolId: "447885187284567858",
    rowId: "447885187297154072",
    options: [
      {
        id: "447885187313935458",
        label: "Missing",
        abbr: "MISS",
        valueId: "432313246935002917",
      },
      {
        id: "447885187313935466",
        label: "ME",
        abbr: "ME",
        valueId: "432308187723575063",
      },
    ],
    standard: { elementId: "300773368511173185", setId: "432308187593545502" },
  },
};

describe("saving a column of grades (issue 208)", () => {
  it("a standards-based rubric level: exactly what Toddle's own gradebook sent for HS_Test", () => {
    const w = writesFor(
      N_RN_1,
      [HS_TEST],
      { [HS_TEST.email]: "447885187313935466" },
      CTX,
    );
    expect(w).toEqual([
      {
        opName: "handleAssessmentToolResponse",
        variables: {
          parentId: "447885253055448885",
          parentType: "STUDENT_ASSIGNMENT",
          rowId: "447885187297154072",
          columnId: "447885187313935466",
          subjectiveResponse: "",
          studentAssessmentEvaluationId: 123,
          type: "STANDARD_BASED_RUBRIC",
          createdBy: "209361374705453805",
          creatorType: "STAFF",
          assessmentToolId: "447885187284567858",
        },
      },
      {
        opName: "createIBPYPElementRatings",
        variables: {
          elementRatings: [
            {
              parentId: "447885253055448885",
              parentType: "STUDENT_ASSIGNMENT",
              createdBy: "209361374705453805",
              isPublished: false,
              ibPYPElementId: "300773368511173185",
              ibPYPElementType: "UBD_LEARNING_STANDARD",
              academicCriteriaSetId: "432308187593545502",
              academicCriteriaValueId: "432308187723575063",
              academicTermId: "391295635883655280",
              source: "GRADEBOOK",
              learningCourseId: "409400011659517667",
              studentId: "327903826445188989",
            },
          ],
        },
      },
    ]);
  });

  it("clearing it: the cell's column null, and the standard's rating deleted, as Toddle does", () => {
    const col = { ...N_RN_1, raw: { [HS_TEST.email]: "447885187313935466" } };
    const w = writesFor(col, [HS_TEST], { [HS_TEST.email]: "" }, CTX);
    expect(w.map((x) => x.opName)).toEqual([
      "handleAssessmentToolResponse",
      "deleteMultipleIBPYPElementRatings",
    ]);
    expect(w[0]!.variables.columnId).toBe(null);
    expect(w[1]!.variables).toEqual({
      input: [
        {
          studentId: "327903826445188989",
          parentId: "447885253055448885",
          parentType: "STUDENT_ASSIGNMENT",
          academicCriteriaSetId: "432308187593545502",
          ibPYPElementId: "300773368511173185",
          ibPYPElementType: "UBD_LEARNING_STANDARD",
          academicTermId: "391295635883655280",
        },
      ],
    });
  });

  it("a score: as Toddle's own gradebook sent HS_Test's 7", () => {
    const col: Column = {
      key: "s",
      code: "Score /10",
      label: "Score /10",
      cells: {},
      raw: {},
      edit: { kind: "score", max: "10" },
    };
    const st = { ...HS_TEST, parentId: "426114227846092323" };
    expect(writesFor(col, [st], { [st.email]: "7" }, CTX)).toEqual([
      {
        opName: "createIBPYPElementRatings",
        variables: {
          elementRatings: [
            {
              studentId: "327903826445188989",
              parentId: "426114227846092323",
              parentType: "STUDENT_ASSIGNMENT",
              ibPYPElementType: "SCORE",
              isPublished: false,
              academicCriteriaSetId: "-9999",
              academicCriteriaValueId: "-9999",
              academicTermId: "391295635883655280",
              value: "7",
              createdBy: "209361374705453805",
              courseId: "409400013513408053",
              source: "GRADEBOOK",
            },
          ],
        },
      },
    ]);
    expect(validValue(col.edit!, "11")).toBe(false);
    expect(validValue(col.edit!, "9.5")).toBe(true);
    expect(validValue(col.edit!, "abc")).toBe(false);
  });

  it("every write it makes passes the write gate hook.js checks", () => {
    const students: Student[] = Array.from({ length: 30 }, (_, i) => ({
      ...HS_TEST,
      email: `s${i}@x.org`,
      studentId: String(1000 + i),
      parentId: String(2000 + i),
    }));
    const set = Object.fromEntries(
      students.map((s, i) => [s.email, i % 3 ? "447885187313935466" : ""]),
    );
    const was = Object.fromEntries(
      students.map((s) => [s.email, "447885187313935458"]),
    );
    const col = { ...N_RN_1, raw: was };
    const writes = writesFor(col, students, set, CTX);
    expect(writes.length).toBeGreaterThan(30);
    for (const w of writes)
      expect(
        gate.allowedWrite(w.opName, textOf(w.opName), w.variables),
        w.opName,
      ).toBe(true);
  });

  it("only real changes are written; nothing is guessed for a student without Toddle's ids", () => {
    const col = { ...N_RN_1, raw: { [HS_TEST.email]: "447885187313935466" } };
    expect(realChanges(col, { [HS_TEST.email]: "447885187313935466" })).toEqual(
      {},
    );
    expect(realChanges(col, { [HS_TEST.email]: "not-a-level" })).toEqual({});
    const noIds = { ...HS_TEST, parentId: undefined };
    expect(
      writesFor(
        N_RN_1,
        [noIds],
        { [HS_TEST.email]: "447885187313935466" },
        CTX,
      ),
    ).toEqual([]);
  });

  it("Undo puts back what each changed student had", () => {
    const col = {
      ...N_RN_1,
      raw: { a: "447885187313935458", b: "447885187313935466" },
    };
    expect(
      undoOf(col, { a: "447885187313935466", b: "447885187313935466", c: "" }),
    ).toEqual({ a: "447885187313935458" });
    expect(shown(N_RN_1.edit!, "447885187313935466")).toBe("ME");
  });

  it("the page's context: class and learning course from the address, term and teacher as found", () => {
    expect(
      editContext(
        "/platform/797/learning-course/409400011659517667/class/409400013513408053/gradebook/assessments",
        "391295635883655280",
        "209361374705453805",
      ),
    ).toEqual(CTX);
    expect(editContext("/platform/797/courses", "1", "2")).toBe(null);
    expect(
      editContext("/platform/1/learning-course/2/class/3/gradebook", null, "4"),
    ).toBe(null);
  });

  it("the teacher's id from Toddle's userInfo: the id only, and only for staff", () => {
    expect(
      staffIdFrom(
        JSON.stringify({
          id: "209361374705453805",
          user_type: "staff",
          token: "secret",
        }),
      ),
    ).toBe("209361374705453805");
    expect(staffIdFrom(JSON.stringify({ id: "1", user_type: "student" }))).toBe(
      null,
    );
    expect(staffIdFrom("not json")).toBe(null);
    expect(staffIdFrom(null)).toBe(null);
  });
});

describe("changes not saved yet, in the grid (issue 214)", () => {
  const MISS = N_RN_1.edit!.kind === "level" ? N_RN_1.edit!.options[0]!.id : "";
  const ME = N_RN_1.edit!.kind === "level" ? N_RN_1.edit!.options[1]!.id : "";
  const col: Column = { ...N_RN_1, raw: { [HS_TEST.email]: MISS } };
  const kid: Student = { ...HS_TEST, sourceId: " S-12 ", toddleId: "id:77" };
  const was = { t: "MISS", bg: "#fff", fg: "#000", badge: "#f00", ink: "#fff" };
  const cells = {
    [col.key]: { [kid.email]: was, "s-12": was, "id:77": was },
    other: { [kid.email]: was },
  };

  it("a changed cell shows its new value in the pending colours, under every key the grid knows the student by", () => {
    const out = withPending(cells, col, [kid], { [kid.email]: ME });
    const p = { t: "ME", bg: PENDING.bg, fg: PENDING.fg, pending: true };
    expect(out[col.key]).toEqual({
      [kid.email]: p,
      "s-12": p,
      "id:77": p,
    });
    /* other columns and the cells passed in are untouched */
    expect(out.other).toBe(cells.other);
    expect(cells[col.key]![kid.email]).toBe(was);
  });

  it("cleared shows a dash; no real change (the same value, one the column cannot take) changes nothing", () => {
    expect(
      withPending(cells, col, [kid], { [kid.email]: "" })[col.key]![kid.email],
    ).toMatchObject({ t: "–", pending: true });
    expect(withPending(cells, col, [kid], { [kid.email]: MISS })).toBe(cells);
    expect(withPending(cells, col, [kid], { [kid.email]: "nope" })).toBe(cells);
    expect(
      withPending(cells, { ...col, edit: undefined }, [kid], {
        [kid.email]: ME,
      }),
    ).toBe(cells);
  });

  it("the signature changes with the changes, and only with real ones", () => {
    expect(pendingSig(null, {})).toBe("");
    expect(pendingSig(col, { [kid.email]: MISS })).toBe("");
    const a = pendingSig(col, { [kid.email]: ME });
    expect(a).not.toBe("");
    expect(pendingSig(col, { [kid.email]: "" })).not.toBe(a);
  });
});
