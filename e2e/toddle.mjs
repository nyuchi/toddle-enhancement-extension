/**
 * A stand-in Toddle for end-to-end tests: pages served at Toddle's real
 * addresses (so the extension's content scripts inject exactly as they do on
 * web.toddleapp.com) and a GraphQL API at a regional *.toddleapp.com host.
 *
 * Every name, id and address here is made up.
 *
 * The pages copy the parts of Toddle the extension relies on — class names,
 * data-test-ids, aria-labels, React keys on header cells, hover-to-open
 * popovers, radios without a shared name — and nothing else. The API answers
 * like Toddle's: it returns a field only when the query asks for it, so the
 * extension's own additions to Toddle's queries are really exercised.
 */

export const ORIGIN = "https://web.toddleapp.com";
export const API =
  "https://ap-southeast-1-production-apis.toddleapp.com/graphql";
export const ME = "5001"; // the teacher signed in
export const AY = "9001"; // the academic year

/* ------------------------------ the data ------------------------------ */

const staff = {
  5001: {
    id: "5001",
    firstName: "Tari",
    lastName: "Teacher",
    email: "tari.teacher@school.example",
    /* the Display Title is displayRole; designation only the generic type */
    designation: { id: "des-5001", title: "Teacher" },
    displayRole: "Grade 11 Coordinator",
  },
  5002: {
    id: "5002",
    firstName: "Ada",
    lastName: "Huang",
    email: "ada.huang@school.example",
    /* the Display Title is displayRole; designation only the generic type */
    designation: null,
    displayRole: "Teacher",
  },
  5003: {
    id: "5003",
    firstName: "Sam",
    lastName: "Price",
    email: "sam.price@school.example",
    /* the Display Title is displayRole; designation only the generic type */
    designation: { id: "des-5003", title: "Teacher" },
    displayRole: "Biology Teacher",
  },
  5004: {
    id: "5004",
    firstName: "Ian",
    lastName: "Page",
    email: "ian.page@school.example",
    /* the Display Title is displayRole; designation only the generic type */
    designation: { id: "des-5004", title: "Teacher" },
    displayRole: "Head of Science",
  },
  /* a 40-character address: it must not break mid-word in the sidebar */
  5005: {
    id: "5005",
    firstName: "Amara",
    lastName: "Duarte",
    email: "amara.duarte-whitfield@riverside.example",
    designation: { id: "des-5005", title: "Teacher" },
    displayRole: "English Teacher",
  },
};

/* classes: who teaches them, and who is ticked primary */
export const classes = {
  7001: {
    id: "7001",
    title: "Biology 1",
    course: "Biology",
    teachers: ["5002", "5003"],
    primary: ["5003"],
    room: "Room 4",
    subjects: ["Biology"],
    grades: ["Grade 11"],
  },
  7002: {
    id: "7002",
    title: "Biology 2",
    course: "Biology",
    teachers: ["5003", "5001"],
    primary: ["5001"],
    room: "Room 12",
  },
  7003: {
    id: "7003",
    title: "Physics 1",
    course: "Physics",
    teachers: ["5004"],
    primary: [],
  },
  7004: {
    id: "7004",
    title: "Chemistry 1",
    course: "Chemistry",
    teachers: ["5004", "5001"],
    primary: ["5004"],
    /* the room is the timetable slot's location */
    room: "Lab 2",
    /* a class's subjects and grades (getCourseDetailsByIds) */
    subjects: ["Chemistry"],
    grades: ["Grade 11", "Grade 12"],
  },
  /* As ELA on live Toddle: both teachers come back linked as primary. The
     sidebar marks one Primary at most, never both. */
  7005: {
    id: "7005",
    title: "ELA 1",
    course: "English Language Arts",
    teachers: ["5005", "5003"],
    primary: ["5005", "5003"],
  },
};
const courses = [
  { id: "6001", title: "Biology", mapped: false, classes: ["7001", "7002"] },
  { id: "6002", title: "Physics", mapped: false, classes: ["7003"] },
  { id: "6003", title: "Chemistry", mapped: true, classes: ["7004"] },
];

export const students = {
  8001: {
    id: "8001",
    firstName: "Alex",
    lastName: "Moyo",
    email: "alex.moyo@school.example",
    sourceId: "S-1001",
    enrollmentDate: "2024-08-12T00:00:00.000Z",
    /* As on real Toddle: "grades"/allGrades come back as the whole division
       (a high school's 9-12) whatever the student's year; the student's own
       grade is their year group's. */
    grades: ["Grade 9", "Grade 10", "Grade 11", "Grade 12"],
    yearGroup: { name: "Class of 2028", grade: "Grade 11" },
    family: [
      {
        id: "9101",
        firstName: "Tendai",
        lastName: "Moyo",
        email: "tendai.moyo@home.example",
      },
      { id: "9102", firstName: "Rudo", lastName: "Moyo", email: null },
    ],
    /* the profile's contact information: Tendai is also a family account
       (same email); Farai is not; Rudo is an account with no contact */
    contacts: [
      {
        id: "pc1",
        firstName: "Tendai",
        middleName: null,
        lastName: "Moyo",
        email: "tendai.moyo@home.example",
        phoneNumber: "+263 77 123 4567",
        secondPhoneNumber: null,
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
        thirdPhoneNumber: null,
        relationship: "Uncle",
      },
    ],
    /* the school's additional fields: slot 2 a phone (never shown), slot 3
       the student group, slot 4 the room number */
    otherDetails: {
      firstNameLocale: "P-0001",
      lastNameLocale: "+263 77 000 0000",
      birthPlaceLocale: "Kudu",
      dobLocale: "B12",
      religionLocale: null,
      primaryNationalityLocale: null,
      seventhAdditionalField: null,
      eighthAdditionalField: null,
      dob: "2010-03-04",
    },
    homeroom: ["5002"],
    classes: ["7001", "7004"],
    alerts: [{ id: "al1", title: "Medical: test allergy" }],
  },
  8002: {
    id: "8002",
    firstName: "Bo",
    lastName: "Chen",
    email: "bo.chen@school.example",
    sourceId: "S-1002",
    enrollmentDate: "2023-08-14T00:00:00.000Z",
    grades: ["Grade 10"],
    family: [],
    homeroom: ["5005"],
    classes: ["7002", "7005"],
    /* a flag too: concealing and showing one student's flags is only
       tested where another student has some */
    alerts: [{ id: "al2", title: "Learning: extra time" }],
  },
};

/* The school day's blocks, as the Attendance dashboard's headers show them,
   and each student's class in each (the stand-in's timetable is the same
   every day). Advisory has no times, as on Toddle. */
export const blocks = [
  {
    id: "p1",
    label: "Block 1",
    time: "8:30 - 9:50 am",
    start: "08:30",
    end: "09:50",
  },
  {
    id: "p2",
    label: "Block 2",
    time: "10:00 - 11:20 am",
    start: "10:00",
    end: "11:20",
  },
  {
    id: "p3",
    label: "Block 3",
    time: "11:30 - 12:50 pm",
    start: "11:30",
    end: "12:50",
  },
  {
    id: "p4",
    label: "Block 4",
    time: "1:30 – 2:50 pm",
    start: "13:30",
    end: "14:50",
  },
  { id: "pa", label: "Advisory", time: "", start: null, end: null },
];
/* The Excusals tab's lists (every name and value made up). Each excusal
   as getOrganizationAttendanceExcusal returns it; the periods' own times
   are wrong on purpose (07:00 for Block 1), as they were seen to be on
   Toddle: the day's timetable is what the extension shows. Fixed dates:
   2026-10-09 is a Friday, so the 9th to the 12th is 2 school days. */
const exPeriod = (id, abbreviation) => {
  const b = blocks.find((x) => x.id === id);
  const n = blocks.indexOf(b);
  const hh = (m) =>
    String(7 + Math.floor(m / 60)).padStart(2, "0") +
    ":" +
    String(m % 60).padStart(2, "0");
  return {
    id,
    label: b.label,
    abbreviation,
    startTime: hh(n * 30),
    endTime: hh(n * 30 + 30),
  };
};
const exStudent = (id, firstName, lastName, yearGroup) => ({
  id,
  firstName,
  middleName: null,
  lastName,
  preferredName: null,
  prefix: null,
  suffix: null,
  pronouns: null,
  type: "STUDENT",
  sourceId: "S-" + id,
  yearGroup,
  courses: [{ id: "7001", title: "Biology 1", primaryGrade: { id: "g" } }],
  alertTypes: [],
});
const ALEX_EX = exStudent("8001", "Alex", "Moyo", {
  id: "yg-8001",
  name: "Class of 2028",
  grade: { id: "gr-8001" },
});
const BO_EX = exStudent("8002", "Bo", "Chen", {
  id: "yg-8002",
  name: "Class of 2029",
  grade: { id: "gr-8002" },
});
const THREE_EX = exStudent("8003", "Student", "Three", {
  id: "yg-8003",
  name: "Class of 2027",
  grade: { id: "gr-8003" },
});
const exc = (
  id,
  student,
  durationType,
  startDate,
  endDate,
  reason,
  periods = [],
  status = "APPROVED",
) => ({
  id,
  durationType,
  startDate,
  endDate,
  reason,
  status,
  createdAt: "2026-10-01T08:00:00.000Z",
  student,
  attendanceOption: {
    id: "ao1",
    label: "Excused",
    abbreviation: "EX",
    color: "var(--teal-600)",
    sendSMS: false,
  },
  createdBy: {
    id: "5001",
    firstName: "Tari",
    lastName: "Teacher",
    middleName: null,
    type: "STAFF",
  },
  periods,
  conversation: { id: "cv-" + id, unreadMessageCount: 0 },
});
export const excusalLists = {
  new: [
    exc(
      "ex-n1",
      ALEX_EX,
      "PARTIAL_DAY",
      "2026-10-06",
      "2026-10-06",
      "Appointment",
      [exPeriod("p2", "P2"), exPeriod("p1", "P1")],
    ),
    exc("ex-n2", BO_EX, "SINGLE_DAY", "2026-10-07", "2026-10-07", "Illness"),
  ],
  upcoming: [
    exc(
      "ex-u1",
      ALEX_EX,
      "PARTIAL_DAY",
      "2026-10-20",
      "2026-10-20",
      "Music exam",
      [exPeriod("p4", "P4"), exPeriod("p1", "P1")],
    ),
  ],
  ongoing: [
    exc(
      "ex-o1",
      THREE_EX,
      "MULTIPLE_DAYS",
      "2026-10-09",
      "2026-10-12",
      "Family event",
    ),
  ],
  marked: Array.from({ length: 60 }, (_, i) =>
    exc(
      "ex-m" + (i + 1),
      exStudent(
        String(8500 + i),
        "Student",
        "M" + String(i + 1).padStart(2, "0"),
        { id: "yg-8001", name: "Class of 2028", grade: { id: "gr-8001" } },
      ),
      "SINGLE_DAY",
      "2026-09-" + String((i % 28) + 1).padStart(2, "0"),
      "2026-09-" + String((i % 28) + 1).padStart(2, "0"),
      "Illness",
    ),
  ),
  rejected: [
    exc(
      "ex-r1",
      BO_EX,
      "PARTIAL_DAY",
      "2026-10-08",
      "2026-10-08",
      "Late request",
      [exPeriod("p3", "P3")],
      "REJECTED",
    ),
  ],
};
const EXCUSAL_PAGE = 30;

/* Alex's Block 1 is marked that day; nothing else is yet. */
const PRESENT = {
  id: "present",
  label: "Present",
  abbreviation: "P",
  /* a decoy: Toddle colours a code's chip by its category, not this */
  color: "#016273",
  attendanceCategory: { id: "cat-present", color: "var(--teal-600)" },
};
const timetable = {
  8001: { p1: "7001", p3: "7004" },
  8002: { p3: "7002" },
};

/* the gradebook: an essay with two tools plus learning goals; a worksheet */
/* Gradebook writes (issue 208): with numericIds on, assessment 4001 is
   answered with digit ids, as live Toddle's are (the extension's write
   gate takes nothing else); every write the extension sends is kept in
   `writes`. Off for every other test. */
export const standIn = { numericIds: false, writes: [], saved: new Map() };

/** What the extension saved for one student's copy of an assessment, as
    Toddle keeps it: a later read shows it (issue 210, the read before a
    save), one entry per tool. */
function savedFor(parentId) {
  const byTool = new Map();
  for (const [k, columnId] of standIn.saved) {
    const [p, toolId, rowId] = k.split("|");
    if (p !== parentId) continue;
    if (!byTool.has(toolId)) byTool.set(toolId, []);
    byTool.get(toolId).push({
      id: "saved-" + rowId,
      rowId,
      columnId,
      subjectiveResponse: null,
      isDeleted: false,
    });
  }
  return [...byTool].map(([toolId, toolResponses]) => ({
    id: "saved-" + toolId,
    toolId,
    toolResponses,
  }));
}
const numbered = new Map();
/** A stand-in id as a digit id, the same one every time. */
function nid(v) {
  if (!standIn.numericIds || v == null) return v;
  const k = String(v);
  if (/^\d+$/.test(k)) return k;
  if (!numbered.has(k)) numbered.set(k, String(910000 + numbered.size));
  return numbered.get(k);
}

export const assignments = [
  {
    id: "4001",
    title: "Essay",
    type: "SA",
    tools: [
      { id: "71_RUBRIC", type: "STANDARD_BASED_RUBRIC", itemId: "71" },
      { id: "72_CHECKLIST", type: "CHECKLIST", itemId: "72" },
    ],
    learningGoals: true,
  },
  {
    id: "4002",
    title: "Lab worksheet",
    type: "worksheet",
    tools: [{ id: "73_SCORE", type: "SCORE", itemId: "73" }],
    learningGoals: false,
  },
  {
    id: "4003",
    title: "Field trip",
    type: "le",
    tools: [{ id: "74_CHECKLIST", type: "CHECKLIST", itemId: "74" }],
    learningGoals: false,
  },
  {
    id: "4004",
    title: "Quiz",
    type: "FA",
    tools: [{ id: "75_SCORE", type: "SCORE", itemId: "75" }],
    learningGoals: false,
  },
];

/* ------------------------------ the API ------------------------------ */

const person = (u) => ({ ...u, __typename: "Staff" });
const asks = (query, field) => new RegExp(`\\b${field}\\b`).test(query);

function classNode(c, query) {
  const node = {
    id: c.id,
    title: c.title,
    isArchived: false,
    __typename: "Course",
  };
  if (asks(query, "learningCourse"))
    node.learningCourse = { id: "lc" + c.id, title: c.course };
  if (asks(query, "collaborator"))
    node.collaborator = {
      edges: c.teachers.map((t) => ({ node: person(staff[t]) })),
    };
  if (asks(query, "userMap"))
    node.userMap = {
      edges: c.teachers.map((t) => ({
        node: {
          isRemovedFromClass: false,
          entities: c.primary.includes(t)
            ? [{ entityType: "LEARNING_COURSE", user: person(staff[t]) }]
            : [],
        },
      })),
    };
  return node;
}

const GRADE_COLOURS = ["#E53935", "#FDD835", "#1B5E20"];

function gradebookAssessment(a) {
  const tools = a.tools.map((t) => {
    let item = { id: t.itemId };
    if (t.type === "STANDARD_BASED_RUBRIC")
      item = {
        id: t.itemId,
        label: "Essay rubric",
        __typename: "StandardRubric",
        gradeScale: { id: nid("scale1") },
        standardRubricCriterias: [1, 2].map((n) => ({
          id: nid(`${t.itemId}-c${n}`),
          label: `(ARG.${n}) Argument ${n}`,
          displaySequence: n,
          standard: {
            id: nid(`st${n}`),
            label: `(ARG.${n}) Argument ${n}`,
            code: `ARG.${n}`,
          },
          standardRubricDescriptors: [1, 2, 3].map((d) => ({
            id: nid(`${t.itemId}-c${n}-d${d}`),
            label: `Level ${d}`,
            description: "",
            displaySequence: d,
            score: d,
            /* each level's colour, as the school set it on its grade
               scale in Toddle; the extension never picks one */
            gradeScaleValue: {
              id: nid(`g${d}`),
              label: `Level ${d}`,
              abbreviation: `L${d}`,
              color: GRADE_COLOURS[d - 1],
            },
          })),
        })),
      };
    if (t.type === "CHECKLIST")
      item = {
        id: t.itemId,
        title: "Checklist",
        __typename: "Checklist",
        checklistItems: [1, 2].map((n) => ({
          id: `${t.itemId}-i${n}`,
          label: `Step ${n}`,
          displaySequence: n,
        })),
        checklistOptionItems: [
          { id: `${t.itemId}-y`, label: "Yes", displaySequence: 1 },
          { id: `${t.itemId}-n`, label: "No", displaySequence: 2 },
        ],
      };
    if (t.type === "SCORE")
      item = {
        id: t.itemId,
        __typename: "ScoreAssessmentTool",
        scoreToolData: { id: "sd" + t.itemId, maxScore: 10 },
      };
    return {
      node: { id: t.id, assessmentToolType: t.type, assessmentToolItem: item },
    };
  });
  return {
    data: {
      node: {
        id: a.id,
        contentType: "ASSESSMENT",
        __typename: "Assignment",
        content: {
          id: "ct" + a.id,
          __typename: "Assessment",
          title: { id: "t" + a.id, value: a.title },
          assessmentType: { id: "at" + a.id, value: a.type },
          isLearningGoalsEvaluationEnabled: a.learningGoals,
          fields: a.learningGoals
            ? [
                {
                  id: "fld",
                  uid: "learningStandardUBD",
                  resolvedMinimalTree: {
                    id: "rt",
                    type: "x",
                    __typename: "ResolvedFieldPlannerElementSet",
                    nodes: [
                      {
                        id: "lg1",
                        label: "(LG.1) Explains",
                        code: "LG.1",
                        displaySequence: 1,
                        type: "x",
                      },
                    ],
                  },
                },
              ]
            : [],
          assessmentTools: { edges: tools },
        },
        assignedStudents: Object.values(students).map((s) => ({
          id: nid("as" + s.id),
          status: "PENDING",
          isSubmitted: false,
          isEvaluated: false,
          student: {
            id: s.id,
            firstName: s.firstName,
            lastName: s.lastName,
            email: s.email,
            sourceId: s.sourceId,
          },
          /* one mark: the first student, Level 3 on the Essay rubric's
             first criterion */
          toolResponses: [
            ...(a.id === "4001" && s === Object.values(students)[0]
              ? [
                  {
                    id: "tr1",
                    toolId: "71",
                    toolType: "STANDARD_BASED_RUBRIC",
                    toolResponses: [
                      {
                        id: "r1",
                        rowId: nid("71-c1"),
                        columnId: nid("71-c1-d3"),
                        subjectiveResponse: null,
                        isDeleted: false,
                      },
                    ],
                  },
                ]
              : []),
            ...savedFor(nid("as" + s.id)),
          ],
          ibPYPElementRatings: [],
          elementRemarks: [],
        })),
      },
    },
  };
}

/** Answer one GraphQL operation as Toddle would. */
/* The few schema rules of Toddle's that the stand-in's answers would
   otherwise hide (each found the hard way, on live Toddle):
   - `user` in a userMap entity is the User interface: `designation` exists
     only on Staff, so it must sit in `... on Staff { }`;
   - staffRelation's `relation` is a String: a quoted value, not an enum.
   A query that breaks one gets Toddle's own error, and no data. */
function selectionsAfter(q, field) {
  const out = [];
  const re = new RegExp(`\\b${field}\\s*(\\([^)]*\\))?\\s*\\{`, "g");
  let m;
  while ((m = re.exec(q))) {
    let depth = 1,
      i = m.index + m[0].length,
      top = "";
    for (; i < q.length && depth; i++) {
      const c = q[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (depth === 1) top += c;
    }
    out.push(top);
  }
  return out;
}
export function schemaErrors(query) {
  const q = String(query || "");
  const errors = [];
  /* user (and a collaborator's node) are Users: designation and
     displayRole are Staff's */
  for (const top of [
    ...selectionsAfter(q, "user"),
    ...selectionsAfter(q, "node"),
  ])
    for (const f of ["designation", "displayRole"])
      if (new RegExp(`\\b${f}\\b`).test(top))
        errors.push(
          `Cannot query field "${f}" on type "User". Did you mean to use an inline fragment on "Staff"?`,
        );
  /* academicYearIds takes a list */
  for (const m of q.matchAll(/\bacademicYearIds\s*:\s*\$(\w+)/g)) {
    if (new RegExp(`\\$${m[1]}\\s*:\\s*ID!`).test(q))
      errors.push(
        `Variable "$${m[1]}" of type "ID!" used in position expecting type "[ID!]"`,
      );
  }
  for (const m of q.matchAll(/\bstaffRelation\s*\(([^)]*)\)/g)) {
    const rel = m[1].match(/\brelation\s*:\s*([^,}\s]+)/);
    if (rel && !/^"[^"]*"$/.test(rel[1]))
      errors.push(`String cannot represent a non string value: ${rel[1]}`);
  }
  return errors;
}

export function answer(op) {
  const q = op.query || "";
  const v = op.variables || {};
  const broken = schemaErrors(q);
  if (broken.length) return { errors: broken.map((message) => ({ message })) };
  switch (op.operationName) {
    case "getCoursesFeed": {
      const mine = v.filters && v.filters.fetchOnlyMappedLearningCourses;
      const list = courses.filter((c) => !mine || c.mapped);
      return {
        data: {
          node: {
            id: "org",
            __typename: "Organization",
            learningCourses: {
              edges: list.map((c) => ({
                node: {
                  id: c.id,
                  title: c.title,
                  __typename: "LearningCourse",
                  classes: c.classes.map((id) => classNode(classes[id], q)),
                },
              })),
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      };
    }
    case "getUserAccessPointDetails": {
      const s = students[v.id];
      return {
        data: {
          node: s && {
            id: s.id,
            firstName: s.firstName,
            lastName: s.lastName,
            type: "STUDENT",
            allGrades: s.grades.map((g, i) => ({ id: "g" + i, name: g })),
            familyMembers: s.family.map((f) => ({
              id: f.id,
              firstName: f.firstName,
              lastName: f.lastName,
            })),
          },
        },
      };
    }
    case "getStudentDetails": {
      const s = students[v.id];
      if (!s) return { data: { node: null } };
      return {
        data: {
          node: {
            id: s.id,
            firstName: s.firstName,
            lastName: s.lastName,
            preferredName: null,
            email: s.email,
            sourceId: s.sourceId,
            profileImage: null,
            enrollmentDate: s.enrollmentDate,
            ...(asks(q, "allGrades")
              ? {
                  allGrades: s.grades.map((g, i) => ({ id: "g" + i, name: g })),
                }
              : {}),
            ...(asks(q, "yearGroup")
              ? {
                  yearGroup: s.yearGroup
                    ? {
                        id: "yg-" + s.id,
                        name: s.yearGroup.name,
                        grade: { id: "gr-" + s.id, name: s.yearGroup.grade },
                      }
                    : null,
                }
              : {}),
            familyMembers: s.family.map((f) => ({
              ...f,
              preferredName: null,
              phoneNumber: null,
            })),
            ...(asks(q, "personalContacts")
              ? { personalContacts: s.contacts || [] }
              : {}),
            ...(asks(q, "otherDetails")
              ? { otherDetails: s.otherDetails || null }
              : {}),
            courses: s.classes.map((id) => classNode(classes[id], q)),
          },
        },
      };
    }
    case "getStudentTabsAllAttendanceDetails": {
      const gradeName = /grade\s*\{[^}]*\bname\b/.test(q);
      const periodLabel =
        /enrolledPeriodsV2[^{]*\{\s*period\s*\{[^}]*\blabel\b/.test(q);
      const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
      return {
        data: {
          node: {
            id: v.id,
            students: {
              edges: Object.values(students).map((s) => ({
                node: {
                  id: s.id,
                  firstName: s.firstName,
                  lastName: s.lastName,
                  yearGroup: s.yearGroup
                    ? {
                        id: "yg-" + s.id,
                        name: s.yearGroup.name,
                        grade: {
                          id: "gr-" + s.id,
                          ...(gradeName ? { name: s.yearGroup.grade } : {}),
                          __typename: "Grade",
                        },
                        __typename: "YearGroup",
                      }
                    : null,
                  courses: s.classes.map((id) => ({
                    id,
                    title: classes[id].title,
                    primaryGrade: { id: "g" },
                  })),
                  enrolledPeriodsV2: Object.entries(timetable[s.id] || {}).map(
                    ([pid, cid]) => ({
                      period: {
                        id: pid,
                        ...(periodLabel ? { label: byId[pid].label } : {}),
                      },
                      day: "D1",
                      isSelected: true,
                      course: { id: cid, title: classes[cid].title },
                    }),
                  ),
                  /* Only Alex's Block 1 is taken so far that day. */
                  attendanceV2: {
                    edges:
                      s.id === "8001"
                        ? [
                            {
                              node: {
                                date: v.date,
                                period: { id: "p1", label: "Block 1" },
                                course: { id: "7001", title: "Biology 1" },
                                value: PRESENT,
                              },
                            },
                          ]
                        : [],
                  },
                },
              })),
            },
          },
        },
      };
    }
    case "getStudentAlerts": {
      const s = students[v.id];
      return {
        data: {
          node: s && {
            id: s.id,
            alerts: {
              edges: s.alerts.map((a, i) => ({
                node: {
                  id: a.id,
                  title: a.title,
                  description: "Carries an inhaler",
                  createdAt: "2026-0" + (i + 1) + "-01T00:00:00Z",
                  alertType: { id: "t" + i, name: "Medical", icon: "medical" },
                },
              })),
              pageInfo: { hasNextPage: false },
            },
          },
        },
      };
    }
    case "getStudentHomeroomAdvisors": {
      const s = students[v.id];
      return {
        data: {
          node: s && {
            id: s.id,
            staffRelation: {
              totalCount: (s.homeroom || []).length,
              edges: (s.homeroom || []).map((id) => ({
                node: { ...person(staff[id]), profileImage: null },
              })),
            },
          },
        },
      };
    }
    case "getStudentsTimetableSlots":
    case "getEnrolledPeriodsV3": {
      /* the week: each school day's slots, as the day's, no marks */
      const v3 = op.operationName === "getEnrolledPeriodsV3";
      const s = students[v.id];
      if (!s) return { data: { node: null } };
      const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
      const slots = [];
      const at = new Date(v.per.startDate + "T12:00:00");
      const end = new Date(v.per.endDate + "T12:00:00");
      for (; at <= end; at.setDate(at.getDate() + 1)) {
        const weekday = at.getDay();
        if (weekday === 0 || weekday === 6) continue;
        const p2 = (n) => String(n).padStart(2, "0");
        const day = `${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`;
        for (const [pid, cid] of Object.entries(timetable[s.id] || {})) {
          const c = classes[cid];
          const who = c.primary.map((t) => staff[t]);
          slots.push({
            date: day,
            isSelected: true,
            day: "D1",
            timetableSlotId: "slot-" + pid + "-" + cid,
            location: null,
            locationV2: { id: "loc-" + cid, label: c.room },
            startTime: byId[pid].start + ":00",
            endTime: byId[pid].end + ":00",
            period: {
              id: pid,
              label: byId[pid].label,
              startTime: null,
              endTime: null,
            },
            course: { id: cid, title: c.title },
            ...(v3
              ? {
                  teachers: who.map((t) => ({
                    staff: { ...t, profileImage: null },
                    type: "PRIMARY",
                  })),
                }
              : {
                  teachers: who.map((t) => ({ ...t, profileImage: null })),
                  teachersV2: [],
                }),
          });
        }
      }
      return {
        data: {
          node: {
            id: s.id,
            [v3 ? "enrolledPeriodsV3" : "enrolledPeriodsV2"]: slots,
          },
        },
      };
    }
    case "getTimetableWidgetEnrolledPeriods":
    case "getStudentTabsAttendanceDetails": {
      const v3 = op.operationName === "getStudentTabsAttendanceDetails";
      const s = students[v.id];
      if (!s) return { data: { node: null } };
      const day = v.att.startDate;
      /* no school at the weekend */
      const weekday = new Date(day + "T12:00:00").getDay();
      const school = weekday !== 0 && weekday !== 6;
      const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
      const period = (pid) => ({
        id: pid,
        label: byId[pid].label,
        startTime: null,
        endTime: null,
      });
      const slots = school
        ? Object.entries(timetable[s.id] || {}).map(([pid, cid]) => {
            const c = classes[cid];
            const who = c.primary.map((t) => staff[t]);
            return {
              date: day,
              isSelected: true,
              day: "D1",
              timetableSlotId: "slot-" + pid + "-" + cid,
              location: null,
              locationV2: { id: "loc-" + cid, label: c.room },
              startTime: byId[pid].start + ":00",
              endTime: byId[pid].end + ":00",
              period: period(pid),
              course: { id: cid, title: c.title },
              ...(v3
                ? {
                    teachers: who.map((t) => ({
                      staff: { ...t, profileImage: null },
                      type: "PRIMARY",
                    })),
                  }
                : {
                    teachers: who.map((t) => ({ ...t, profileImage: null })),
                    teachersV2: [],
                  }),
            };
          })
        : [];
      return {
        data: {
          node: {
            id: s.id,
            [v3 ? "enrolledPeriodsV3" : "enrolledPeriodsV2"]: slots,
            /* the day's own mark: Alex's taken, Bo's school keeps none */
            daily: {
              edges:
                school && s.id === "8001"
                  ? [
                      {
                        node: {
                          id: "daily-1",
                          date: day,
                          value: PRESENT,
                          isHomeroomAttendance: true,
                        },
                      },
                    ]
                  : [],
            },
            attendanceV2: {
              edges:
                school && s.id === "8001"
                  ? [
                      {
                        node: {
                          id: "att-1",
                          date: day,
                          value: PRESENT,
                          period: period("p1"),
                          course: { id: "7001", title: classes[7001].title },
                          isHomeroomAttendance: false,
                        },
                      },
                    ]
                  : [],
            },
          },
        },
      };
    }
    case "getCourseDetailsBatch": {
      const data = {};
      Object.keys(v).forEach(
        (k) => (data[k] = classes[v[k]] ? classNode(classes[v[k]], q) : null),
      );
      return { data };
    }
    /* A class's subjects and grades, as Toddle's public API names them. A
       class with none set has empty lists. (The e2e run can make Toddle
       refuse the field names, as a school's Toddle might.) */
    case "getCourseDetailsByIds": {
      const data = {};
      Object.keys(v).forEach((k) => {
        const c = classes[v[k]];
        if (!c) return (data[k] = null);
        data[k] = {
          id: c.id,
          __typename: "Course",
          ...(asks(q, "subjects")
            ? {
                subjects: (c.subjects || []).map((name, i) => ({
                  id: `sub-${c.id}-${i}`,
                  name,
                })),
              }
            : {}),
          ...(asks(q, "grades")
            ? {
                grades: (c.grades || []).map((name, i) => ({
                  id: `gr-${c.id}-${i}`,
                  name,
                })),
              }
            : {}),
        };
      });
      return { data };
    }
    case "getGradebookAssignments":
      return {
        data: {
          node: {
            id: "class",
            assignments: {
              edges: assignments.map((a) => ({
                node: {
                  id: a.id,
                  contentType: "ASSESSMENT",
                  content: {
                    title: { value: a.title },
                    assessmentType: { value: a.type },
                    /* the term each assessment is in, as Toddle lists it */
                    academicTerm: { id: "3001", lockingStatus: "UNLOCKED" },
                    isLearningGoalsEvaluationEnabled: a.learningGoals,
                    assessmentTools: {
                      edges: a.tools.map((t) => ({
                        node: { id: t.id, assessmentToolType: t.type },
                      })),
                    },
                  },
                },
              })),
            },
          },
        },
      };
    case "getAssignmentBasicDetails":
      return gradebookAssessment(assignments.find((a) => a.id === v.id));
    /* the gradebook's writes (issue 208), kept for the test, answered as
       Toddle answers them */
    case "handleAssessmentToolResponse":
      standIn.writes.push({ op: op.operationName, v });
      standIn.saved.set(
        [v.parentId, v.assessmentToolId, v.rowId].join("|"),
        v.columnId ?? null,
      );
      return {
        data: { planner: { handleAssessmentToolResponse: { id: "resp" } } },
      };
    case "createIBPYPElementRatings":
      standIn.writes.push({ op: op.operationName, v });
      return {
        data: {
          planner: {
            createIBPYPElementRatings: (v.elementRatings || []).map((r, i) => ({
              id: "rt" + i,
              value: r.value ?? null,
              ibPYPElementId: r.ibPYPElementId ?? null,
              ibPYPElementType: r.ibPYPElementType,
            })),
          },
        },
      };
    case "deleteMultipleIBPYPElementRatings":
      standIn.writes.push({ op: op.operationName, v });
      return { data: { planner: { deleteMultipleIBPYPElementRatings: true } } };
    /* a class's student list, as Toddle's pages load one on arrival */
    case "getClassStudents":
      return {
        data: {
          node: {
            id: v.id,
            students: Object.values(students).map((s) => ({ id: s.id })),
          },
        },
      };
    /* The Excusals tab's request, as captured from Toddle (operation and
       field names; the values are made up): the list chosen (the stand-in
       says which by a filter of its own), allExcusals page by page, and,
       on Upcoming & Ongoing, activeExcusals too. The extension only reads
       it. */
    case "getOrganizationAttendanceExcusal": {
      const list = (v.filters && v.filters.list) || "new";
      const all = excusalLists[list === "upcoming" ? "upcoming" : list] || [];
      const from = v.after ? Number(String(v.after).slice(1)) : 0;
      const page = all.slice(from, from + (v.first || EXCUSAL_PAGE));
      const conn = (items, offset) => ({
        totalCount: items === page ? all.length : items.length,
        pageInfo: {
          hasNextPage: items === page && offset + page.length < all.length,
          endCursor: "c" + (offset + items.length),
        },
        edges: items.map((node, i) => ({
          cursor: "c" + (offset + i + 1),
          node,
        })),
      });
      return {
        data: {
          node: {
            id: v.id,
            allExcusals: conn(page, from),
            activeExcusals: v.isOngoingExcusalVisible
              ? conn(excusalLists.ongoing, 0)
              : conn([], 0),
          },
        },
      };
    }
    /* The day's bell schedule and the routine's rotation days, as the
       Students tab loads them. Their operation names are captured from
       Toddle; the shape of their answers is ASSUMED (not captured): a
       period set of periods with times, and a list of dated rotation
       days. */
    case "getCurriculumProgramPeriodSet":
      return {
        data: {
          node: {
            id: v.id,
            periodSet: {
              id: "ps1",
              periods: blocks
                .filter((b) => b.start)
                .map((b) => ({
                  id: "pp-" + b.id,
                  period: { id: b.id, label: b.label },
                  startTime: b.start + ":00",
                  endTime: b.end + ":00",
                })),
            },
          },
        },
      };
    case "getRoutineRotationDays": {
      const f = v.routineDatesFilters || {};
      return {
        data: {
          node: {
            id: v.id,
            rotationDays: [f.startDate].filter(Boolean).map((date) => ({
              date,
              rotationDay: { id: "rd1", label: "Day 1" },
            })),
          },
        },
      };
    }
    default:
      return {
        errors: [{ message: `stand-in Toddle has no ${op.operationName}` }],
      };
  }
}

/* ------------------------------ the pages ------------------------------ */

/* The Periods tab's rows: a block, its class, the teacher responsible. */
const periodRows = [
  {
    block: "Block 3",
    time: "11:30 - 12:50 pm",
    classId: "7004",
    title: classes[7004].title,
    staffId: "5004",
    teacher: "Ian Page",
    initials: "IP",
  },
  {
    block: "Advisory",
    time: "",
    classId: null,
    title: "Advisory 11",
    staffId: "5001",
    teacher: "Tari Teacher",
    initials: "TT",
  },
];

/* The Students tab's request, as Toddle writes it (trimmed). */
const DASHBOARD_QUERY =
  "query getStudentTabsAllAttendanceDetails($id: ID!, $first: Int, $date: String) { node(id: $id, type: ORGANIZATION) { id ... on Organization { students(first: $first) { edges { node { id firstName lastName yearGroup { id name grade { id __typename } __typename } courses { id title primaryGrade { id } } enrolledPeriodsV2(date: $date) { period { id } day isSelected course { id title } } attendanceV2(date: $date) { edges { node { date period { id label } course { id title } value { id label } } } } } } } } } }";

const shell = (
  title,
  body,
  script,
) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><script>if(new URLSearchParams(location.search).get("tokens")==="broken")document.write('<meta name="tee-tokens-broken">');</script>
<style>
:root{--teal-600:#22c55e;--yellow-600:#fa0;--neutral-600:#6b7280;
/* Toddle's design tokens, as its :root has them (a few; the secondary text a
   shade off the extension's fallback, so tests can tell the token is used) */
--space-4:4px;--space-8:8px;--space-12:12px;--space-16:16px;--space-20:20px;--space-24:24px;
--font-size-heading-6:16px;--line-height-heading-6:24px;--font-weight-heading:700;
--font-size-body-base:14px;--line-height-body-base:20px;--font-weight-body:500;
--font-size-body-small:12px;--line-height-body-small:16px;
--font-size-label-base:14px;--line-height-label-base:20px;--font-weight-label:600;
--text-primary:rgb(51,51,51);--text-secondary:rgb(111,111,111);--icon-secondary:rgb(111,111,111);
--interactive-neutral:rgb(51,51,51);--radius-height-28:6px;--radius-container-small:8px;--border-secondary:rgb(234,234,234)}
/* a class row as Toddle lays it out: the class name on the left, the arrow on
   the right, one flex row (the primary teacher's name goes between them) */
[class*="CourseFeed__classNameContainer"]{display:flex;align-items:center;gap:8px;min-width:280px}
/* ?tokens=broken: Toddle's secondary text token, as a changed Toddle might
   set it (not a colour): the extension keeps its own */
:root:has(meta[name=tee-tokens-broken]){--text-secondary:not-a-colour}
body{font:14px system-ui,sans-serif;margin:0;padding:56px 24px 24px;color:#1f2933;background:#fafafa}
header.top{position:fixed;top:0;left:0;right:0;height:48px;background:#111;color:#fff;display:flex;align-items:center;padding:0 16px;font-weight:600}
/* Toddle's header icons (its UserUtilityMenu): 28px, 8px corners, 8px apart */
.UserUtilityMenu__infoIconsContainer____NfR1{margin-left:auto;display:flex;gap:8px;height:40px;align-items:center}
.UserUtilityMenu__infoIcon___pyRit{display:flex;padding:8px;align-items:center;border-radius:8px;border:0;background:transparent;color:rgb(72, 80, 99);cursor:pointer}
table{border-collapse:collapse;background:#fff}td,th{border:1px solid #e5e7eb;padding:8px 10px;text-align:left;vertical-align:top}
.radio-button-container{display:flex;gap:6px;align-items:center;padding:4px 0}
[class*=popupContainer]{background:#fff;border:1px solid #ddd;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12)}
[class*=accessPopoverRoot]{padding:12px 16px}
/* Toddle's utility classes on the popover's card, as Toddle's CSS has them */
.rounded-3{display:flex;flex-direction:column}.overflow-y-auto{overflow-y:auto}.flex-1{flex:1 1 auto;min-height:0}
</style></head><body><div id="root"></div><header class="top" data-test-id="globalHeaderWrapper-globalHeader-container"><span>Toddle (stand-in for tests)</span><div class="UserUtilityMenu__infoIconsContainer____NfR1" data-test-id="h-utilityMenuGroupList-g-validUtilityMenuItemsList"><button class="UserUtilityMenu__infoIcon___pyRit" data-test-id="h-utilityMenuGroupList-g-validUtilityMenuItemsList-help-goToSelectedUtilityMenu" aria-label="Learn and inspire" title="Learn and inspire"><svg viewBox="0 0 100 100" width="24" height="24" fill="currentColor" aria-hidden="true"><circle cx="50" cy="42" r="26"/><rect x="38" y="72" width="24" height="14" rx="4"/></svg></button></div></header>${body}
<script>
const API=${JSON.stringify(API)}, ME=${JSON.stringify(ME)}, AY=${JSON.stringify(AY)};
/* Toddle's app sends its own auth on every request. */
async function gql(ops){const r=await fetch(API,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer test-session"},body:JSON.stringify(ops)});return r.json();}
/* Toddle keys header cells in React; tests mimic the fiber the extension reads.
   With props, they sit two components up, as the dashboard's student id does
   (the element's own fiber, a wrapper, then the component with the props). */
/* Toddle's Redux store, held by react-redux's Provider under React's root.
   Its dispatch only records: the tests read what the extension sent. */
window.__dispatched=[];
/* Toddle's Apollo client, under the store: its cache holds the school's
   settings, among them the labels of the profile's additional fields. */
const client={refetchQueries:(o)=>{window.__refetches=(window.__refetches||0)+1;if(o&&o.include&&o.include.includes("getCoursesFeed")&&window.__refetchFeed)window.__refetchFeed();return [];},cache:{extract:()=>({
  "ConfigurationResponse:1::StudentProfileFirstAdditionalFieldLabel":{value:'"studentProfileFields:person_id"'},
  "ConfigurationResponse:1::StudentProfileSecondAdditionalFieldLabel":{value:'"studentProfileFields:mobile_phone"'},
  "ConfigurationResponse:1::StudentProfileThirdAdditionalFieldLabel":{value:'"studentProfileFields:student_group"'},
  "ConfigurationResponse:1::StudentProfileFourthAdditionalFieldLabel":{value:'"studentProfileFields:room_number"'},
  "ConfigurationResponse:1::StudentProfileFifthAdditionalFieldLabel":{value:'"common:religion_local"'},
  /* the school's timetable model: ?tt3 in the address puts it on Toddle's newer one */
  "ConfigurationResponse:1::FeatureFlag:Toddle2.0Timetable":{value:new URLSearchParams(location.search).has("tt3")?'"true"':'"false"'}})}};
/* Toddle's webpack runtime, as far as the extension uses it: the chunk list,
   whose push runs a chunk's callback with the module loader, and the icon
   module, whose icons are forwardRef components drawing an <svg> of paths
   (viewBox 0 0 100 100, as Toddle's). Another module beside it must never
   run. ?noicons leaves the runtime out: the sidebar keeps its own glyphs. */
(function(){
  if(new URLSearchParams(location.search).has("noicons"))return;
  /* as Toddle exports them: a class wrapper (WithSystemIcon, whose render
     reads only this.props) around memo(forwardRef(props => <svg>)) */
  function Component(props){this.props=props;}
  Component.prototype.isReactComponent={};
  const fwd=(paths)=>{
    const inner={$$typeof:Symbol.for("react.memo"),type:{$$typeof:Symbol.for("react.forward_ref"),render:(p)=>({type:"svg",props:Object.assign({viewBox:"0 0 100 100"},p,{children:paths.map((d)=>({type:"path",props:{d:d,fill:"none",stroke:"#000",strokeWidth:6.25,strokeLinecap:"round",strokeLinejoin:"round"}}))})})}};
    class WithSystemIcon extends Component{render(){return {type:inner,props:Object.assign({className:"fill-current","aria-hidden":true},this.props)};}}
    return WithSystemIcon;
  };
  /* outline drawings in Toddle's style (our own, not Toddle's artwork):
     a 100-unit box, round 6.25-unit lines, drawn in the button's colour */
  const ring=(cx,cy,r)=>"M"+cx+" "+(cy-r)+"a"+r+" "+r+" 0 1 0 0 "+2*r+"a"+r+" "+r+" 0 1 0 0-"+2*r+"Z";
  const EYE="M8 50s15-28 42-28 42 28 42 28-15 28-42 28S8 50 8 50Z";
  const icons={
    CloseOutlined:fwd(["M22 22L78 78M78 22L22 78"]),
    ProfileOutlined:fwd([ring(50,50,40.5),ring(50,43,12.5),"M24.5 79c5-9.5 14.5-15.5 25.5-15.5S70.5 69.5 75.5 79"]),
    ChatTextOutlined:fwd(["M22 12h56a12 12 0 0 1 12 12v40a12 12 0 0 1-12 12H60L50 87 40 76H22a12 12 0 0 1-12-12V24a12 12 0 0 1 12-12Z","M32 38h36M32 52h24"]),
    EnvelopePlainOutlined:fwd(["M18 19h64a10 10 0 0 1 10 10v42a10 10 0 0 1-10 10H18A10 10 0 0 1 8 71V29a10 10 0 0 1 10-10Z","M12 26l38 28 38-28"]),
    CopyOutlined:fwd(["M37 32h43a8 8 0 0 1 8 8v43a8 8 0 0 1-8 8H37a8 8 0 0 1-8-8V40a8 8 0 0 1 8-8Z","M14 68V22a10 10 0 0 1 10-10h46"]),
    MultipleUsersOutlined:fwd([ring(50,34,11),ring(24,42,8),ring(76,42,8),"M24 80c3-12.5 13.5-20.5 26-20.5S73 67.5 76 80Z","M8 76c1.5-7.5 6.5-12.5 14-14M92 76c-1.5-7.5-6.5-12.5-14-14"]),
    EyeOutlined:fwd([EYE,ring(50,50,12)]),
    EyeSlashOutlined:fwd([EYE,ring(50,50,12),"M16 16l68 68"]),
  };
  const modules={
    "7001":function(m){window.__ranIconModule=true;m.exports={CloseOutlined:icons.CloseOutlined,ProfileOutlined:icons.ProfileOutlined,ChatTextOutlined:icons.ChatTextOutlined,EnvelopePlainOutlined:icons.EnvelopePlainOutlined,CopyOutlined:icons.CopyOutlined,MultipleUsersOutlined:icons.MultipleUsersOutlined,EyeOutlined:icons.EyeOutlined,EyeSlashOutlined:icons.EyeSlashOutlined};},
    "7002":function(m){window.__ranOtherModule=true;m.exports={};}
  };
  const cache={};
  function req(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](m,m.exports,req);return m.exports;}
  req.m=modules;
  const list=[];
  list.push=function(chunk){if(chunk&&chunk[2])chunk[2](req);return Array.prototype.push.call(list,chunk);};
  window.webpackChunktoddle_web=list;
})();
/* login.userInfo: the account signed in; and Toddle's store, which the sidebar's chat button dispatches to */
(function(){const store={getState:()=>({login:{messagingChatId:null,isGlobalTrayEnabled:true,userInfo:{id:ME,email:window.__viewerEmail||${JSON.stringify(staff[ME].email)}}}}),dispatch:a=>{window.__dispatched.push(a);return a;}};
  document.getElementById("root")["__reactContainer$test"]={memoizedProps:null,sibling:null,child:{memoizedProps:{children:null},sibling:null,child:{memoizedProps:{store:store,children:null},sibling:null,child:{memoizedProps:{client:client,children:null},child:null,sibling:null}}}};})();
function fiber(el,key,props,outer){el["__reactFiber$test"]={key:key,memoizedProps:{},return:props?{memoizedProps:{},return:{memoizedProps:props,return:outer?{memoizedProps:{},return:{memoizedProps:outer,return:null}}:null}}:null};}
${script}
</script></body></html>`;

const HOME = shell(
  "HS Home",
  `<h6>Courses and classes</h6>
<button aria-label="Open courses filter" id="filterBtn">Filter</button>
<div id="popup" hidden class="FiltersPopup__innerContainer___t">
 <div class="FiltersPopup__rightPaneContainer___t"><div role="radiogroup" class="FiltersPopup__sectionContainer___t">
  <div class="FiltersPopup__radioItem___t"><label data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button" class="text-body radio-button-container"><input type="radio" class="radio-button-input-v2" value="ALL_COURSES" checked><span class="radio-button-v2"><span class="text-body">All courses</span></span></label></div>
  <div class="FiltersPopup__radioItem___t"><label data-test-id="learningCoursesList-FilterHeader-courseView-MY_COURSES-radio-button" class="text-body radio-button-container"><input type="radio" class="radio-button-input-v2" value="MY_COURSES"><span class="radio-button-v2"><span class="text-body">My courses</span></span></label></div>
 </div></div>
 <div><button id="cancel">Cancel</button><button id="apply">Apply</button></div>
</div>
<table><thead><tr><th>Teacher courses</th><th>Associated classes</th></tr></thead><tbody id="rows"></tbody></table>`,
  `
let view="ALL_COURSES";
const QUERY="query getCoursesFeed($organizationId: ID!, $after: String, $filters: LearningCourseFilters, $classesFilters: LearningCourseClassFilter) { node(id: $organizationId, type: ORGANIZATION) { id ... on Organization { id learningCourses(first: 20, after: $after, filters: $filters) { edges { node { ...courseItem } } pageInfo { hasNextPage endCursor } } } } } fragment courseItem on LearningCourse { id title classes(filters: $classesFilters) { id title isArchived } }";
async function load(){
  const [res]=await gql([{operationName:"getCoursesFeed",query:QUERY,variables:{organizationId:"org",classesFilters:{status:"ACTIVE",userId:ME,academicYears:[AY]},filters:{fetchOnlyMappedLearningCourses:view==="MY_COURSES"}}}]);
  const rows=document.getElementById("rows"); rows.textContent="";
  for(const e of res.data.node.learningCourses.edges){const c=e.node;
    c.classes.forEach((k,i)=>{const tr=document.createElement("tr");
      if(i===0){const td=document.createElement("td");td.rowSpan=c.classes.length;td.textContent=c.title;tr.appendChild(td);}
      const td=document.createElement("td");td.innerHTML='<div data-test-id="course-feed-table-class-'+k.id+'" class="CourseFeed__classNameContainer___t"><div class="CourseFeed__classesLeftContainer___t"><div class="text-body">'+k.title+'</div></div><button>›</button></div>';
      tr.appendChild(td);rows.appendChild(tr);});}
  window.__loads=(window.__loads||0)+1;
}
const pop=document.getElementById("popup");
/* Opening the popup mounts it afresh, as React does: Toddle's radios show
   Toddle's applied view. */
document.getElementById("filterBtn").onclick=()=>{pop.hidden=!pop.hidden;if(!pop.hidden){pendingView=view;pop.querySelectorAll('[data-test-id^="learningCoursesList-"] input').forEach(i=>{i.checked=i.value===view;});}};
/* Toddle's Apollo client, asked to fetch the list again. */
window.__refetchFeed=load;
/* React keeps the checked radio from its own state (its own radios only);
   Apply reads that state, not the page. */
let pendingView=view;
const own=()=>pop.querySelectorAll('[data-test-id^="learningCoursesList-"] input');
pop.querySelectorAll('[data-test-id^="learningCoursesList-"]').forEach(l=>l.addEventListener("click",()=>{pendingView=l.querySelector("input").value;own().forEach(i=>{i.checked=i.value===pendingView;});}));
document.getElementById("apply").onclick=()=>{pop.hidden=true;if(pendingView!==view){view=pendingView;load();}};
document.getElementById("cancel").onclick=()=>{pop.hidden=true;pendingView=view;};
load();`,
);

/* Toddle's student popover: opened on hover, and on some pages by a click.
   With the sidebar on, it must never appear. */
const POPOVER = `let closeTimer=null, openId=null;
async function openFor(el){clearTimeout(closeTimer);const id=el.dataset.id;if(openId===id)return;openId=id;
  const [d,al]=await gql([{operationName:"getUserAccessPointDetails",query:"query getUserAccessPointDetails{x}",variables:{id,userType:"STUDENT",academicYearIds:[AY]}},{operationName:"getStudentAlerts",query:"query getStudentAlerts{x}",variables:{id}}]);
  /* ?slow=<ms>: Toddle's popover takes that long to come */
  const slow=+new URLSearchParams(location.search).get("slow")||0;
  if(slow)await new Promise(r=>setTimeout(r,slow));
  if(openId!==id)return;
  const s=d.data.node, r=el.getBoundingClientRect();
  const alerts=al.data.node.alerts.edges.map(e=>'<div>⚑ '+e.node.title+'</div>').join("");
  document.getElementById("portal").innerHTML='<div class="BasicAccessPoint__popupContainer___t" style="position:fixed;left:'+(r.right+8)+'px;top:'+r.top+'px;width:320px"><div><div class="rounded-3 max-w-[480px]"><div class="overflow-y-auto flex-1"><div class="BasicAccessPoint__accessPopoverRoot___t"><div style="display:flex;justify-content:space-between"><div class="BasicAccessPoint__accessPopoverHeader___t"><div class="Avatar__container___t toddle-avatar">'+s.firstName[0]+s.lastName[0]+'</div><div class="BasicAccessPoint__info___t"><div class="BasicAccessPoint__name___t">'+s.lastName+', '+s.firstName+'</div><div class="toddle-subtitle">Student · '+s.allGrades.map(g=>g.name).join(", ")+'</div></div></div><div class="BasicAccessPoint__accessPopoverActions___t">'+(s.id==="8002"?'<button type="button" aria-label="Open user profile" class="inline-flex">👤</button>':'')+'<div class="flex" role="none"><button type="button" aria-haspopup="menu" class="flex items-center h-7 rounded-1 px-2.5 ant-dropdown-trigger">✉</button></div></div></div><div class="BasicAccessPoint__accessPopoverFooter___t">'+(alerts?'<div class="StudentAlertsSection__studentAlertsSection___t">'+alerts+'</div>':'')+'<div>Family ('+s.familyMembers.length+')</div></div></div></div></div></div></div>';
  const p=document.querySelector("[class*=popupContainer]");
  p.addEventListener("mouseenter",()=>clearTimeout(closeTimer));p.addEventListener("mouseleave",scheduleClose);}
function scheduleClose(){closeTimer=setTimeout(()=>{openId=null;document.getElementById("portal").innerHTML="";},150);}
`;

const ATTENDANCE = shell(
  "Attendance",
  `<table id="list"></table><div id="portal"></div>`,
  `
const kids=${JSON.stringify(Object.values(students).map((s) => ({ id: s.id, name: s.lastName + ", " + s.firstName, flags: s.alerts.length })))};
const list=document.getElementById("list");
/* Toddle's page loads its list on arrival (its own request, with its auth) */
gql([{operationName:"getClassStudents",query:"query getClassStudents{x}",variables:{id:"7001",academicYearIds:[AY]}}]);
kids.forEach(k=>{const tr=document.createElement("tr");tr.innerHTML='<td><div aria-label="Show profile details for '+k.name+'" class="trigger" data-id="'+k.id+'"><span>'+k.name+'</span></div>'+(k.flags?'<span class="StudentAlerts__container___t">⚑</span>':'')+'</td>';list.appendChild(tr);
  /* React's props on the access point: who it is */
  fiber(tr.querySelector(".trigger"),null,{id:k.id,userType:"student"});});
${POPOVER}
document.querySelectorAll(".trigger").forEach(el=>{
  el.addEventListener("mouseover",()=>openFor(el));
  el.addEventListener("mouseout",(e)=>{if(!el.contains(e.relatedTarget))scheduleClose();});
  /* Toddle: a click on the name goes straight to the full profile. */
  el.addEventListener("click",()=>{window.__navigatedTo="/student-profile/"+el.dataset.id;});
});`,
);

const PROFILE = shell(
  "Student Profile",
  `<h3 data-test-id="studentProfile-classes-header-title">Classes</h3><div id="cls"></div>`,
  `
const rows=${JSON.stringify(students[8001].classes.map((id) => ({ id, title: classes[id].title, course: classes[id].course, canOpen: id === "7001" })))};
/* Toddle's profile loads its own data on arrival (and the hook learns the
   session from it, as on the real page). */
gql([{operationName:"getUserAccessPointDetails",query:"query getUserAccessPointDetails{x}",variables:{id:"8001",userType:"STUDENT",academicYearIds:[AY]}}]);
document.getElementById("cls").innerHTML=rows.map(c=>'<div class="Classes__classContainer___t"><div class="Classes__avatarTitleContainer___t"><div class="Classes__titleSubtitleContainer___t">'+(c.canOpen?'<button data-test-id="studentProfile-classes-navigateToClass-'+c.id+'-button">':'<span>')+'<span><div class="text-body Classes__titleLabelWrapper___t"><div class="Classes__titleLabel___t">'+c.title+'</div></div></span>'+(c.canOpen?'</button>':'</span>')+'<span class="Classes__subtext___t">'+c.course+'</span></div></div><button data-test-id="studentProfile-classes-removeClass-'+c.id+'-button" onclick="window.__removed=true">⊖</button></div>').join("");`,
);

/* Gradebook header, as Toddle draws it since October 2026: a table with a
   CSS-module class (NewDataGridAdapters__headerTable___<hash>; it was
   gradebook-table-header). A "Semester total" group first (a header cell that is
   not an assignment — what made counting cells put toggles on the wrong
   assignment), then each assignment with one header cell per tool. */
const GRADEBOOK = shell(
  "Gradebook",
  `<div class="AssessmentGradebookDataGrid__container___t" style="min-height:40px"></div>
<table class="NewDataGridAdapters__headerTable___Hq3x9"><thead><tr id="r0"></tr><tr id="r1"></tr></thead></table>`,
  `
const A=${JSON.stringify(assignments)};
const r0=document.getElementById("r0"), r1=document.getElementById("r1");
/* As Toddle draws it: fixed-width columns, a tall assignment row, a ~16px
   tool row, labels ellipsised, no spare room for anything extra, and
   Toddle's column menu (⋮) shown at the cell's right edge on hover. */
const hov=document.createElement("style");hov.textContent="th:hover .header-filter{display:block!important}";document.head.appendChild(hov);
function th(row,text,key,span,rowSpan){const c=document.createElement("th");c.colSpan=span||1;if(rowSpan)c.rowSpan=rowSpan;c.style.cssText="width:"+64*(span||1)+"px;max-width:"+64*(span||1)+"px;padding:2px 4px;overflow:hidden";const leaf=row===r1;c.innerHTML='<div class="relative'+(leaf?' header-leaf-node':'')+'" style="position:relative;height:'+(leaf?16:72)+'px"><div class="gbx-test-label" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+text+'</div><span class="header-filter" style="position:absolute;top:-2px;right:0;width:12px;height:16px;display:none"></span></div>';fiber(c,key);row.appendChild(c);return c;}
th(r0,"Students","student",1,2);
th(r0,"Semester total","9100",1); th(r1,"Letter grade","9100__9100-GRADE_SCALE-1");
/* ?gbkeys= simulates Toddle changing how it keys its header cells, for the
   compatibility checks: "props", new keys with the ids still in each cell's
   props (the extension recovers); "opaque", new keys and nothing to read
   the ids from (the gradebook pauses). The stand-in's student data is
   never in a key either way. */
const GBKEYS=new URLSearchParams(location.search).get("gbkeys")||"";
let n0=0,n1=0;
const hex=(i)=>("00000000"+(0xa1b2c3d4+i*7919).toString(16)).slice(-8);
A.forEach(a=>{const cols=a.tools.map(t=>({key:a.id+"__evaluationStatus__"+t.id,label:t.type}));if(a.learningGoals)cols.push({key:a.id+"__evaluationStatus__learningGoals",label:"Learning goals"});
  if(!GBKEYS){th(r0,a.title,a.id,cols.length);cols.forEach(c=>th(r1,c.label,c.key));return;}
  const c0=th(r0,a.title,"header-cell-"+(n0++),cols.length);
  if(GBKEYS==="props")fiber(c0,"header-cell-"+(n0-1),{colSpan:cols.length,assignmentId:a.id});
  cols.forEach(c=>{const i=n1++;const k="col:"+hex(i)+"-e29b-41d4-a716-"+hex(i)+"0000";const c1=th(r1,c.label,k);
    if(GBKEYS==="props")fiber(c1,k,{column:{id:c.key,title:c.label}});});});
gql([{operationName:"getGradebookAssignments",query:"query getGradebookAssignments{x}",variables:{}}]);`,
);

/* The Attendance dashboard's Students tab (admins only): each row's first
   cell holds the avatar (the "Show profile details" element) and, beside it,
   the name with "<class>+N more" under it. Toddle shows no popover here: the
   avatar does nothing on hover or click, and the name goes to the profile.
   The student id lives only in React's props, two components up. Also in
   the row, as on Toddle: a checkbox and an attendance code cell, which must
   keep working. */
const DASHBOARD = shell(
  "Attendance dashboard",
  `<div id="tabs"><button type="button" id="tab-students">Students</button><button type="button" id="tab-excusals">Excusals</button></div>
<table id="dash"><thead><tr id="head"></tr></thead><tbody id="rows"></tbody></table>`,
  `
const BLOCKS=${JSON.stringify(blocks)};
const QUERY=${JSON.stringify(DASHBOARD_QUERY)};
const day=new URLSearchParams(location.search).get("date")||(()=>{const d=new Date(),p=n=>(n<10?"0":"")+n;return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate());})();
const head=document.getElementById("head");
head.innerHTML='<th></th><th>Student</th>'+BLOCKS.map(b=>'<th><div>'+b.label+'</div>'+(b.time?'<div style="color:#6b7280;font-size:12px">'+b.time+'</div>':'')+'</th>').join("");
const tab=new URLSearchParams(location.search).get("tab")||"students";
const avatar=(label,initials)=>'<div class="Avatar__container___t" aria-label="Show profile details for '+label+'" style="width:32px;height:32px;border-radius:50%;background:#c7d2fe;display:inline-flex;align-items:center;justify-content:center;font-size:12px">'+initials+'</div>';
/* The Periods tab: a class per block, and its "Teacher responsible". The
   class is in React's props a few components above the teacher's avatar.
   Advisory has a teacher but no class. */
if(tab==="classes"){
  head.innerHTML='<th>Block</th><th>Class</th><th>Teacher responsible</th>';
  const rowsP=${JSON.stringify(periodRows)};
  gql([{operationName:"getAttendanceDashboardPeriods",query:"query getAttendanceDashboardPeriods{x}",variables:{}}]);
  rowsP.forEach(r=>{const tr=document.createElement("tr");
    tr.innerHTML='<td><div>'+r.block+'</div><div style="color:#6b7280;font-size:12px">'+r.time+'</div></td><td>'+r.title+'</td><td><div class="teacher" style="display:flex;gap:8px;align-items:center">'+avatar(r.teacher,r.initials)+'<span>'+r.teacher+'</span></div></td>';
    document.getElementById("rows").appendChild(tr);
    fiber(tr.querySelector("[aria-label^='Show profile details']"),null,{id:r.staffId,userType:"staff"},r.classId?{course:{id:r.classId,title:r.title}}:{label:r.block});
  });
}
/* The Excusals tab, as Toddle draws it (captured: CSS-module class names
   with their hashes, the structure of each cell). Four lists: New,
   Upcoming & Ongoing (two tables: Ongoing, then Upcoming), Marked (page
   after page: "Load more" stands in for scrolling), Rejected (no period
   line under the date; actions in the last column). Each list is drawn in
   place, as Toddle's single-page app switches without a reload. The
   student's avatar is Toddle's access point; that it carries the "Show
   profile details for" label, as on the Students tab, is ASSUMED. */
const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const dmy=s=>{const [y,m,d]=s.split("-").map(Number);return d+" "+MON[m-1]+" "+String(y).slice(2);};
function exRow(e,rejected){
  const st=e.student, label=st.lastName+", "+st.firstName, shown=st.firstName+" "+st.lastName;
  const date=e.startDate===e.endDate?dmy(e.startDate):dmy(e.startDate)+" – "+dmy(e.endDate);
  const periods=e.periods.map(p=>p.abbreviation).join(", ");
  const tr=document.createElement("tr");tr.className="Table__row___t9";
  tr.innerHTML='<td class="Table__cell___t9 Table__stickyCell___t9"><div class="flex"><div class="StudentDetails__studentDetailsContainer___t9"><div><div><div class="BasicAccessPoint__popupChildren___t9"><span class="Avatar__container___t" aria-label="Show profile details for '+label+'">'+st.firstName[0]+st.lastName[0]+'</span></div></div></div><div class="StudentDetails__studentTextContainer___t9"><div class="StudentDetails__studentNameContainer___t9"><div class="StudentDetails__studentNametext___t9">'+shown+'</div>'+(st.id==="8001"?'<div class="StudentAlerts__container___t9"><button type="button" class="ex-flag">⚑</button></div>':'')+'</div><div class="StudentDetails__studentCourseNameText___t9"><div>Biology 1</div><span class="MoreItemWithToolTip__container___t9"><a class="LinkWithTooltip__mainContainer___t9">+1 more</a></span></div></div></div></div></td>'
    +'<td class="Table__cell___t9 Table__durationCell___t9"><div class="flex"><div class="DurationText__durationDateText___t9"><div>'+date+'</div>'+(e.durationType==="PARTIAL_DAY"&&!rejected?'<div class="DurationText__periodText___t9">'+periods+'</div>':'')+'</div></div></td>'
    +'<td class="Table__cell___t9 exc-reason">'+e.reason+'</td>'
    +'<td class="Table__cell___t9">'+(rejected?'<button type="button" class="ex-restore">Restore</button>':'<span class="ex-code">EX</span>')+'</td>';
  fiber(tr.querySelector("[aria-label^='Show profile details']"),null,{id:st.id,userType:"student"});
  tr.querySelector(".ex-flag")?.addEventListener("click",()=>{window.__flagOpened=st.id;});
  tr.querySelector(".ex-restore")?.addEventListener("click",()=>{window.__restored=e.id;});
  return tr;
}
function exTable(id,title,items,rejected){
  const wrap=document.createElement("section");wrap.id=id;
  wrap.innerHTML='<h4>'+title+'</h4><table class="Table__table___t9"><thead><tr><th class="Table__header___t9">Student name</th><th class="Table__header___t9 Table__durationHeader___t9">Duration</th><th class="Table__header___t9">Excusal</th><th class="Table__header___t9">'+(rejected?'':'Attendance')+'</th></tr></thead><tbody></tbody></table>';
  items.forEach(e=>wrap.querySelector("tbody").appendChild(exRow(e,rejected)));
  return wrap;
}
let exList="new", exAfter=null;
async function exLoad(list,after){
  const [res]=await gql([{operationName:"getOrganizationAttendanceExcusal",query:"query getOrganizationAttendanceExcusal($id: ID!, $first: Int, $after: String) { node(id: $id) { id } }",variables:{id:"org",first:30,orderBy:"START_DATE",orderByDirection:"ASC",activeExcusalsFilters:{},filters:{list},isOngoingExcusalVisible:list==="upcoming",...(after?{after}:{})}}]);
  return res.data.node;
}
async function exShow(list){
  exList=list;
  const box=document.getElementById("exc");box.innerHTML="";
  const node=await exLoad(list,null);
  if(list!==exList)return;
  if(list==="upcoming"){
    box.appendChild(exTable("ex-ongoing","Ongoing",node.activeExcusals.edges.map(x=>x.node)));
    box.appendChild(exTable("ex-upcoming","Upcoming",node.allExcusals.edges.map(x=>x.node)));
  } else box.appendChild(exTable("ex-"+list,list,node.allExcusals.edges.map(x=>x.node),list==="rejected"));
  exAfter=node.allExcusals.pageInfo.hasNextPage?node.allExcusals.pageInfo.endCursor:null;
  document.getElementById("ex-more").hidden=!exAfter;
}
/* Marked: the next page, added to the same table as Toddle does on
   scrolling */
async function exMore(){
  if(!exAfter)return;
  const node=await exLoad(exList,exAfter);
  const body=document.querySelector("#exc tbody");
  node.allExcusals.edges.forEach(x=>body.appendChild(exRow(x.node,false)));
  exAfter=node.allExcusals.pageInfo.hasNextPage?node.allExcusals.pageInfo.endCursor:null;
  document.getElementById("ex-more").hidden=!exAfter;
}
function excusals(){
  history.replaceState(null,"",location.pathname+"?tab=excusals");
  document.getElementById("dash")?.remove();
  if(!document.getElementById("exc")){
    const nav=document.createElement("div");nav.id="ex-lists";
    nav.innerHTML='<button type="button" id="ex-new">New excusals</button><button type="button" id="ex-upcoming-tab">Upcoming &amp; Ongoing</button><button type="button" id="ex-marked">Marked excusals</button><button type="button" id="ex-rejected">Rejected excusals</button><button type="button" id="ex-more" hidden>Load more</button>';
    document.body.appendChild(nav);
    const box=document.createElement("div");box.id="exc";document.body.appendChild(box);
    document.getElementById("ex-new").addEventListener("click",()=>exShow("new"));
    document.getElementById("ex-upcoming-tab").addEventListener("click",()=>exShow("upcoming"));
    document.getElementById("ex-marked").addEventListener("click",()=>exShow("marked"));
    document.getElementById("ex-rejected").addEventListener("click",()=>exShow("rejected"));
    document.getElementById("ex-more").addEventListener("click",exMore);
  }
  exShow("new");
}
document.getElementById("tab-excusals").addEventListener("click",excusals);
document.getElementById("tab-students").addEventListener("click",()=>{location.search="?tab=students";});
if(tab==="excusals")excusals();
if(tab==="students")(async()=>{
  const [res]=await gql([{operationName:"getStudentTabsAllAttendanceDetails",query:QUERY,variables:{id:"org",first:20,date:day}},
    {operationName:"getCurriculumProgramPeriodSet",query:"query getCurriculumProgramPeriodSet($id: ID!) { node(id: $id) { id } }",variables:{id:"org",selectedCurriculumId:"cp1",periodSetFilter:{date:day}}},
    {operationName:"getRoutineRotationDays",query:"query getRoutineRotationDays($id: ID!) { node(id: $id) { id } }",variables:{id:"org",routineFilters:{},routineDatesFilters:{startDate:day,endDate:day},curriculumProgramIds:["cp1"]}}]);
  /* what Toddle's own cache would receive */
  window.__dashAnswer=res;
  const rows=document.getElementById("rows");
  res.data.node.students.edges.forEach(({node:s})=>{const tr=document.createElement("tr");
    const name=s.lastName+", "+s.firstName, sub=s.courses.length?s.courses[0].title+(s.courses.length>1?"+"+(s.courses.length-1)+" more":""):"";
    tr.innerHTML='<td><input type="checkbox" class="pick" aria-label="Select '+name+'"></td><td><div class="StudentsAttendanceDetailsTable__avatarWithSubtextContainer___t" style="display:flex;gap:8px;align-items:center"><div class="Avatar__container___t" aria-label="Show profile details for '+name+'" style="width:32px;height:32px;border-radius:50%;background:#c7d2fe;display:flex;align-items:center;justify-content:center;font-size:12px">'+s.firstName[0]+s.lastName[0]+'</div><div class="StudentsAttendanceDetailsTable__nameSubtext___t" style="width:225px;cursor:pointer"><div class="dash-name">'+name+'</div><div class="dash-sub" style="color:#6b7280;font-size:12px">'+sub+'</div></div></div></td>'+BLOCKS.map((b,i)=>'<td><button type="button" class="'+(i===0?"code":"cell")+'" style="background:#dcfce7;border:0;width:100%">P</button></td>').join("");
    rows.appendChild(tr);
    fiber(tr.querySelector("[aria-label^='Show profile details']"),null,{id:s.id,userType:"student",currentUserId:ME});
    /* Toddle: the name goes to the full profile. */
    tr.querySelector(".dash-name").parentElement.addEventListener("click",()=>{window.__navigatedTo="/student-profile/"+s.id;});
    tr.querySelector(".code").addEventListener("click",()=>{window.__codeClicked=s.id;});
  });
})();`,
);

/* A class's student list, as other Toddle pages have them: a name that is
   a link to the profile (Toddle's router handles the click: recorded
   here), an avatar inside such a link, a checkbox and a menu button in the
   row. No popover anywhere. */
const STUDENTS_PAGE = shell(
  "Class students",
  `<table id="list">
<tr><td><input type="checkbox" class="pick"></td><td><a class="name-link" href="/platform/1/student-profile/8002/overview?studentId=8002">Chen, Bo</a></td><td><button type="button" class="menu" aria-haspopup="menu">⋮</button></td></tr>
<tr><td><input type="checkbox" class="pick"></td><td><a class="trig-link" href="/platform/1/student-profile/8001/overview"><span class="av" aria-label="Show profile details for Moyo, Alex">AM</span> Moyo, Alex</a></td><td><button type="button" class="menu" aria-haspopup="menu">⋮</button></td></tr>
</table>`,
  `
gql([{operationName:"getClassStudents",query:"query getClassStudents{x}",variables:{academicYearIds:[AY]}}]);
fiber(document.querySelector(".av"),null,{id:"8001",userType:"student"});
document.querySelectorAll("a").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();window.__navigatedTo=a.getAttribute("href");}));
document.querySelectorAll(".menu").forEach(b=>b.addEventListener("click",()=>{window.__menu=(window.__menu||0)+1;}));`,
);

/* The gradebook's canvas grid (glide-data-grid), as far as the extension
   sees it: a host element whose React fiber leads up to the DataEditor,
   whose props hold the columns, getCellContent, onCellClicked and
   onItemHovered. gradebook-grid.js patches the DataEditor's render; this page
   "re-renders" (calls it) as React would, and clicks and hovers call the
   handlers it was given, as the grid does. The student cell is Toddle's,
   read live: copyData is the email, the id is on the tooltip (Toddle's
   own access point, whose small popover is what the handlers open). */
const GRID_PAGE = shell(
  "Gradebook (grid)",
  `<div class="AssessmentGradebookDataGrid__container___t"><div class="gdg-host" id="grid" style="display:inline-block"></div></div>
<div id="toddle-popover" class="toddle-small-popover" hidden>Toddle's small popover</div>
<div class="dvn-scroller" id="grid-scroller" style="height:80px;width:200px;overflow:auto"><div class="dvn-stack" style="height:600px;width:900px"></div></div>`,
  `
const kids=${JSON.stringify(
    Object.values(students).map((s) => ({
      id: s.id,
      name: s.firstName + " " + s.lastName,
      email: s.email,
      flags: s.alerts.length,
    })),
  )};
gql([{operationName:"getGradebookAssignments",query:"query getGradebookAssignments{x}",variables:{}}]);
/* a student's flag icons, as Toddle puts them in the cell (one per flag) */
function studentCell(r){const k=kids[r];return {kind:"custom",allowOverlay:false,readonly:true,copyData:k.email,
  data:{cellType:"studentV2",alertIcons:Array.from({length:k.flags},()=>({icon:"MedicalAlertColored"})),value:[{prefix:null,title:k.name,subtext:k.email,suffix:null}],
    tooltip:{type:"AccessPoint",props:{id:k.id,userType:"student",name:k.name,isOpen:false}}}};}
const Grid={render:function(props){window.__gridProps=props;return null;}};
const gridProps={
  columns:[{id:"student",title:"Students"},{id:"4001__evaluationStatus__71_RUBRIC",title:"Essay"}],
  rows:kids.length,
  getCellContent:function(cell){return cell[0]===0?studentCell(cell[1]):{kind:"text",data:"L2",copyData:"L2"};},
  /* Toddle's own: a click or a hover on a student opens its small popover */
  onCellClicked:function(cell){window.__toddleClicks=(window.__toddleClicks||[]).concat([cell]);if(cell[0]===0)document.getElementById("toddle-popover").hidden=false;},
  onItemHovered:function(a){if(a&&a.location&&a.location[0]===0)document.getElementById("toddle-popover").hidden=false;},
  /* Toddle's selection state: a new selection object puts the grid back
     at its start, as the scroll loss teachers saw */
  /* Toddle's student cell renderer: the name, then one 16px flag icon
     sprite per flag, at x 120, 140, ... in the cell */
  customRenderers:[{kind:"custom",isMatch:(c)=>c&&c.data&&c.data.cellType==="studentV2",draw:function(a){const icons=(a.cell.data.alertIcons||[]);icons.forEach((ic,i)=>a.spriteManager.drawSprite(ic.icon,"normal",a.ctx,a.rect.x+120+i*20,a.rect.y+9,16));return true;}}],
  gridSelection:{current:undefined},
  onGridSelectionChange:function(){window.__selectionChanges=(window.__selectionChanges||0)+1;const sc=document.getElementById("grid-scroller");sc.scrollTop=0;sc.scrollLeft=0;},
};
/* and the page re-laying out when the extension's panel opens beside it
   does the same (the panel's host is a light-DOM element) */
const panelWatch=setInterval(()=>{if([...document.body.children].some(e=>e.shadowRoot&&e.shadowRoot.querySelector(".tee-sb-panel"))){clearInterval(panelWatch);window.__resetOnPanel=true;const sc=document.getElementById("grid-scroller");sc.scrollTop=0;sc.scrollLeft=0;}},30);
const host=document.getElementById("grid");
host.innerHTML=kids.map((k,i)=>'<div class="cell student" data-row="'+i+'" style="padding:6px 10px;border:1px solid #e5e7eb">'+k.name+'</div>').join("")+'<div class="cell other" data-row="0" style="padding:6px 10px;border:1px solid #e5e7eb">L2</div>';
host["__reactFiber$test"]={memoizedProps:{},return:{memoizedProps:{},return:{type:Grid,memoizedProps:gridProps,return:null}}};
/* React re-rendering the grid, and the canvas drawing each student cell
   with the renderers it was given */
const fakeCtx={drawImage(){}};const sprites={drawSprite(){}};
function paint(){const p=window.__gridProps;if(!p||!Array.isArray(p.customRenderers))return;for(let r=0;r<kids.length;r++){const cell=p.getCellContent([0,r]);const cr=p.customRenderers.find(x=>x.isMatch&&x.isMatch(cell));if(cr)cr.draw({ctx:fakeCtx,cell,col:0,row:r,rect:{x:0,y:r*34,width:260,height:34},spriteManager:sprites,theme:{}});}}
setInterval(()=>{Grid.render(gridProps,null);paint();},100);
Grid.render(gridProps,null);paint();
host.addEventListener("click",(e)=>{const c=e.target.closest(".cell");if(!c)return;const col=c.classList.contains("student")?0:1;
  /* window.__clickAt: where in the cell the canvas says the click was */
  const at=window.__clickAt||{localEventX:10,localEventY:17};window.__clickAt=null;
  window.__gridProps.onCellClicked([col,+c.dataset.row],{localEventX:at.localEventX,localEventY:at.localEventY});});
host.addEventListener("mousemove",(e)=>{const c=e.target.closest(".cell");if(!c)return;const col=c.classList.contains("student")?0:1;window.__gridProps.onItemHovered({kind:"cell",location:[col,+c.dataset.row]});});`,
);

/* The class portfolio (journal): a list of students, each an avatar, a
   name and a post count. No popover here; a row click filters the posts by
   that student. The ids are only in the list component's props
   (studentList), as on Toddle. */
const JOURNAL = shell(
  "Class portfolio",
  `<div id="students" class="StudentList__list___t"></div><div id="posts">All posts</div>`,
  `
const list=${JSON.stringify(
    Object.values(students).map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
    })),
  )};
gql([{operationName:"getJournalPosts",query:"query getJournalPosts{x}",variables:{academicYearIds:[AY]}}]);
const box=document.getElementById("students");
/* Toddle's own DOM (Tailwind, read live): photo (or initials) in a small
   rounded wrapper, then "Last, First" and the post count. */
box.innerHTML=list.map((s,i)=>'<div class="group/tier flex justify-between py-2 pl-4 pr-5 border-l-4 mb-1 jr-row" data-id="'+s.id+'" style="display:flex;justify-content:space-between;padding:8px 20px 8px 16px;border-left:4px solid #ddd;margin-bottom:4px;cursor:pointer"><div class="flex w-full items-center" style="display:flex;align-items:center;width:100%"><div class="flex mr-2" style="display:flex;margin-right:8px"><span class="relative inline-flex overflow-hidden" style="position:relative;display:inline-flex;overflow:hidden;width:20px;height:20px;border-radius:4px">'+(i===0?'<img class="object-cover w-5 h-5 rounded-1 jr-photo" alt="" style="width:20px;height:20px;border-radius:4px;object-fit:cover;background:#c7d2fe" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">':'<span class="jr-photo" style="width:20px;height:20px;border-radius:4px;background:#fde68a;font-size:9px;display:flex;align-items:center;justify-content:center">'+s.firstName[0]+s.lastName[0]+'</span>')+'</span></div><span class="jr-name">'+s.lastName+', '+s.firstName+'</span></div><span class="jr-count">3</span></div>').join("");
/* React: the list component's props carry the students */
const listFiber={memoizedProps:{studentList:list,userId:ME,userType:"staff",courseId:"7001",filters:{},updateFilterObject(){},postCount:6},return:null};
box.querySelectorAll(".jr-row").forEach(row=>{
  const rowFiber={memoizedProps:{postCount:3},return:listFiber};
  row.querySelectorAll("*").forEach(el=>{el["__reactFiber$test"]={memoizedProps:{},return:rowFiber};});
  row["__reactFiber$test"]={memoizedProps:{},return:rowFiber};
  /* Toddle: a click on the row filters the posts by that student */
  row.addEventListener("click",()=>{window.__filteredBy=row.dataset.id;document.getElementById("posts").textContent="Posts by "+row.dataset.id;});
});`,
);

const rosterPage = (title) =>
  shell(
    title,
    `<h2>${title}</h2><table id="list"></table><div id="portal"></div>`,
    `
const kids=${JSON.stringify(Object.values(students).map((s) => ({ id: s.id, name: s.lastName + ", " + s.firstName, initials: s.firstName[0] + s.lastName[0] })))};
const list=document.getElementById("list");
/* Toddle's page loads its list on arrival (its own request, with its auth) */
gql([{operationName:"getClassStudents",query:"query getClassStudents{x}",variables:{id:"7001",academicYearIds:[AY]}}]);
kids.forEach(k=>{const tr=document.createElement("tr");tr.innerHTML='<td><div class="flex items-center" style="display:flex;gap:8px;align-items:center"><div class="Avatar__container___t trigger" aria-label="Show profile details for '+k.name+'" data-id="'+k.id+'" style="width:32px;height:32px;border-radius:50%;background:#c7d2fe;display:flex;align-items:center;justify-content:center;font-size:12px">'+k.initials+'</div><span class="roster-name">'+k.name+'</span></div></td><td><button type="button" class="row-menu" aria-haspopup="menu">⋮</button></td>';list.appendChild(tr);
  fiber(tr.querySelector(".trigger"),null,{id:k.id,userType:"student"});});
${POPOVER}
document.querySelectorAll(".trigger").forEach(el=>{
  el.addEventListener("mouseover",()=>openFor(el));
  el.addEventListener("mouseout",(e)=>{if(!el.contains(e.relatedTarget))scheduleClose();});
  /* here Toddle opens its popover on a click too */
  el.addEventListener("click",()=>{window.__toddleClicked=(window.__toddleClicked||0)+1;openFor(el);});
});`,
  );
const CLASS_SETTINGS = rosterPage("Class settings · Students");
const HOMEROOM = rosterPage("Homeroom · Students");

/* Toddle's admin portal (School setup → Students, /platform/school/<org>/…)
   and a class page, in one single-page app: the two buttons at the top
   move between them with history.pushState, as Toddle's router does, and
   redraw the list. No reload. In the admin portal the sidebar must not
   run: Toddle's own click (its popover, a name link) goes through. */
export const ADMIN_PATH = "/platform/school/1001/students";
export const SPA_CLASS_PATH = "/platform/1/class-settings/7002/students";
const SPA = shell(
  "School setup",
  `<nav><button type="button" id="nav-admin">School setup</button> <button type="button" id="nav-class">Class</button></nav><h2 id="where"></h2><table id="list"></table><div id="portal"></div>`,
  `
const kids=${JSON.stringify(Object.values(students).map((s) => ({ id: s.id, name: s.lastName + ", " + s.firstName, initials: s.firstName[0] + s.lastName[0], flags: s.alerts.length })))};
const ADMIN=${JSON.stringify(ADMIN_PATH)}, CLASS=${JSON.stringify(SPA_CLASS_PATH)};
${POPOVER}
function draw(){
  const admin=location.pathname.indexOf("/platform/school/")===0;
  document.getElementById("where").textContent=admin?"School setup · Students":"Class settings · Students";
  const list=document.getElementById("list");list.textContent="";
  kids.forEach(k=>{const tr=document.createElement("tr");tr.innerHTML='<td><div style="display:flex;gap:8px;align-items:center"><div class="Avatar__container___t trigger" aria-label="Show profile details for '+k.name+'" data-id="'+k.id+'" style="width:32px;height:32px;border-radius:50%;background:#c7d2fe;display:flex;align-items:center;justify-content:center;font-size:12px">'+k.initials+'</div><a class="spa-name" href="/platform/1/student-profile/'+k.id+'/overview">'+k.name+'</a>'+(k.flags?'<span class="StudentAlerts__container___t">⚑</span>':'')+'</div></td>';list.appendChild(tr);
    const t=tr.querySelector(".trigger");
    fiber(t,null,{id:k.id,userType:"student"});
    t.addEventListener("mouseover",()=>openFor(t));
    t.addEventListener("mouseout",(e)=>{if(!t.contains(e.relatedTarget))scheduleClose();});
    /* Toddle opens its popover on a click here too */
    t.addEventListener("click",()=>{window.__toddleClicked=(window.__toddleClicked||0)+1;openFor(t);});
    /* Toddle's router takes the name link: recorded, no page load */
    tr.querySelector(".spa-name").addEventListener("click",(e)=>{e.preventDefault();window.__navigatedTo=e.currentTarget.getAttribute("href");});
  });
}
document.getElementById("nav-admin").onclick=()=>{history.pushState(null,"",ADMIN);draw();};
document.getElementById("nav-class").onclick=()=>{history.pushState(null,"",CLASS);draw();};
gql([{operationName:"getClassStudents",query:"query getClassStudents{x}",variables:{id:"7002",academicYearIds:[AY]}}]);
draw();`,
);

export const PAGES = {
  [ADMIN_PATH]: SPA,
  [SPA_CLASS_PATH]: SPA,
  "/platform/1/class-settings/7001/students": CLASS_SETTINGS,
  "/platform/1/homeroom/9101/students": HOMEROOM,
  "/platform/1/class/7001/journal": JOURNAL,
  "/platform/1/gradebook/grid": GRID_PAGE,
  /* the same grid at a class's address, as Toddle's own gradebook is:
     where saving a grade can tell which class it is (issue 208) */
  "/platform/1/learning-course/6001/class/7001/gradebook/grid": GRID_PAGE,
  "/platform/1/students": STUDENTS_PAGE,
  "/platform/1/courses": HOME,
  "/platform/1/attendance": ATTENDANCE,
  "/platform/1/attendance-dashboard": DASHBOARD,
  "/platform/1/student-profile/8001/overview": PROFILE,
  "/platform/1/gradebook/assessments": GRADEBOOK,
  /* the same gradebook at a class's own address, as Toddle opens it: the
     toolbar's Class list reads the class from it (#184) */
  "/platform/1/learning-course/9/class/7001/gradebook/assessments": GRADEBOOK,
};
