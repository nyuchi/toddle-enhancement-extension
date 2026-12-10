/**
 * Tests for src/page-world/student-sidebar.js, the sidebar's page half: who a click is
 * about, what only Toddle's page holds (not Toddle's icons, since 0.12.0).
 * The sidebar itself (the extension's half, in its isolated world) is
 * tested beside its code, in src/features/student-sidebar/. Its data comes
 * from the shared roster, tested in test/roster.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { JSDOM } from "jsdom";

const source = readFileSync(
  new URL("../src/page-world/student-sidebar.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});

test("the sidebar is on only for the address the extension decided it for", () => {
  /* the admin portal (School setup) is decided in the extension's world
     (src/features/registry.ts ADMIN_PORTAL), for one address at a time: on
     any other address the page half is off until told again */
  assert.match(
    source,
    /function sidebarOn\(\) \{\s*return ON && window\.location\.pathname === PATH;/,
  );
  assert.match(
    source,
    /ON = d\.on === true && typeof d\.path === "string";\s*PATH = ON \? d\.path : null;\s*PROGRAMME = ON && d\.programme === true;/,
  );
  /* no address of its own is built or judged here */
  assert.doesNotMatch(
    source,
    /function (adminPortal|profileUrl|profileHrefFor)\b/,
  );
});

test("the student id is read from the props React keeps above the avatar", () => {
  const fiber = {
    memoizedProps: { "aria-label": "Show profile details for Moyo, Alex" },
    return: {
      memoizedProps: { children: [] },
      return: {
        memoizedProps: {
          id: "8001",
          userType: "student",
          currentUserId: "5001",
        },
        return: null,
      },
    },
  };
  assert.equal(api.studentIdFromFiber(fiber), "8001");
});

test("only a student's numeric id is taken, never a staff member's or anything else", () => {
  const staff = {
    memoizedProps: { id: "5001", userType: "staff" },
    return: null,
  };
  assert.equal(api.studentIdFromFiber(staff), null);
  const odd = {
    memoizedProps: { id: "1/../2", userType: "student" },
    return: {
      memoizedProps: { id: "8002", userType: "student" },
      return: null,
    },
  };
  assert.equal(api.studentIdFromFiber(odd), "8002");
  assert.equal(api.studentIdFromFiber(null), null);
  assert.equal(api.studentIdFromFiber({ return: null }), null);
});

/* While flags are concealed, the sidebar's "Show flags" shows one student's
   flags in Toddle's page too: this half ties a flag to its student, and
   anything it cannot tie to exactly one student stays concealed. */
test("a flag's student from its props: one student, no one, or unknown (fail closed)", () => {
  const up = (...props) =>
    props.reduceRight((r, p) => ({ memoizedProps: p, return: r }), null);
  /* "8001": that student; "": no person within reach; "?": unknown */
  const own = (f) => {
    const o = api.ownerFromFiber(f);
    return o.kind === "student" ? o.id : o.kind === "none" ? "" : "?";
  };
  /* inside Toddle's access point (the popover is drawn inside it) */
  assert.equal(
    own(up({}, { className: "x" }, { id: "8001", userType: "STUDENT" })),
    "8001",
  );
  /* the nearest wins: a row's student before the page's */
  assert.equal(
    own(
      up(
        {},
        { id: "8002", userType: "student" },
        { id: "8001", userType: "student" },
      ),
    ),
    "8002",
  );
  /* a member of staff, or a malformed id, nearest: unknown, never a
     student further up */
  assert.equal(
    own(
      up(
        { id: "5001", userType: "staff" },
        { id: "8001", userType: "student" },
      ),
    ),
    "?",
  );
  assert.equal(
    own(
      up(
        { id: "8001]", userType: "student" },
        { id: "8002", userType: "student" },
      ),
    ),
    "?",
  );
  /* 15 levels at most, as for an avatar */
  const deep = (n) =>
    up(...Array.from({ length: n }, () => ({})), {
      id: "8001",
      userType: "student",
    });
  assert.equal(own(deep(14)), "8001");
  assert.equal(own(deep(15)), "");
  /* a component with more than one person under it: unknown */
  const list = { memoizedProps: { id: "8001", userType: "student" } };
  const a = {
    memoizedProps: { id: "8001", userType: "student" },
    return: list,
  };
  const b = { memoizedProps: { id: "8002", userType: "staff" }, return: list };
  a.sibling = b;
  list.child = a;
  assert.equal(own({ memoizedProps: {}, return: list }), "?");
  /* one person under it (its own avatar): still that student */
  a.sibling = null;
  assert.equal(own({ memoizedProps: {}, return: list }), "8001");
  /* other shapes are no one's */
  assert.equal(own(up({}, { studentId: "8001" })), "");
  assert.equal(own(null), "");
  /* the same flags as the extension conceals */
  const concealing = readFileSync(
    new URL("../src/features/flags/concealing.ts", import.meta.url),
    "utf8",
  );
  const list2 = concealing
    .slice(concealing.indexOf("export const FLAG_SELECTORS"))
    .split("];")[0];
  assert.deepEqual(
    [...api.FLAG_SELECTORS],
    [...list2.matchAll(/'(\[class\*=[^']+)'/g)].map((m) => m[1]),
  );
});

test("the panel's heading is the name in the avatar's label", () => {
  assert.equal(
    api.nameFromLabel("Show profile details for Moyo, Alex"),
    "Moyo, Alex",
  );
  assert.equal(api.nameFromLabel(null), "");
});

const plain = (x) => JSON.parse(JSON.stringify(x));
const chain = (...props) =>
  props.reduceRight((up, p) => ({ memoizedProps: p, return: up }), null);

test("who an avatar is: a student or a member of staff, by a numeric id", () => {
  assert.deepEqual(
    plain(api.personFromFiber(chain({}, { id: "5003", userType: "staff" }))),
    { id: "5003", type: "staff" },
  );
  assert.equal(
    api.studentIdFromFiber(chain({}, { id: "5003", userType: "staff" })),
    null,
  );
  assert.equal(
    api.personFromFiber(chain({ id: "x1", userType: "parent" })),
    null,
  );
});

test("the class a teacher's row is about, from the props above it", () => {
  assert.deepEqual(
    plain(
      api.classFromFiber(
        chain(
          {},
          { id: "5003", userType: "staff" },
          { course: { id: "7001", title: "Biology 1" } },
        ),
      ),
    ),
    { id: "7001", title: "Biology 1" },
  );
  assert.deepEqual(plain(api.classFromFiber(chain({ courseId: 7002 }))), {
    id: "7002",
    title: "",
  });
  assert.equal(api.classFromFiber(chain({ course: { id: "a/b" } })), null);
  assert.equal(api.classFromFiber(chain({})), null);
});

test("starting Toddle's chat: a family channel is the student's id, flagged", () => {
  assert.deepEqual(plain(api.chatActions("8001", true)[0]), {
    type: "SET_MESSAGING_USER_ID login",
    payload: { id: "8001", isFamilyChannel: true },
  });
});

test("starting Toddle's chat: exactly Toddle's two actions, a person's chat", () => {
  assert.deepEqual(plain(api.chatActions(5004)), [
    {
      type: "SET_MESSAGING_USER_ID login",
      payload: { id: "5004", isFamilyChannel: false },
    },
    { type: "SET_GLOBAL_TRAY_RETRACTED_STATE login", payload: false },
  ]);
});

test("Toddle's store: the Provider's, found breadth-first under the root", () => {
  const store = { getState: () => ({}), dispatch: () => {} };
  const root = {
    memoizedProps: null,
    child: {
      memoizedProps: { store: { getState: 1 } }, // not a store
      sibling: { memoizedProps: {}, child: null, sibling: null },
      child: { memoizedProps: { store }, child: null, sibling: null },
    },
  };
  assert.equal(api.storeFromFiber(root), store);
  assert.equal(api.storeFromFiber(root, 2), null); // the walk is bounded
  assert.equal(api.storeFromFiber(null), null);
});

test("only a store with Toddle's messaging in it is used", () => {
  assert.equal(api.chatReady({ login: { messagingChatId: null } }), true);
  assert.equal(api.chatReady({ login: { isGlobalTrayEnabled: true } }), true);
  assert.equal(api.chatReady({ login: {} }), false);
  assert.equal(api.chatReady({}), false);
  assert.equal(api.chatReady(null), false);
});

test("the academic year, from Toddle's own request bodies", () => {
  assert.equal(
    api.yearInBody('{"variables":{"id":"1","academicYearIds":["9001"]}}'),
    "9001",
  );
  assert.equal(api.yearInBody('{"academicYearId":"42","x":1}'), "42");
  assert.equal(api.yearInBody('{"academicYearIds":"7"}'), "7");
  assert.equal(api.yearInBody('{"academicYearIds":["x"]}'), null);
  assert.equal(api.yearInBody(null), null);
});

const LABEL_CACHE = {
  "ConfigurationResponse:1::StudentProfileFirstAdditionalFieldLabel": {
    value: '"studentProfileFields:person_id"',
  },
  "ConfigurationResponse:1::StudentProfileSecondAdditionalFieldLabel": {
    value: "studentProfileFields:mobile_phone",
  },
  "ConfigurationResponse:1::StudentProfileThirdAdditionalFieldLabel": {
    value: '"studentProfileFields:student_group"',
  },
  "ConfigurationResponse:1::StudentProfileFourthAdditionalFieldLabel": {
    value: "studentProfileFields:room_number",
  },
  "ConfigurationResponse:1::StudentProfileEighthAdditionalFieldLabel": {
    value: '""',
  },
  "Student:8001": { value: "not a label" },
};

test("the school's settings: raw values, by the names the extension asks for", () => {
  assert.deepEqual(
    plain(
      api.settingsIn(LABEL_CACHE, [
        "StudentProfileFirstAdditionalFieldLabel",
        "StudentProfileEighthAdditionalFieldLabel",
        "StudentProfileFifthAdditionalFieldLabel",
      ]),
    ),
    {
      StudentProfileFirstAdditionalFieldLabel:
        '"studentProfileFields:person_id"',
      StudentProfileEighthAdditionalFieldLabel: '""',
    },
  );
  assert.deepEqual(plain(api.settingsIn(null, ["x"])), {});
  /* a value is capped; what it means is the extension's (school.ts) */
  assert.equal(
    api.settingsIn({ "a::Long": { value: "x".repeat(5000) } }, ["Long"]).Long
      .length,
    1000,
  );
  /* nothing a page script put on Object.prototype is handed the answer */
  assert.match(source, /defineOwn\(out, name, \{/);
});

test("Toddle's Apollo client, found under the root like the store", () => {
  const client = { cache: { extract: () => ({}) } };
  const root = {
    memoizedProps: null,
    child: {
      memoizedProps: { client: {} },
      child: { memoizedProps: { client }, child: null, sibling: null },
      sibling: null,
    },
  };
  assert.equal(api.clientFromFiber(root), client);
  assert.equal(api.clientFromFiber(null), null);
});

test("a school setting from Toddle's cache, as it is cached", () => {
  const cache = {
    "ConfigurationResponse:1::FeatureFlag:Toddle2.0Timetable": {
      value: '"true"',
    },
    "ConfigurationResponse:1::Setting:Other": { value: "x" },
  };
  assert.deepEqual(plain(api.settingsIn(cache, ["Toddle2.0Timetable"])), {
    "Toddle2.0Timetable": '"true"',
  });
  assert.deepEqual(plain(api.settingsIn(cache, ["Missing"])), {});
});

test("a profile link names its student; nothing else does", () => {
  assert.equal(
    api.studentFromHref(
      "/platform/1/student-profile/8001/overview?studentId=8001",
    ),
    "8001",
  );
  assert.equal(
    api.studentFromHref(
      "https://web.toddleapp.com/platform/9/student-profile/42",
    ),
    "42",
  );
  assert.equal(
    api.studentFromHref("/platform/1/student-profile/abc/overview"),
    null,
  );
  assert.equal(
    api.studentFromHref("/platform/1/staff-profile/5/overview"),
    null,
  );
  assert.equal(api.studentFromHref(null), null);
});

/* ------------- reaching the real profile outside /platform/<n> ------------ */

/* Outside /platform/<n> the panel cannot build a profile address, so a link
   is taken over only when it is itself a path on this site to a student's
   profile, which the panel then offers (logic.ts profileHrefFor, which
   src/features/student-sidebar/logic.test.ts holds equal to this). */
test("a profile link is a path on this site to a student's profile, nothing else", () => {
  for (const bad of [
    "",
    null,
    "/admin/not-a-profile",
    "javascript:alert(1)",
    "https://evil.example/student-profile/302",
    "//evil.example/student-profile/302",
    "http://web.toddleapp.com/student-profile/302",
    "/admin/student-profileX/302",
    "admin/student-profile/302",
    "/admin/student-profile/abc",
  ])
    assert.equal(api.profileLink(bad), false, String(bad));
  for (const good of [
    "/student-profile/302",
    "/admin/student-profile/302",
    "/admin/school/4/student-profile/302/overview?tab=x",
  ])
    assert.equal(api.profileLink(good), true, good);
  assert.match(
    source,
    /function canOpenPanel\(studentId, knownHref\) \{\s*return !!studentId && \(PROGRAMME \|\| profileLink\(knownHref\)\);/,
  );
});

/* ---------- Toddle's icons: no longer read (0.12.0) ---------- */

test("the page half no longer reads Toddle's icon module: the sidebar draws its own", () => {
  assert.doesNotMatch(
    source,
    /webpackChunk|iconShape|findIconExports|"icons\?"/,
  );
  assert.equal(api.iconShape, undefined);
  assert.equal(api.findIconExports, undefined);
});

test("a dashboard 'Now:' line's attributes, read as they are", () => {
  const attrs = {
    "data-tee-class": "7004",
    "data-tee-title": "Chemistry 1",
    "data-tee-block": "Block 3",
    "data-tee-time": "11:30 - 12:50 pm",
    "data-tee-start": "690",
    "data-tee-end": "770",
  };
  assert.deepEqual(plain(api.lineAttrs((a) => attrs[a] ?? null)), {
    class: "7004",
    title: "Chemistry 1",
    block: "Block 3",
    time: "11:30 - 12:50 pm",
    start: "690",
    end: "770",
  });
  assert.deepEqual(plain(api.lineAttrs(() => null)), {
    class: "",
    title: "",
    block: "",
    time: "",
    start: "",
    end: "",
  });
});

/* The page half draws nothing: the sidebar is the extension's, in its own
   world, in a closed shadow root. No element of its own, no markup, no
   style here; it talks on its private port, never on the window. The one
   thing it writes is one attribute, the reveal's token, on Toddle's own
   flag elements of the student the sidebar shows while flags are
   concealed (src/features/flags/reveal.ts): its value is the extension's
   token, checked, never anything from the page. */
test("the page half draws nothing and posts nothing on the window", () => {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const writes = [
    ...code.matchAll(/\.(setAttribute|removeAttribute)\(([^)]*)\)/g),
  ];
  assert.deepEqual(
    writes.map((m) => m[0]),
    [
      ".removeAttribute(FLAG_ATTR)",
      ".setAttribute(FLAG_ATTR, token)",
      ".removeAttribute(FLAG_ATTR)",
    ],
  );
  assert.match(code, /var FLAG_ATTR = "data-tee-flags";/);
  assert.doesNotMatch(
    code.replace(/\.setAttribute\(FLAG_ATTR, token\)/, ""),
    /createElement|innerHTML|insertAdjacent|appendChild|insertBefore|\.style\b|setAttribute|classList|textContent\s*=/,
  );
  assert.doesNotMatch(code, /\.postMessage\(/);
  assert.match(
    code,
    /var portPost = uncurry\(MessagePort\.prototype\.postMessage\);/,
  );
  /* the port is taken once, at document_start, from the bridge's event */
  assert.match(
    code,
    /window\.addEventListener\("tee-sidebar-port", takePort, true\);/,
  );
  assert.match(code, /if \(PORT \|\| !p\) return;/);
});

/* ---------- the page half run in a page: the year, the school's settings ---------- */

/* src/page-world/student-sidebar.js in jsdom, with Toddle's Apollo client under
   #root counting its reads, a clock of the test's own, and the private
   port. */
function livePage() {
  const dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: "https://web.toddleapp.com/platform/1/class/7001/students",
      runScripts: "outside-only",
    },
  );
  const w = dom.window;
  w.MessagePort = globalThis.MessagePort;
  w.MessageEvent = globalThis.MessageEvent;
  let now = 1_000_000;
  w.Date.now = () => now;
  let reads = 0;
  let cache = {};
  const client = {
    cache: {
      extract: () => {
        reads++;
        return cache;
      },
    },
  };
  w.document.getElementById("root")["__reactContainer$x"] = {
    memoizedProps: { client },
    child: null,
    sibling: null,
  };
  /* Toddle's own GraphQL, answered at once */
  w.fetch = () => Promise.resolve({ ok: true });
  w.TEEQueries = { isToddleGraphql: (u) => u.endsWith("/graphql") };
  w.eval(source);
  const ch = new MessageChannel();
  const ev = new w.Event("tee-sidebar-port");
  Object.defineProperty(ev, "ports", { value: [ch.port2] });
  w.dispatchEvent(ev);
  const said = [];
  ch.port1.onmessage = (e) => said.push(e.data);
  /* count what the page half has heard, so a test waits for delivery
     rather than a fixed few milliseconds */
  let delivered = 0;
  const hear = ch.port2.onmessage;
  ch.port2.onmessage = function (e) {
    try {
      if (hear) hear.call(this, e);
    } finally {
      delivered++;
    }
  };
  const settle = () => new Promise((r) => setTimeout(r, 20));
  /* a real channel delivers in its own time (a slow CI runner): wait until
     the page half has said at least n things, two seconds at most */
  const heard = async (n) => {
    for (let i = 0; i < 200 && said.length < n; i++)
      await new Promise((r) => setTimeout(r, 10));
    await settle();
  };
  return {
    w,
    said,
    settle,
    heard,
    tell: async (m) => {
      const before = delivered;
      ch.port1.postMessage(m);
      for (let i = 0; i < 200 && delivered === before; i++)
        await new Promise((r) => setTimeout(r, 10));
      await settle();
    },
    request: (body) =>
      w.fetch("https://web.toddleapp.com/graphql", {
        method: "POST",
        body,
      }),
    reads: () => reads,
    setCache: (c) => (cache = c),
    advance: (ms) => (now += ms),
    close: () => {
      ch.port1.close();
      w.close();
    },
  };
}

test("the year Toddle asks for is said at once, panel open or not, and no context before the extension has asked", async (t) => {
  const p = livePage();
  t.after(() => p.close());
  await p.request('{"variables":{"academicYearIds":["9001"]}}');
  await p.heard(1);
  assert.deepEqual(
    p.said.map((m) => ({ t: m.t, year: m.year })),
    [{ t: "year", year: "9001" }],
  );
  /* the same year again: nothing new */
  await p.request('{"variables":{"academicYearIds":["9001"]}}');
  await p.settle();
  assert.equal(p.said.length, 1);
  /* a panel open (a student's profile link), but the extension has
     not yet said which settings to read: a new year is said, and no
     context that would carry no settings */
  await p.tell({
    t: "on",
    on: true,
    path: "/platform/1/class/7001/students",
    programme: true,
  });
  const link = p.w.document.createElement("a");
  link.href = "/platform/1/student-profile/8001/overview";
  link.textContent = "Moyo, Alex";
  p.w.document.body.appendChild(link);
  link.dispatchEvent(
    new p.w.MouseEvent("click", { bubbles: true, cancelable: true }),
  );
  await p.settle();
  await p.request('{"variables":{"academicYearIds":["9002"]}}');
  await p.heard(3);
  assert.deepEqual(
    p.said.map((m) => m.t),
    ["year", "open", "year"],
  );
  /* once it has asked, a new year brings a context with the settings */
  await p.tell({
    t: "context?",
    id: "8001",
    settings: ["Toddle2.0Timetable"],
    hold: [],
  });
  await p.request('{"variables":{"academicYearIds":["9003"]}}');
  await p.heard(6);
  assert.deepEqual(
    p.said.slice(3).map((m) => [m.t, m.year]),
    [
      ["context", "9002"],
      ["year", "9003"],
      ["context", "9003"],
    ],
  );
  p.close();
});

test("the school's settings are read every few seconds until a label is found, then every minute", async () => {
  const p = livePage();
  const ask = {
    t: "context?",
    id: null,
    settings: ["Toddle2.0Timetable", "StudentProfileFirstAdditionalFieldLabel"],
    hold: ["StudentProfileFirstAdditionalFieldLabel"],
  };
  /* only the timetable setting: not complete */
  p.setCache({ "a::Toddle2.0Timetable": { value: '"true"' } });
  await p.tell(ask);
  assert.equal(p.reads(), 1);
  p.advance(1000);
  await p.tell(ask);
  assert.equal(p.reads(), 1, "within 3 seconds: not read again");
  p.advance(3000);
  await p.tell(ask);
  assert.equal(p.reads(), 2, "no label yet: read again after 3 seconds");
  /* an empty label is no label */
  p.setCache({ "a::StudentProfileFirstAdditionalFieldLabel": { value: '""' } });
  p.advance(3000);
  await p.tell(ask);
  assert.equal(p.reads(), 3);
  p.setCache({
    "a::StudentProfileFirstAdditionalFieldLabel": { value: '"x:y"' },
  });
  p.advance(3000);
  await p.tell(ask);
  assert.equal(p.reads(), 4);
  p.advance(10000);
  await p.tell(ask);
  assert.equal(p.reads(), 4, "a label found: held for a minute");
  p.advance(60000);
  await p.tell(ask);
  assert.equal(p.reads(), 5);
  const last = p.said.filter((m) => m.t === "context").at(-1);
  assert.deepEqual(JSON.parse(JSON.stringify(last.school)), {
    StudentProfileFirstAdditionalFieldLabel: '"x:y"',
  });
  p.close();
});

test("a pointer resting on a student says who, once, after a moment; nothing while off, nothing for a passing pointer", async (t) => {
  const p = livePage();
  t.after(() => p.close());
  const link = p.w.document.createElement("a");
  link.href = "/platform/1/student-profile/8001/overview";
  link.textContent = "Moyo, Alex";
  p.w.document.body.appendChild(link);
  const over = (el) =>
    el.dispatchEvent(new p.w.Event("pointerover", { bubbles: true }));
  const out = (el) =>
    el.dispatchEvent(new p.w.Event("pointerout", { bubbles: true }));
  const rest = () => new Promise((r) => setTimeout(r, 320));
  /* what is said, without the page clock every message carries */
  const intents = () =>
    p.said.filter((m) => m.t === "intent").map((m) => ({ t: m.t, id: m.id }));

  /* the sidebar off: nothing */
  over(link);
  await rest();
  assert.equal(intents().length, 0);

  await p.tell({
    t: "on",
    on: true,
    path: "/platform/1/class/7001/students",
    programme: true,
  });
  /* a pointer passing over (gone before the moment is up): nothing */
  over(link);
  out(link);
  await rest();
  assert.equal(intents().length, 0);
  /* resting: the student, by id, and only that */
  over(link);
  await rest();
  await p.settle();
  assert.deepEqual(intents(), [{ t: "intent", id: "8001" }]);
  /* again within two minutes: not said twice */
  over(link);
  await rest();
  await p.settle();
  assert.equal(intents().length, 1);
  /* after two minutes: said again (the roster's own cache is a few
     minutes, so this asks at most as often as it would expire) */
  p.advance(2 * 60 * 1000 + 1);
  over(link);
  await rest();
  await p.settle();
  assert.equal(intents().length, 2);
  /* anything that is not a student: nothing */
  const other = p.w.document.createElement("a");
  other.href = "/platform/1/class/7001";
  p.w.document.body.appendChild(other);
  over(other);
  await rest();
  assert.equal(intents().length, 2);
});

test("a name in Toddle's user block opens what its avatar opens; two avatars, or none, open nothing", () => {
  const { document } = new JSDOM(`<body>
    <table><tr>
      <td id="one"><div class="UserDetails__container___a">
        <div class="Avatar"><span aria-label="Show profile details for Darnell Fine"></span></div>
        <div class="UserDetails__text"><div role="button" class="UserDetails__name___x"><span>Darnell Fine</span></div>
        <div>dfine@school.example</div></div>
      </div></td>
      <td id="two"><div class="Group">
        <span aria-label="Show profile details for A"></span>
        <span aria-label="Show profile details for B"></span>
        <div role="button" class="UserDetails__name___x">A and B</div>
      </div></td>
      <td id="none"><div role="button" class="UserDetails__name___x">No avatar</div></td>
      <td id="other"><div class="Avatar"><span aria-label="Show profile details for C"></span></div><div class="Title">C's email</div></td>
    </tr></table></body>`).window;
  const at = (sel) => document.querySelector(sel);
  /* the name, or anything inside it: the block's one avatar */
  assert.equal(
    api.nameTrigger(at("#one .UserDetails__name___x span")),
    at('#one [aria-label^="Show profile details for"]'),
  );
  assert.equal(api.nameTrigger(at("#two .UserDetails__name___x")), null);
  assert.equal(api.nameTrigger(at("#none .UserDetails__name___x")), null);
  /* not a name: not this rule's */
  assert.equal(api.nameTrigger(at("#other .Title")), null);
});
