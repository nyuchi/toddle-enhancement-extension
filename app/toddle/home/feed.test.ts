// @vitest-environment node
/**
 * The course list, read and narrowed in the extension's world (feed.ts):
 * who teaches each class, My classes, and the walk that decides whether a
 * school has a class of the teacher's at all. Moved from
 * test/courses-page.test.mjs with the logic.
 */
import { describe, expect, it } from "vitest";

import {
  factsOf,
  haveMine,
  primaryTeachers,
  processFeed,
  readAfter,
  readBefore,
  readable,
  teacherName,
  unfiltered,
} from "./feed";
import { ME, ada, cls, feed, ian, me, person, sam } from "./test-feed";

type Feed = ReturnType<typeof feed>;
const lc = (f: Feed) => f.data.node.learningCourses;

describe("who teaches each class", () => {
  it("the primary teacher is the one ticked primary, not the first listed", () => {
    const { teachers } = processFeed(feed(), ME, false, false);
    expect(teachers.k1!.primary).toBe("Sam Price"); // Ada is first
    expect(teachers.k2!.primary).toBe("Me Myself");
    expect(teachers.k3!.primary).toBe(""); // none set, so no guess
    expect(Object.getPrototypeOf(teachers)).toBeNull();
  });

  it("'mine' means you are any of the class's teachers, primary or not", () => {
    const f = feed();
    lc(f).edges[1]!.node.classes = [
      cls("k3", "Physics 1", [ian, me], [ian.id]),
    ];
    const { teachers } = processFeed(f, ME, false, false);
    expect(teachers.k1!.mine).toBe(false);
    expect(teachers.k2!.mine).toBe(true);
    expect(teachers.k3!.mine).toBe(true);
  });

  it("the added fields are taken back out, so Toddle sees the shape it asked for", () => {
    const f = feed();
    processFeed(f, ME, false, false);
    for (const edge of lc(f).edges)
      for (const c of edge.node.classes) {
        expect("collaborator" in c).toBe(false);
        expect("userMap" in c).toBe(false);
      }
  });

  it("a primary per subject shows each, once; removed teachers are skipped", () => {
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
    expect(primaryTeachers(userMap)).toBe("Ada Huang, Sam Price");
    expect(primaryTeachers(null)).toBe("");
  });

  it("names cope with missing parts", () => {
    expect(teacherName({ firstName: "Ada", lastName: "" })).toBe("Ada");
    expect(teacherName({ firstName: " ", lastName: "Huang" })).toBe("Huang");
    expect(teacherName(null)).toBe("");
  });
});

describe("My classes", () => {
  it("without it every course and class stays", () => {
    const f = feed();
    processFeed(f, ME, false, false);
    expect(lc(f).edges).toHaveLength(3);
    expect(lc(f).edges[0]!.node.classes).toHaveLength(2);
  });

  it("keeps only your classes, and only courses that still have one", () => {
    const f = feed();
    processFeed(f, ME, true, false);
    expect(lc(f).edges.map((e) => e.node.id)).toEqual(["c1"]);
    expect(lc(f).edges[0]!.node.classes.map((c) => c.id)).toEqual(["k2"]);
    expect(lc(f).pageInfo).toEqual({ hasNextPage: true, endCursor: "x" });
  });

  /* The filter narrows a list and never empties one: the choice is
     remembered per browser, so a school where you are on no class (or
     where who you are cannot be read) would otherwise look broken. */
  it("with no user id, every class rather than none, and says it did not filter", () => {
    const f = feed();
    const out = processFeed(f, null, true, false);
    expect(lc(f).edges.length).toBeGreaterThan(0);
    expect(out.applied).toBe(false);
    expect(out.anyMine).toBe(false);
  });

  it("a teacher on no class here keeps the full list; one with classes gets them filtered", () => {
    const none = feed();
    expect(processFeed(none, "999999", true, false)).toMatchObject({
      applied: false,
      anyMine: false,
    });
    expect(lc(none).edges.length).toBeGreaterThan(0);
    expect(processFeed(feed(), ME, true, false)).toMatchObject({
      applied: true,
      anyMine: true,
    });
  });

  it("not chosen: the list is left alone even when it is yours", () => {
    expect(processFeed(feed(), ME, false, false)).toMatchObject({
      applied: false,
      anyMine: true,
    });
  });

  it("a result without the list (an error) passes through untouched", () => {
    const err = { errors: [{ message: "nope" }] };
    processFeed(err, ME, true, false);
    expect(err).toEqual({ errors: [{ message: "nope" }] });
  });

  /* Found in review: a later page (or a search) with none of the teacher's
     classes came back whole, spilling everyone else's classes into a
     filtered list. Once a school is known to have one, every page is. */
  it("a later page with none of your classes is still filtered, once this school has one", () => {
    const f = feed();
    expect(processFeed(f, "999999", true, true)).toMatchObject({
      applied: true,
      anyMine: false,
    });
    expect(lc(f).edges).toEqual([]);
    expect(processFeed(feed(), "999999", true, false).applied).toBe(false);
    expect(processFeed(feed(), "999999", false, true).applied).toBe(false);
  });

  /* Found in review: a first page without the teacher's class switched My
     classes off, though their class was further down. Only a whole walk of
     the unfiltered list, first page to last, with none of theirs, does. */
  it("stays on until the whole list is read without one of yours", () => {
    const page = (
      first: boolean,
      last: boolean,
      sawMine: boolean,
      open = true,
    ) => ({
      first,
      last,
      sawMine,
      unfiltered: open,
    });
    const seen = {};
    let r = haveMine(seen, null, page(true, false, false));
    expect(r.have).toBe(true);
    r = haveMine(seen, r.walk, page(false, false, true));
    r = haveMine(seen, r.walk, page(false, true, false));
    expect(r.have).toBe(true); // yours was on page 2

    const none = {};
    let w = haveMine(none, null, page(true, false, false));
    w = haveMine(none, w.walk, page(false, true, false));
    expect(w.have).toBe(false);

    expect(haveMine({}, null, page(true, true, false)).have).toBe(false);
    expect(haveMine({}, null, page(true, true, false, false)).have).toBe(true);
    expect(haveMine({}, null, page(false, true, false)).have).toBe(true);
    expect(unfiltered({ fetchOnlyMappedLearningCourses: false })).toBe(true);
    expect(unfiltered({ fetchOnlyMappedLearningCourses: true })).toBe(false);
    expect(unfiltered({ searchText: "maths" })).toBe(false);
  });
});

describe("what the page half says, checked for shape", () => {
  it("a request's facts come from its variables, as text", () => {
    expect(
      factsOf(
        JSON.stringify({
          organizationId: "org",
          after: "x",
          filters: { searchText: "m" },
          classesFilters: { userId: 1001 },
        }),
      ),
    ).toMatchObject({
      me: "1001",
      org: "org",
      first: false,
      filtersOpen: false,
    });
    expect(factsOf("{}")).toMatchObject({ me: null, org: null, first: true });
    for (const bad of ["[]", "null", "nope", "1"])
      expect(factsOf(bad)).toBeNull();
  });

  it("a request about to go out, and an answer come back: exactly that shape, or nothing", () => {
    const b = { type: "before", id: "f1", ops: ["{}"], batched: false };
    expect(readBefore(b)).toEqual({ id: "f1", ops: ["{}"], batched: false });
    for (const bad of [
      null,
      "x",
      { ...b, type: "after" },
      { ...b, ops: [] },
      { ...b, ops: [1] },
      { ...b, ops: Array(21).fill("{}") },
      { ...b, batched: "no" },
      { ...b, id: 7 },
    ])
      expect(readBefore(bad)).toBeNull();
    const a = {
      type: "after",
      id: "f2",
      ops: ["{}"],
      batched: false,
      targets: [0],
      myClasses: true,
      text: "[]",
    };
    expect(readAfter(a)).toMatchObject({ targets: [0], myClasses: true });
    for (const bad of [
      { ...a, targets: [0, 1] },
      { ...a, targets: [-1] },
      { ...a, targets: ["0"] },
      { ...a, myClasses: 1 },
      { ...a, text: {} },
    ])
      expect(readAfter(bad)).toBeNull();
  });

  it("only an answer with a course list and no errors is worth keeping", () => {
    expect(readable([feed()])).toBe(true);
    expect(readable([{ errors: [{}] }])).toBe(false);
    expect(readable(null)).toBe(false);
  });
});
