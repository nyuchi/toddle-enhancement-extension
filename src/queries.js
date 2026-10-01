/* Toddle Enhancement Extension — every query the extension may send.
 *
 * The extension reads from Toddle through one channel: hook.js runs a query
 * with Toddle's own sign-in on behalf of the extension's other scripts. That
 * channel lives in the page, where any script could post to it. So it runs
 * ONLY the queries listed here, word for word, with variables of the expected
 * shape — nothing else, from anyone (allowed(), below). Adding a query means
 * adding it here, where review and test/closed-loop.test.mjs will see it.
 *
 * Loaded in both worlds: the page world (for hook.js and roster.js) and the
 * isolated world (for content.js). Frozen and non-writable, so a page script
 * cannot swap the list.
 */
(function (root) {
  "use strict";
  if (root.TEEQueries) return;

  /* ---------- the gradebook: one assessment's tools and results ---------- */

  var LG_UIDS = [
    "learningStandardUBD",
    "atlsUBD",
    "benchmarks",
    "atls",
    "lp",
    "learningStandardMYP",
    "atlsMYP",
    "objectivesMYP",
    "interdisciplinaryCriteriaMYP",
    "subjectStandardDP",
    "atlDP",
    "learnerProfileDP",
    "syllabusContentDP",
    "lpMYP",
  ];

  var GRADEBOOK = [
    "query gbxAssessment($id: ID!, $uids: [String!]) {",
    "  node(id: $id, type: ASSIGNMENT) {",
    "    id",
    "    ... on Assignment {",
    "      id contentType",
    "      content { id ... on Assessment { id title { id value } assessmentType { id value } isLearningGoalsEvaluationEnabled",
    "        fields(uids: $uids) { id uid resolvedMinimalTree { id type",
    "          ... on ResolvedFieldPlannerElementSet { nodes { id label code displaySequence type } }",
    "          ... on ResolvedFieldBenchmarkSet { benchmarks { id label code type } }",
    "          ... on ResolvedFieldATLSet { atls { id label } }",
    "          ... on ResolvedFieldLPSet { learnerProfiles { id label } } } }",
    "        assessmentTools { edges { node { id assessmentToolType assessmentToolItem { id",
    "          ... on StandardRubric { id label associateScoreTool { id scoreToolData { id maxScore } }",
    "            standardRubricCriterias { id label displaySequence",
    "              standard { id label code }",
    "              standardRubricDescriptors { id label description displaySequence score",
    "                gradeScaleValue { id label abbreviation } } } }",
    "          ... on GenericRubric { id label genericRubricCriterias { id label description displaySequence maxScore",
    "              standard { id label code } benchmark { id label code }",
    "              descriptors: genericRubricDescriptors { id label description displaySequence score",
    "                gradeScaleValue { id label abbreviation } } } }",
    "          ... on Rubric { id title criterias { id label displaySequence } indicators { id label displaySequence }",
    "            descriptors { id label criteria { id } indicator { id } } }",
    "          ... on Checklist { id title checklistItems { id label displaySequence } checklistOptionItems { id label displaySequence } }",
    "          ... on SinglePointRubric { id title criterias { id title subTitle isCriteriaStandardColumn } standards { id title subTitle displaySequence } }",
    "          ... on ScoreAssessmentTool { id scoreToolData { id maxScore } }",
    "          ... on CommentAssessmentTool { id }",
    "          ... on GradeScaleAssessmentTool { id gradeScaleToolData { id subType gradeScaleEntityDetail { id",
    "              gradeScaleValues { id label abbreviation displaySequence } } } }",
    "          ... on GradeScaleEntityDetail { id gradeScaleValues { id label abbreviation displaySequence } }",
    "          ... on StandardTool { id label toolData { id entityType entityId displaySequence standard { id label code } benchmark { id label code } } }",
    "          ... on LearningGoalTool { id label toolData { id entityType entityId displaySequence standard { id label code } benchmark { id label code } } }",
    "        } } } } } }",
    "      assignedStudents { id status isSubmitted isEvaluated",
    "        student { id firstName lastName email sourceId }",
    "        toolResponses: toolResponsesV2(filters: {userFilter: ALL}) {",
    "          id toolId toolType toolResponses { id rowId columnId subjectiveResponse isDeleted } }",
    "        ibPYPElementRatings { id value ibPYPElementId ibPYPElementType isDeleted academicCriteriaValue { id label abbreviation } }",
    "        elementRemarks { id message ibPYPElementId ibPYPElementType isDeleted } }",
    "    }",
    "  }",
    "}",
  ].join("\n");

  /* ---------- the roster: a student's classes, and classes' teachers ---------- */

  /* A class: its parent course; every teacher on it (collaborator) and the
     primary one(s) (userMap), each with their school email, for the
     sidebar's class view (staff emails only: students' are never asked for
     here); and its timetable slots (periodsV3), whose location is the room
     and whose startTime matches a slot to a block. */
  var CLASS_FIELDS =
    "id title learningCourse { id title } " +
    "collaborator { edges { node { id firstName lastName email } } } " +
    "userMap(filters: {userTypes: [staff]}) { edges { node { isRemovedFromClass entities { entityType user { id firstName lastName email } } } } } " +
    "periodsV3 { edges { node { location startTime } } }";

  /* A student's grade is their year group's (yearGroup.grade), e.g. Grade 12
     for the Class of 2027. Not allGrades / grades: for a student with no year
     group set, those return every grade of their school division (Grades
     9-12 for a high school), which is not the student's grade. */
  function studentRoster() {
    return (
      "query teeStudentRoster($id: ID!) { node(id: $id, type: STUDENT) { ... on Student { id firstName lastName preferredName " +
      "email sourceId profileImage enrollmentDate " +
      "yearGroup { id name grade { id name } } " +
      "familyMembers { id firstName lastName preferredName email } " +
      "courses(orderBy: TITLE, orderByDirection: ASC, filters: {archivalState: ACTIVE}) { " +
      CLASS_FIELDS +
      " } } } }"
    );
  }

  /** Text for n classes: c0..c(n-1), ids always passed as variables. */
  function classTeachers(n) {
    var params = [],
      fields = [];
    for (var i = 0; i < n; i++) {
      params.push("$c" + i + ": ID!");
      fields.push(
        "c" +
          i +
          ": node(id: $c" +
          i +
          ", type: COURSE) { ... on Course { " +
          CLASS_FIELDS +
          " } }",
      );
    }
    return (
      "query teeClassTeachers(" +
      params.join(", ") +
      ") { " +
      fields.join(" ") +
      " }"
    );
  }

  var MAX_CLASSES = 40; // roster.js BATCH

  /* ---------- the student now: today's marks and timetable ---------- */

  /* One student, one day: their attendance marks and their timetable, as
     Toddle's own attendance pages ask for them. For the sidebar's "Now":
     the block they are in, the class, and the mark. */
  function studentNow() {
    return (
      "query teeStudentNow($id: ID!, $att: StudentAttendanceFilters, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id " +
      "attendanceV2(filters: $att) { edges { node { id date value { id label abbreviation color attendanceCategory { id color } } period { id label startTime endTime } course { id title } isHomeroomAttendance } } } " +
      "enrolledPeriodsV2(filters: $per) { period { id label startTime endTime } day isSelected course { id title } } } } }"
    );
  }

  function isDay(v) {
    return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  /** The variables teeStudentNow takes, and nothing else: one day, the
      academic year and programme ids, Toddle's own flags as Toddle sets
      them. */
  function nowVariablesOk(v) {
    if (!keysAre(v, ["id", "att", "per"]) || !isId(v.id)) return false;
    var a = v.att,
      p = v.per;
    return (
      keysAre(a, [
        "startDate",
        "endDate",
        "academicYearIds",
        "curriculumProgramIds",
        "isPeriodByAttendance",
        "onlyHomeroomAttendance",
      ]) &&
      isDay(a.startDate) &&
      a.endDate === a.startDate &&
      isId(a.academicYearIds) &&
      isId(a.curriculumProgramIds) &&
      a.isPeriodByAttendance === true &&
      a.onlyHomeroomAttendance === false &&
      keysAre(p, [
        "startDate",
        "endDate",
        "academicYearId",
        "curriculumProgramIds",
        "isAllDayPeriods",
        "excludeAttendanceDisabledCourses",
      ]) &&
      p.startDate === a.startDate &&
      p.endDate === a.startDate &&
      p.academicYearId === a.academicYearIds &&
      p.curriculumProgramIds === a.curriculumProgramIds &&
      p.isAllDayPeriods === false &&
      p.excludeAttendanceDisabledCourses === true
    );
  }

  /* ---------- the gate ---------- */

  function isId(v) {
    return typeof v === "string" && /^\d{1,30}$/.test(v);
  }
  function keysAre(obj, keys) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
    var have = Object.keys(obj).sort();
    var want = keys.slice().sort();
    return (
      have.length === want.length &&
      have.every(function (k, i) {
        return k === want[i];
      })
    );
  }

  /**
   * May hook.js run this? Only a listed query, matched exactly, with exactly
   * the variables it declares, each of the right kind.
   */
  function allowed(opName, query, variables) {
    var v = variables;
    if (opName === "gbxAssessment") {
      return (
        query === GRADEBOOK &&
        keysAre(v, ["id", "uids"]) &&
        isId(v.id) &&
        Array.isArray(v.uids) &&
        v.uids.length === LG_UIDS.length &&
        v.uids.every(function (u, i) {
          return u === LG_UIDS[i];
        })
      );
    }
    if (opName === "teeStudentRoster") {
      return query === studentRoster() && keysAre(v, ["id"]) && isId(v.id);
    }
    if (opName === "teeStudentNow") {
      return query === studentNow() && nowVariablesOk(v);
    }
    if (opName === "teeClassTeachers") {
      if (!v || typeof v !== "object") return false;
      var n = Object.keys(v).length;
      if (n < 1 || n > MAX_CLASSES || query !== classTeachers(n)) return false;
      for (var i = 0; i < n; i++) if (!isId(v["c" + i])) return false;
      return true;
    }
    return false;
  }

  /** Is this Toddle's own GraphQL API? https, toddleapp.com or a subdomain
      of it (Toddle serves it from regional hosts), path /graphql. The hook
      takes Toddle's sign-in only from such requests and sends only to them,
      so no other script in the page can point the channel elsewhere. */
  function isToddleGraphql(url) {
    try {
      var u = new URL(String(url), "https://web.toddleapp.com/");
      var h = u.hostname;
      return (
        u.protocol === "https:" &&
        (h === "toddleapp.com" || /\.toddleapp\.com$/.test(h)) &&
        /\/graphql\/?$/.test(u.pathname)
      );
    } catch (e) {
      return false;
    }
  }

  var api = Object.freeze({
    isToddleGraphql: isToddleGraphql,
    LG_UIDS: Object.freeze(LG_UIDS.slice()),
    GRADEBOOK: GRADEBOOK,
    CLASS_FIELDS: CLASS_FIELDS,
    studentRoster: studentRoster,
    classTeachers: classTeachers,
    studentNow: studentNow,
    MAX_CLASSES: MAX_CLASSES,
    allowed: allowed,
  });
  try {
    Object.defineProperty(root, "TEEQueries", { value: api });
  } catch (e) {
    root.TEEQueries = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
