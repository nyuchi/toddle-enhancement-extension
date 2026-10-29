/**
 * Tests only: a gradebook as a teacher would have it open, for the table
 * view's and the workbook's tests. Never imported by the extension.
 *
 * Six students, two assessments: an essay with a standards-based rubric
 * (three criteria, levels in their grade scale's colours) and a comment,
 * and a lab with a score and a criterion with no colour; mixed submission
 * statuses, cells not yet assessed, and one student on the lab only.
 */
import type { Assignment } from "./core";
import { type GradebookState, INITIAL } from "./model";
import type { Assessment, Cell, Student } from "./parse";

const ESSAY: Assignment = {
  assignmentId: "5001",
  title: "Persuasive essay",
  assessmentType: "SA",
  tools: ["STANDARD_BASED_RUBRIC", "COMMENT"],
  toolIds: ["81_RUBRIC", "82_COMMENT"],
};
const LAB: Assignment = {
  assignmentId: "5002",
  title: "Lab report: pendulums",
  assessmentType: "FA",
  tools: ["SCORE", "STANDARD_BASED_RUBRIC"],
  toolIds: ["83_SCORE", "84_RUBRIC"],
};

const st = (first: string, last: string, id: string): Student => ({
  email: `${first.toLowerCase()}.${last.toLowerCase()}@school.example`,
  addr: `${first.toLowerCase()}.${last.toLowerCase()}@school.example`,
  first,
  last,
  sourceId: id,
});
const S = {
  tendai: st("Tendai", "Moyo", "S-1001"),
  amara: st("Amara", "Okafor", "S-1002"),
  liam: st("Liam", "Chen", "S-1003"),
  sofia: st("Sofia", "Garcia", "S-1004"),
  noah: st("Noah", "Banda", "S-1005"),
  /* no email in Toddle: the student ID is the key and the subtitle */
  zara: { ...st("Zara", "Ndlovu", "S-1006"), email: "S-1006", addr: "" },
};

/* the grade scale, as Toddle colours it */
const LEVEL: Record<string, [string, string]> = {
  "4": ["Exceeding", "#1b5e20"],
  "3": ["Meeting", "#66bb6a"],
  "2": ["Approaching", "#fdd835"],
  "1": ["Beginning", "#e53935"],
};
const level = (n: string): Cell => ({
  t: "L" + n,
  badge: LEVEL[n]![1],
  value: "L" + n,
  label: LEVEL[n]![0],
  tip: LEVEL[n]![0],
});
const score = (v: string, max: string): Cell => ({
  t: v + "/" + max,
  value: v,
  label: v + "/" + max,
  tip: "Score " + v + "/" + max,
});
const comment = (text: string): Cell => ({
  t: text.length > 26 ? text.slice(0, 25) + "…" : text,
  value: text,
  label: "",
  tip: text,
});
const plain = (t: string, label: string): Cell => ({
  t,
  value: t,
  label,
  tip: label,
});

const ESSAY_DATA: Assessment = {
  error: null,
  skipped: [],
  status: {
    [S.tendai.email]: "",
    [S.amara.email]: "LATE_SUBMISSION",
    [S.liam.email]: "NOT_SUBMITTED",
    [S.sofia.email]: "",
    [S.noah.email]: "SUBMISSION_PENDING",
  },
  students: [S.tendai, S.amara, S.liam, S.sofia, S.noah],
  groups: [
    {
      anchor: "81_RUBRIC",
      toolType: "STANDARD_BASED_RUBRIC",
      title: "Essay rubric",
      cols: [
        {
          key: "5001_81_a",
          code: "ARG.1",
          label: "(ARG.1) States a clear claim and sustains it",
          cells: {
            [S.tendai.email]: level("4"),
            [S.amara.email]: level("3"),
            [S.sofia.email]: level("2"),
            [S.noah.email]: level("3"),
          },
        },
        {
          key: "5001_81_b",
          code: "EVD.2",
          label: "(EVD.2) Supports the claim with relevant, cited evidence",
          cells: {
            [S.tendai.email]: level("3"),
            [S.amara.email]: level("2"),
            [S.sofia.email]: level("1"),
          },
        },
        {
          key: "5001_81_c",
          code: "ORG.3",
          label: "(ORG.3) Organises paragraphs with transitions",
          cells: {
            [S.tendai.email]: level("4"),
            [S.amara.email]: level("3"),
            [S.sofia.email]: level("3"),
            [S.noah.email]: level("2"),
          },
        },
      ],
    },
    {
      anchor: "82_COMMENT",
      toolType: "COMMENT",
      title: "",
      cols: [
        {
          key: "5001_82_v",
          code: "Comment",
          label: "Comment",
          cells: {
            [S.tendai.email]: comment(
              "A compelling argument; tighten the conclusion.",
            ),
            [S.amara.email]: comment("Good evidence, cite sources."),
            [S.sofia.email]: comment("See me"),
            /* what a spreadsheet would run, were it a formula */
            [S.noah.email]: comment('=HYPERLINK(A1,"Click")'),
          },
        },
      ],
    },
  ],
};

const LAB_DATA: Assessment = {
  error: null,
  skipped: [],
  status: {
    [S.tendai.email]: "OVERDUE",
    [S.amara.email]: "",
    [S.liam.email]: "LATE_SUBMISSION",
    [S.sofia.email]: "",
    [S.zara.email]: "NOT_SUBMITTED",
  },
  students: [S.tendai, S.amara, S.liam, S.sofia, S.zara],
  groups: [
    {
      anchor: "83_SCORE",
      toolType: "SCORE",
      title: "",
      cols: [
        {
          key: "5002_83_v",
          code: "Score /20",
          label: "Score /20",
          cells: {
            [S.amara.email]: score("18", "20"),
            [S.liam.email]: score("12.5", "20"),
            [S.sofia.email]: score("20", "20"),
          },
        },
      ],
    },
    {
      anchor: "84_RUBRIC",
      toolType: "STANDARD_BASED_RUBRIC",
      title: "Lab rubric",
      cols: [
        {
          key: "5002_84_a",
          code: "INQ.1",
          label: "(INQ.1) Plans a fair test",
          cells: {
            [S.amara.email]: plain("Meets", "Meets"),
            [S.liam.email]: level("2"),
            [S.sofia.email]: plain("Exceeds", "Exceeds"),
          },
        },
      ],
    },
  ],
};

const open = (a: Assignment): Record<string, true> =>
  Object.fromEntries(
    (a.toolIds ?? []).map((t) => [
      `${a.assignmentId}__evaluationStatus__${t}`,
      true as const,
    ]),
  );

/** The two assessments loaded, every tool open, the table shown. */
export function realisticState(
  p: Partial<GradebookState> = {},
): GradebookState {
  return {
    ...INITIAL,
    on: true,
    prefer: "table",
    assignments: [ESSAY, LAB],
    data: { [ESSAY.assignmentId]: ESSAY_DATA, [LAB.assignmentId]: LAB_DATA },
    open: { ...open(ESSAY), ...open(LAB) },
    ...p,
  };
}
