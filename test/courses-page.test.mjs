/**
 * Tests for src/courses-page.js — the home page's "My classes" view and the
 * primary teacher beside each class. Runs the real file in a vm with a stub
 * window; the file hands its pure helpers to __TEE_TEST_HOOK__ and stops
 * before touching fetch or the DOM.
 *
 * The query and response below are trimmed copies of the shapes Toddle's
 * getCoursesFeed sends and returns (field names only; the values are made up).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/courses-page.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});

const QUERY = `query getCoursesFeed($organizationId: ID!, $after: String, $filters: LearningCourseFilters, $classesFilters: LearningCourseClassFilter) {
  node(id: $organizationId, type: ORGANIZATION) { id ... on Organization { id
    learningCourses(first: 20, after: $after, filters: $filters) { edges { node { ...courseItem } } pageInfo { hasNextPage endCursor } } } } }
fragment courseItem on LearningCourse { id title classes(filters: $classesFilters) { id title isArchived } }`;

const ME = "1001";
const teacher = (id, firstName, lastName) => ({
  node: { id, firstName, lastName, __typename: "Staff" },
  __typename: "StaffEdge",
});
const cls = (id, title, teachers) => ({
  id,
  title,
  isArchived: false,
  collaborator: {
    edges: teachers,
    __typename: "CollaboratorsCourseConnection",
  },
});

function feed() {
  return {
    data: {
      node: {
        id: "org",
        learningCourses: {
          edges: [
            {
              node: {
                id: "c1",
                title: "Biology",
                classes: [
                  cls("k1", "Biology 1", [
                    teacher("2001", "Ada", "Huang"),
                    teacher("3001", "Sam", "Price"),
                  ]),
                  cls("k2", "Biology 2", [
                    teacher(ME, "Me", "Myself"),
                    teacher("3001", "Sam", "Price"),
                  ]),
                ],
              },
            },
            {
              node: {
                id: "c2",
                title: "Physics",
                classes: [
                  cls("k3", "Physics 1", [teacher("2002", "Ian", "Page")]),
                ],
              },
            },
            { node: { id: "c3", title: "Empty course", classes: [] } },
          ],
          pageInfo: { hasNextPage: true, endCursor: "x" },
        },
      },
    },
  };
}

test("the teachers are added inside the classes selection, nowhere else", () => {
  const q = api.withTeachers(QUERY, false);
  assert.match(
    q,
    /classes\(filters: \$classesFilters\) \{ collaborator \{ edges \{ node \{ id firstName lastName/,
  );
  assert.equal(q.match(/collaborator/g).length, 1);
  assert.match(q, /learningCourses\(first: 20/, "page size untouched normally");
});

test("My classes asks for bigger pages", () => {
  assert.match(api.withTeachers(QUERY, true), /learningCourses\(first: 50/);
});

test("an unrecognised query is left alone", () => {
  assert.equal(api.withTeachers("query other { x }", false), null);
  assert.equal(api.withTeachers(undefined, false), null);
});

test("the primary teacher is the first one listed", () => {
  const { teachers } = api.processFeed(feed(), ME, false);
  assert.equal(teachers.k1.primary, "Ada Huang");
  assert.equal(teachers.k2.primary, "Me Myself");
  assert.equal(teachers.k3.primary, "Ian Page");
});

test("'mine' means you are any of the class's teachers", () => {
  const { teachers } = api.processFeed(feed(), ME, false);
  assert.equal(teachers.k1.mine, false);
  assert.equal(teachers.k2.mine, true);
  assert.equal(teachers.k3.mine, false);
});

test("the added field is taken back out, so Toddle sees the shape it asked for", () => {
  const { result } = api.processFeed(feed(), ME, false);
  for (const edge of result.data.node.learningCourses.edges)
    for (const c of edge.node.classes) assert.equal("collaborator" in c, false);
});

test("without My classes every course and class stays", () => {
  const { result } = api.processFeed(feed(), ME, false);
  const edges = result.data.node.learningCourses.edges;
  assert.equal(edges.length, 3);
  assert.equal(edges[0].node.classes.length, 2);
});

test("My classes keeps only your classes, and only courses that still have one", () => {
  const { result } = api.processFeed(feed(), ME, true);
  const lc = result.data.node.learningCourses;
  assert.deepEqual(
    lc.edges.map((e) => e.node.id),
    ["c1"],
  );
  assert.deepEqual(
    lc.edges[0].node.classes.map((c) => c.id),
    ["k2"],
  );
  assert.deepEqual(
    lc.pageInfo,
    { hasNextPage: true, endCursor: "x" },
    "paging intact",
  );
});

test("with no user id, My classes shows nothing rather than everything", () => {
  const { result } = api.processFeed(feed(), null, true);
  assert.equal(result.data.node.learningCourses.edges.length, 0);
});

test("a result without the list (an error) passes through untouched", () => {
  const err = { errors: [{ message: "nope" }] };
  assert.deepEqual(api.processFeed(err, ME, true).result, err);
});

test("names cope with missing parts", () => {
  assert.equal(api.teacherName({ firstName: "Ada", lastName: "" }), "Ada");
  assert.equal(api.teacherName({ firstName: " ", lastName: "Huang" }), "Huang");
  assert.equal(api.teacherName(null), "");
});

/* ---------------- the student profile: teachers asked for by class id ---------------- */

test("the teachers query asks for each class by variable, never by splicing ids in", () => {
  const { query, variables } = api.teachersQuery(["111", "222"]);
  assert.match(query, /^query teeClassTeachers\(\$c0: ID!, \$c1: ID!\)/);
  assert.match(query, /c0: node\(id: \$c0, type: COURSE\)/);
  assert.match(query, /c1: node\(id: \$c1, type: COURSE\)/);
  assert.doesNotMatch(query, /111|222/);
  assert.deepEqual({ ...variables }, { c0: "111", c1: "222" });
  assert.doesNotMatch(
    query,
    /\bmutation\b/,
    "hook.js only runs read-only queries",
  );
});

test("the primary teacher of each class comes back by id", () => {
  const result = {
    data: {
      c0: {
        id: "111",
        collaborator: {
          edges: [teacher("1", "Ada", "Huang"), teacher("2", "Sam", "Price")],
        },
      },
      c1: null,
      c2: { id: "333", collaborator: { edges: [] } },
    },
  };
  assert.deepEqual(
    { ...api.parseTeachers(result, ["111", "222", "333"]) },
    { 111: "Ada Huang", 222: "", 333: "" },
  );
});

test("an error result yields empty names rather than throwing", () => {
  assert.deepEqual(
    { ...api.parseTeachers({ errors: [{ message: "x" }] }, ["9"]) },
    { 9: "" },
  );
});
