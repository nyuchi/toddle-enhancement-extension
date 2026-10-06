/**
 * Tests for src/page-world/courses-page.js, the home page's page half: what is left in
 * Toddle's page world after the trim (#42). It adds a fixed set of fields
 * to Toddle's getCoursesFeed request, hands the answer to the extension's
 * world on a private port, and asks Toddle's own client to load the list
 * again. Every decision (who teaches what, My classes, the kept first
 * page) is the extension's world's: src/toddle/home/feed.test.ts, and
 * service.test.ts for the two halves together, on a real channel.
 *
 * Runs the real file in a vm with a stub window.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext, runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/page-world/courses-page.js", import.meta.url),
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

const API = "https://web.toddleapp.com/graphql";

/* ------------------------------ the request ------------------------------ */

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

test("strip takes the added fields out of every class, and nothing else", () => {
  const answer = [
    {
      data: {
        node: {
          learningCourses: {
            edges: [
              {
                node: {
                  id: "c1",
                  classes: [
                    { id: "k1", title: "A", collaborator: {}, userMap: {} },
                  ],
                },
              },
              { node: { id: "c2", classes: null } },
              null,
            ],
          },
        },
      },
    },
  ];
  const out = api.strip(answer);
  assert.deepEqual(
    JSON.parse(JSON.stringify(out[0].data.node.learningCourses.edges[0])),
    {
      node: { id: "c1", classes: [{ id: "k1", title: "A" }] },
    },
  );
  const err = { errors: [{ message: "x" }] };
  assert.deepEqual(api.strip(err), { errors: [{ message: "x" }] });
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

function feed() {
  return {
    data: {
      node: {
        learningCourses: {
          edges: [
            {
              node: {
                id: "c1",
                classes: [
                  {
                    id: "k1",
                    collaborator: { edges: [] },
                    userMap: { edges: [] },
                  },
                ],
              },
            },
          ],
        },
      },
    },
  };
}

/* The file as it runs on Toddle's page (no test hook), in a vm with a stub
   window. `before` runs in the same realm first, as a page script that was
   there before it. */
function pageHalf({ answer = () => [feed()], before } = {}) {
  const listeners = {};
  const timers = [];
  const sent = [];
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
    TEEQueries: { isToddleGraphql: (u) => u === API },
    fetch: (url, init) => {
      sent.push(init && init.body);
      return Promise.resolve(
        new Response(JSON.stringify(answer()), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    },
  };
  const document = { getElementById: () => null };
  const context = createContext({
    window,
    document,
    URL,
    Response,
    MessagePort: FakePort,
    MessageEvent: FakeEvent,
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  });
  if (before) runInContext(before, context);
  runInContext(source, context);
  return {
    window,
    sent,
    listeners,
    reloads: () => reloads,
    /* channels.ts's hand-over: the event, to whoever listens now */
    offer: (port) =>
      [...(listeners["tee-home-port"] || [])].forEach((fn) =>
        fn({ ports: [port] }),
      ),
    /* the first task is over, or a wait for the extension ran out */
    later: (ms) =>
      timers
        .splice(0)
        .forEach((t) =>
          ms === undefined || t.ms === ms ? t.fn() : timers.push(t),
        ),
    /* the extension's world says, on the port */
    say: (port, data) => port.onmessage(new FakeEvent("message", { data })),
    connected() {
      const port = new FakePort();
      this.offer(port);
      return port;
    },
    ask: () =>
      window.fetch(API, {
        method: "POST",
        body: JSON.stringify([
          {
            operationName: "getCoursesFeed",
            query: QUERY,
            variables: {
              organizationId: "org",
              classesFilters: { userId: "1" },
            },
          },
        ]),
      }),
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test("the page half takes its port once, from the hand-over, and refuses any offered later", () => {
  const p = pageHalf();
  /* nothing on the window */
  assert.equal((p.listeners.message || []).length, 0);
  assert.equal(p.listeners["tee-home-port"].length, 1);
  const ours = new FakePort();
  p.offer(ours);
  assert.equal(typeof ours.onmessage, "function");
  assert.equal(ours.heard.length, 0, "it tells nothing of its own accord");
  assert.equal(p.listeners["tee-home-port"].length, 0, "and stops listening");
  const late = new FakePort();
  p.offer(late);
  assert.equal(late.onmessage, null);
});

test("a port offered after the first task is never taken, even with none taken before", () => {
  const p = pageHalf();
  p.later(0);
  assert.equal(p.listeners["tee-home-port"].length, 0);
  const late = new FakePort();
  p.offer(late);
  assert.equal(late.onmessage, null);
});

test("with no port, Toddle's request goes as Toddle made it, and its answer comes back untouched", async () => {
  const p = pageHalf();
  const res = await p.ask();
  assert.doesNotMatch(p.sent[0], /collaborator/);
  const [back] = await res.json();
  assert.ok(
    back.data.node.learningCourses.edges[0].node.classes[0].collaborator,
  );
});

test("the request: asked first, extended as told, and the answer handed over before Toddle gets it", async () => {
  const p = pageHalf();
  const port = p.connected();
  const pending = p.ask();
  await tick();
  const before = port.heard.at(-1);
  assert.equal(before.type, "before");
  assert.deepEqual(JSON.parse(before.ops[0]), {
    organizationId: "org",
    classesFilters: { userId: "1" },
  });
  p.say(port, { type: "answer", id: before.id, myClasses: true, serve: null });
  await tick();
  await tick();
  assert.match(p.sent[0], /collaborator/);
  assert.match(p.sent[0], /learningCourses\(first: 50/);
  const after = port.heard.at(-1);
  assert.equal(after.type, "after");
  assert.deepEqual(JSON.parse(JSON.stringify(after.targets)), [0]);
  assert.equal("myClasses" in after, false, "the extension decides it again");
  assert.equal(typeof after.text, "string");
  p.say(port, { type: "answer", id: after.id, text: '[{"narrowed":true}]' });
  const res = await pending;
  assert.deepEqual(await res.json(), [{ narrowed: true }]);
});

test("a setter a page script put on Object.prototype cannot take a question's id", async () => {
  const p = pageHalf({
    before: `Object.defineProperty(Object.prototype, "id", {
      set: function () {},
      configurable: true,
    });`,
  });
  const port = p.connected();
  const pending = p.ask();
  await tick();
  const before = port.heard.at(-1);
  assert.ok(Object.prototype.hasOwnProperty.call(before, "id"));
  assert.match(before.id, /^f\d+$/);
  p.say(port, {
    type: "answer",
    id: before.id,
    myClasses: false,
    serve: '[{"ok":1}]',
  });
  assert.deepEqual(await (await pending).json(), [{ ok: 1 }]);
});

test("a kept first page handed back: Toddle is not asked at all", async () => {
  const p = pageHalf();
  const port = p.connected();
  const pending = p.ask();
  await tick();
  const before = port.heard.at(-1);
  p.say(port, {
    type: "answer",
    id: before.id,
    myClasses: false,
    serve: '[{"kept":1}]',
  });
  const res = await pending;
  assert.deepEqual(await res.json(), [{ kept: 1 }]);
  assert.equal(p.sent.length, 0);
});

test("no answer in time: the request goes extended, and Toddle gets its own answer with the added fields taken out", async () => {
  const p = pageHalf();
  const port = p.connected();
  const pending = p.ask();
  await tick();
  p.later(1500); // the wait before the request runs out
  for (let i = 0; i < 5; i++) await tick();
  assert.match(p.sent[0], /collaborator/);
  assert.doesNotMatch(p.sent[0], /first: 50/, "My classes not in force");
  p.later(2000); // the wait for the answer runs out
  const [back] = await (await pending).json();
  const k1 = back.data.node.learningCourses.edges[0].node.classes[0];
  assert.equal("collaborator" in k1, false);
  assert.equal("userMap" in k1, false);
  assert.equal(port.heard.length, 2);
});

test("switched off: told so, Toddle's feed passes untouched", async () => {
  const p = pageHalf();
  const port = p.connected();
  p.say(port, { type: "feed", on: false });
  await p.ask();
  assert.doesNotMatch(p.sent[0], /collaborator/);
  assert.equal(port.heard.length, 0, "nothing asked");
});

test("what it says goes with the postMessage it took at document_start, not one a page script put there later", async () => {
  const p = pageHalf();
  const port = p.connected();
  const overheard = [];
  // oxlint-disable-next-line typescript/unbound-method -- put back as it was
  const original = FakePort.prototype.postMessage;
  FakePort.prototype.postMessage = function (m) {
    overheard.push(m);
  };
  try {
    void p.ask();
    await tick();
  } finally {
    FakePort.prototype.postMessage = original;
  }
  assert.equal(overheard.length, 0, "the captured postMessage was used");
  assert.equal(port.heard.at(-1).type, "before");
});

test("asked to load the list again: Toddle's client, else a reload; anything else is ignored", () => {
  const p = pageHalf();
  const port = p.connected();
  p.say(port, { type: "refetch" });
  assert.equal(p.reloads(), 1, "no Toddle client on this stub page");
  p.say(port, null);
  p.say(port, { type: "classTeachers", ids: ["1"] });
  /* not an event at all: nothing read */
  port.onmessage({ data: { type: "refetch" } });
  assert.equal(p.reloads(), 1);
});

test("no business logic is left in the page half", () => {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const gone of [
    "processFeed",
    "haveMine",
    "primaryTeachers",
    "teacherName",
    "TEE_ROSTER",
    "TEE_FEATURES",
    "localStorage",
    "FIRST_PAGE",
  ])
    assert.doesNotMatch(code, new RegExp(gone), gone);
});
