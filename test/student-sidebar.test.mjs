/**
 * Tests for src/student-sidebar.js's own logic. Its data — the student, their
 * contacts and classes — comes from the shared roster and is tested in
 * test/roster.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/student-sidebar.js", import.meta.url),
  "utf8",
);
let api;
runInNewContext(source, {
  window: { __TEE_TEST_HOOK__: (a) => (api = a) },
});

test("the full-profile link stays in the programme you are in", () => {
  assert.equal(
    api.profileUrl("/platform/797/learning-course/1/class/2/attendance", "302"),
    "/platform/797/student-profile/302/overview?studentId=302",
  );
  assert.equal(api.profileUrl("/somewhere/else", "302"), null);
  assert.equal(api.profileUrl("/platform/797/courses", null), null);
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

test("the panel's heading is the name in the avatar's label", () => {
  assert.equal(
    api.nameFromLabel("Show profile details for Moyo, Alex"),
    "Moyo, Alex",
  );
  assert.equal(api.nameFromLabel(null), "");
});

test("an id is encoded, never spliced raw into the link", () => {
  assert.equal(
    api.profileUrl("/platform/797/x", "1/../2?a"),
    "/platform/797/student-profile/1%2F..%2F2%3Fa/overview?studentId=1%2F..%2F2%3Fa",
  );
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

test("a class's teachers: primary first and marked, each once, with email", () => {
  const list = api.teacherList({
    primaryTeachers: [{ id: "2", name: "Sam Price", email: "", title: "" }],
    teachers: [
      {
        id: "1",
        name: "Ada Huang",
        email: "ada@school.example",
        title: "Teacher",
      },
      {
        id: "2",
        name: "Sam Price",
        email: "sam@school.example",
        title: "Head of Biology",
      },
    ],
  });
  assert.deepEqual(plain(list), [
    {
      id: "2",
      name: "Sam Price",
      email: "sam@school.example",
      title: "Head of Biology",
      primary: true,
    },
    {
      id: "1",
      name: "Ada Huang",
      email: "ada@school.example",
      title: "Teacher",
      primary: false,
    },
  ]);
  assert.deepEqual(plain(api.teacherList(null)), []);
});

test("a class with two teachers marks one Primary, or none (0.8.3)", () => {
  const ada = { id: "1", name: "Ada Huang", email: "", title: "" };
  const sam = { id: "2", name: "Sam Price", email: "", title: "" };
  const marked = (list) =>
    plain(list)
      .filter((t) => t.primary)
      .map((t) => t.id);
  /* ELA on live Toddle: both teachers came back as primary */
  const ela = { primaryTeachers: [ada, sam], teachers: [ada, sam] };
  assert.deepEqual(marked(api.teacherList(ela)), []);
  assert.equal(api.teacherList(ela).length, 2, "both still listed, once each");
  /* the timetable settles it, when it names one of them */
  assert.deepEqual(marked(api.teacherList(ela, [sam])), ["2"]);
  assert.equal(api.teacherList(ela, [sam])[0].id, "2", "primary first");
  /* ...but not when it names both, or someone else */
  assert.deepEqual(marked(api.teacherList(ela, [ada, sam])), []);
  assert.deepEqual(
    marked(api.teacherList(ela, [{ id: "9", name: "Cover" }])),
    [],
  );
  /* one primary from roster.js: that one, whatever the timetable says */
  const one = { primaryTeachers: [ada], teachers: [ada, sam] };
  assert.deepEqual(marked(api.teacherList(one, [sam])), ["1"]);
  /* no primary set: the timetabled teacher, if exactly one */
  const none = { primaryTeachers: [], teachers: [ada, sam] };
  assert.deepEqual(marked(api.teacherList(none)), []);
  assert.deepEqual(marked(api.teacherList(none, [ada])), ["1"]);
  assert.deepEqual(marked(api.teacherList(none, [ada, ada])), ["1"]);
  /* the class list's line names the same one, or nobody */
  assert.equal(api.primaryOne(ela), null);
  assert.equal(api.primaryOne(one).name, "Ada Huang");
});

test("a teacher's message button: Toddle's chat when it can, else email, else none", () => {
  const sam = { id: "2", name: "Sam Price", email: "sam@school.example" };
  assert.deepEqual(plain(api.messageTarget(sam, false)), {
    kind: "email",
    label: "Email Sam Price",
    href: "mailto:sam@school.example",
  });
  assert.deepEqual(plain(api.messageTarget(sam, true)), {
    kind: "toddle",
    label: "Message Sam Price",
  });
  assert.equal(api.messageTarget({ ...sam, email: "" }, false), null);
});

test("starting Toddle's chat: a family channel is the student's id, flagged", () => {
  assert.deepEqual(plain(api.chatActions("8001", true)[0]), {
    type: "SET_MESSAGING_USER_ID login",
    payload: { id: "8001", isFamilyChannel: true },
  });
  const family = {
    id: "8001",
    name: "Moyo, Alex",
    email: "x@y.example",
    family: true,
  };
  assert.deepEqual(plain(api.messageTarget(family, true)), {
    kind: "toddle",
    label: "Message the family of Moyo, Alex",
  });
  /* without Toddle's chat, a family channel has no email to fall back to */
  assert.equal(api.messageTarget(family, false), null);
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

test("the additional fields' labels, from the school's settings in Toddle's cache", () => {
  assert.deepEqual(plain(api.fieldLabels(LABEL_CACHE)), [
    "studentProfileFields:person_id",
    "studentProfileFields:mobile_phone",
    "studentProfileFields:student_group",
    "studentProfileFields:room_number",
    "",
    "",
    "",
    "",
  ]);
  assert.deepEqual(plain(api.fieldLabels(null)), [
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
});

test("a label key as words", () => {
  assert.equal(
    api.labelText("studentProfileFields:student_group"),
    "Student Group",
  );
  assert.equal(
    api.labelText("studentProfileFields:room_number"),
    "Room number",
  );
  assert.equal(api.labelText("common:religion_local"), "Religion local");
  assert.equal(api.labelText(""), "");
});

test("only Student Group and Room number are shown, found by label in any slot", () => {
  const labels = api.fieldLabels(LABEL_CACHE);
  const values = ["P-1", "+263 77 000 0000", "Kudu", "B12", "", "", "", ""];
  assert.deepEqual(plain(api.shownFields(labels, values)), [
    { label: "Student Group", value: "Kudu" },
    { label: "Room number", value: "B12" },
  ]);
  /* another school: the group in slot 7 */
  const other = [
    "",
    "",
    "",
    "",
    "",
    "",
    "studentProfileFields:student_group",
    "",
  ];
  assert.deepEqual(
    plain(api.shownFields(other, ["a", "b", "c", "", "", "", "Impala", ""])),
    [{ label: "Student Group", value: "Impala" }],
  );
  /* no labels in the cache: nothing */
  assert.deepEqual(plain(api.shownFields(null, values)), []);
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

test("12-hour times", () => {
  assert.equal(api.clockText(690), "11:30 am");
  assert.equal(api.clockText(780), "1:00 pm");
  assert.equal(api.clockText(720), "12:00 pm");
});

const DAY = {
  slots: [
    {
      id: "s1",
      periodId: "p1",
      label: "Block 1",
      start: 510,
      end: 590,
      course: { id: "7001", title: "Biology 1" },
      room: "Room 4",
      teachers: [{ id: "5003", name: "Sam Price", email: "" }],
    },
    {
      id: "s3",
      periodId: "p3",
      label: "Block 3",
      start: 690,
      end: 770,
      course: { id: "7004", title: "Chemistry 1" },
      room: "Lab 2",
      teachers: [],
    },
    {
      id: "sx",
      periodId: "px",
      label: "No times",
      start: null,
      end: null,
      course: null,
      room: "",
      teachers: [],
    },
  ],
  marks: { p1: { label: "Present", abbreviation: "P", color: "#22c55e" } },
};

test("now: the slot whose times hold the minute: class, room, teacher, mark", () => {
  assert.deepEqual(plain(api.pickNow(DAY, 540)), {
    label: "Block 1",
    time: "8:30 am – 9:50 am",
    start: 510,
    end: 590,
    course: { id: "7001", title: "Biology 1" },
    room: "Room 4",
    teachers: [{ id: "5003", name: "Sam Price", email: "" }],
    mark: { label: "Present", abbreviation: "P", color: "#22c55e" },
  });
  const unmarked = api.pickNow(DAY, 700);
  assert.equal(unmarked.label, "Block 3");
  assert.equal(unmarked.mark, null);
  assert.equal(api.pickNow(DAY, 590), null); // the end is not inside
  assert.equal(api.pickNow(DAY, 1080), null); // after school
  assert.equal(api.pickNow(null, 540), null);
});

test("Today: the class now on top, then what is to come, then what is over", () => {
  const order = (m) =>
    plain(api.todayList(DAY, m).map((b) => b.label + ":" + b.when));
  const TWO = { slots: DAY.slots.slice(0, 2), marks: DAY.marks };
  const order2 = (m) =>
    plain(api.todayList(TWO, m).map((b) => b.label + ":" + b.when));
  /* before school: all to come, in time order */
  assert.deepEqual(order2(420), ["Block 1:later", "Block 3:later"]);
  /* during Block 1 */
  assert.deepEqual(order2(540), ["Block 1:now", "Block 3:later"]);
  /* between: Block 1 over goes to the bottom */
  assert.deepEqual(order2(600), ["Block 3:later", "Block 1:past"]);
  /* during Block 3 */
  assert.deepEqual(order2(700), ["Block 3:now", "Block 1:past"]);
  /* after school: all over, in time order */
  assert.deepEqual(order2(1080), ["Block 1:past", "Block 3:past"]);
  assert.deepEqual(order(700), [
    "Block 3:now",
    "No times:later",
    "Block 1:past",
  ]);
  assert.deepEqual(plain(api.todayList({ slots: [], marks: {} }, 700)), []);
});

test("a school setting from Toddle's cache: JSON quotes off; absent is null", () => {
  const cache = {
    "ConfigurationResponse:1::FeatureFlag:Toddle2.0Timetable": {
      value: '"true"',
    },
    "ConfigurationResponse:1::Setting:Other": { value: "x" },
  };
  assert.equal(api.settingIn(cache, "Toddle2.0Timetable"), "true");
  assert.equal(api.settingIn(cache, "Missing"), null);
  assert.equal(api.settingIn(null, "Toddle2.0Timetable"), null);
});

test("age in whole years, from the date of birth", () => {
  const on = (y, m, d) => new Date(y, m - 1, d);
  assert.equal(api.ageOn("2014-10-01", on(2026, 10, 1)), 12); // birthday today
  assert.equal(api.ageOn("2014-10-02", on(2026, 10, 1)), 11); // tomorrow
  assert.equal(api.ageOn("2014-10-01T00:00:00.000Z", on(2026, 10, 2)), 12);
  assert.equal(api.ageOn("02/10/2014", on(2026, 10, 1)), 11); // DD/MM/YYYY
  assert.equal(api.ageOn("2012-02-29", on(2026, 2, 28)), 13); // leap day: not yet
  assert.equal(api.ageOn("2012-02-29", on(2026, 3, 1)), 14);
  assert.equal(api.ageOn("2012-02-29", on(2028, 2, 29)), 16);
  for (const bad of [
    "",
    null,
    "soon",
    "2014-13-01",
    "31/02/2014",
    "2030-01-01",
  ])
    assert.equal(api.ageOn(bad, on(2026, 10, 1)), null, String(bad));
});

test("the Now card's state: now, next, over, none", () => {
  const mins = (h, m) => h * 60 + m;
  assert.equal(api.dayState(DAY, mins(9, 0)).kind, "now");
  const before = plain(api.dayState(DAY, mins(7, 0)));
  assert.equal(before.kind, "next");
  assert.equal(before.block.label, "Block 1");
  assert.equal(before.block.room, "Room 4");
  const between = plain(api.dayState(DAY, mins(10, 0)));
  assert.equal(between.kind, "next");
  assert.equal(between.block.label, "Block 3");
  assert.deepEqual(between.summary, [
    { abbreviation: "P", label: "Present", color: "#22c55e", count: 1 },
  ]);
  assert.deepEqual(plain(api.dayState(DAY, mins(18, 0))), {
    kind: "over",
    summary: [
      { abbreviation: "P", label: "Present", color: "#22c55e", count: 1 },
    ],
  });
  assert.deepEqual(plain(api.dayState({ slots: [], marks: {} }, mins(9, 0))), {
    kind: "none",
  });
  assert.deepEqual(plain(api.dayState(null, 0)), { kind: "none" });
});

test("today's marks, counted by code (not by category), in the day's order", () => {
  const AE = {
    label: "Absent - Excused",
    abbreviation: "AE",
    color: "rgb(255, 170, 0)",
  };
  const P = { label: "Present", abbreviation: "P", color: "#22c55e" };
  const day = {
    slots: [
      { periodId: "p1" },
      { periodId: "p2" },
      { periodId: "p3" },
      { periodId: "p4" },
    ],
    marks: { p3: P, p1: AE, p2: AE, p4: { label: "Tardy" } },
  };
  assert.deepEqual(plain(api.markSummary(day)), [
    {
      abbreviation: "AE",
      label: "Absent - Excused",
      color: "rgb(255, 170, 0)",
      count: 2,
    },
    { abbreviation: "P", label: "Present", color: "#22c55e", count: 1 },
    { abbreviation: "", label: "Tardy", color: "", count: 1 },
  ]);
  assert.deepEqual(plain(api.markSummary({ marks: {} })), []);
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

test("an access point set to go to the profile, not pop over", () => {
  assert.equal(api.navigatesFromFiber(chain({}, { showPopover: false })), true);
  assert.equal(api.navigatesFromFiber(chain({ disablePopover: true })), true);
  assert.equal(
    api.navigatesFromFiber(chain({}, { id: "1", userType: "student" })),
    false,
  );
  assert.equal(api.navigatesFromFiber(null), false);
});

test("codes are drawn as Toddle draws them: a circle in the code's colour, white text", () => {
  const css = readFileSync(
    new URL("../src/student-sidebar.js", import.meta.url),
    "utf8",
  );
  const rule = css.match(/"\.tee-sb-code\{([^"]*)" \+\s*"([^"]*)"/);
  assert.ok(rule);
  const style = rule[1] + rule[2];
  /* one size everywhere (24px), Toddle's small label type, by its tokens */
  for (const want of [
    "width:24px",
    "height:24px",
    "border-radius:50%",
    "color:#fff",
    "font-size:var(--tee-fs-label-sm)",
    "font-weight:var(--tee-fw-label)",
    "line-height:var(--tee-lh-label-sm)",
  ])
    assert.ok(style.includes(want), want);
  assert.doesNotMatch(css, /tee-sb-code-sm/);
  /* the background is the code's own colour; no contrast override */
  assert.match(
    css,
    /if \(mark\.color\) c\.style\.backgroundColor = mark\.color;/,
  );
  assert.doesNotMatch(css, /function textOn|c\.style\.color =/);
});

test("a period's mark: by its period, else by its class", () => {
  const day = {
    slots: [
      {
        id: "s",
        periodId: "p9",
        label: "B",
        start: 0,
        end: 10,
        course: { id: "7001", title: "x" },
        room: "",
        teachers: [],
      },
    ],
    marks: {},
    byCourse: { 7001: { label: "Present", abbreviation: "P", color: "" } },
  };
  assert.equal(api.todayList(day, 20)[0].mark.label, "Present");
});

test("the class view's block line says Now only when it is now", () => {
  const block = {
    label: "Advisory",
    time: "8:00 am – 8:20 am",
    start: 480,
    end: 500,
    today: true,
  };
  const at = (h, m) => h * 60 + m;
  /* just after midnight: later today */
  assert.equal(
    api.blockHeading(block, at(0, 5)),
    "Next · Advisory · 8:00 am – 8:20 am",
  );
  assert.equal(
    api.blockHeading(block, at(8, 0)),
    "Now · Advisory · 8:00 am – 8:20 am",
  );
  assert.equal(
    api.blockHeading(block, at(8, 19)),
    "Now · Advisory · 8:00 am – 8:20 am",
  );
  /* the end is not inside: over for today */
  assert.equal(
    api.blockHeading(block, at(8, 20)),
    "Today · Advisory · 8:00 am – 8:20 am",
  );
  assert.equal(
    api.blockHeading(block, at(15, 0)),
    "Today · Advisory · 8:00 am – 8:20 am",
  );
  /* not on today's timetable: just the block and its time */
  assert.equal(
    api.blockHeading({ ...block, today: false }, at(8, 5)),
    "Advisory · 8:00 am – 8:20 am",
  );
  assert.equal(api.blockHeading(null, at(8, 5)), "");
});

test("the panel's type and spacing are Toddle's tokens, each with a fallback in one place", () => {
  const src = readFileSync(
    new URL("../src/student-sidebar.js", import.meta.url),
    "utf8",
  );
  const start = src.indexOf("var TOKENS = [");
  const block = src.slice(start, src.indexOf("var css = [", start));
  const css = src.slice(
    src.indexOf("var css = [", start),
    src.indexOf('].join("\\n");', start),
  );
  assert.ok(start > 0 && css.length > 1000);
  /* the fallbacks: one block, each a Toddle token */
  for (const token of [
    "--space-4",
    "--space-24",
    "--font-size-body-base",
    "--font-size-heading-6",
    "--font-weight-label",
    "--text-secondary",
    "--icon-secondary",
    "--border-secondary",
    "--interactive-neutral",
    "--elevation-1-left",
  ])
    assert.ok(block.includes(`"${token}"`), token);
  /* the rules: no literal sizes, weights or line heights */
  assert.doesNotMatch(css, /font-size:\d/);
  assert.doesNotMatch(css, /line-height:\d/);
  assert.doesNotMatch(css, /font-weight:\d/);
  /* one glyph size everywhere */
  assert.match(css, /svg\{display:block;width:20px;height:20px/);
});

/* ------------- reaching the real profile outside /platform/<n> ------------ */

/* The admin portal is not under /platform/<n>, so profileUrl() cannot build an
   address there and the "Open full profile" button was never rendered: the
   sidebar took over the click and then offered no way onward. These cover the
   fallback to the address the click already carried. */

test("profileHrefFor prefers the address it can build", () => {
  assert.equal(
    api.profileHrefFor(
      "/platform/797/courses",
      "302",
      "/admin/student-profile/302",
    ),
    "/platform/797/student-profile/302/overview?studentId=302",
  );
});

test("profileHrefFor falls back to the link that was clicked", () => {
  assert.equal(
    api.profileHrefFor("/admin/students", "302", "/admin/student-profile/302"),
    "/admin/student-profile/302",
  );
});

test("profileHrefFor gives up rather than inventing an address", () => {
  assert.equal(api.profileHrefFor("/admin/students", "302", ""), null);
  assert.equal(api.profileHrefFor("/admin/students", "302", null), null);
  assert.equal(
    api.profileHrefFor("/admin/students", "302", "/admin/not-a-profile"),
    null,
    "a link that is not a profile link is not a way to a profile",
  );
});

test("a fallback address is refused unless it is a path on this site", () => {
  /* Whatever comes back goes straight into an href, and studentFromHref
     matches the path anywhere in the string — so an absolute URL carrying a
     plausible path would otherwise become a link off Toddle. */
  for (const bad of [
    "javascript:alert(1)",
    "https://evil.example/student-profile/302",
    "//evil.example/student-profile/302",
    "http://web.toddleapp.com/student-profile/302",
    "/admin/student-profileX/302",
    "admin/student-profile/302",
  ])
    assert.equal(api.profileHrefFor("/admin/students", "302", bad), null, bad);

  /* Same-origin paths still work, wherever in Toddle they live. */
  for (const good of [
    "/student-profile/302",
    "/admin/student-profile/302",
    "/admin/school/4/student-profile/302/overview?tab=x",
  ])
    assert.equal(
      api.profileHrefFor("/admin/students", "302", good),
      good,
      good,
    );
});

/* ------------------------- the class teacher group ------------------------ */

test("groupMailto puts every valid address on one To line", () => {
  assert.equal(
    api.groupMailto(["ian.page@school.example", "tari.teacher@school.example"]),
    "mailto:ian.page@school.example,tari.teacher@school.example",
  );
});

test("groupMailto drops what is not an address, and is empty for none", () => {
  assert.equal(api.groupMailto([]), "");
  assert.equal(api.groupMailto(["", "not an email", null]), "");
  assert.equal(
    api.groupMailto(["nope", "ada.huang@school.example"]),
    "mailto:ada.huang@school.example",
  );
});

test("groupMailto cannot be steered into extra recipients or headers", () => {
  /* Each address goes through mailtoHref, so none can smuggle a query
     (?cc=, &bcc=, ?body=) or a second recipient into the link. */
  for (const bad of [
    "a@x.example?cc=evil@x.example",
    "a@x.example&bcc=evil@x.example",
    "a@x.example,evil@x.example",
    "a@x.example?body=hi",
    "a b@x.example",
    "<a@x.example>",
  ])
    assert.equal(api.groupMailto([bad]), "", bad);
});

test("groupActions: email and copy take every ticked teacher with an email", () => {
  const out = api.groupActions([
    { id: "1", name: "Ian Page", email: "ian.page@school.example" },
    { id: "2", name: "No Mail", email: "" },
    { id: "3", name: "Tari Teacher", email: " tari.teacher@school.example " },
  ]);
  assert.equal(out.count, 3);
  assert.deepEqual(out.emails, [
    "ian.page@school.example",
    "tari.teacher@school.example",
  ]);
  assert.equal(out.missing, 1);
  assert.equal(
    out.mailto,
    "mailto:ian.page@school.example,tari.teacher@school.example",
  );
  assert.equal("one" in out, false, "email only: nothing to message");
});

test("groupActions: nobody ticked, no link", () => {
  assert.equal(api.groupActions([]).mailto, "");
  assert.equal(api.groupActions([]).count, 0);
});

/* ---------- Toddle's own icons, drawn live and safely ---------- */

/* Element trees as React makes them: { type, props }. */
const h = (type, props, ...children) => ({
  type,
  props: { ...props, ...(children.length ? { children } : {}) },
});
/* As Toddle writes its icons: forwardRef((props, ref) => <svg>…</svg>) */
const CloseOutlined = {
  $$typeof: Symbol.for("react.forward_ref"),
  render: (props) =>
    h(
      "svg",
      { viewBox: "0 0 100 100", ...props },
      h("path", { d: "M10 10L90 90", fillRule: "evenodd" }),
    ),
};

test("a Toddle icon becomes a shape of SVG drawing elements, nothing else", () => {
  assert.deepEqual(plain(api.iconShape(h(CloseOutlined, {}))), {
    tag: "svg",
    attrs: { viewBox: "0 0 100 100" },
    children: [
      {
        tag: "path",
        attrs: { d: "M10 10L90 90", "fill-rule": "evenodd" },
        children: [],
      },
    ],
  });
});

test("an icon's shape keeps no handlers, no references, no foreign elements, and colours become currentColor", () => {
  const nasty = () =>
    h(
      "svg",
      {
        viewBox: "0 0 24 24",
        onClick: () => 1,
        style: { x: 1 },
        dangerouslySetInnerHTML: { __html: "<img>" },
      },
      h("path", {
        d: "M0 0",
        fill: "#ff0000",
        stroke: "url(#g)",
        href: "javascript:alert(1)",
      }),
      h("foreignObject", {}, h("div", {}, "hi")),
      h("script", {}, "alert(1)"),
      h("image", { href: "https://evil.example/x.png" }),
      "text node",
      h("path", { d: 'M0 0" onload="x' }),
    );
  const shape = plain(api.iconShape(h(nasty, {})));
  assert.deepEqual(shape, {
    tag: "svg",
    attrs: { viewBox: "0 0 24 24" },
    children: [
      { tag: "path", attrs: { d: "M0 0", fill: "currentColor" }, children: [] },
      { tag: "path", attrs: {}, children: [] },
    ],
  });
});

test("Toddle's icons as exported: a class wrapper around memo(forwardRef(...)), drawn through", () => {
  /* WithSystemIcon: render() reads only this.props, adds a class name */
  function WithSystemIcon() {}
  WithSystemIcon.prototype.isReactComponent = {};
  WithSystemIcon.prototype.render = function () {
    return h(
      { $$typeof: Symbol.for("react.memo"), type: CloseOutlined },
      { className: "fill-current", "aria-hidden": true, ...this.props },
    );
  };
  assert.deepEqual(plain(api.iconShape(h(WithSystemIcon, {}))), {
    tag: "svg",
    attrs: { viewBox: "0 0 100 100" },
    children: [
      {
        tag: "path",
        attrs: { d: "M10 10L90 90", "fill-rule": "evenodd" },
        children: [],
      },
    ],
  });
});

test("an icon that needs more than its props (a hook, a class without render) is not drawn", () => {
  const usesHook = () => {
    throw new Error("Invalid hook call");
  };
  assert.equal(api.iconShape(h(usesHook, {})), null);
  function Klass() {}
  Klass.prototype.isReactComponent = {};
  assert.equal(api.iconShape(h(Klass, {})), null);
  function Throws() {}
  Throws.prototype.isReactComponent = {};
  Throws.prototype.render = function () {
    return this.context.theme; // needs more than props
  };
  assert.equal(api.iconShape(h(Throws, {})), null);
});

test("Toddle's icon module is found by reading module code, and only it is run", () => {
  const ran = [];
  const icons = {
    CloseOutlined,
    CopyOutlined: CloseOutlined,
    MultipleUsersOutlined: CloseOutlined,
  };
  const req = (id) => {
    ran.push(id);
    return id === "icons" ? icons : {};
  };
  req.m = {
    other: function () {
      /* some module with side effects */
    },
    icons: function () {
      return { CloseOutlined: 1, CopyOutlined: 1, MultipleUsersOutlined: 1 }; // CloseOutlined: CopyOutlined: MultipleUsersOutlined:
    },
  };
  assert.equal(api.findIconExports(req), icons);
  assert.deepEqual(ran, ["icons"], "no other module is run");
  assert.equal(api.findIconExports(null), null);
  assert.equal(
    api.findIconExports(Object.assign(() => ({}), { m: { a: () => 1 } })),
    null,
  );
});
