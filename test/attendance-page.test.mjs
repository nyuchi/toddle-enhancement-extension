/**
 * Tests for src/page-world/attendance-page.js — the Attendance dashboard's page-world
 * half, which only captures: Toddle's own request with two names added and
 * taken out again, plain copies of what Toddle's answers hold, the student
 * React holds above each avatar, the page's clock, all handed over on a
 * private port, and only while the extension's world says so. Runs the
 * real file in a vm with a stub window; it hands over its capture helpers
 * and stops before touching fetch or the DOM. What the captures mean is
 * tested in src/toddle/attendance/capture.test.ts and page-channel.test.ts;
 * what is drawn, in src/features/attendance-now/.
 *
 * The query and answer below are trimmed to the shapes Toddle sends and
 * returns (field names only; the values are made up).
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/page-world/attendance-page.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});
const plain = (x) => JSON.parse(JSON.stringify(x));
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

test("the days a request names: every date under a date-ish key, as days", () => {
  assert.deepEqual(plain(api.datesIn({ date: "2026-10-01" })), ["2026-10-01"]);
  assert.deepEqual(
    plain(
      api.datesIn({
        filters: { startDate: "2026-10-01", endDate: "2026-10-02T23:59:59Z" },
      }),
    ),
    ["2026-10-01", "2026-10-02"],
  );
  assert.deepEqual(plain(api.datesIn({ first: 20, id: "2026-10-01" })), []);
  assert.deepEqual(plain(api.datesIn(null)), []);
  /* inherited, as from a page script's Object.prototype: never read */
  assert.deepEqual(
    plain(api.datesIn({ __proto__: { date: "2026-10-09" } })),
    [],
  );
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

test("copies each student's year group, the day's attendance and the timetable's blocks, as plain fields", () => {
  const r = answer();
  const edges = r.data.node.students.edges[0].node.attendanceV2.edges;
  edges[0].node.value = {
    id: "v",
    label: "Present",
    abbreviation: "P",
    color: "#016273",
    attendanceCategory: { id: "c", color: "var(--teal-600)" },
  };
  edges[0].node.isHomeroomAttendance = true;
  const out = plain(api.readStudents(r, { grade: true, label: true }));
  assert.deepEqual(out.dates, ["2026-10-01", "2026-09-30"]);
  assert.deepEqual(out.records[0], {
    id: "8001",
    gradeId: "g",
    gradeName: "Grade 12",
    yearGroupId: "y",
    yearGroup: "Class of 2027",
    asked: [],
    attendance: [
      {
        periodId: "p2",
        periodLabel: "Block 2",
        date: "2026-10-01",
        courseId: "7002",
        courseTitle: "Biology 2",
        homeroom: true,
        mark: { label: "Present", abbreviation: "P", color: "var(--teal-600)" },
      },
      {
        periodId: "p4",
        periodLabel: "Block 4",
        date: "2026-09-30",
        courseId: "7003",
        courseTitle: "Physics 1",
        homeroom: false,
        mark: { label: "", abbreviation: "", color: "" },
      },
    ],
    enrolled: [
      {
        periodId: "p1",
        periodLabel: "Block 1",
        selected: true,
        courseId: "7001",
        courseTitle: "Biology 1",
      },
      {
        periodId: "p3",
        periodLabel: "Block 3",
        selected: false,
        courseId: "7009",
        courseTitle: "Art",
      },
      {
        periodId: "p3",
        periodLabel: "Block 3",
        selected: true,
        courseId: "7004",
        courseTitle: "Chemistry 1",
      },
    ],
  });
  assert.deepEqual(out.records[1], {
    id: "8002",
    gradeId: "",
    gradeName: "",
    yearGroupId: "",
    yearGroup: "",
    asked: [],
    attendance: [],
    enrolled: [],
  });
  /* nothing decided: which day, which class, which mark is the extension's
     world's (src/toddle/attendance/capture.ts) */
  assert.deepEqual(plain(api.readStudents({ data: null }, {})), {
    records: [],
    dates: [],
  });
});

test("what was added is taken out again; what Toddle asked for stays", () => {
  const r = answer();
  api.readStudents(r, { grade: true, label: true });
  const s = r.data.node.students.edges[0].node;
  assert.equal("name" in s.yearGroup.grade, false);
  assert.equal("label" in s.enrolledPeriodsV2[0].period, false);
  assert.equal(s.yearGroup.name, "Class of 2027");
  assert.equal(s.attendanceV2.edges[0].node.period.label, "Block 2"); // Toddle's own
  const kept = answer();
  api.readStudents(kept, { grade: false, label: false });
  assert.equal(
    kept.data.node.students.edges[0].node.yearGroup.grade.name,
    "Grade 12",
  );
});

test("a student's fields are read as Toddle's own only: nothing inherited", () => {
  const r = answer();
  const s = r.data.node.students.edges[1].node;
  s.yearGroup = { __proto__: { name: "planted", grade: { name: "planted" } } };
  const out = plain(api.readStudents(r, {}));
  assert.equal(out.records[1].yearGroup, "");
  assert.equal(out.records[1].gradeName, "");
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
  assert.deepEqual(plain(found), [
    { id: "8002", grade: "Grade 11", yearGroup: "Class of 2028" },
    { id: "8004", grade: "", yearGroup: "Class of 2029" },
  ]);
});

test("readBell and readRotation: read loosely, as plain strings and flags", () => {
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
  assert.deepEqual(plain(bell), [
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
  const day = (date, more) => ({
    date,
    isHoliday: null,
    holiday: null,
    isOff: null,
    isWorkingDay: null,
    isSchoolDay: null,
    noRotationDay: false,
    noRotationDayId: false,
    ...more,
  });
  /* the fields as Toddle gave them: whether a day is off is decided in
     the extension's world (capture.ts rotationOf) */
  assert.deepEqual(plain(rot), {
    asked: ["2026-10-05", "2026-10-09"],
    days: [
      day("2026-10-05"),
      day("2026-10-06", { noRotationDay: true }),
      day("2026-10-07", { isHoliday: true }),
    ],
  });
  assert.equal(api.readRotation({ data: {} }, {}), null);
});

test("the student React holds above an avatar, and nobody else", () => {
  const fiber = (props, up) => ({ memoizedProps: props, return: up });
  assert.equal(
    api.studentIdFromFiber(
      fiber({}, fiber({ id: "8001", userType: "student" })),
    ),
    "8001",
  );
  assert.equal(
    api.studentIdFromFiber(fiber({ id: "5001", userType: "staff" })),
    null,
  );
  assert.equal(api.studentIdFromFiber(null), null);
});

/* ---------- the page-world half, running: what it answers, and to whom ---------- */

/* The whole file on a stub page: one Students-tab row whose avatar has
   Alex's id in React's props, and Toddle's own request going out. The
   private channel is a real MessageChannel, handed over as
   src/content/channels.ts does: by an event the file is already listening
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
  path = "/platform/1/attendance-dashboard",
  toddle = () => new Response(JSON.stringify(answer()), { status: 200 }),
} = {}) {
  const listeners = {};
  const later = [];
  const trigger = {
    getAttribute: (k) =>
      k === "aria-label" ? "Show profile details for Moyo, Alex" : null,
    __reactFiber$x: {
      memoizedProps: {},
      return: { memoizedProps: { id: "8001", userType: "student" } },
    },
  };
  const requests = [];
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
    fetch: (url, init) => {
      requests.push(init.body);
      return Promise.resolve(toddle(url, init));
    },
    TEEQueries: { isToddleGraphql: (u) => u.endsWith("/graphql") },
  };
  const document = {
    readyState: "complete",
    querySelectorAll: () => [trigger],
    querySelector: () => null,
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
  /* channels.ts: the page half's end, by a synchronous event */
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
  /* one question, and its answer of type `t` (none expected: `t` null) */
  const ask = async (data, t) => {
    heard.length = 0;
    channel.port1.postMessage(data);
    await settle(t ? () => heard.some((m) => m.t === t) : null);
    return heard.filter((m) => m.t === t);
  };
  const tell = async (switches) => {
    channel.port1.postMessage({ t: "switches", ...switches });
    await settle();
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
  return {
    win,
    listeners,
    later,
    channel,
    offer,
    heard,
    ask,
    tell,
    load,
    settle,
    requests,
  };
}

const ROWS = { t: "rows?", id: "q1" };
const DATA = { t: "data?", id: "d1", have: -1 };

test("the page-world half hands over the avatars, the page's clock and what it read, on its private port, once told", async () => {
  const p = pageHalf();
  p.offer(p.channel.port2);
  await p.tell({ extend: true, answers: true });
  await p.load();
  await p.settle(() => p.heard.some((m) => m.t === "changed"));
  /* Toddle's answer came: "changed", carrying nothing */
  assert.ok(p.heard.every((m) => JSON.stringify(m) === '{"t":"changed"}'));
  const [rows] = await p.ask(ROWS, "rows");
  assert.equal(rows.id, "q1");
  assert.deepEqual(Object.keys(rows.clock).sort(), [
    "day",
    "minutes",
    "month",
    "year",
  ]);
  assert.deepEqual(plain(rows.avatars), [
    { name: "Show profile details for Moyo, Alex", student: "8001" },
  ]);
  const [data] = await p.ask(DATA, "data");
  assert.equal(data.id, "d1");
  assert.equal(data.same, false);
  assert.deepEqual(
    data.data.students.map((s) => [s.id, s.asked]),
    [
      ["8001", ["2026-10-01"]],
      ["8002", ["2026-10-01"]],
    ],
  );
  assert.deepEqual(plain(data.data.last), {
    asked: ["2026-10-01"],
    dates: ["2026-10-01", "2026-09-30"],
  });
  /* asked again with that version: "same", and no copy */
  const [same] = await p.ask({ ...DATA, have: data.version }, "data");
  assert.equal(same.same, true);
  assert.equal(same.data, null);
  /* the request went out with the two names, and nothing else changed */
  assert.match(JSON.parse(p.requests[0]).query, /grade \{ name id/);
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
  intruder.port1.postMessage({ t: "switches", answers: true });
  intruder.port1.postMessage(ROWS);
  await p.load();
  await p.settle();
  assert.deepEqual(stolen, []);
  assert.equal((await p.ask(ROWS, "rows")).length, 1);
  intruder.port1.close();
  /* after the first task the listener is gone: a port offered later is
     never taken */
  const q = pageHalf();
  assert.equal(typeof q.listeners["tee-attendance-port"], "function");
  q.later.forEach((fn) => fn());
  assert.equal(q.listeners["tee-attendance-port"], undefined);
  q.channel.port1.close();
});

test("nothing on the window, and nothing about any student until the extension's world says so", async () => {
  /* a window message asks nothing: the file listens for none */
  const p = pageHalf();
  p.offer(p.channel.port2);
  assert.equal(p.listeners.message, undefined);
  await p.load();
  /* not told yet: the clock, and nobody */
  const [before] = await p.ask(ROWS, "rows");
  assert.deepEqual(plain(before.avatars), []);
  const [nothing] = await p.ask(DATA, "data");
  assert.equal(nothing.data, null);
  assert.equal(nothing.version, -1);
  /* nor while it says no; anything but exactly true is no */
  for (const answers of [false, "true", 1, null]) {
    await p.tell({ answers });
    assert.deepEqual(plain((await p.ask(ROWS, "rows"))[0].avatars), []);
    assert.equal((await p.ask(DATA, "data"))[0].data, null);
  }
  await p.tell({ answers: true });
  /* not a question: no answer */
  assert.deepEqual(await p.ask({ t: "rows" }, null), []);
  assert.deepEqual(await p.ask("rows?", null), []);
  /* an odd id is cut, never echoed whole */
  const [r] = await p.ask({ ...ROWS, id: "x".repeat(500) }, "rows");
  assert.equal(r.id.length, 40);
  assert.equal((await p.ask({ ...ROWS, id: { evil: 1 } }, "rows"))[0].id, "");
  p.channel.port1.close();
});

test("the sidebar alone: one student's own copy, asked for by id, and nothing else", async () => {
  const p = pageHalf();
  p.offer(p.channel.port2);
  await p.load();
  const STUDENT = { t: "student?", id: "s1", student: "8001" };
  /* not told yet, or told no: nothing */
  assert.equal((await p.ask(STUDENT, "data"))[0].data, null);
  await p.tell({ answers: false, now: true });
  /* the whole capture, the avatars: not for the sidebar alone */
  assert.equal((await p.ask(DATA, "data"))[0].data, null);
  assert.deepEqual(plain((await p.ask(ROWS, "rows"))[0].avatars), []);
  const [one] = await p.ask(STUDENT, "data");
  assert.deepEqual(
    one.data.students.map((s) => s.id),
    ["8001"],
  );
  assert.deepEqual(plain(one.data.yearGroups), []);
  assert.deepEqual(plain(one.data.excusals), { all: [], active: [] });
  /* anyone it did not read, or not an id: nobody */
  for (const student of ["9999", "8001 ", { id: "8001" }, undefined])
    assert.deepEqual(
      plain((await p.ask({ ...STUDENT, student }, "data"))[0].data.students),
      [],
    );
  /* anything but exactly true is no */
  await p.tell({ answers: false, now: "true" });
  assert.equal((await p.ask(STUDENT, "data"))[0].data, null);
  p.channel.port1.close();
});

test("Toddle's request is extended until the extension's world says no; then it goes as Toddle sent it", async () => {
  const p = pageHalf();
  p.offer(p.channel.port2);
  /* not told yet: extended (the dashboard's first request goes first) */
  await p.load();
  assert.match(JSON.parse(p.requests[0]).query, /grade \{ name id/);
  await p.tell({ extend: false, answers: true });
  const body = {
    operationName: "getStudentTabsAllAttendanceDetails",
    query: QUERY,
    variables: { date: "2026-10-01" },
  };
  const res = await p.load(body);
  assert.equal(p.requests[1], JSON.stringify(body));
  /* and its answer is not read */
  assert.ok(res instanceof Response);
  p.channel.port1.close();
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
  const p = pageHalf({ toddle: () => sent });
  p.offer(p.channel.port2);
  await p.tell({ answers: true });
  const op = {
    operationName: "getExcusals",
    query: "query getExcusals { x }",
    variables: {},
  };
  const res = await p.load(op);
  /* the request as Toddle sent it, and the response object Toddle got */
  assert.equal(p.requests[0], JSON.stringify(op));
  assert.equal(res, sent);
  assert.deepEqual(await res.json(), theirs);
  /* a year group was read: the extension's world is told to ask again */
  await p.settle(() => p.heard.some((m) => m.t === "changed"));
  const [data] = await p.ask(DATA, "data");
  assert.deepEqual(plain(data.data.yearGroups), [
    { id: "8002", grade: "Grade 11", yearGroup: "Class of 2028" },
  ]);
  p.channel.port1.close();
  /* off the dashboard, Toddle's other answers are not even read */
  const elsewhere = pageHalf({
    path: "/platform/1/classes",
    toddle: () => sent,
  });
  elsewhere.offer(elsewhere.channel.port2);
  await elsewhere.tell({ answers: true });
  await elsewhere.load(op);
  await elsewhere.settle();
  assert.deepEqual(
    elsewhere.heard.filter((m) => m.t !== "changed"),
    [],
  );
  const [none] = await elsewhere.ask(DATA, "data");
  assert.deepEqual(plain(none.data.yearGroups), []);
  elsewhere.channel.port1.close();
});

test("the Excusals tab's answers are read, never changed, and handed over only when asked, while on", async () => {
  let sent = null;
  const p = pageHalf({
    toddle: () => {
      sent = new Response(JSON.stringify(EXCUSAL_ANSWER), { status: 200 });
      return sent;
    },
  });
  p.offer(p.channel.port2);
  await p.tell({ answers: true });
  const op = {
    operationName: "getOrganizationAttendanceExcusal",
    query: "query getOrganizationAttendanceExcusal { x }",
    variables: { id: "org", first: 20 },
  };
  const res = await p.load(op);
  /* the request as Toddle sent it, and the very response */
  assert.equal(p.requests[0], JSON.stringify(op));
  assert.equal(res, sent);
  assert.deepEqual(await res.json(), EXCUSAL_ANSWER);
  await p.settle(() => p.heard.some((m) => m.t === "changed"));
  const [first] = await p.ask(DATA, "data");
  assert.deepEqual(
    first.data.excusals.all.map((e) => e.id),
    ["9001", "9002"],
  );
  assert.deepEqual(first.data.excusals.active, []);
  /* the next page adds to the list */
  const page2 = structuredClone(EXCUSAL_ANSWER);
  page2.data.node.allExcusals.edges = [
    { node: { id: "9003", student: { id: "8103" } } },
  ];
  sent = null;
  const q = pageHalf({
    toddle: (url, init) =>
      new Response(
        JSON.stringify(
          JSON.parse(init.body).variables.after ? page2 : EXCUSAL_ANSWER,
        ),
        { status: 200 },
      ),
  });
  q.offer(q.channel.port2);
  await q.tell({ answers: true });
  await q.load(op);
  await q.load({ ...op, variables: { ...op.variables, after: "c2" } });
  await q.settle();
  const [paged] = await q.ask(DATA, "data");
  assert.deepEqual(
    paged.data.excusals.all.map((e) => e.id),
    ["9001", "9002", "9003"],
  );
  p.channel.port1.close();
  q.channel.port1.close();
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
  await p.tell({ answers: true });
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
  const [got] = await p.ask(DATA, "data");
  assert.deepEqual(plain(got.data.bell), [
    {
      id: "101",
      label: "",
      abbreviation: "",
      startTime: "08:00",
      endTime: "09:20",
    },
  ]);
  p.channel.port1.close();
});

test("the readers hand nothing to a setter a page script put on Array.prototype or Object.prototype", () => {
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
  const st = planted.readStudents(answer(), { grade: true, label: true });
  assert.equal(st.records.length, 2);
  assert.equal(planted.yearGroupsIn(answer()).length, 1);
  planted.datesIn({ date: "2026-10-01", other: { startDate: "2026-10-02" } });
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
