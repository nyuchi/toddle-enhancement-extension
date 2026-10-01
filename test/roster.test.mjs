/**
 * Tests for src/roster.js — the shared student / class / teacher roster every
 * feature uses. Runs the real file in a vm with a stub window; the file hands
 * its pure helpers to __TEE_TEST_HOOK__ and stops before talking to Toddle.
 *
 * The results below are trimmed copies of the shapes Toddle returns (field
 * names only; every value is made up).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = (f) =>
  readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
let r;
/* The roster takes its query text from queries.js, as in the extension. */
const win = { __TEE_TEST_HOOK__: (a) => (r = a) };
const ctx = { window: win, URL };
runInNewContext(read("queries.js"), ctx);
runInNewContext(read("roster.js"), ctx);

const plain = (x) => JSON.parse(JSON.stringify(x));
const ada = { id: "t1", firstName: "Ada", lastName: "Huang" };
const sam = {
  id: "t2",
  firstName: "Sam",
  lastName: "Price",
  email: " sam.price@school.example ",
};

const collaborator = (...people) => ({
  edges: people.map((p) => ({ node: p })),
});
const userMap = (primaries, others = []) => ({
  edges: [
    ...primaries.map((u) => ({
      node: {
        isRemovedFromClass: false,
        entities: [{ entityType: "LEARNING_COURSE", user: u }],
      },
    })),
    ...others.map(() => ({
      node: { isRemovedFromClass: false, entities: [] },
    })),
  ],
});

function studentResult() {
  return {
    data: {
      node: {
        id: "s1",
        firstName: "Alexandra",
        preferredName: "Alex",
        lastName: "Moyo",
        email: " alex.moyo@school.example ",
        sourceId: 12345,
        profileImage: "https://images.example/alex.jpg",
        enrollmentDate: "2024-08-12T00:00:00.000Z",
        /* The division's span, which is not the student's grade. */
        allGrades: [
          { id: "g9", name: "Grade 9" },
          { id: "g10", name: "Grade 10" },
        ],
        yearGroup: {
          id: "y1",
          name: "Class of 2028",
          grade: { id: "g11", name: "Grade 11" },
        },
        familyMembers: [
          {
            id: "f1",
            firstName: "Tendai",
            lastName: "Moyo",
            email: "tendai@home.example",
          },
          {
            id: "f2",
            firstName: "Rudo",
            lastName: "Moyo",
            email: "not an email",
          },
        ],
        courses: [
          {
            id: "k1",
            title: "Biology 1",
            learningCourse: { id: "lc1", title: "Accelerated Biology" },
            // Ada is listed first; Sam is the one ticked primary.
            collaborator: collaborator(ada, sam),
            userMap: userMap([sam], [ada]),
          },
          {
            id: "k2",
            title: "Library",
            learningCourse: { id: "lc2", title: "Library" },
            collaborator: collaborator(ada),
            userMap: userMap([]),
          },
        ],
      },
    },
  };
}

/* ------------------------------ teachers ------------------------------ */

test("primary teachers come from the userMap link, never from list order", () => {
  const roster = r.parseStudent(studentResult());
  assert.deepEqual(plain(roster.classes[0].primaryTeachers), [
    { id: "t2", name: "Sam Price", email: "sam.price@school.example" },
  ]);
  assert.deepEqual(plain(roster.classes[0].teachers), [
    { id: "t1", name: "Ada Huang", email: "" },
    { id: "t2", name: "Sam Price", email: "sam.price@school.example" },
  ]);
});

test("no primary set means none, not a guess", () => {
  const roster = r.parseStudent(studentResult());
  assert.deepEqual(plain(roster.classes[1].primaryTeachers), []);
  assert.equal(roster.classes[1].teachers.length, 1);
});

test("a primary per subject: each once; removed teachers skipped", () => {
  const map = {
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
              user: { id: "t9", firstName: "Gone", lastName: "Away" },
            },
          ],
        },
      },
    ],
  };
  assert.equal(r.names(r.primaryOf(map)), "Ada Huang, Sam Price");
  assert.equal(r.names(r.primaryOf(null)), "");
});

/* ------------------------------ the student ------------------------------ */

test("the student: preferred name, trimmed email, ID, photo, grade, date", () => {
  const { student } = r.parseStudent(studentResult());
  assert.equal(student.id, "s1");
  assert.equal(student.name, "Alex Moyo");
  assert.equal(student.email, "alex.moyo@school.example");
  assert.equal(student.studentId, "12345");
  assert.equal(student.photo, "https://images.example/alex.jpg");
  assert.equal(student.grade, "Grade 11");
  assert.equal(student.yearGroup, "Class of 2028");
  assert.equal(student.grades, undefined);
  assert.equal(student.enrolled, "2024-08-12");
});

test("contacts keep their name; only a real address is kept as an email", () => {
  const { student } = r.parseStudent(studentResult());
  assert.deepEqual(plain(student.contacts), [
    { id: "f1", name: "Tendai Moyo", email: "tendai@home.example" },
    { id: "f2", name: "Rudo Moyo", email: "" },
  ]);
});

test("a class carries its course, unless the course is named like the class", () => {
  const { classes } = r.parseStudent(studentResult());
  assert.equal(classes[0].course, "Accelerated Biology");
  assert.equal(classes[1].course, "");
});

test("an empty or failed result gives an empty, usable roster", () => {
  const roster = r.parseStudent({ errors: [{ message: "x" }] });
  assert.equal(roster.student.email, "");
  assert.deepEqual(plain(roster.student.contacts), []);
  assert.deepEqual(plain(roster.classes), []);
});

test("only https photos; addresses that could break a mailto are refused", () => {
  assert.equal(r.photoUrl("http://images.example/a.jpg"), "");
  assert.equal(r.photoUrl("javascript:alert(1)"), "");
  assert.equal(r.isEmail('a@b.co"><script>'), false);
  assert.equal(r.isEmail("a b@c.co"), false);
  assert.equal(r.isEmail("a@b.co"), true);
});

/* ------------------------------ the queries ------------------------------ */

test("the student's grade is their year group's, never the division's grades", () => {
  assert.match(r.studentQuery(), /yearGroup \{ id name grade \{ id name \} \}/);
  assert.doesNotMatch(r.studentQuery(), /allGrades|\bgrades\b|\$ay/);
});

test("every query is read-only and asks for both teacher lists", () => {
  const { query } = r.classesQuery(["1"]);
  for (const q of [r.studentQuery(), query]) {
    assert.doesNotMatch(
      q,
      /\bmutation\b/,
      "hook.js only runs read-only queries",
    );
    assert.ok(q.includes("collaborator {"), "all teachers");
    assert.ok(
      q.includes("userMap(filters: {userTypes: [staff]})"),
      "primary link",
    );
  }
});

test("the classes query passes ids as variables, never spliced in", () => {
  const { query, variables } = r.classesQuery(["111", "222"]);
  assert.match(query, /^query teeClassTeachers\(\$c0: ID!, \$c1: ID!\)/);
  assert.match(query, /c1: node\(id: \$c1, type: COURSE\)/);
  assert.doesNotMatch(query, /111|222/);
  assert.deepEqual(plain(variables), { c0: "111", c1: "222" });
});

test("classes come back by id; one Toddle did not return has no teachers", () => {
  const result = {
    data: {
      c0: {
        id: "111",
        title: "Biology 1",
        learningCourse: null,
        collaborator: collaborator(ada, sam),
        userMap: userMap([sam], [ada]),
      },
      c1: null,
    },
  };
  const byId = plain(r.parseClasses(result, ["111", "222"]));
  assert.equal(r.names(byId["111"].primaryTeachers), "Sam Price");
  assert.equal(byId["111"].teachers.length, 2);
  assert.deepEqual(byId["222"].primaryTeachers, []);
  assert.deepEqual(byId["222"].teachers, []);
});

/* ------------------------------ the class view ------------------------------ */

test("teachers' emails: trimmed, and only a real address", () => {
  const people = r.teachersOf(
    collaborator(sam, {
      id: "t3",
      firstName: "No",
      lastName: "Mail",
      email: "x",
    }),
  );
  assert.deepEqual(plain(people.map((p) => p.email)), [
    "sam.price@school.example",
    "",
  ]);
});

test("the class query asks for staff emails and timetable slots", () => {
  const { query } = r.classesQuery(["1"]);
  assert.ok(
    query.includes(
      "collaborator { edges { node { id firstName lastName email } } }",
    ),
  );
  assert.ok(query.includes("user { id firstName lastName email }"));
  assert.ok(
    query.includes("periodsV3 { edges { node { location startTime } } }"),
  );
});

test("a class's slots: the room and the start, in any of the shapes it may come in", () => {
  const slots = r.slotsOf({
    edges: [
      { node: { location: " Lab 2 ", startTime: "11:30" } },
      { node: { location: "", startTime: "13:30:00" } },
      { node: { location: null, startTime: "1:30 pm" } },
      { node: { location: "Gym", startTime: "whenever" } },
      null,
    ],
  });
  assert.deepEqual(plain(slots), [
    { location: "Lab 2", start: 690 },
    { location: "", start: 810 },
    { location: "", start: 810 },
    { location: "Gym", start: null },
  ]);
  assert.deepEqual(plain(r.slotsOf(null)), []);
  const local = new Date(2026, 9, 1, 8, 30);
  const iso = `2026-10-01T08:30:00${(() => {
    const o = -local.getTimezoneOffset();
    const p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
    return (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60);
  })()}`;
  assert.equal(r.slotStart(iso), 510);
  assert.equal(r.slotStart("25:00"), null);
  assert.equal(r.slotStart(510), null);
});

test("a class carries its slots; one Toddle did not return has none", () => {
  const byId = plain(
    r.parseClasses(
      {
        data: {
          c0: {
            id: "1",
            title: "Chemistry 1",
            periodsV3: {
              edges: [{ node: { location: "Lab 2", startTime: "11:30" } }],
            },
          },
          c1: null,
        },
      },
      ["1", "2"],
    ),
  );
  assert.deepEqual(byId["1"].slots, [{ location: "Lab 2", start: 690 }]);
  assert.deepEqual(byId["2"].slots, []);
});

/* ------------------------------ the student now ------------------------------ */

test("the student's day: blocks with times and classes, and a mark per block", () => {
  const day = plain(
    r.parseNow(
      {
        data: {
          node: {
            enrolledPeriodsV2: [
              {
                period: {
                  id: "p1",
                  label: "Block 1",
                  startTime: "08:30",
                  endTime: "09:50",
                },
                isSelected: true,
                course: { id: "7001", title: "Biology 1" },
              },
              {
                period: {
                  id: "p9",
                  label: "Not today",
                  startTime: "08:30",
                  endTime: "09:50",
                },
                isSelected: false,
                course: { id: "7009", title: "Art" },
              },
            ],
            attendanceV2: {
              edges: [
                {
                  node: {
                    date: "2026-10-01",
                    period: {
                      id: "p1",
                      label: "Block 1",
                      startTime: "08:30",
                      endTime: "09:50",
                    },
                    course: { id: "7001", title: "Biology 1" },
                    isHomeroomAttendance: false,
                    value: {
                      id: "v",
                      label: "Present",
                      abbreviation: "P",
                      attendanceCategory: { id: "c", color: "#16a34a" },
                    },
                  },
                },
                {
                  node: {
                    date: "2026-10-01",
                    period: { id: "p1" },
                    isHomeroomAttendance: true,
                    value: { id: "h", label: "Homeroom" },
                  },
                },
                {
                  node: {
                    date: "2026-10-01",
                    period: {
                      id: "p3",
                      label: "Block 3",
                      startTime: "11:30:00",
                      endTime: "12:50:00",
                    },
                    course: { id: "7004", title: "Chemistry 1" },
                    value: { id: "t", label: "Tardy", color: "#f59e0b" },
                  },
                },
                {
                  node: {
                    date: "2026-09-30",
                    period: {
                      id: "p4",
                      label: "Block 4",
                      startTime: "13:30",
                      endTime: "14:50",
                    },
                    value: { id: "a", label: "Absent" },
                  },
                },
              ],
            },
          },
        },
      },
      "2026-10-01",
    ),
  );
  assert.deepEqual(day.periods, [
    {
      id: "p1",
      label: "Block 1",
      start: 510,
      end: 590,
      course: { id: "7001", title: "Biology 1" },
    },
    {
      id: "p3",
      label: "Block 3",
      start: 690,
      end: 770,
      course: { id: "7004", title: "Chemistry 1" },
    },
  ]);
  assert.deepEqual(day.marks, {
    p1: { label: "Present", abbreviation: "P", color: "#16a34a" },
    p3: { label: "Tardy", abbreviation: "", color: "#f59e0b" },
  });
  assert.deepEqual(plain(r.parseNow(null, "2026-10-01")), {
    periods: [],
    marks: {},
  });
});

test("the student-now query is read-only and takes one day, one year, one programme", () => {
  const q = ctx.window.TEEQueries;
  assert.doesNotMatch(q.studentNow(), /\bmutation\b/);
  assert.match(q.studentNow(), /attendanceV2\(filters: \$att\)/);
  assert.match(q.studentNow(), /enrolledPeriodsV2\(filters: \$per\)/);
});
