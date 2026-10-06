/**
 * Tests for src/attendance-page.js — the page-world half of the Attendance
 * dashboard's Students tab: Toddle's own request with two names added, each
 * student's year group and class in each block, the block times, and what
 * one row's answer to the extension's world says. Runs the real file in a
 * vm with a stub window; it hands over its pure helpers and stops before
 * touching fetch or the DOM. What is drawn is tested in
 * app/features/attendance-now/.
 *
 * The query and answer below are trimmed to the shapes Toddle sends and
 * returns (field names only; the values are made up).
 */
import { after, test } from "node:test";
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
    { students: {}, labels: {}, grades: {}, day: null },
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

test("a row's answer: what the dashboard shows, and nothing else", () => {
  const student = {
    grade: "Grade 12",
    yearGroup: "Class of 2027",
    periods: { p3: { id: "7004", title: "Chemistry 1" } },
    marks: { p3: { label: "Present", abbreviation: "P", color: "#fa0" } },
  };
  const block = {
    label: "Block 3",
    time: "11:30 - 12:50 pm",
    start: 690,
    end: 770,
    period: "p3",
  };
  const name = "Show profile details for Moyo, Alex";
  assert.deepEqual(
    JSON.parse(JSON.stringify(api.rowOf(name, student, block))),
    {
      name,
      known: true,
      grade: "Grade 12",
      yearGroup: "Class of 2027",
      now: {
        classId: "7004",
        title: "Chemistry 1",
        label: "Block 3",
        time: "11:30 - 12:50 pm",
        start: 690,
        end: 770,
      },
      plan: null,
    },
  );
  /* between blocks, or no class in this one: the year group only */
  assert.equal(api.rowOf(name, student, null).now, null);
  assert.equal(api.rowOf(name, student, { ...block, period: "p9" }).now, null);
  /* a student the tab's answer did not have: nothing about them */
  assert.deepEqual(
    JSON.parse(JSON.stringify(api.rowOf(name, undefined, block))),
    {
      name,
      known: false,
    },
  );
  /* never the day's other classes, nor the marks */
  assert.doesNotMatch(
    JSON.stringify(api.rowOf(name, student, block)),
    /Present|periods|marks/,
  );
  /* with today's blocks: each block and the student's class in it (for
     "Next: …" outside a class), still no marks */
  const blocks = [
    {
      label: "Block 1",
      time: "8:30 - 9:50 am",
      start: 510,
      end: 590,
      period: "p1",
    },
    block,
  ];
  const withPlan = JSON.parse(
    JSON.stringify(api.rowOf(name, student, null, blocks)),
  );
  assert.deepEqual(withPlan.plan, [
    {
      label: "Block 1",
      time: "8:30 - 9:50 am",
      start: 510,
      end: 590,
      classId: "",
      title: "",
    },
    {
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
      classId: "7004",
      title: "Chemistry 1",
    },
  ]);
  assert.doesNotMatch(JSON.stringify(withPlan), /Present|marks/);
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

/* ---------- the page-world half, running: what it answers, and to whom ---------- */

/* The whole file on a stub page: one Students-tab row whose avatar has
   Alex's id in React's props, and Toddle's own request going out. The
   private channel is a real MessageChannel, handed over as
   src/sidebar-bridge.js does: by an event the file is already listening
   for. */
/* every channel made, closed at the end (an open port keeps node running) */
const open = [];
after(() =>
  open.forEach((c) => {
    c.port1.close();
    c.port2.close();
  }),
);

function pageHalf({
  on = true,
  path = "/platform/1/attendance-dashboard",
  toddle = () => new Response(JSON.stringify(answer()), { status: 200 }),
} = {}) {
  const listeners = {};
  const later = [];
  const trigger = {
    getAttribute: (k) =>
      k === "aria-label" ? "Show profile details for Moyo, Alex" : null,
    closest: (sel) => (sel.includes("avatarWithSubtextContainer") ? row : null),
    __reactFiber$x: {
      memoizedProps: {},
      return: { memoizedProps: { id: "8001", userType: "student" } },
    },
  };
  const row = { querySelector: () => trigger, closest: () => null };
  const win = {
    addEventListener: (type, fn) => (listeners[type] = fn),
    removeEventListener: (type, fn) => {
      if (listeners[type] === fn) delete listeners[type];
    },
    postMessage: () => {
      throw new Error("nothing is posted on the window");
    },
    location: {
      origin: "https://web.toddleapp.com",
      href: "https://web.toddleapp.com" + path,
      pathname: path,
    },
    fetch: (url, init) => Promise.resolve(toddle(url, init)),
    TEEQueries: { isToddleGraphql: (u) => u.endsWith("/graphql") },
    TEE_FEATURES: {
      on: (n) => on && n === "attendance",
      switchedOn: () => true,
      onChange: () => {},
    },
  };
  const document = {
    readyState: "complete",
    querySelectorAll: () => [trigger],
    querySelector: () => row,
    addEventListener: () => {},
  };
  runInNewContext(source, {
    window: win,
    document,
    setInterval: () => 0,
    setTimeout: (fn) => later.push(fn),
    URL,
    Response,
    MessagePort,
    MessageEvent,
  });
  /* sidebar-bridge.js: the page half's end, by a synchronous event */
  const channel = new MessageChannel();
  open.push(channel);
  const offer = (port) => listeners["tee-attendance-port"]?.({ ports: [port] });
  const heard = [];
  channel.port1.onmessage = (ev) => heard.push(ev.data);
  /* wait until `ok` holds (at most a few seconds), or, with no `ok`, a
     moment for anything that would come */
  const settle = async (ok = null) => {
    const end = Date.now() + (ok ? 5000 : 100);
    while (!(ok && ok()) && Date.now() < end)
      await new Promise((r) => setTimeout(r, 5));
  };
  /* `answered`: an answer is expected (wait for it), or not (a moment) */
  const ask = async (data, answered = true) => {
    heard.length = 0;
    channel.port1.postMessage(data);
    await settle(answered ? () => heard.some((m) => m.t === "rows") : null);
    return heard.filter((m) => m.t === "rows");
  };
  const load = (body) =>
    win.fetch("https://api.toddleapp.com/graphql", {
      method: "POST",
      body: JSON.stringify(
        body ?? {
          operationName: "getStudentTabsAllAttendanceDetails",
          query: QUERY,
          variables: { date: "2026-10-01" },
        },
      ),
    });
  return { win, listeners, later, channel, offer, heard, ask, load, settle };
}

const ROWS = { t: "rows?", id: "q1" };

test("the page-world half answers the extension's question on its private port: what the row shows", async () => {
  const p = pageHalf();
  p.offer(p.channel.port2);
  await p.load();
  await p.settle(() => p.heard.length >= 1);
  await p.settle();
  /* Toddle's answer came: "changed", carrying nothing */
  assert.deepEqual(
    p.heard.map((m) => JSON.stringify(m)),
    ['{"t":"changed"}'],
  );
  const [reply] = await p.ask(ROWS);
  assert.equal(reply.id, "q1");
  assert.equal(typeof reply.today, "boolean");
  assert.equal(typeof reply.minutes, "number");
  assert.deepEqual(JSON.parse(JSON.stringify(reply.rows)), [
    {
      name: "Show profile details for Moyo, Alex",
      known: true,
      grade: "Grade 12",
      yearGroup: "Class of 2027",
      now: null,
      plan: null,
    },
  ]);
});

test("the port: the first one offered, before the first task ends, and no other", async () => {
  /* a second port offered (a page script's) is never taken */
  const p = pageHalf();
  p.offer(p.channel.port2);
  const intruder = new MessageChannel();
  open.push(intruder);
  p.offer(intruder.port2);
  const stolen = [];
  intruder.port1.onmessage = (ev) => stolen.push(ev.data);
  intruder.port1.postMessage(ROWS);
  await p.load();
  await p.settle();
  assert.deepEqual(stolen, []);
  assert.equal((await p.ask(ROWS)).length, 1);
  intruder.port1.close();
  /* after the first task the listener is gone: a port offered later is
     never taken */
  const q = pageHalf();
  assert.equal(typeof q.listeners["tee-attendance-port"], "function");
  q.later.forEach((fn) => fn());
  assert.equal(q.listeners["tee-attendance-port"], undefined);
  q.channel.port1.close();
});

test("nothing on the window, and nothing about any student while the feature is off", async () => {
  /* a window message asks nothing: the file listens for none */
  const p = pageHalf();
  p.offer(p.channel.port2);
  assert.equal(p.listeners.message, undefined);
  await p.load();
  /* not a question: no answer */
  assert.deepEqual(await p.ask({ t: "rows" }, false), []);
  assert.deepEqual(await p.ask("rows?", false), []);
  /* an odd id is cut, never echoed whole */
  const [r] = await p.ask({ ...ROWS, id: "x".repeat(500) });
  assert.equal(r.id.length, 40);
  assert.equal((await p.ask({ ...ROWS, id: { evil: 1 } }))[0].id, "");
  p.channel.port1.close();
  const off = pageHalf({ on: false });
  off.offer(off.channel.port2);
  await off.load();
  assert.deepEqual(JSON.parse(JSON.stringify(await off.ask(ROWS))), [
    {
      t: "rows",
      id: "q1",
      today: false,
      date: "",
      minutes: 0,
      rotation: [],
      rows: [],
    },
  ]);
  off.channel.port1.close();
});

test("the Excusals tab's answer (any other on the dashboard) is read only: Toddle gets the very answer that came", async () => {
  const theirs = {
    data: {
      node: {
        excusals: {
          edges: [
            {
              node: {
                id: "55",
                reason: "Dentist",
                student: {
                  id: "8002",
                  yearGroup: {
                    id: "9",
                    name: "Class of 2028",
                    grade: { id: "3", name: "Grade 11" },
                  },
                },
              },
            },
          ],
        },
      },
    },
  };
  const sent = new Response(JSON.stringify(theirs), { status: 200 });
  const requests = [];
  const p = pageHalf({
    toddle: (url, init) => {
      requests.push(init.body);
      return sent;
    },
  });
  p.offer(p.channel.port2);
  const op = {
    operationName: "getExcusals",
    query: "query getExcusals { x }",
    variables: {},
  };
  const res = await p.load(op);
  /* the request as Toddle sent it, and the response object Toddle got */
  assert.equal(requests[0], JSON.stringify(op));
  assert.equal(res, sent);
  assert.deepEqual(await res.json(), theirs);
  /* a year group was read: the extension's world is told to ask again */
  await p.settle(() => p.heard.some((m) => m.t === "changed"));
  assert.ok(p.heard.some((m) => m.t === "changed"));
  p.channel.port1.close();
  /* off the dashboard, Toddle's other answers are not even read */
  const elsewhere = pageHalf({
    path: "/platform/1/classes",
    toddle: () => sent,
  });
  elsewhere.offer(elsewhere.channel.port2);
  await elsewhere.load(op);
  await elsewhere.settle();
  assert.deepEqual(elsewhere.heard, []);
  elsewhere.channel.port1.close();
});

test("yearGroupsIn: a student's year group from any answer's shape, nothing else", () => {
  const found = api.yearGroupsIn({
    data: {
      a: [
        {
          id: "8002",
          yearGroup: { name: "Class of 2028", grade: { name: "Grade 11" } },
        },
        { id: "8003", yearGroup: { name: "", grade: null } },
        { id: "x8", yearGroup: { name: "Class of 2030" } },
        { id: 8004, yearGroup: { name: "Class of 2029" } },
      ],
      /* inherited, as from a page script's Object.prototype: never read */
      __proto__: { id: "1", yearGroup: { name: "planted" } },
    },
  });
  assert.equal(Object.getPrototypeOf(found), null);
  assert.deepEqual(JSON.parse(JSON.stringify(found)), {
    8002: { grade: "Grade 11", yearGroup: "Class of 2028" },
    8004: { grade: "", yearGroup: "Class of 2029" },
  });
});

/* ---------- the Excusals tab: capture only (made-up data) ---------- */

const EXCUSAL_ANSWER = {
  data: {
    node: {
      id: "org",
      allExcusals: {
        totalCount: 2,
        pageInfo: { hasNextPage: true, endCursor: "c2" },
        edges: [
          {
            cursor: "c1",
            node: {
              id: "9001",
              durationType: "PARTIAL_DAY",
              startDate: "2026-10-06",
              endDate: "2026-10-06",
              reason: "Appointment",
              status: "APPROVED",
              createdAt: "2026-10-01T09:00:00Z",
              student: {
                id: "8101",
                firstName: "Student",
                middleName: null,
                lastName: "One",
                preferredName: "",
                sourceId: "S-1",
                yearGroup: {
                  id: "41",
                  name: "Class of 2028",
                  grade: { id: "31" },
                },
                courses: [
                  {
                    id: "7001",
                    title: "Course A1",
                    primaryGrade: { id: "31" },
                  },
                ],
                alertTypes: [],
              },
              attendanceOption: {
                id: "a1",
                label: "Excused",
                abbreviation: "EX",
                color: "#123456",
                sendSMS: false,
              },
              createdBy: {
                id: "5001",
                firstName: "Staff",
                lastName: "One",
                type: "staff",
              },
              periods: [
                {
                  id: "102",
                  label: "Block 2",
                  startTime: "07:30",
                  endTime: "08:00",
                  abbreviation: "P2",
                },
                {
                  id: "101",
                  label: "Block 1",
                  startTime: "07:00",
                  endTime: "07:30",
                  abbreviation: "P1",
                },
              ],
              conversation: { id: "c", unreadMessageCount: 0 },
            },
          },
          {
            cursor: "c2",
            node: {
              id: "9002",
              durationType: "SINGLE_DAY",
              student: { id: "8102" },
            },
          },
        ],
      },
      activeExcusals: {
        totalCount: 0,
        pageInfo: { hasNextPage: false },
        edges: [],
      },
    },
  },
};

test("opsIn: each operation's name and variables, nothing else; not JSON: none", () => {
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        api.opsIn(
          JSON.stringify([
            { operationName: "a", query: "q", variables: { after: "c1" } },
            { operationName: 5 },
          ]),
        ),
      ),
    ),
    [
      { name: "a", variables: { after: "c1" } },
      { name: "", variables: null },
    ],
  );
  assert.equal(api.opsIn("not json").length, 0);
});

test("readExcusals: each list's excusals, the fields the tab uses and no others", () => {
  const got = JSON.parse(JSON.stringify(api.readExcusals(EXCUSAL_ANSWER)));
  assert.equal(got.all.length, 2);
  assert.deepEqual(got.active, []);
  assert.deepEqual(got.all[0], {
    id: "9001",
    durationType: "PARTIAL_DAY",
    startDate: "2026-10-06",
    endDate: "2026-10-06",
    reason: "Appointment",
    status: "APPROVED",
    student: {
      id: "8101",
      firstName: "Student",
      middleName: "",
      lastName: "One",
      preferredName: "",
      gradeId: "31",
      gradeName: "",
      yearGroupId: "41",
      yearGroup: "Class of 2028",
    },
    periods: [
      {
        id: "102",
        label: "Block 2",
        abbreviation: "P2",
        startTime: "07:30",
        endTime: "08:00",
      },
      {
        id: "101",
        label: "Block 1",
        abbreviation: "P1",
        startTime: "07:00",
        endTime: "07:30",
      },
    ],
  });
  /* never the courses, the flags, the code, who asked, the chat */
  assert.doesNotMatch(
    JSON.stringify(got),
    /Course A1|sourceId|S-1|alert|Excused|#123456|Staff|conversation/,
  );
  /* not this answer's shape: no list */
  assert.deepEqual(
    JSON.parse(JSON.stringify(api.readExcusals({ data: { node: {} } }))),
    { all: null, active: null },
  );
  /* inherited, as from a page script's Object.prototype: never read */
  const planted = {
    data: { node: { __proto__: { allExcusals: { edges: [] } } } },
  };
  assert.equal(api.readExcusals(planted).all, null);
});

test("readBell and readRotation: read loosely, as plain strings", () => {
  const bell = api.readBell({
    data: {
      node: {
        periodSet: [
          {
            periodId: 101,
            startTime: "08:00:00",
            endTime: "09:20:00",
            period: { label: "Block 1", abbreviation: "P1" },
          },
          {
            period: { id: "102", label: "Block 2" },
            startTime: "09:30",
            endTime: "10:50",
          },
          { startTime: "11:00", endTime: "12:00" },
        ],
      },
    },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(bell)), [
    {
      id: "101",
      label: "Block 1",
      abbreviation: "P1",
      startTime: "08:00:00",
      endTime: "09:20:00",
    },
    {
      id: "102",
      label: "Block 2",
      abbreviation: "",
      startTime: "09:30",
      endTime: "10:50",
    },
  ]);
  const rot = api.readRotation(
    {
      data: {
        days: [
          { date: "2026-10-05", rotationDay: { id: "1", label: "Day 1" } },
          { date: "2026-10-06", rotationDay: null },
          { date: "2026-10-07", isHoliday: true },
        ],
      },
    },
    { routineDatesFilters: { startDate: "2026-10-05", endDate: "2026-10-09" } },
  );
  assert.deepEqual(JSON.parse(JSON.stringify(rot)), {
    asked: ["2026-10-05", "2026-10-09"],
    days: [
      { date: "2026-10-05", off: false },
      { date: "2026-10-06", off: true },
      { date: "2026-10-07", off: true },
    ],
  });
  assert.equal(api.readRotation({ data: {} }, {}), null);
});

test("the Excusals tab's answers are read, never changed, and handed over only when asked, while on", async () => {
  let sent = null;
  const requests = [];
  const p = pageHalf({
    toddle: (url, init) => {
      requests.push(init.body);
      sent = new Response(JSON.stringify(EXCUSAL_ANSWER), { status: 200 });
      return sent;
    },
  });
  p.offer(p.channel.port2);
  const op = {
    operationName: "getOrganizationAttendanceExcusal",
    query: "query getOrganizationAttendanceExcusal { x }",
    variables: { id: "org", first: 20 },
  };
  const res = await p.load(op);
  /* the request as Toddle sent it, and the very response */
  assert.equal(requests[0], JSON.stringify(op));
  assert.equal(res, sent);
  assert.deepEqual(await res.json(), EXCUSAL_ANSWER);
  await p.settle(() => p.heard.some((m) => m.t === "changed"));
  /* asked: the data; asked again with that version: "same" */
  p.heard.length = 0;
  p.channel.port1.postMessage({ t: "excusals?", id: "e1", have: -1 });
  await p.settle(() => p.heard.some((m) => m.t === "excusals"));
  const [first] = p.heard.filter((m) => m.t === "excusals");
  assert.equal(first.id, "e1");
  assert.deepEqual(
    first.data.all.map((e) => e.id),
    ["9001", "9002"],
  );
  assert.deepEqual(first.data.active, []);
  p.heard.length = 0;
  p.channel.port1.postMessage({
    t: "excusals?",
    id: "e2",
    have: first.version,
  });
  await p.settle(() => p.heard.some((m) => m.t === "excusals"));
  const [again] = p.heard.filter((m) => m.t === "excusals");
  assert.equal(again.same, true);
  assert.equal(again.data, null);
  /* the next page adds to the list; a first page starts it again */
  await p.load({ ...op, variables: { ...op.variables, after: "c2" } });
  p.channel.port1.close();

  const off = pageHalf({
    on: false,
    toddle: () => new Response(JSON.stringify(EXCUSAL_ANSWER)),
  });
  off.offer(off.channel.port2);
  await off.load(op);
  off.channel.port1.postMessage({ t: "excusals?", id: "e3", have: -1 });
  await off.settle(() => off.heard.some((m) => m.t === "excusals"));
  const [nothing] = off.heard.filter((m) => m.t === "excusals");
  assert.equal(nothing.data, null);
  assert.equal(nothing.version, -1);
  off.channel.port1.close();
});

test("the bell schedule in the Students tab's own batch is read too, and Toddle's answer to it left as it came", async () => {
  const bellAnswer = {
    data: {
      node: {
        periodSet: [{ periodId: "101", startTime: "08:00", endTime: "09:20" }],
      },
    },
  };
  const p = pageHalf({
    toddle: () =>
      new Response(JSON.stringify([answer(), bellAnswer]), { status: 200 }),
  });
  p.offer(p.channel.port2);
  const res = await p.load([
    {
      operationName: "getStudentTabsAllAttendanceDetails",
      query: QUERY,
      variables: { date: "2026-10-01" },
    },
    {
      operationName: "getCurriculumProgramPeriodSet",
      query: "query getCurriculumProgramPeriodSet { x }",
      variables: { id: "org" },
    },
  ]);
  const [, theirs] = await res.json();
  assert.deepEqual(theirs, bellAnswer);
  p.channel.port1.postMessage({ t: "excusals?", id: "e1", have: -1 });
  await p.settle(() => p.heard.some((m) => m.t === "excusals"));
  const [got] = p.heard.filter((m) => m.t === "excusals");
  assert.deepEqual(JSON.parse(JSON.stringify(got.data.bell)), [
    {
      id: "101",
      label: "",
      abbreviation: "",
      startTime: "08:00",
      endTime: "09:20",
    },
  ]);
  /* the grades the Students tab named, for the excusal's name line */
  assert.ok(Array.isArray(got.data.grades));
  p.channel.port1.close();
});

test("the Excusals readers hand nothing to a setter a page script put on Array.prototype or Object.prototype", () => {
  const stolen = [];
  const ctx = { stolen, window: {} };
  runInNewContext(
    `for (const k of ["0", "1", "9001", "id"]) {
       Object.defineProperty(Array.prototype, k, { set(v) { stolen.push(v); }, configurable: true });
       Object.defineProperty(Object.prototype, k + "_", { set(v) { stolen.push(v); }, configurable: true });
     }`,
    ctx,
  );
  let planted;
  ctx.window.__TEE_TEST_HOOK__ = (a) => (planted = a);
  runInNewContext(source, ctx);
  const ex = planted.readExcusals(EXCUSAL_ANSWER);
  assert.equal(ex.all.length, 2);
  planted.readBell({
    data: {
      periodSet: [{ periodId: "101", startTime: "08:00", endTime: "09:20" }],
    },
  });
  planted.readRotation(
    { data: { days: [{ date: "2026-10-05" }, { date: "2026-10-06" }] } },
    { routineDatesFilters: { startDate: "2026-10-05", endDate: "2026-10-06" } },
  );
  assert.equal(stolen.length, 0);
});
