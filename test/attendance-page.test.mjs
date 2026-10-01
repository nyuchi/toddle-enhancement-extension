/**
 * Tests for src/attendance-page.js — the Attendance dashboard's Students tab:
 * the year group and the class happening now under each name, and a border
 * round the current block. Runs the real file in a vm with a stub window; it
 * hands over its pure helpers and stops before touching fetch or the DOM.
 *
 * The query and answer below are trimmed to the shapes Toddle sends and
 * returns (field names only; the values are made up).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/attendance-page.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});

const QUERY = `query getStudentTabsAllAttendanceDetails($id: ID!, $first: Int, $studentsFilters: StudentFilters, $date: String) {
  node(id: $id, type: ORGANIZATION) { id ... on Organization { students(first: $first, filters: $studentsFilters) { edges { node {
    id firstName lastName
    yearGroup { id name grade { id __typename } __typename }
    courses { id title primaryGrade { id } }
    enrolledPeriodsV2(filters: { date: $date }) { period { id } day isSelected course { id title } }
    attendanceV2 { edges { node { date period { id label } course { id title } value { id } } } }
  } } } } } }`;

test("asks for the grade's name and the period's label, nothing else", () => {
  const w = api.withNames(QUERY);
  assert.match(w.query, /yearGroup \{ id name grade \{ name id __typename \}/);
  assert.match(
    w.query,
    /enrolledPeriodsV2\(filters: \{ date: \$date \}\) \{ period \{ label id \}/,
  );
  assert.equal(w.grade, true);
  assert.equal(w.label, true);
  /* everything else is as Toddle wrote it */
  assert.equal(
    w.query
      .replace(" name id __typename", " id __typename")
      .replace("{ label id }", "{ id }"),
    QUERY,
  );
});

test("a field Toddle already asks for is not added twice, nor stripped later", () => {
  const q = QUERY.replace("grade { id __typename }", "grade { id name }");
  const w = api.withNames(q);
  assert.equal(w.grade, false);
  assert.equal(
    (w.query.match(/grade \{[^}]*\}/) || [])[0],
    "grade { id name }",
  );
});

test("a query that no longer looks like Toddle's is left alone", () => {
  assert.equal(
    api.withNames("query getStudentTabsAllAttendanceDetails { x }"),
    null,
  );
  assert.equal(api.withNames(null), null);
});

test("the day the tab asks for: one day, never a range", () => {
  assert.equal(api.requestedDay({ date: "2026-10-01" }), "2026-10-01");
  assert.equal(
    api.requestedDay({
      filters: { startDate: "2026-10-01", endDate: "2026-10-01T23:59:59Z" },
    }),
    "2026-10-01",
  );
  assert.equal(
    api.requestedDay({
      filters: { startDate: "2026-09-28", endDate: "2026-10-02" },
    }),
    null,
  );
  assert.equal(api.requestedDay({ first: 20, id: "2026-10-01" }), null);
  assert.equal(api.requestedDay(null), null);
});

const answer = () => ({
  data: {
    node: {
      students: {
        edges: [
          {
            node: {
              id: "8001",
              yearGroup: {
                id: "y",
                name: "Class of 2027",
                grade: { id: "g", name: "Grade 12" },
              },
              enrolledPeriodsV2: [
                {
                  period: { id: "p1", label: "Block 1" },
                  day: "D1",
                  isSelected: true,
                  course: { id: "7001", title: "Biology 1" },
                },
                {
                  period: { id: "p3", label: "Block 3" },
                  day: "D2",
                  isSelected: false,
                  course: { id: "7009", title: "Art" },
                },
                {
                  period: { id: "p3", label: "Block 3" },
                  day: "D1",
                  isSelected: true,
                  course: { id: "7004", title: "Chemistry 1" },
                },
              ],
              attendanceV2: {
                edges: [
                  {
                    node: {
                      date: "2026-10-01",
                      period: { id: "p2", label: "Block 2" },
                      course: { id: "7002", title: "Biology 2" },
                    },
                  },
                  {
                    node: {
                      date: "2026-09-30",
                      period: { id: "p4", label: "Block 4" },
                      course: { id: "7003", title: "Physics 1" },
                    },
                  },
                ],
              },
            },
          },
          {
            node: {
              id: "8002",
              yearGroup: null,
              enrolledPeriodsV2: [],
              attendanceV2: { edges: [] },
            },
          },
        ],
      },
    },
  },
});

test("reads each student's year group and the class in each block that day", () => {
  const r = answer();
  const out = api.readStudents(r, "2026-10-01", { grade: true, label: true });
  assert.deepEqual(JSON.parse(JSON.stringify(out.students["8001"])), {
    grade: "Grade 12",
    yearGroup: "Class of 2027",
    periods: {
      p1: { id: "7001", title: "Biology 1" },
      p2: { id: "7002", title: "Biology 2" },
      p3: { id: "7004", title: "Chemistry 1" },
    },
    marks: {},
  });
  assert.deepEqual(JSON.parse(JSON.stringify(out.students["8002"])), {
    grade: "",
    yearGroup: "",
    periods: {},
    marks: {},
  });
  assert.deepEqual(JSON.parse(JSON.stringify(out.labels)), {
    "Block 1": "p1",
    "Block 2": "p2",
    "Block 3": "p3",
    "Block 4": "p4",
  });
  assert.equal(out.day, "2026-10-01");
});

test("what was added is taken out again; what Toddle asked for stays", () => {
  const r = answer();
  api.readStudents(r, "2026-10-01", { grade: true, label: true });
  const s = r.data.node.students.edges[0].node;
  assert.equal("name" in s.yearGroup.grade, false);
  assert.equal("label" in s.enrolledPeriodsV2[0].period, false);
  assert.equal(s.yearGroup.name, "Class of 2027");
  assert.equal(s.attendanceV2.edges[0].node.period.label, "Block 2"); // Toddle's own
  const kept = answer();
  api.readStudents(kept, "2026-10-01", { grade: false, label: false });
  assert.equal(
    kept.data.node.students.edges[0].node.yearGroup.grade.name,
    "Grade 12",
  );
});

test("with no date in the request, the attendance dates decide, when they agree", () => {
  const r = answer();
  r.data.node.students.edges[0].node.attendanceV2.edges.pop();
  assert.equal(api.readStudents(r, null, {}).day, "2026-10-01");
  assert.equal(api.readStudents(answer(), null, {}).day, null);
  assert.deepEqual(
    JSON.parse(JSON.stringify(api.readStudents({ data: null }, null, {}))),
    { students: {}, labels: {}, day: null },
  );
});

const t = (h, m) => h * 60 + m;

test("block times, as Toddle's headers write them", () => {
  const cases = {
    "Block 1 8:30 - 9:50 am": { start: t(8, 30), end: t(9, 50) },
    "Block 2 12:10 - 1:30 pm": { start: t(12, 10), end: t(13, 30) },
    "Block 3 11:30 - 12:50 pm": { start: t(11, 30), end: t(12, 50) },
    "Block 4 1:30 – 2:50 pm": { start: t(13, 30), end: t(14, 50) },
    "11:30 am – 12:50 pm": { start: t(11, 30), end: t(12, 50) },
    "10 am - 11 am": { start: t(10, 0), end: t(11, 0) },
    "13:00-14:20": { start: t(13, 0), end: t(14, 20) },
    "2:00 p.m. - 3:15 p.m.": { start: t(14, 0), end: t(15, 15) },
  };
  for (const [text, want] of Object.entries(cases))
    assert.deepEqual({ ...api.parseTimeRange(text) }, want, text);
});

test("headers without a time range have no block", () => {
  for (const text of [
    "Interim",
    "Advisory",
    "Case Mgt",
    "Block 1",
    "",
    null,
    "9 - 10",
    "9:50 - 8:30 am",
  ])
    assert.equal(api.parseTimeRange(text), null, String(text));
});

test("the current block: start counts, end does not, gaps have none", () => {
  const blocks = [
    { key: "a", start: t(8, 30), end: t(9, 50) },
    { key: "b", start: t(10, 0), end: t(11, 20) },
  ];
  assert.equal(api.currentBlock(blocks, t(8, 30)).key, "a");
  assert.equal(api.currentBlock(blocks, t(9, 49)).key, "a");
  assert.equal(api.currentBlock(blocks, t(9, 50)), null);
  assert.equal(api.currentBlock(blocks, t(10, 5)).key, "b");
  assert.equal(api.currentBlock(blocks, t(7, 0)), null);
  assert.equal(api.currentBlock(blocks, t(15, 0)), null);
  assert.equal(api.currentBlock([], t(10, 0)), null);
});

test("a header's period: the longest label it starts with", () => {
  const labels = { "Block 1": "p1", "Block 10": "p10", Advisory: "pa" };
  assert.equal(api.labelIn("Block 10 2:00 - 3:00 pm", labels), "Block 10");
  assert.equal(api.labelIn("Block 18:30 - 9:50 am", labels), "Block 1");
  assert.equal(api.labelIn("Lunch", labels), null);
});

test("the lines under a name", () => {
  const s = { grade: "Grade 12", yearGroup: "Class of 2027" };
  assert.deepEqual(
    [...api.lines(s, { id: "1", title: "Chemistry 1" }, "Ian Page")],
    ["Grade 12 · Class of 2027", "Now: Chemistry 1 · Ian Page"],
  );
  assert.deepEqual(
    [...api.lines(s, { id: "1", title: "Chemistry 1" }, "")],
    ["Grade 12 · Class of 2027", "Now: Chemistry 1"],
  );
  assert.deepEqual([...api.lines({ grade: "", yearGroup: "" }, null, "")], []);
  assert.deepEqual(
    [...api.lines({ grade: "Grade 9", yearGroup: "" }, null)],
    ["Grade 9"],
  );
});

test("today, in local time", () => {
  assert.equal(api.localDay(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("a header's block: its label, its time, its minutes", () => {
  assert.deepEqual(
    { ...api.blockIn("Block 3  11:30 - 12:50 pm") },
    { label: "Block 3", time: "11:30 - 12:50 pm", start: 690, end: 770 },
  );
  assert.deepEqual(
    { ...api.blockIn("8:30 - 9:50 am") },
    { label: "", time: "8:30 - 9:50 am", start: 510, end: 590 },
  );
  assert.equal(api.blockIn("Advisory"), null);
});

test("the day's marks, per block: the block's own over homeroom's", () => {
  const r = answer();
  const edges = r.data.node.students.edges[0].node.attendanceV2.edges;
  edges[0].node.value = {
    id: "v",
    label: "Present",
    color: "#016273", // a decoy: Toddle colours by the category
    attendanceCategory: { id: "c", color: "var(--teal-600)" },
  };
  edges.push({
    node: {
      date: "2026-10-01",
      period: { id: "p2", label: "Block 2" },
      isHomeroomAttendance: true,
      value: { id: "h", label: "Homeroom present" },
    },
  });
  edges[1].node.value = { id: "x", label: "Absent" }; // another day
  const out = api.readStudents(r, "2026-10-01", {});
  assert.deepEqual(JSON.parse(JSON.stringify(out.students["8001"].marks)), {
    p2: { label: "Present", abbreviation: "", color: "var(--teal-600)" },
  });
});

test("a chip's colour is the category's, as Toddle draws it; anything odd is Toddle's neutral", () => {
  const color = (value) => api.markOf({ label: "P", ...value }).color;
  assert.equal(
    color({
      attendanceCategory: { color: "var(--teal-600)" },
      color: "#016273",
    }),
    "var(--teal-600)",
  );
  assert.equal(color({ attendanceCategory: { color: "#fa0" } }), "#fa0");
  assert.equal(
    color({ color: "#016273" }),
    "var(--neutral-600)",
    "never the code's own colour",
  );
  assert.equal(
    color({ attendanceCategory: { color: "red;background:url(x)" } }),
    "var(--neutral-600)",
  );
  assert.equal(
    color({ attendanceCategory: { color: "var(--x);color:red" } }),
    "var(--neutral-600)",
  );
  assert.equal(
    color({ attendanceCategory: { color: "rgb(1, 2, 3)" } }),
    "var(--neutral-600)",
  );
  assert.equal(api.markOf({ id: "1" }), null);
});
