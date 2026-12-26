/**
 * One assessment read into columns. Every level, descriptor, score maximum
 * and colour is the answer's own: the fixture below names them, the code
 * never does.
 */
import { describe, expect, it } from "vitest";

import { codeOf, parseAssessment, short, typeLabel } from "./parse";

const LG_UIDS = ["learningStandardUBD", "atls"];

const student = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  firstName: "First" + id,
  lastName: "Last" + id,
  email: `s${id}@school.test`,
  sourceId: "SID" + id,
  ...extra,
});

function node() {
  return {
    id: "4001",
    content: {
      assessmentType: { value: "SA" },
      isLearningGoalsEvaluationEnabled: true,
      fields: [
        {
          uid: "atls",
          resolvedMinimalTree: {
            atls: [{ id: "atl1", label: "Thinking", displaySequence: 1 }],
          },
        },
        {
          uid: "learningStandardUBD",
          resolvedMinimalTree: {
            nodes: [{ id: "lg1", label: "(LG.1) Explains", code: "LG.1" }],
          },
        },
      ],
      assessmentTools: {
        edges: [
          {
            node: {
              id: "71_RUBRIC",
              assessmentToolType: "STANDARD_BASED_RUBRIC",
              assessmentToolItem: {
                id: "71",
                label: "Essay rubric",
                standardRubricCriterias: [2, 1].map((n) => ({
                  id: `c${n}`,
                  label: `(ARG.${n}) Argument ${n}`,
                  displaySequence: n,
                  standard: { code: `ARG.${n}`, label: `Argument ${n}` },
                  standardRubricDescriptors: [1, 2].map((d) => ({
                    id: `c${n}-d${d}`,
                    label: `Level ${d}`,
                    description: `Does ${d}`,
                    displaySequence: d,
                    score: d,
                    gradeScaleValue: {
                      label: `Level ${d}`,
                      abbreviation: `L${d}`,
                      color: d === 2 ? "#1B5E20" : "red; background:url(x)",
                    },
                  })),
                })),
              },
            },
          },
          {
            node: {
              id: "72_CHECKLIST",
              assessmentToolType: "CHECKLIST",
              assessmentToolItem: {
                id: "72",
                title: "Checklist",
                checklistItems: [{ id: "i1", label: "Step 1" }],
                checklistOptionItems: [
                  { id: "y", label: "Yes" },
                  { id: "n", label: "Partly done here" },
                ],
              },
            },
          },
          {
            node: {
              id: "73_SCORE",
              assessmentToolType: "SCORE",
              assessmentToolItem: {
                id: "73",
                scoreToolData: { maxScore: 10 },
              },
            },
          },
          {
            node: {
              id: "74_COMMENT",
              assessmentToolType: "COMMENT",
              assessmentToolItem: { id: "74" },
            },
          },
          {
            node: {
              id: "75_RUBRIC",
              assessmentToolType: "RUBRIC",
              assessmentToolItem: {
                id: "75",
                title: "Rubric",
                indicators: [{ id: "ind1", label: "Clarity" }],
                criterias: [{ id: "lv1", label: "Secure" }],
                descriptors: [
                  {
                    indicator: { id: "ind1" },
                    criteria: { id: "lv1" },
                    label: "<b>Clear</b> &amp; <img src=x onerror=alert(1)>",
                  },
                ],
              },
            },
          },
          {
            node: {
              id: "76_NEW",
              assessmentToolType: "SOMETHING_NEW",
              assessmentToolItem: { id: "76" },
            },
          },
        ],
      },
    },
    assignedStudents: [
      {
        status: "LATE_SUBMISSION",
        student: student("1"),
        toolResponses: [
          {
            toolId: "71",
            toolResponses: [
              { rowId: "c1", columnId: "c1-d2" },
              { rowId: "c2", columnId: "c2-d1", isDeleted: true },
            ],
          },
          { toolId: "72", toolResponses: [{ rowId: "i1", columnId: "y" }] },
          {
            toolId: "74",
            toolResponses: [
              { rowId: "x", subjectiveResponse: "<p>Well <i>argued</i></p>" },
            ],
          },
          {
            toolId: "75",
            toolResponses: [
              { rowId: "ind1", columnId: "lv1", subjectiveResponse: "ok" },
            ],
          },
        ],
        ibPYPElementRatings: [
          { ibPYPElementType: "SCORE", value: 7 },
          {
            ibPYPElementId: "lg1",
            academicCriteriaValue: { label: "Secure", abbreviation: "S" },
          },
          { ibPYPElementId: "atl1", value: "3", isDeleted: true },
        ],
      },
      {
        status: "NOT_SUBMITTED",
        /* no email: the student ID is the key */
        student: student("2", { email: "" }),
        toolResponses: [
          { toolId: "72", toolResponses: [{ rowId: "i1", columnId: "n" }] },
        ],
        elementRemarks: [
          { ibPYPElementType: "STUDENT_ASSIGNMENT", message: "From remarks" },
        ],
      },
      /* nobody at all: skipped */
      { student: { firstName: "Ghost" } },
    ],
  };
}

const parse = () => parseAssessment("4001", node(), LG_UIDS, window.DOMParser);

describe("reading one assessment", () => {
  it("each student once, keyed by email, else student ID; their other keys kept", () => {
    const { data, alias } = parse();
    expect(data.error).toBeNull();
    expect(data.assessmentType).toBe("SA");
    expect(data.students.map((s) => s.email)).toEqual([
      "s1@school.test",
      "sid2",
    ]);
    expect(alias["sid1"]).toBe("s1@school.test");
    expect(alias["s1@school.test"]).toBe("s1@school.test");
    expect(alias["sid2"]).toBe("sid2");
    expect(data.status["sid2"]).toBe("NOT_SUBMITTED");
  });

  it("a standards rubric: a column per criterion in Toddle's order, the level and its colour from Toddle", () => {
    const g = parse().data.groups.find((x) => x.anchor === "71_RUBRIC")!;
    expect(g.title).toBe("Essay rubric");
    expect(g.cols.map((c) => [c.key, c.code, c.label])).toEqual([
      ["4001_71_c1", "ARG.1", "Argument 1"],
      ["4001_71_c2", "ARG.2", "Argument 2"],
    ]);
    const cell = g.cols[0]!.cells["s1@school.test"]!;
    expect(cell).toEqual({
      t: "L2",
      badge: "#1b5e20",
      value: "L2",
      label: "Level 2",
      tip: "Level 2\nDoes 2",
    });
    /* a deleted response is no response */
    expect(g.cols[1]!.cells["s1@school.test"]).toBeUndefined();
  });

  it("a colour Toddle holds that is not a plain colour is never painted", () => {
    const n = node();
    const a = n.assignedStudents[0]!.toolResponses![0]!.toolResponses as {
      columnId: string;
    }[];
    a[0]!.columnId = "c1-d1";
    const { data } = parseAssessment("4001", n, LG_UIDS, window.DOMParser);
    const cell = data.groups[0]!.cols[0]!.cells["s1@school.test"]!;
    expect(cell.t).toBe("L1");
    expect(cell.badge).toBe("");
  });

  it("a checklist: a tick for yes, the school's own words otherwise, made to fit", () => {
    const g = parse().data.groups.find((x) => x.toolType === "CHECKLIST")!;
    expect(g.cols[0]!.cells["s1@school.test"]!.t).toBe("✓");
    expect(g.cols[0]!.cells["sid2"]).toMatchObject({
      t: "PDH",
      value: "Partly done here",
    });
  });

  it("a score: the rating out of Toddle's maximum", () => {
    const g = parse().data.groups.find((x) => x.toolType === "SCORE")!;
    expect(g.cols[0]!.code).toBe("Score /10");
    expect(g.cols[0]!.cells["s1@school.test"]).toMatchObject({
      t: "7/10",
      value: "7",
    });
  });

  it("a comment: Toddle's rich text as text, else the student's remark", () => {
    const g = parse().data.groups.find((x) => x.toolType === "COMMENT")!;
    expect(g.cols[0]!.cells["s1@school.test"]!.value).toBe("Well argued");
    expect(g.cols[0]!.cells["sid2"]!.value).toBe("From remarks");
  });

  it("a rubric's descriptor text is read in an inert document: nothing in it runs", () => {
    const hits: unknown[] = [];
    (window as unknown as { alert: (x: unknown) => void }).alert = (x) =>
      hits.push(x);
    const g = parse().data.groups.find((x) => x.toolType === "RUBRIC")!;
    const cell = g.cols[0]!.cells["s1@school.test"]!;
    expect(cell.tip).toBe("Secure\nClear & \nok");
    expect(hits).toEqual([]);
    expect(document.querySelector("img")).toBeNull();
  });

  it("learning goals: standards before ATLs, rated from the student's ratings", () => {
    const g = parse().data.groups.find((x) => x.anchor === "learningGoals")!;
    expect(g.cols.map((c) => c.code)).toEqual(["LG.1", "Thinking"]);
    expect(g.cols[0]!.cells["s1@school.test"]).toMatchObject({
      t: "S",
      label: "Secure",
    });
    /* a deleted rating is no rating */
    expect(g.cols[1]!.cells["s1@school.test"]).toBeUndefined();
  });

  it("a tool type it does not know is listed as not expandable", () => {
    expect(parse().data.skipped).toEqual(["SOMETHING_NEW"]);
  });

  it("ids from Toddle cannot reach an object's prototype", () => {
    const n = node();
    n.assignedStudents[0]!.toolResponses![1]!.toolResponses = [
      { rowId: "__proto__", columnId: "y" },
    ];
    const { data } = parseAssessment("4001", n, LG_UIDS, window.DOMParser);
    expect(({} as Record<string, unknown>).col).toBeUndefined();
    expect(data.groups.length).toBeGreaterThan(0);
  });

  it("an answer of the wrong shape reads as nothing, never throws", () => {
    for (const bad of [null, 42, "x", [], { content: 5, assignedStudents: {} }])
      expect(
        parseAssessment("1", bad, LG_UIDS, window.DOMParser).data,
      ).toMatchObject({ error: null, groups: [], students: [] });
  });
});

describe("text", () => {
  it("a long level becomes its initials, anything else long is cut", () => {
    expect(short("Meeting")).toBe("Meeting");
    expect(short("Approaching the expectation")).toBe("ATE");
    expect(short("Supercalifragilistic")).toBe("Supercalifr…");
  });
  it("a bracketed code leads a label: it is the heading", () => {
    expect(codeOf("(ABC.1.2) Uses evidence")).toBe("ABC.1.2");
    expect(codeOf("Uses evidence")).toBe("Uses evidence");
  });
  it("task types are worded as Toddle words them; a new one readably", () => {
    expect(typeLabel("SA")).toBe("Summative assessment");
    expect(typeLabel("PROJECT_TASK")).toBe("Project task");
    expect(typeLabel("")).toBe("Other");
    expect(typeLabel("constructor")).toBe("Constructor");
  });
});

describe("a score-based rubric (issue 210)", () => {
  const scored = () =>
    parseAssessment(
      "4002",
      {
        id: "4002",
        content: {
          assessmentType: { value: "SA" },
          assessmentTools: {
            edges: [
              {
                node: {
                  id: "81_RUBRIC",
                  assessmentToolType: "SCORE_BASED_RUBRIC",
                  assessmentToolItem: {
                    id: "81",
                    label: "Lab report",
                    gradeScale: { id: "gs1" },
                    genericRubricCriterias: [
                      {
                        id: "k1",
                        label: "(LAB.1) Method",
                        displaySequence: 1,
                        descriptors: [1, 2].map((d) => ({
                          id: `k1-d${d}`,
                          label: `Band ${d}`,
                          displaySequence: d,
                          score: d * 2,
                          gradeScaleValue: { id: `v${d}`, label: `Band ${d}` },
                        })),
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
        assignedStudents: [
          {
            status: "SUBMITTED",
            student: student("1"),
            toolResponses: [
              {
                toolId: "81",
                toolResponses: [{ rowId: "k1", columnId: "k1-d2" }],
              },
            ],
          },
        ],
      },
      LG_UIDS,
      window.DOMParser,
    );

  it("its levels can be set, the level only, each shown by its score", () => {
    const col = scored().data.groups[0]!.cols[0]!;
    expect(col.cells["s1@school.test"]!.t).toBe("4");
    expect(col.raw).toEqual({ "s1@school.test": "k1-d2" });
    expect(col.edit).toMatchObject({
      kind: "level",
      toolType: "SCORE_BASED_RUBRIC",
      toolId: "81",
      rowId: "k1",
    });
    const edit = col.edit as {
      options: { id: string; abbr: string }[];
      standard?: unknown;
    };
    expect(edit.options.map((o) => [o.id, o.abbr])).toEqual([
      ["k1-d1", "2"],
      ["k1-d2", "4"],
    ]);
    /* no standard's rating is written for it */
    expect(edit.standard).toBeUndefined();
  });
});
