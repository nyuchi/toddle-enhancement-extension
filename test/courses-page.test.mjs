/**
 * Tests for src/courses-page.js — "My classes" on the home page, and the
 * primary teacher beside each class (home page and student profile). Runs the
 * real file in a vm with a stub window; the file hands its pure helpers to
 * __TEE_TEST_HOOK__ and stops before touching fetch or the DOM.
 *
 * The query and responses below are trimmed copies of the shapes Toddle
 * sends and returns (field names only; the values are made up).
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
const person = (id, firstName, lastName) => ({ id, firstName, lastName });

/* A class as getCoursesFeed returns it once our fields are added:
   `collaborator` lists every teacher on the class; `userMap` links the one(s)
   ticked Primary teacher to the class's learning course. */
function cls(id, title, teachers, primaries = []) {
  return {
    id,
    title,
    isArchived: false,
    collaborator: {
      edges: teachers.map((t) => ({ node: { id: t.id } })),
    },
    userMap: {
      edges: teachers.map((t) => ({
        node: {
          isRemovedFromClass: false,
          entities: primaries.includes(t.id)
            ? [{ entityType: "LEARNING_COURSE", user: t }]
            : [],
        },
      })),
    },
  };
}

const ada = person("2001", "Ada", "Huang");
const sam = person("3001", "Sam", "Price");
const ian = person("2002", "Ian", "Page");
const me = person(ME, "Me", "Myself");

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
                  // Ada is listed first, but Sam is the one ticked primary.
                  cls("k1", "Biology 1", [ada, sam], [sam.id]),
                  cls("k2", "Biology 2", [me, sam], [ME]),
                ],
              },
            },
            {
              node: {
                id: "c2",
                title: "Physics",
                classes: [cls("k3", "Physics 1", [ian])], // no primary set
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

/* ------------------------------ the home page ------------------------------ */

test("the teachers and the primary link are added inside the classes selection, nowhere else", () => {
  const q = api.withTeachers(QUERY, false);
  assert.match(
    q,
    /classes\(filters: \$classesFilters\) \{ collaborator \{ edges \{ node \{ id/,
  );
  assert.match(
    q,
    /userMap\(filters: \{userTypes: \[staff\]\}\) \{ edges \{ node \{ isRemovedFromClass entities/,
  );
  assert.equal(q.match(/collaborator/g).length, 1);
  assert.equal(q.match(/userMap/g).length, 1);
  assert.match(q, /learningCourses\(first: 20/, "page size untouched normally");
});

test("My classes asks for bigger pages", () => {
  assert.match(api.withTeachers(QUERY, true), /learningCourses\(first: 50/);
});

test("an unrecognised query is left alone", () => {
  assert.equal(api.withTeachers("query other { x }", false), null);
  assert.equal(api.withTeachers(undefined, false), null);
});

test("the primary teacher is the one ticked primary, not the first listed", () => {
  const { teachers } = api.processFeed(feed(), ME, false);
  assert.equal(
    teachers.k1.primary,
    "Sam Price",
    "Ada is first, Sam is primary",
  );
  assert.equal(teachers.k2.primary, "Me Myself");
  assert.equal(teachers.k3.primary, "", "none set, so no guess");
});

test("'mine' means you are any of the class's teachers, primary or not", () => {
  const f = feed();
  // Make me a non-primary teacher of Physics 1.
  f.data.node.learningCourses.edges[1].node.classes = [
    cls("k3", "Physics 1", [ian, me], [ian.id]),
  ];
  const { teachers } = api.processFeed(f, ME, false);
  assert.equal(teachers.k1.mine, false);
  assert.equal(teachers.k2.mine, true);
  assert.equal(teachers.k3.mine, true);
});

test("the added fields are taken back out, so Toddle sees the shape it asked for", () => {
  const { result } = api.processFeed(feed(), ME, false);
  for (const edge of result.data.node.learningCourses.edges)
    for (const c of edge.node.classes) {
      assert.equal("collaborator" in c, false);
      assert.equal("userMap" in c, false);
    }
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

/* ---------------------------- primary teachers ---------------------------- */

test("a primary per subject shows each, once; removed teachers are skipped", () => {
  const userMap = {
    edges: [
      {
        node: {
          isRemovedFromClass: false,
          entities: [
            { entityType: "SUBJECT", user: ada },
            { entityType: "SUBJECT", user: ada },
          ],
        },
      },
      {
        node: {
          isRemovedFromClass: false,
          entities: [{ entityType: "SUBJECT", user: sam }],
        },
      },
      {
        node: {
          isRemovedFromClass: true,
          entities: [
            {
              entityType: "LEARNING_COURSE",
              user: person("9", "Gone", "Away"),
            },
          ],
        },
      },
      { node: { isRemovedFromClass: false, entities: [] } },
    ],
  };
  assert.equal(api.primaryTeachers(userMap), "Ada Huang, Sam Price");
  assert.equal(api.primaryTeachers(null), "");
});

test("names cope with missing parts", () => {
  assert.equal(api.teacherName({ firstName: "Ada", lastName: "" }), "Ada");
  assert.equal(api.teacherName({ firstName: " ", lastName: "Huang" }), "Huang");
  assert.equal(api.teacherName(null), "");
});

/* ---------------------------- the student profile ---------------------------- */

test("the profile query asks for each class by variable, never by splicing ids in", () => {
  const { query, variables } = api.teachersQuery(["111", "222"]);
  assert.match(query, /^query teeClassTeachers\(\$c0: ID!, \$c1: ID!\)/);
  assert.match(query, /c0: node\(id: \$c0, type: COURSE\)/);
  assert.match(query, /userMap\(filters: \{userTypes: \[staff\]\}\)/);
  assert.doesNotMatch(query, /111|222/);
  assert.deepEqual({ ...variables }, { c0: "111", c1: "222" });
  assert.doesNotMatch(
    query,
    /\bmutation\b/,
    "hook.js only runs read-only queries",
  );
});

test("the profile's primary teachers come back by class id", () => {
  const primary = (user) => ({
    userMap: {
      edges: [
        {
          node: {
            isRemovedFromClass: false,
            entities: [{ entityType: "LEARNING_COURSE", user }],
          },
        },
      ],
    },
  });
  const result = {
    data: { c0: primary(ada), c1: null, c2: { userMap: { edges: [] } } },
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
