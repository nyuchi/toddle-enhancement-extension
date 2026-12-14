/**
 * Tests for src/toddle/roster.js — the shared student / class / teacher roster every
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
  readFileSync(new URL(`../src/page-world/${f}`, import.meta.url), "utf8");
let r;
/* The roster takes its query text from queries.js, as in the extension. */
const win = { __TEE_TEST_HOOK__: (a) => (r = a) };
const ctx = { window: win, URL };
runInNewContext(read("queries.js"), ctx);
runInNewContext(
  readFileSync(new URL("../src/toddle/roster.js", import.meta.url), "utf8"),
  ctx,
);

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
    {
      id: "t2",
      name: "Sam Price",
      email: "sam.price@school.example",
      title: "",
      role: "",
      photo: "",
    },
  ]);
  assert.deepEqual(plain(roster.classes[0].teachers), [
    { id: "t1", name: "Ada Huang", email: "", title: "", role: "", photo: "" },
    {
      id: "t2",
      name: "Sam Price",
      email: "sam.price@school.example",
      title: "",
      role: "",
      photo: "",
    },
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

test("with no personal contacts, the family accounts are the contacts; only a real address is an email", () => {
  const { student } = r.parseStudent(studentResult());
  assert.deepEqual(plain(student.contacts), [
    {
      id: "f1",
      accountId: "f1",
      name: "Tendai Moyo",
      relationship: "",
      email: "tendai@home.example",
      phones: [],
    },
    {
      id: "f2",
      accountId: "f2",
      name: "Rudo Moyo",
      relationship: "",
      email: "",
      phones: [],
    },
  ]);
  assert.deepEqual(plain(student.familyAccounts), []);
});

test("personal contacts: relationship and phones, matched to their family account for messaging", () => {
  const out = plain(
    r.contactsOf(
      [
        {
          id: "pc1",
          firstName: "Tendai",
          lastName: "Moyo",
          email: "TENDAI@home.example",
          phoneNumber: " +263 77 123 4567 ",
          secondPhoneNumber: "",
          thirdPhoneNumber: null,
          relationship: "Mother",
        },
        {
          id: "pc2",
          firstName: "Farai",
          middleName: "T",
          lastName: "Moyo",
          email: null,
          phoneNumber: "+263 71 765 4321",
          secondPhoneNumber: "024 2 123456",
          relationship: "Uncle",
        },
      ],
      [
        {
          id: "9101",
          firstName: "Tendai",
          lastName: "Moyo",
          email: "tendai@home.example",
        },
        {
          id: "9102",
          firstName: "Rudo",
          lastName: "Moyo",
          email: null,
          phoneNumber: "0772 000 111",
        },
      ],
    ),
  );
  assert.deepEqual(out.contacts, [
    {
      id: "pc1",
      accountId: "9101",
      name: "Tendai Moyo",
      relationship: "Mother",
      email: "TENDAI@home.example",
      phones: ["+263 77 123 4567"],
    },
    {
      id: "pc2",
      accountId: "",
      name: "Farai T Moyo",
      relationship: "Uncle",
      email: "",
      phones: ["+263 71 765 4321", "024 2 123456"],
    },
  ]);
  assert.deepEqual(out.familyAccounts, [
    {
      id: "9102",
      accountId: "9102",
      name: "Rudo Moyo",
      relationship: "",
      email: "",
      phones: ["0772 000 111"],
    },
  ]);
});

test("the additional profile fields come back slot by slot, as text", () => {
  const res = studentResult();
  res.data.node.otherDetails = {
    firstNameLocale: "P-1",
    birthPlaceLocale: " Kudu ",
    dobLocale: 12,
    eighthAdditionalField: null,
  };
  assert.deepEqual(plain(r.parseStudent(res).student.additional), [
    "P-1",
    "",
    "Kudu",
    "12",
    "",
    "",
    "",
    "",
  ]);
  assert.match(
    r.studentQuery(),
    /otherDetails \{ firstNameLocale lastNameLocale birthPlaceLocale dobLocale religionLocale primaryNationalityLocale seventhAdditionalField eighthAdditionalField dob \}/,
  );
  assert.match(
    r.studentQuery(),
    /personalContacts \{ id firstName middleName lastName email phoneNumber secondPhoneNumber thirdPhoneNumber relationship \}/,
  );
});

test("a class carries its course, unless the course is named like the class", () => {
  const { classes } = r.parseStudent(studentResult());
  assert.equal(classes[0].course, "Accelerated Biology");
  assert.equal(classes[1].course, "");
  /* the parent course itself, whatever its name, for the class view */
  assert.equal(classes[0].parentCourse, "Accelerated Biology");
  assert.equal(classes[1].parentCourse, "Library");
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
  assert.match(query, /^query getCourseDetailsBatch\(\$c0: ID!, \$c1: ID!\)/);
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

test("a class's subjects and grades: their own query, ids as variables, names only", () => {
  const { query, variables } = r.detailsQuery(["111", "222"]);
  assert.match(query, /^query getCourseDetailsByIds\(\$c0: ID!, \$c1: ID!\)/);
  assert.doesNotMatch(query, /111|222|\bmutation\b/);
  /* never the teachers: a refusal here costs no class its teachers */
  assert.doesNotMatch(query, /collaborator|userMap|email/);
  assert.deepEqual(plain(variables), { c0: "111", c1: "222" });
  const byId = plain(
    r.parseDetails(
      {
        data: {
          c0: {
            id: "111",
            subjects: [
              { id: "s1", name: " Biology " },
              { id: "s2", name: "Biology" },
              { id: "s3", name: null },
              null,
            ],
            grades: [
              { id: "g1", name: "Grade 11" },
              { id: "g2", name: "Grade 12" },
            ],
          },
          c1: null,
        },
      },
      ["111", "222"],
    ),
  );
  assert.deepEqual(byId, {
    111: { subjects: ["Biology"], grades: ["Grade 11", "Grade 12"] },
    222: { subjects: [], grades: [] },
  });
  assert.deepEqual(plain(r.parseDetails(null, ["1"])), {
    1: { subjects: [], grades: [] },
  });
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

/* ------------------------------ the student now ------------------------------ */

test("the homeroom advisors: each once, with a real email only", () => {
  const list = plain(
    r.parseHomeroom({
      data: {
        node: {
          staffRelation: {
            totalCount: 3,
            edges: [
              {
                node: {
                  id: "5002",
                  firstName: "Ada",
                  lastName: "Huang",
                  email: "ada@school.example",
                  profileImage: "https://photos.example/ada.png",
                  designation: { id: "d1", title: "Counsellor" },
                  displayRole: "Grade 11 Advisor",
                },
              },
              {
                node: {
                  id: "5002",
                  firstName: "Ada",
                  lastName: "Huang",
                  email: "ada@school.example",
                },
              },
              {
                node: {
                  id: "5009",
                  firstName: "No",
                  lastName: "Mail",
                  email: "x",
                  /* only an https photo is ever kept */
                  profileImage: "http://photos.example/no.png",
                },
              },
              null,
            ],
          },
        },
      },
    }),
  );
  assert.deepEqual(list, [
    {
      id: "5002",
      name: "Ada Huang",
      email: "ada@school.example",
      title: "Grade 11 Advisor",
      role: "Counsellor",
      photo: "https://photos.example/ada.png",
    },
    {
      id: "5009",
      name: "No Mail",
      email: "",
      title: "",
      role: "",
      photo: "",
    },
  ]);
  assert.deepEqual(plain(r.parseHomeroom(null)), []);
});

test("the class query asks for staff emails, and nothing about rooms", () => {
  const { query } = r.classesQuery(["1"]);
  assert.ok(
    query.includes(
      "collaborator { edges { node { id firstName lastName email ... on Staff { designation { id title } displayRole } } } }",
    ),
  );
  assert.ok(
    query.includes(
      "user { id firstName lastName email ... on Staff { designation { id title } displayRole } }",
    ),
  );
  assert.doesNotMatch(query, /periodsV3/);
});

const slotV2 = (o) => ({
  date: "2026-10-01",
  isSelected: true,
  day: "D1",
  location: "",
  locationV2: null,
  teachers: [],
  teachersV2: [],
  ...o,
});

test("the student's day (Toddle's timetable): slots in time order, room, timetabled teachers, marks", () => {
  const day = plain(
    r.parseDay(
      {
        data: {
          node: {
            enrolledPeriodsV2: [
              slotV2({
                timetableSlotId: "s3",
                startTime: "11:30:00",
                endTime: "12:50:00",
                period: {
                  id: "p3",
                  label: "Block 3",
                  startTime: null,
                  endTime: null,
                },
                course: { id: "7004", title: "Chemistry 1" },
                location: "old room",
                locationV2: { id: "l2", label: "Lab 2" },
                teachers: [
                  {
                    id: "5004",
                    firstName: "Ian",
                    lastName: "Page",
                    email: "ian@school.example",
                    profileImage: "https://photos.example/ian.png",
                    designation: { id: "d1", title: "Teacher" },
                    displayRole: " Head of Science ",
                  },
                ],
              }),
              slotV2({
                timetableSlotId: "s1",
                startTime: "08:30:00",
                endTime: "09:50:00",
                period: { id: "p1", label: "Block 1" },
                course: { id: "7001", title: "Biology 1" },
                location: "Room 4",
                teachersV2: [
                  {
                    staff: {
                      id: "5003",
                      firstName: "Sam",
                      lastName: "Price",
                      email: "",
                      designation: null,
                      displayRole: "Teacher",
                    },
                    type: "PRIMARY",
                  },
                ],
              }),
              slotV2({
                timetableSlotId: "sx",
                isSelected: false,
                period: { id: "p9" },
              }),
              slotV2({
                timetableSlotId: "sy",
                date: "2026-10-02",
                period: { id: "p8" },
              }),
            ],
            attendanceV2: {
              edges: [
                {
                  node: {
                    date: "2026-10-01",
                    period: { id: "p1" },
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
              ],
            },
          },
        },
      },
      "2026-10-01",
      false,
    ),
  );
  assert.deepEqual(day.slots, [
    {
      id: "s1",
      periodId: "p1",
      label: "Block 1",
      start: 510,
      end: 590,
      course: { id: "7001", title: "Biology 1" },
      room: "Room 4",
      teachers: [
        {
          id: "5003",
          name: "Sam Price",
          email: "",
          title: "Teacher",
          role: "",
          photo: "",
        },
      ],
    },
    {
      id: "s3",
      periodId: "p3",
      label: "Block 3",
      start: 690,
      end: 770,
      course: { id: "7004", title: "Chemistry 1" },
      room: "Lab 2",
      teachers: [
        {
          id: "5004",
          name: "Ian Page",
          email: "ian@school.example",
          title: "Head of Science",
          /* their designation, and the photo the timetable gave */
          role: "Teacher",
          photo: "https://photos.example/ian.png",
        },
      ],
    },
  ]);
  assert.deepEqual(day.marks, {
    p1: { label: "Present", abbreviation: "P", color: "#16a34a" },
  });
  assert.deepEqual(plain(r.parseDay(null, "2026-10-01")), {
    slots: [],
    marks: {},
    byCourse: {},
    daily: null,
  });
});

test("the newer timetable (V3): the same slots, teachers as { staff, type }", () => {
  const day = plain(
    r.parseDay(
      {
        data: {
          node: {
            enrolledPeriodsV3: [
              {
                date: "2026-10-01",
                isSelected: true,
                timetableSlotId: "s1",
                startTime: "08:30:00",
                endTime: "09:50:00",
                period: { id: "p1", label: "Block 1" },
                course: { id: "7001", title: "Biology 1" },
                location: null,
                locationV2: { id: "l", label: "Room 4" },
                teachers: [
                  {
                    staff: {
                      id: "5003",
                      firstName: "Sam",
                      lastName: "Price",
                      email: "sam@school.example",
                    },
                    type: "PRIMARY",
                  },
                ],
              },
            ],
          },
        },
      },
      "2026-10-01",
      true,
    ),
  );
  assert.deepEqual(day.slots, [
    {
      id: "s1",
      periodId: "p1",
      label: "Block 1",
      start: 510,
      end: 590,
      course: { id: "7001", title: "Biology 1" },
      room: "Room 4",
      teachers: [
        {
          id: "5003",
          name: "Sam Price",
          email: "sam@school.example",
          title: "",
          role: "",
          photo: "",
        },
      ],
    },
  ]);
});

test("the day queries are read-only, one per timetable model", () => {
  const q = ctx.window.TEEQueries;
  for (const v3 of [false, true]) {
    assert.doesNotMatch(q.studentDay(v3), /\bmutation\b/);
    assert.match(q.studentDay(v3), /attendanceV2\(filters: \$att\)/);
  }
  assert.match(q.studentDay(false), /enrolledPeriodsV2\(filters: \$per\)/);
  assert.match(q.studentDay(true), /enrolledPeriodsV3\(filters: \$per\)/);
});

test("the date of birth is kept, for the age", () => {
  const res = studentResult();
  res.data.node.otherDetails = { dob: " 2010-03-04 " };
  assert.equal(r.parseStudent(res).student.dob, "2010-03-04");
  assert.equal(r.parseStudent(studentResult()).student.dob, "");
});

test("a student's flags: newest first, text only", () => {
  const list = plain(
    r.parseAlerts({
      data: {
        node: {
          alerts: {
            edges: [
              {
                node: {
                  id: "a1",
                  title: "Old",
                  description: " d ",
                  createdAt: "2026-01-01T00:00:00Z",
                  alertType: { id: "t", name: "Medical", icon: "x" },
                },
              },
              {
                node: {
                  id: "a2",
                  title: "New",
                  description: null,
                  createdAt: "2026-09-01T00:00:00Z",
                  alertType: null,
                },
              },
              null,
            ],
          },
        },
      },
    }),
  );
  assert.deepEqual(list, [
    {
      id: "a2",
      title: "New",
      description: "",
      type: "",
      createdAt: "2026-09-01T00:00:00Z",
    },
    {
      id: "a1",
      title: "Old",
      description: "d",
      type: "Medical",
      createdAt: "2026-01-01T00:00:00Z",
    },
  ]);
  assert.deepEqual(plain(r.parseAlerts(null)), []);
});

test("the day's own mark: the homeroom one; none when there is none", () => {
  const day = plain(
    r.parseDay(
      {
        data: {
          node: {
            enrolledPeriodsV2: [],
            attendanceV2: {
              edges: [
                {
                  node: {
                    date: "2026-10-01",
                    period: { id: "p1" },
                    course: { id: "7001" },
                    isHomeroomAttendance: false,
                    value: {
                      id: "t",
                      label: "Tardy",
                      abbreviation: "T",
                      color: "#f59e0b",
                      attendanceCategory: {
                        id: "ct",
                        color: "var(--orange-600)",
                      },
                    },
                  },
                },
              ],
            },
            daily: {
              edges: [
                {
                  node: {
                    date: "2026-10-01",
                    isHomeroomAttendance: true,
                    value: {
                      id: "p",
                      label: "Present",
                      abbreviation: "P",
                      color: "#016273",
                      attendanceCategory: {
                        id: "cp",
                        color: "var(--teal-600)",
                      },
                    },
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
  assert.deepEqual(day.daily, {
    label: "Present",
    abbreviation: "P",
    color: "var(--teal-600)", // the category's, as Toddle draws it
  });
  assert.deepEqual(day.byCourse, {
    7001: { label: "Tardy", abbreviation: "T", color: "var(--orange-600)" },
  });
  assert.equal(
    plain(
      r.parseDay({ data: { node: { daily: { edges: [] } } } }, "2026-10-01"),
    ).daily,
    null,
  );
});

test("a teacher's classes: id, title and course, each once, nothing else", () => {
  const list = r.parseStaffClasses({
    data: {
      node: {
        id: "5004",
        courses: [
          {
            id: 7004,
            title: "Chemistry 1",
            learningCourse: { id: "l1", title: "Chemistry" },
          },
          { id: "7005", title: "Physics 2", learningCourse: null, secret: "x" },
          { id: "7004", title: "Chemistry 1 again" },
          null,
          { title: "no id" },
        ],
      },
    },
  });
  assert.deepEqual(plain(list), [
    { id: "7004", title: "Chemistry 1", course: "Chemistry" },
    { id: "7005", title: "Physics 2", course: "" },
  ]);
  assert.deepEqual(plain(r.parseStaffClasses({ data: { node: null } })), []);
  assert.deepEqual(plain(r.parseStaffClasses(null)), []);
});

test("a class list: name and a real email only, each student once, by last name", () => {
  const list = r.parseClassStudents({
    data: {
      node: {
        id: "7004",
        students: [
          {
            id: "s2",
            firstName: "Zoe",
            lastName: "Banda",
            email: "zoe.banda@school.example",
            phoneNumber: "1",
          },
          {
            id: "s1",
            firstName: "Alexander",
            preferredName: "Alex",
            lastName: "Moyo",
            email: "x@y.co?bcc=evil@e.example",
          },
          {
            id: "s3",
            firstName: "Ana",
            lastName: "Banda",
            email: " ana.banda@school.example ",
          },
          { id: "s2", firstName: "Zoe", lastName: "Banda" },
          null,
        ],
      },
    },
  });
  assert.deepEqual(plain(list), [
    { id: "s3", name: "Ana Banda", email: "ana.banda@school.example" },
    { id: "s2", name: "Zoe Banda", email: "zoe.banda@school.example" },
    { id: "s1", name: "Alex Moyo", email: "" },
  ]);
  /* a connection (edges) is read the same way */
  assert.deepEqual(
    plain(
      r.parseClassStudents({
        data: {
          node: {
            students: {
              edges: [{ node: { id: "s9", firstName: "Tari", lastName: "N" } }],
            },
          },
        },
      }),
    ),
    [{ id: "s9", name: "Tari N", email: "" }],
  );
});

test("the student's week: each date's slots in time order, keyed by date; a date with none left out", () => {
  const slot = (date, id, start, cid, room) =>
    slotV2({
      date,
      timetableSlotId: id,
      startTime: start + ":00",
      endTime: null,
      period: {
        id: "p" + id,
        label: "Block " + id,
        startTime: null,
        endTime: null,
      },
      course: { id: cid, title: "Class " + cid },
      locationV2: { id: "l", label: room },
    });
  const week = plain(
    r.parseWeek(
      {
        data: {
          node: {
            enrolledPeriodsV2: [
              slot("2026-12-01", "2", "10:00", "7002", "Room 2"),
              slot("2026-11-30", "1", "08:30", "7001", "Room 4"),
              slot("2026-12-01", "1", "08:30", "7001", "Room 4"),
              {
                ...slot("2026-12-02", "3", "09:00", "7003", "Lab"),
                isSelected: false,
              },
              slot("not a date", "4", "09:00", "7004", "Hall"),
            ],
          },
        },
      },
      false,
    ),
  );
  assert.deepEqual(Object.keys(week), ["2026-11-30", "2026-12-01"]);
  assert.deepEqual(
    week["2026-12-01"].map((s) => [s.label, s.course.id, s.room]),
    [
      ["Block 1", "7001", "Room 4"],
      ["Block 2", "7002", "Room 2"],
    ],
  );
  assert.deepEqual(plain(r.parseWeek(null, true)), {});
});

test("a class's course, as Toddle answers it: a list of learning courses", () => {
  /* a live gradebook, 9 December 2026: learningCourse: [{ id, title }] */
  const c = r.classEntry({
    id: "4094",
    title: "eSport 01",
    learningCourse: [{ id: "4093", title: "HS Mock Class" }],
  });
  assert.equal(c.parentCourse, "HS Mock Class");
  assert.equal(c.course, "HS Mock Class");
  const list = r.parseStaffClasses({
    data: {
      node: {
        courses: [
          {
            id: "4094",
            title: "eSport 01",
            learningCourse: [{ id: "4093", title: "HS Mock Class" }],
          },
          { id: "4095", title: "Empty", learningCourse: [] },
        ],
      },
    },
  });
  assert.deepEqual(plain(list), [
    { id: "4094", title: "eSport 01", course: "HS Mock Class" },
    { id: "4095", title: "Empty", course: "" },
  ]);
});

test("a staff member's own record: as a teacher anywhere, with their subjects", () => {
  /* the fields a live Toddle answered, 10 December 2026 */
  const p = r.parseStaffProfile({
    data: {
      node: {
        id: "3101",
        firstName: "Anthony",
        lastName: "Poullard",
        preferredName: "Tony",
        email: " apoullard@school.example ",
        profileImage: "https://cloud.toddleapp.com/p/a.jpg",
        designation: { id: "1", title: "Teacher" },
        displayRole: "Head of Science",
        subjects: [
          { name: "Advisory" },
          { name: "Advisory" },
          { name: " " },
          null,
        ],
      },
    },
  });
  assert.deepEqual(plain(p), {
    id: "3101",
    name: "Tony Poullard",
    email: "apoullard@school.example",
    title: "Head of Science",
    role: "Teacher",
    photo: "https://cloud.toddleapp.com/p/a.jpg",
    subjects: ["Advisory"],
  });
  assert.equal(r.parseStaffProfile({ data: { node: null } }), null);
  assert.equal(r.parseStaffProfile(null), null);
});
