/**
 * Setting one mark: what a click is about, and that what is sent is exactly
 * what the page world's gate (queries.js writeAllowed) lets through.
 */
import { beforeAll, describe, expect, it } from "vitest";

import {
  currentIn,
  levelName,
  saveVariables,
  targetOf,
  whyFailed,
} from "./edit";
import { type GradebookState, INITIAL } from "./model";
import { parseAssessment } from "./parse";

interface Gate {
  SAVE_MARK: string;
  EDITABLE_TOOLS: string[];
  writeAllowed(op: string, q: string, v: unknown): boolean;
  allowed(op: string, q: string, v: unknown): boolean;
}
let Q: Gate;
beforeAll(async () => {
  // @ts-expect-error -- plain script, no types: it puts TEEQueries on window
  await import("../../page-world/queries.js");
  Q = (window as unknown as { TEEQueries: Gate }).TEEQueries;
});

function node(level: string | null) {
  return {
    id: "4001",
    content: {
      assessmentTools: {
        edges: [
          {
            node: {
              id: "71_RUBRIC",
              assessmentToolType: "STANDARD_BASED_RUBRIC",
              assessmentToolItem: {
                id: "71",
                label: "Essay rubric",
                standardRubricCriterias: [
                  {
                    id: "501",
                    label: "(ARG.1) Argument",
                    standard: { code: "ARG.1", label: "Argument" },
                    standardRubricDescriptors: [1, 2].map((d) => ({
                      id: "60" + d,
                      label: "Level " + d,
                      displaySequence: d,
                      gradeScaleValue: {
                        label: "Level " + d,
                        abbreviation: "L" + d,
                      },
                    })),
                  },
                ],
              },
            },
          },
          {
            node: {
              id: "73_SCORE",
              assessmentToolType: "SCORE",
              assessmentToolItem: { id: "73", scoreToolData: { maxScore: 10 } },
            },
          },
        ],
      },
      assessmentType: { value: "SA" },
    },
    assignedStudents: [
      {
        id: "9001",
        status: "SUBMITTED",
        student: {
          id: "11",
          firstName: "Amara",
          lastName: "Moyo",
          email: "amara@school.test",
        },
        toolResponses: level
          ? [
              {
                toolId: "71",
                toolResponses: [{ rowId: "501", columnId: level }],
              },
            ]
          : [],
      },
    ],
  };
}

const read = (level: string | null) =>
  parseAssessment("4001", node(level), [], window.DOMParser).data;

const state = (level: string | null): GradebookState => ({
  ...INITIAL,
  on: true,
  data: { "4001": read(level) },
});

const KEY = "4001_71_501";

describe("setting one mark", () => {
  it("a rubric criterion's cell knows its levels, the student's record and what is set now", () => {
    const t = targetOf(
      state("601"),
      KEY,
      "amara@school.test",
      Q.EDITABLE_TOOLS,
    )!;
    expect(t).toMatchObject({
      aid: "4001",
      student: "Moyo, Amara",
      code: "ARG.1",
      record: "9001",
      current: "601",
      edit: { toolType: "STANDARD_BASED_RUBRIC", toolId: "71", rowId: "501" },
    });
    expect(t.edit.levels.map((l) => [l.id, l.text, l.label])).toEqual([
      ["601", "L1", "Level 1"],
      ["602", "L2", "Level 2"],
    ]);
    expect(levelName(t, "602")).toBe("Level 2");
    expect(levelName(t, "")).toBe("nothing");
  });

  it("a score, an unknown student or a column not loaded: nothing to set", () => {
    const s = state(null);
    expect(
      targetOf(s, "4001_73_v", "amara@school.test", Q.EDITABLE_TOOLS),
    ).toBeNull();
    expect(targetOf(s, KEY, "nobody@school.test", Q.EDITABLE_TOOLS)).toBeNull();
    expect(
      targetOf(s, "4001_99_1", "amara@school.test", Q.EDITABLE_TOOLS),
    ).toBeNull();
    /* a tool the gate does not take is never offered */
    expect(targetOf(s, KEY, "amara@school.test", [])).toBeNull();
  });

  it("an unmarked cell can be set, and a fresh read says what Toddle has now", () => {
    const t = targetOf(
      state(null),
      KEY,
      "amara@school.test",
      Q.EDITABLE_TOOLS,
    )!;
    expect(t.current).toBe("");
    expect(currentIn(read(null), t)).toBe("");
    expect(currentIn(read("602"), t)).toBe("602");
  });

  it("what is sent passes the page world's gate once the staff member is added, and nothing else does", () => {
    const t = targetOf(
      state("601"),
      KEY,
      "amara@school.test",
      Q.EDITABLE_TOOLS,
    )!;
    const v = saveVariables(t, t.edit.levels[1]!);
    /* as gradebook-grid.js adds who makes it, in Toddle's order */
    const sent = {
      parentId: v.parentId,
      parentType: v.parentType,
      rowId: v.rowId,
      columnId: v.columnId,
      subjectiveResponse: v.subjectiveResponse,
      studentAssessmentEvaluationId: v.studentAssessmentEvaluationId,
      type: v.type,
      createdBy: "777",
      creatorType: v.creatorType,
      assessmentToolId: v.assessmentToolId,
    };
    const op = "handleAssessmentToolResponse";
    expect(Q.writeAllowed(op, Q.SAVE_MARK, sent)).toBe(true);
    expect(sent.columnId).toBe("602");
    /* never on the read channel */
    expect(Q.allowed(op, Q.SAVE_MARK, sent)).toBe(false);
    /* without who makes it, free text, another parent, another tool, an
       extra variable or other text: refused */
    const { createdBy: _, ...noOne } = sent;
    for (const bad of [
      noOne,
      { ...sent, subjectiveResponse: "<b>hi</b>" },
      { ...sent, parentType: "PROJECT" },
      { ...sent, type: "SCORE" },
      { ...sent, columnId: "1 OR 1" },
      { ...sent, extra: "1" },
    ])
      expect(Q.writeAllowed(op, Q.SAVE_MARK, bad)).toBe(false);
    expect(Q.writeAllowed(op, Q.SAVE_MARK + " ", sent)).toBe(false);
    expect(
      Q.writeAllowed("deleteAssessmentToolResponse", Q.SAVE_MARK, sent),
    ).toBe(false);
  });

  it("a failure is said in a teacher's words", () => {
    expect(whyFailed("blocked")).toMatch(/refused/);
    expect(whyFailed("offline")).toMatch(/could not be reached/);
    expect(whyFailed("weird")).toMatch(/weird/);
  });
});
