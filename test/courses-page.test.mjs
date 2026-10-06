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
import { createContext, runInContext, runInNewContext } from "node:vm";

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

/* This used to assert the opposite — with no user id, show nothing rather
   than everything — on the reasoning that showing every class under a filter
   called "My classes" is a lie. It is, but an empty home page is the worse
   failure and the one teachers actually hit: the choice is remembered per
   browser, so switching to a school where you are on no class (or where we
   cannot read who you are) left the page blank and looking broken. The filter
   now narrows a list and never empties one; `applied` says whether it did, so
   nothing claims to be filtering when it is not. */
test("with no user id, My classes shows every class rather than none", () => {
  const out = api.processFeed(feed(), null, true);
  assert.ok(out.result.data.node.learningCourses.edges.length > 0);
  assert.equal(out.applied, false, "and says it did not filter");
  assert.equal(out.anyMine, false);
});

test("a teacher on no class here keeps the full list", () => {
  const out = api.processFeed(feed(), "999999", true);
  assert.ok(
    out.result.data.node.learningCourses.edges.length > 0,
    "not emptied",
  );
  assert.equal(out.applied, false);
});

test("a teacher with classes here still gets them filtered", () => {
  const out = api.processFeed(feed(), ME, true);
  assert.equal(out.anyMine, true);
  assert.equal(out.applied, true);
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

/* ------------------- the option follows Toddle's own rule ----------------- */

test("the filter is reported as not applied when nothing is yours", () => {
  /* Toddle shows "My courses" only where you are on a course; "My classes"
     has to match, or it offers a filter whose only possible answer is an
     empty page. processFeed says which happened so the option can be taken
     back out of the group. */
  const none = api.processFeed(feed(), "999999", true);
  assert.equal(none.anyMine, false, "nothing of mine here");
  assert.equal(none.applied, false, "so the list is untouched");

  const some = api.processFeed(feed(), ME, true);
  assert.equal(some.anyMine, true);
  assert.equal(some.applied, true);
});

test("not choosing the filter leaves the list alone even when it is yours", () => {
  const out = api.processFeed(feed(), ME, false);
  assert.equal(out.applied, false);
  assert.equal(out.anyMine, true, "still reports what is here");
});

/* Found in review: a later page of the feed (or a search) with none of the
   teacher's classes came back whole, spilling everyone else's classes into
   a filtered list. Once a school is known to have one of theirs, every page
   is filtered. */
test("a later page with none of your classes is still filtered, once this school has one", () => {
  const out = api.processFeed(feed(), "999999", true, true);
  assert.equal(out.applied, true);
  assert.equal(out.anyMine, false);
  assert.deepEqual(out.result.data.node.learningCourses.edges, []);
  /* not known: the whole list, as before */
  assert.equal(api.processFeed(feed(), "999999", true, false).applied, false);
  /* known, but My classes not chosen: untouched */
  assert.equal(api.processFeed(feed(), "999999", false, true).applied, false);
});

/* ------------------------------ the page half at work ------------------------------ */

/* Stand-ins for the browser's MessagePort and MessageEvent: a port records
   what is posted on it; an event's data is read through its prototype's
   getter, as the browser's is. */
class FakePort {
  constructor() {
    this.heard = [];
    this.onmessage = null;
  }
  postMessage(m) {
    this.heard.push(m);
  }
}
class FakeEvent {
  constructor(type, init) {
    this._data = init && init.data;
  }
  get data() {
    return this._data;
  }
}

/* The file as it runs on Toddle's page (no test hook): its port listener,
   its fetch wrapper and its port, in a vm with a stub window. `before` runs
   in the same realm first, as a page script that was there before it. */
function pageHalf({ roster, answer = () => [feed()], before } = {}) {
  const listeners = {};
  const timers = [];
  let reloads = 0;
  const window = {
    location: {
      origin: "https://web.toddleapp.com",
      href: "https://web.toddleapp.com/platform/1/courses",
      reload: () => reloads++,
    },
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    removeEventListener: (type, fn) => {
      const l = listeners[type] || [];
      if (l.indexOf(fn) !== -1) l.splice(l.indexOf(fn), 1);
    },
    localStorage: { getItem: () => null },
    TEEQueries: {
      isToddleGraphql: (u) => u === "https://web.toddleapp.com/graphql",
    },
    TEE_ROSTER: roster,
    fetch: () =>
      Promise.resolve(
        new Response(JSON.stringify(answer()), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
  };
  const attrs = {};
  const document = {
    documentElement: { setAttribute: (k, v) => (attrs[k] = v) },
    getElementById: () => null,
  };
  const context = createContext({
    window,
    document,
    URL,
    Response,
    MessagePort: FakePort,
    MessageEvent: FakeEvent,
    setTimeout: (fn) => timers.push(fn),
  });
  if (before) runInContext(before, context);
  runInContext(source, context);
  return {
    window,
    attrs,
    listeners,
    reloads: () => reloads,
    /* settings-bridge.ts's hand-over: the event, to whoever listens now */
    offer: (port) =>
      [...(listeners["tee-home-port"] || [])].forEach((fn) =>
        fn({ ports: [port] }),
      ),
    /* the first task is over */
    later: () => timers.splice(0).forEach((fn) => fn()),
    /* the extension's world asks, on the port */
    ask: (port, data) => port.onmessage(new FakeEvent("message", { data })),
    /* the page half, connected as it is on Toddle's page */
    connected() {
      const port = new FakePort();
      this.offer(port);
      return port;
    },
  };
}

test("the page half takes its port once, from the bridge's hand-over, and refuses any offered later", () => {
  const p = pageHalf();
  /* no secret on the page, nothing on the window */
  assert.deepEqual(p.attrs, {});
  assert.equal((p.listeners.message || []).length, 0);
  assert.equal(p.listeners["tee-home-port"].length, 1);

  const ours = new FakePort();
  p.offer(ours);
  assert.equal(ours.heard.length, 1, "told at once");
  assert.equal(ours.heard[0].type, "state");
  assert.equal(typeof ours.onmessage, "function");
  assert.equal(p.listeners["tee-home-port"].length, 0, "and stops listening");

  /* a second port is not taken */
  const late = new FakePort();
  p.offer(late);
  assert.equal(late.heard.length, 0);
  assert.equal(late.onmessage, null);
});

test("a port offered after the first task is never taken, even with none taken before", () => {
  const p = pageHalf();
  p.later();
  assert.equal(p.listeners["tee-home-port"].length, 0);
  const late = new FakePort();
  p.offer(late);
  assert.equal(late.heard.length, 0);
  assert.equal(late.onmessage, null);
});

test("Toddle's list, as it passes, tells the extension's world each class's teachers", async () => {
  const p = pageHalf();
  const port = p.connected();
  const res = await p.window.fetch("https://web.toddleapp.com/graphql", {
    method: "POST",
    body: JSON.stringify([
      {
        operationName: "getCoursesFeed",
        query: QUERY,
        variables: { organizationId: "org", classesFilters: { userId: ME } },
      },
    ]),
  });
  /* Toddle gets the shape it asked for */
  const [back] = await res.json();
  const k1 = back.data.node.learningCourses.edges[0].node.classes[0];
  assert.equal(k1.collaborator, undefined);
  assert.equal(k1.userMap, undefined);
  /* and the extension's world the teachers, plain */
  const last = port.heard.at(-1);
  assert.equal(last.type, "state");
  assert.equal(last.haveMine, true);
  assert.ok(last.feedAt > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(last.teachers.k1)), {
    primary: "Sam Price",
    mine: false,
  });
  assert.equal(last.teachers.k2.mine, true);
  /* a map with no prototype */
  assert.equal(Object.getPrototypeOf(last.teachers), null);
});

test("what it says is its own: a page script's later postMessage, or a setter on Object.prototype, never sees it", async () => {
  const p = pageHalf({
    /* a setter on Object.prototype for a class id, from the page */
    before: `Object.defineProperty(Object.prototype, "k1", {
      set: function (v) { window.stolen = v; },
      configurable: true,
    });`,
  });
  const port = p.connected();
  /* a page script replaces MessagePort's postMessage after the page half loaded */
  const overheard = [];
  // oxlint-disable-next-line typescript/unbound-method -- put back as it was
  const original = FakePort.prototype.postMessage;
  FakePort.prototype.postMessage = function (m) {
    overheard.push(m);
  };
  try {
    await p.window.fetch("https://web.toddleapp.com/graphql", {
      method: "POST",
      body: JSON.stringify([
        {
          operationName: "getCoursesFeed",
          query: QUERY,
          variables: { organizationId: "org", classesFilters: { userId: ME } },
        },
      ]),
    });
  } finally {
    FakePort.prototype.postMessage = original;
  }
  assert.equal(overheard.length, 0, "the captured postMessage was used");
  const last = port.heard.at(-1);
  assert.equal(last.type, "state");
  assert.equal(last.teachers.k1.primary, "Sam Price");
  assert.equal(p.window.stolen, undefined, "no setter was handed a class");
});

test("the extension's world asks: the list again (only if it has not come since), a profile's classes (plain ids only)", async () => {
  const asked = [];
  const roster = {
    classTeachers: (ids) => {
      asked.push(ids);
      return Promise.resolve({
        7004: { primaryTeachers: [{ name: "Ian Page" }] },
      });
    },
    names: (people) => people.map((x) => x.name).join(", "),
  };
  const p = pageHalf({ roster });
  const port = p.connected();
  /* no Toddle client on this stub page: reloading is the last resort */
  p.ask(port, { type: "refetch", since: Date.now() });
  assert.equal(p.reloads(), 1);
  p.ask(port, { type: "refetch", since: "soon" });
  p.ask(port, null);
  /* not an event at all: nothing read */
  port.onmessage({ data: { type: "refetch", since: Date.now() } });
  assert.equal(p.reloads(), 1);

  p.ask(port, { type: "classTeachers", ids: ["7004", "x", 7, "7004 OR 1"] });
  p.ask(port, { type: "classTeachers", ids: ["7004"] }); // once
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(JSON.parse(JSON.stringify(asked)), [["7004"]]);
  assert.equal(port.heard.at(-1).teachers["7004"].primary, "Ian Page");
});

/* The review fix above, as the extension's world hears it: a first page of
   a long list without the teacher's class leaves My classes offered; only
   the last page of a whole unfiltered walk with none of theirs withdraws
   it. */
test("the extension's world is told 'none of yours here' only after a whole walk of the list", async () => {
  const page = (hasNextPage) => {
    const f = feed();
    const lc = f.data.node.learningCourses;
    lc.pageInfo.hasNextPage = hasNextPage;
    return [f];
  };
  let next = true;
  const p = pageHalf({ answer: () => page(next) });
  const port = p.connected();
  const ask = (after) =>
    p.window.fetch("https://web.toddleapp.com/graphql", {
      method: "POST",
      body: JSON.stringify([
        {
          operationName: "getCoursesFeed",
          query: QUERY,
          variables: {
            organizationId: "org",
            after,
            filters: { fetchOnlyMappedLearningCourses: false },
            classesFilters: { userId: "999999" }, // on none of these classes
          },
        },
      ]),
    });
  await ask(undefined); // first page, more to come
  assert.equal(
    port.heard.at(-1).haveMine,
    true,
    "a first page decides nothing",
  );
  next = false;
  await ask("x"); // the last page: the walk is whole
  assert.equal(port.heard.at(-1).haveMine, false);
});

test("class ids from the extension's world: plain digits, at most 200", () => {
  assert.deepEqual(
    JSON.parse(JSON.stringify(api.classIds(["1", "a", 2, "3 OR 4", "", "56"]))),
    ["1", "56"],
  );
  assert.equal(api.classIds("1").length, 0);
  assert.equal(
    api.classIds(Array.from({ length: 300 }, (_, i) => String(i))).length,
    200,
  );
});

/* Found in review: at a school whose course list runs to several pages, a
   first page without the teacher's class switched "My classes" off and took
   its option away, though their class was further down. Only a whole walk
   of the unfiltered list, first page to last, with none of theirs, does. */
test("My classes stays on until the whole list is read without one of yours", () => {
  const seen = {};
  let r = api.haveMine(seen, null, {
    first: true,
    last: false,
    sawMine: false,
    unfiltered: true,
  });
  assert.equal(r.have, true, "page 1 of 3, none of yours: still on");
  r = api.haveMine(seen, r.walk, {
    first: false,
    last: false,
    sawMine: true,
    unfiltered: true,
  });
  assert.equal(r.have, true);
  r = api.haveMine(seen, r.walk, {
    first: false,
    last: true,
    sawMine: false,
    unfiltered: true,
  });
  assert.equal(r.have, true, "yours was on page 2");

  const none = {};
  let w = api.haveMine(none, null, {
    first: true,
    last: false,
    sawMine: false,
    unfiltered: true,
  });
  w = api.haveMine(none, w.walk, {
    first: false,
    last: true,
    sawMine: false,
    unfiltered: true,
  });
  assert.equal(w.have, false, "the whole list, none of yours: off");

  const one = {};
  assert.equal(
    api.haveMine(one, null, {
      first: true,
      last: true,
      sawMine: false,
      unfiltered: true,
    }).have,
    false,
    "a one-page school with none of yours: off",
  );

  const searched = {};
  assert.equal(
    api.haveMine(searched, null, {
      first: true,
      last: true,
      sawMine: false,
      unfiltered: false,
    }).have,
    true,
    "a search that finds none of yours says nothing",
  );

  const midway = {};
  assert.equal(
    api.haveMine(midway, null, {
      first: false,
      last: true,
      sawMine: false,
      unfiltered: true,
    }).have,
    true,
    "a last page without its first is not a whole walk",
  );
  assert.equal(api.unfiltered({ fetchOnlyMappedLearningCourses: false }), true);
  assert.equal(api.unfiltered({ fetchOnlyMappedLearningCourses: true }), false);
  assert.equal(api.unfiltered({ searchText: "maths" }), false);
});
