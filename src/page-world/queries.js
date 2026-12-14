/* Toddle Enhancement Extension — every query the extension may send.
 *
 * The extension reads from Toddle through one channel: hook.js runs a query
 * with Toddle's own sign-in on behalf of the extension's other scripts. That
 * channel lives in the page, where any script could post to it. So it runs
 * ONLY the queries listed here, word for word, with variables of the expected
 * shape — nothing else, from anyone (allowed(), below). Adding a query means
 * adding it here, where review and test/closed-loop.test.mjs will see it.
 *
 * Loaded in both worlds: the page world (the gate, for hook.js, and the
 * page halves' check of Toddle's own API address) and the isolated world
 * (the query texts, for the roster, src/toddle/roster.js, and the
 * features). Frozen and
 * non-writable, so a page script
 * cannot swap the list.
 */
(function (root) {
  "use strict";
  /* Someone else's TEEQueries already here (only another extension could
     have put one there before this runs): it is not ours, so it is not
     trusted, and the channel stays shut (hook.js and the roster check this). */
  /* Fail closed: the page-world files distrust the list if the marker
     below exists in any form, whatever its value, so a script that got
     there first and defined the marker itself (say as false) still shuts
     the channel. The trusted path never defines the marker. */
  if (
    Object.getOwnPropertyDescriptor(root, "TEEQueries") ||
    Object.getOwnPropertyDescriptor(root, "__TEE_QUERIES_UNTRUSTED__")
  ) {
    try {
      Object.defineProperty(root, "__TEE_QUERIES_UNTRUSTED__", { value: true });
    } catch {}
    return; // marked or not, never ours
  }

  /* The gate below must not depend on anything a page script can change
     later (RegExp.prototype.test, String.prototype.endsWith, URL's getters,
     Array methods...): the built-ins it uses are captured now, before any
     page script runs, and the checks are written by hand. */
  /* Taken off their prototypes on purpose, and called through uncurry with
     an explicit `this`: the lint rule against unbound methods cannot know
     that, so it is switched off for these lines only. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var ownKeys = Object.keys;
  var hasOwn = uncurry(Object.prototype.hasOwnProperty);
  var isArray = Array.isArray;
  var charAt = uncurry(String.prototype.charCodeAt);
  var URLCtor = typeof URL === "function" ? URL : null;
  function getter(name) {
    var d = URLCtor && Object.getOwnPropertyDescriptor(URLCtor.prototype, name);
    return d && d.get ? uncurry(d.get) : null;
  }
  var urlProtocol = getter("protocol"),
    urlHostname = getter("hostname"),
    urlPathname = getter("pathname");
  /* oxlint-enable typescript/unbound-method */

  function endsWith(s, suffix) {
    if (s.length < suffix.length) return false;
    for (var i = 0; i < suffix.length; i++)
      if (charAt(s, s.length - suffix.length + i) !== charAt(suffix, i))
        return false;
    return true;
  }
  function digits(s, min, max) {
    if (typeof s !== "string" || s.length < min || s.length > max) return false;
    for (var i = 0; i < s.length; i++) {
      var c = charAt(s, i);
      if (c < 48 || c > 57) return false;
    }
    return true;
  }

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
    "query getAssignmentBasicDetails($id: ID!, $uids: [String!]) {",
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
    "          ... on StandardRubric { id label gradeScale { id } associateScoreTool { id scoreToolData { id maxScore } }",
    "            standardRubricCriterias { id label displaySequence",
    "              standard { id label code }",
    "              standardRubricDescriptors { id label description displaySequence score",
    "                gradeScaleValue { id label abbreviation color } } } }",
    "          ... on GenericRubric { id label genericRubricCriterias { id label description displaySequence maxScore",
    "              standard { id label code } benchmark { id label code }",
    "              descriptors: genericRubricDescriptors { id label description displaySequence score",
    "                gradeScaleValue { id label abbreviation color } } } }",
    "          ... on Rubric { id title criterias { id label displaySequence } indicators { id label displaySequence }",
    "            descriptors { id label criteria { id } indicator { id } } }",
    "          ... on Checklist { id title checklistItems { id label displaySequence } checklistOptionItems { id label displaySequence } }",
    "          ... on SinglePointRubric { id title criterias { id title subTitle isCriteriaStandardColumn } standards { id title subTitle displaySequence } }",
    "          ... on ScoreAssessmentTool { id scoreToolData { id maxScore } }",
    "          ... on CommentAssessmentTool { id }",
    "          ... on GradeScaleAssessmentTool { id gradeScaleToolData { id subType gradeScaleEntityDetail { id",
    "              gradeScaleValues { id label abbreviation displaySequence color } } } }",
    "          ... on GradeScaleEntityDetail { id gradeScaleValues { id label abbreviation displaySequence color } }",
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
  /* The same query without the grade scale's colours. Toddle's own app asks
     for `color` on a GradeScaleValue, so it is expected to be there; if a
     school's Toddle ever refuses it, the gradebook asks once more with this,
     and the gradebook works as before, with no badges. */
  var GRADEBOOK_PLAIN = GRADEBOOK.replace(/ color \}/g, " }");

  /* ---------- the roster: a student's classes, and classes' teachers ---------- */

  /* A class: its parent course; every teacher on it (collaborator) and the
     primary one(s) (userMap), each with their school email, for the
     sidebar's class view (staff emails only: students' are never asked for
     here). Rooms come from the student's timetable (studentDay). */
  var CLASS_FIELDS =
    "id title learningCourse { id title } " +
    "collaborator { edges { node { id firstName lastName email ... on Staff { designation { id title } displayRole } } } } " +
    "userMap(filters: {userTypes: [staff]}) { edges { node { isRemovedFromClass entities { entityType user { id firstName lastName email ... on Staff { designation { id title } displayRole } } } } } }";

  /* A student's grade is their year group's (yearGroup.grade), e.g. Grade 12
     for the Class of 2027. Not allGrades / grades: for a student with no year
     group set, those return every grade of their school division (Grades
     9-12 for a high school), which is not the student's grade. */
  function studentRoster() {
    return (
      "query getStudentDetails($id: ID!) { node(id: $id, type: STUDENT) { ... on Student { id firstName lastName preferredName " +
      "email sourceId profileImage enrollmentDate " +
      "yearGroup { id name grade { id name } } " +
      "familyMembers { id firstName lastName preferredName email phoneNumber } " +
      /* the profile's "Contact information": relationship, phones, email */
      "personalContacts { id firstName middleName lastName email phoneNumber secondPhoneNumber thirdPhoneNumber relationship } " +
      /* the school's additional profile fields, slots 1-8, in the order of
         Toddle's own getStudentOtherDetails; the sidebar shows only the
         ones labelled Student group and Room number; and the date of birth,
         for the student's age (the date itself is never shown) */
      "otherDetails { firstNameLocale lastNameLocale birthPlaceLocale dobLocale religionLocale primaryNationalityLocale seventhAdditionalField eighthAdditionalField dob } " +
      "courses(orderBy: TITLE, orderByDirection: ASC, filters: {archivalState: ACTIVE}) { " +
      CLASS_FIELDS +
      " } } } }"
    );
  }

  /** Text for n classes: c0..c(n-1), ids always passed as variables. */
  function classTeachers(n) {
    /* plain string building: the gate compares against this, so it must
       not go through Array methods a page could replace */
    var params = "",
      fields = "";
    for (var i = 0; i < n; i++) {
      params += (i ? ", " : "") + "$c" + i + ": ID!";
      fields +=
        (i ? " " : "") +
        "c" +
        i +
        ": node(id: $c" +
        i +
        ", type: COURSE) { ... on Course { " +
        CLASS_FIELDS +
        " } }";
    }
    return "query getCourseDetailsBatch(" + params + ") { " + fields + " }";
  }

  var MAX_CLASSES = 40; // roster.js BATCH

  /* More about a class, for the sidebar's class view: its subjects and
     grades. Toddle's public API names these on a class ("Get Classes":
     subjects { id name }, grades { id name }); the field names on the
     GraphQL course are NOT confirmed. So it is a query of its own, never
     part of CLASS_FIELDS: if Toddle refuses the names, only this answer
     fails, and the class, its teachers and every other query are as they
     were (the class view simply shows no Subject or Grade row). */
  var CLASS_DETAILS = "id subjects { id name } grades { id name }";

  /** Text for n classes' subjects and grades: c0..c(n-1), as
      classTeachers. */
  function classDetails(n) {
    var params = "",
      fields = "";
    for (var i = 0; i < n; i++) {
      params += (i ? ", " : "") + "$c" + i + ": ID!";
      fields +=
        (i ? " " : "") +
        "c" +
        i +
        ": node(id: $c" +
        i +
        ", type: COURSE) { ... on Course { " +
        CLASS_DETAILS +
        " } }";
    }
    return "query getCourseDetailsByIds(" + params + ") { " + fields + " }";
  }

  /* ---------- the student's day: today's marks and timetable ---------- */

  /* One student, one day: their attendance marks, and their timetable
     slots as Toddle's own profile Timetable tab asks for them (room,
     times, class, timetabled teachers). Toddle has two timetable models;
     a school's setting says which (Toddle2.0Timetable): v3 = the newer
     one, enrolledPeriodsV3, whose teachers come as { staff, type }. For
     the sidebar's Now card and its Today tab. */
  var DAY_MARKS =
    "attendanceV2(filters: $att) { edges { node { id date value { id label abbreviation color attendanceCategory { id color } } period { id label startTime endTime } course { id title } isHomeroomAttendance } } } " +
    /* the day's own (homeroom) mark, as Toddle's profile asks for it */
    "daily: attendanceV2(filters: $daily) { edges { node { id date value { id label abbreviation color attendanceCategory { id color } } isHomeroomAttendance } } } ";
  var SLOT_COMMON =
    "date isSelected day timetableSlotId location locationV2 { id label } startTime endTime period { id label startTime endTime } course { id title } ";
  function studentDay(v3) {
    return (
      "query " +
      (v3
        ? "getStudentTabsAttendanceDetails"
        : "getTimetableWidgetEnrolledPeriods") +
      "($id: ID!, $att: StudentAttendanceFilters, $daily: StudentAttendanceFilters, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id " +
      DAY_MARKS +
      (v3
        ? "enrolledPeriodsV3(filters: $per) { " +
          SLOT_COMMON +
          "teachers { staff { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } type } }"
        : "enrolledPeriodsV2(filters: $per) { " +
          SLOT_COMMON +
          "teachers { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } teachersV2 { staff { id firstName lastName email ... on Staff { designation { id title } displayRole } } type } }") +
      " } } }"
    );
  }

  /* One student's timetable for a week (Monday to Sunday at most): the
     same slots Toddle's own profile Timetable tab asks for, with no marks.
     For the Timetable tab's week and a class view's room and meeting
     times. Same fields as the day's slots, so nothing here is new to
     Toddle's schema; only the dates span more than one day. */
  function studentWeek(v3) {
    return (
      "query " +
      (v3 ? "getEnrolledPeriodsV3" : "getStudentsTimetableSlots") +
      "($id: ID!, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id " +
      (v3
        ? "enrolledPeriodsV3(filters: $per) { " +
          SLOT_COMMON +
          "teachers { staff { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } type } }"
        : "enrolledPeriodsV2(filters: $per) { " +
          SLOT_COMMON +
          "teachers { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } teachersV2 { staff { id firstName lastName email ... on Staff { designation { id title } displayRole } } type } }") +
      " } } }"
    );
  }

  /* The student's homeroom advisor(s) in an academic year, as Toddle's
     profile asks for them. Its own query: it needs the year, and a
     failure here must not cost the rest of the sidebar. */
  function studentHomeroom() {
    return (
      "query getStudentHomeroomAdvisors($id: ID!, $ay: ID!) { node(id: $id, type: STUDENT) { ... on Student { id " +
      'staffRelation(filters: {academicYearIds: [$ay], archivalState: ALL, relation: "HOMEROOM"}) { totalCount edges { node { id ... on Staff { id firstName lastName email profileImage designation { id title } displayRole } } } } } } }'
    );
  }

  /* A student's active flags, as Toddle's popover asks for them. Only ever
     sent when someone asks to see them (the sidebar's eye button, or flags
     shown everywhere). */
  function studentAlerts() {
    return (
      "query getStudentAlerts($id: ID!) { node(id: $id, type: STUDENT) { ... on Student { id " +
      "alerts(first: 50, filters: { status: ACTIVE }) { edges { node { id title description createdAt alertType { id name icon } } } } } } }"
    );
  }

  /* ---------- a teacher's class lists ---------- */

  /* A staff member's active classes, for the sidebar's teacher view, as a
     student's are asked for (studentRoster's courses). The `courses` field
     on Staff is NOT confirmed against Toddle: it is a query of its own, so
     if Toddle refuses it only the Class lists section says so, and nothing
     else in the sidebar changes. Toddle answers with what the signed-in
     teacher may see. */
  var STAFF_CLASS_FIELDS = "id title learningCourse { id title }";
  function staffClasses() {
    return (
      "query getStaffCourses($id: ID!) { node(id: $id, type: STAFF) { ... on Staff { id " +
      "courses(orderBy: TITLE, orderByDirection: ASC, filters: {archivalState: ACTIVE}) { " +
      STAFF_CLASS_FIELDS +
      " } } } }"
    );
  }

  /* A staff member's own record, for the header of their view when the
     click that opened it carried no class (a course's Staff members tab:
     the avatar gives an id and a name, nothing more). Every field checked
     on a live Toddle (10 December 2026). Its own query, failing on its own:
     without it the header keeps what the click gave. No contacts. */
  var STAFF_PROFILE_FIELDS =
    "id firstName lastName preferredName email profileImage designation { id title } displayRole subjects { id name }";
  function staffProfile() {
    return (
      "query getStaffBasicDetails($id: ID!) { node(id: $id, type: STAFF) { ... on Staff { " +
      STAFF_PROFILE_FIELDS +
      " } } }"
    );
  }

  /* One class's students: name and school email, for its class list. Asked
     only when a teacher opens that class's list. A class's `students` is a
     connection (Toddle's StudentsCourseConnection, checked on a live
     gradebook 2026-12-09): a plain list was refused, and the list said
     Toddle gave nothing. The first 500, so a default page size never cuts
     a class short. No contacts, no flags, no grades: a list of names to
     read, email or copy. */
  var CLASS_STUDENT_FIELDS = "id firstName lastName preferredName email";
  function classStudents() {
    return (
      "query getCourseStudents($id: ID!) { node(id: $id, type: COURSE) { ... on Course { id " +
      "students(first: 500) { totalCount edges { node { " +
      CLASS_STUDENT_FIELDS +
      " } } } } } }"
    );
  }

  /* ---------- the gradebook's writes (issue 208) ----------

     The only changes the extension may ever ask Toddle for: a grade in the
     gradebook, as Toddle's own gradebook saves it (watched on a mock class,
     14 December 2026), under Toddle's own operation names, with the least
     back. hook.js runs these from the gradebook's private port only, never
     from the window, and only while the teacher's "Edit grades" switch is
     on. Each is matched word for word, with exactly these variables. */

  /* A rubric level, a checklist tick or a single-point mark: one cell of
     one student's assessment tool. columnId null clears it. */
  var WRITE_TOOL_RESPONSE =
    "mutation handleAssessmentToolResponse($parentId: ID, $parentType: ASSESSMENT_TOOL_RESPONSE_PARENT_TYPE_ENUM, $studentAssessmentEvaluationId: ID!, $rowId: ID!, $columnId: ID, $subjectiveResponse: String, $type: ASSESSMENT_TOOL_TYPE_ENUM!, $createdBy: ID!, $creatorType: ASSESSMENT_TOOL_RESPONSE_CREATOR_TYPE_ENUM!, $assessmentToolId: ID) { planner { handleAssessmentToolResponse(input: {parentId: $parentId, parentType: $parentType, studentAssessmentEvaluationId: $studentAssessmentEvaluationId, rowId: $rowId, columnId: $columnId, type: $type, subjectiveResponse: $subjectiveResponse, createdBy: $createdBy, creatorType: $creatorType, assessmentToolId: $assessmentToolId}) { id } } }";
  /* A score, or a rating on a standard or learning goal. */
  var WRITE_RATINGS =
    "mutation createIBPYPElementRatings($elementRatings: [IBPYPElementRatingInput!]) { planner { createIBPYPElementRatings(input: $elementRatings) { id value ibPYPElementId ibPYPElementType } } }";
  /* A rating cleared. */
  var WRITE_CLEAR_RATINGS =
    "mutation deleteMultipleIBPYPElementRatings($input: [DeleteIBPYPElementRatingsInput!]) { planner { deleteMultipleIBPYPElementRatings(input: $input) } }";

  /* the assessment tools whose cells may be written */
  var TOOL_TYPES = [
    "RUBRIC",
    "STANDARD_BASED_RUBRIC",
    "SCORE_BASED_RUBRIC",
    "SINGLE_POINT_RUBRIC",
    "CHECKLIST",
  ];
  /* the ratings that may be written: a score, and a standard as Toddle's
     own gradebook rates it; others are added as they are seen */
  var RATED_ELEMENTS = ["UBD_LEARNING_STANDARD"];
  /* at most a class at a time */
  var MAX_WRITES = 200;

  function oneOf(v, list) {
    for (var i = 0; i < list.length; i++) if (v === list[i]) return true;
    return false;
  }
  /** "", or a score: digits, at most one ".", at most 8 characters. */
  function isScore(v) {
    if (typeof v !== "string" || v.length > 8) return false;
    var dot = 0;
    for (var i = 0; i < v.length; i++) {
      var c = charAt(v, i);
      if (c === 46) {
        if (++dot > 1 || i === 0 || i === v.length - 1) return false;
      } else if (c < 48 || c > 57) return false;
    }
    return true;
  }
  function listOf(v, each) {
    if (!isArray(v) || v.length < 1 || v.length > MAX_WRITES) return false;
    for (var i = 0; i < v.length; i++) if (!each(v[i])) return false;
    return true;
  }
  function toolResponseOk(v) {
    return (
      keysAre(v, [
        "parentId",
        "parentType",
        "studentAssessmentEvaluationId",
        "rowId",
        "columnId",
        "subjectiveResponse",
        "type",
        "createdBy",
        "creatorType",
        "assessmentToolId",
      ]) &&
      isId(v.parentId) &&
      v.parentType === "STUDENT_ASSIGNMENT" &&
      /* Toddle's own gradebook always sends this number */
      v.studentAssessmentEvaluationId === 123 &&
      isId(v.rowId) &&
      (v.columnId === null || isId(v.columnId)) &&
      v.subjectiveResponse === "" &&
      oneOf(v.type, TOOL_TYPES) &&
      isId(v.createdBy) &&
      v.creatorType === "STAFF" &&
      isId(v.assessmentToolId)
    );
  }
  function scoreRatingOk(r) {
    return (
      keysAre(r, [
        "studentId",
        "parentId",
        "parentType",
        "ibPYPElementType",
        "isPublished",
        "academicCriteriaSetId",
        "academicCriteriaValueId",
        "academicTermId",
        "value",
        "createdBy",
        "courseId",
        "source",
      ]) &&
      isId(r.studentId) &&
      isId(r.parentId) &&
      r.parentType === "STUDENT_ASSIGNMENT" &&
      r.ibPYPElementType === "SCORE" &&
      r.isPublished === false &&
      r.academicCriteriaSetId === "-9999" &&
      r.academicCriteriaValueId === "-9999" &&
      isId(r.academicTermId) &&
      isScore(r.value) &&
      isId(r.createdBy) &&
      isId(r.courseId) &&
      r.source === "GRADEBOOK"
    );
  }
  function elementRatingOk(r) {
    return (
      keysAre(r, [
        "studentId",
        "parentId",
        "parentType",
        "academicCriteriaValueId",
        "academicCriteriaSetId",
        "ibPYPElementId",
        "ibPYPElementType",
        "createdBy",
        "isPublished",
        "academicTermId",
        "source",
        "learningCourseId",
      ]) &&
      isId(r.studentId) &&
      isId(r.parentId) &&
      r.parentType === "STUDENT_ASSIGNMENT" &&
      isId(r.academicCriteriaValueId) &&
      isId(r.academicCriteriaSetId) &&
      isId(r.ibPYPElementId) &&
      oneOf(r.ibPYPElementType, RATED_ELEMENTS) &&
      isId(r.createdBy) &&
      r.isPublished === false &&
      isId(r.academicTermId) &&
      r.source === "GRADEBOOK" &&
      isId(r.learningCourseId)
    );
  }
  function clearRatingOk(r) {
    return (
      keysAre(r, [
        "studentId",
        "parentId",
        "parentType",
        "academicCriteriaSetId",
        "ibPYPElementId",
        "ibPYPElementType",
        "academicTermId",
      ]) &&
      isId(r.studentId) &&
      isId(r.parentId) &&
      r.parentType === "STUDENT_ASSIGNMENT" &&
      isId(r.academicCriteriaSetId) &&
      isId(r.ibPYPElementId) &&
      oneOf(r.ibPYPElementType, RATED_ELEMENTS) &&
      isId(r.academicTermId)
    );
  }

  /**
   * May hook.js send this write? Only one of the three, matched exactly,
   * with exactly its variables. Never through allowed(): a read can never
   * be a write, nor a write a read.
   */
  function allowedWrite(opName, query, variables) {
    var v = variables;
    if (opName === "handleAssessmentToolResponse")
      return query === WRITE_TOOL_RESPONSE && toolResponseOk(v);
    if (opName === "createIBPYPElementRatings")
      return (
        query === WRITE_RATINGS &&
        keysAre(v, ["elementRatings"]) &&
        listOf(v.elementRatings, function (r) {
          return scoreRatingOk(r) || elementRatingOk(r);
        })
      );
    if (opName === "deleteMultipleIBPYPElementRatings")
      return (
        query === WRITE_CLEAR_RATINGS &&
        keysAre(v, ["input"]) &&
        listOf(v.input, clearRatingOk)
      );
    return false;
  }

  /** "YYYY-MM-DD", checked character by character. */
  function isDay(v) {
    if (typeof v !== "string" || v.length !== 10) return false;
    for (var i = 0; i < 10; i++) {
      var c = charAt(v, i);
      if (i === 4 || i === 7) {
        if (c !== 45) return false; // "-"
      } else if (c < 48 || c > 57) return false;
    }
    return true;
  }
  function sameList(a, b) {
    for (var i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  /** The variables the day query takes, and nothing else: one day, the
      academic year and programme ids, Toddle's own flags as Toddle sets
      them. */
  function dayVariablesOk(v) {
    if (!keysAre(v, ["id", "att", "daily", "per"]) || !isId(v.id)) return false;
    var a = v.att,
      d = v.daily,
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
      keysAre(d, [
        "startDate",
        "endDate",
        "academicYearIds",
        "curriculumProgramIds",
        "isPeriodByAttendance",
        "onlyHomeroomAttendance",
      ]) &&
      d.startDate === a.startDate &&
      d.endDate === a.startDate &&
      d.academicYearIds === a.academicYearIds &&
      d.curriculumProgramIds === a.curriculumProgramIds &&
      d.isPeriodByAttendance === false &&
      d.onlyHomeroomAttendance === true &&
      keysAre(p, [
        "startDate",
        "endDate",
        "academicYearId",
        "isAllDayPeriods",
        "onlySelectedSlots",
        "filterByViewerClassAccess",
      ]) &&
      p.startDate === a.startDate &&
      p.endDate === a.startDate &&
      p.academicYearId === a.academicYearIds &&
      p.isAllDayPeriods === false &&
      p.onlySelectedSlots === true &&
      p.filterByViewerClassAccess === false
    );
  }

  /** Days since 1970-01-01 for a checked "YYYY-MM-DD" (the civil-days
      formula, plain arithmetic: nothing the page could replace). */
  function dayNumber(v) {
    function num(from, to) {
      var n = 0;
      for (var i = from; i < to; i++) n = n * 10 + (charAt(v, i) - 48);
      return n;
    }
    var y = num(0, 4),
      m = num(5, 7),
      d = num(8, 10);
    if (y < 1 || m < 1 || m > 12 || d < 1 || d > 31) return NaN;
    /* whole division of non-negative numbers, without Math */
    function div(a, b) {
      return (a - (a % b)) / b;
    }
    y -= m <= 2 ? 1 : 0;
    var era = div(y, 400),
      yoe = y - era * 400,
      doy = div(153 * (m + (m > 2 ? -3 : 9)) + 2, 5) + d - 1,
      doe = yoe * 365 + div(yoe, 4) - div(yoe, 100) + doy;
    return era * 146097 + doe - 719468;
  }

  /** The week query's variables: one student, a span of one to seven
      days, the academic year, Toddle's own flags as the day query sets
      them. */
  function weekVariablesOk(v) {
    if (!keysAre(v, ["id", "per"]) || !isId(v.id)) return false;
    var p = v.per;
    if (
      !keysAre(p, [
        "startDate",
        "endDate",
        "academicYearId",
        "isAllDayPeriods",
        "onlySelectedSlots",
        "filterByViewerClassAccess",
      ]) ||
      !isDay(p.startDate) ||
      !isDay(p.endDate)
    )
      return false;
    var span = dayNumber(p.endDate) - dayNumber(p.startDate);
    return (
      span >= 0 &&
      span <= 6 &&
      isId(p.academicYearId) &&
      p.isAllDayPeriods === false &&
      p.onlySelectedSlots === true &&
      p.filterByViewerClassAccess === false
    );
  }

  /* ---------- the gate ---------- */

  function isId(v) {
    return digits(v, 1, 30);
  }
  function keysAre(obj, keys) {
    if (!obj || typeof obj !== "object" || isArray(obj)) return false;
    if (ownKeys(obj).length !== keys.length) return false;
    for (var i = 0; i < keys.length; i++)
      if (!hasOwn(obj, keys[i])) return false;
    return true;
  }

  /**
   * May hook.js run this? Only a listed query, matched exactly, with exactly
   * the variables it declares, each of the right kind.
   */
  function allowed(opName, query, variables) {
    var v = variables;
    if (opName === "getAssignmentBasicDetails") {
      return (
        (query === GRADEBOOK || query === GRADEBOOK_PLAIN) &&
        keysAre(v, ["id", "uids"]) &&
        isId(v.id) &&
        isArray(v.uids) &&
        v.uids.length === LG_UIDS.length &&
        sameList(v.uids, LG_UIDS)
      );
    }
    if (opName === "getStudentDetails") {
      return query === studentRoster() && keysAre(v, ["id"]) && isId(v.id);
    }
    if (opName === "getStudentAlerts") {
      return query === studentAlerts() && keysAre(v, ["id"]) && isId(v.id);
    }
    if (opName === "getStudentHomeroomAdvisors") {
      return (
        query === studentHomeroom() &&
        keysAre(v, ["id", "ay"]) &&
        isId(v.id) &&
        isId(v.ay)
      );
    }
    if (
      opName === "getTimetableWidgetEnrolledPeriods" ||
      opName === "getStudentTabsAttendanceDetails"
    ) {
      return (
        query === studentDay(opName === "getStudentTabsAttendanceDetails") &&
        dayVariablesOk(v)
      );
    }
    if (
      opName === "getStudentsTimetableSlots" ||
      opName === "getEnrolledPeriodsV3"
    ) {
      return (
        query === studentWeek(opName === "getEnrolledPeriodsV3") &&
        weekVariablesOk(v)
      );
    }
    if (opName === "getStaffCourses") {
      return query === staffClasses() && keysAre(v, ["id"]) && isId(v.id);
    }
    if (opName === "getStaffBasicDetails") {
      return query === staffProfile() && keysAre(v, ["id"]) && isId(v.id);
    }
    if (opName === "getCourseStudents") {
      return query === classStudents() && keysAre(v, ["id"]) && isId(v.id);
    }
    if (opName === "getCourseDetailsBatch") {
      return classVariablesOk(v, query, classTeachers);
    }
    if (opName === "getCourseDetailsByIds") {
      return classVariablesOk(v, query, classDetails);
    }
    return false;
  }

  /** c0..c(n-1), each an id, and the text written for exactly n classes
      (at most one batch). */
  function classVariablesOk(v, query, textFor) {
    if (!v || typeof v !== "object" || isArray(v)) return false;
    var n = ownKeys(v).length;
    if (n < 1 || n > MAX_CLASSES || query !== textFor(n)) return false;
    /* own keys only: a value put on Object.prototype is never read */
    for (var i = 0; i < n; i++)
      if (!hasOwn(v, "c" + i) || !isId(v["c" + i])) return false;
    return true;
  }

  /** Is this Toddle's own GraphQL API? https, toddleapp.com or a subdomain
      of it (Toddle serves it from regional hosts), path /graphql. The hook
      takes Toddle's sign-in only from such requests and sends only to them,
      so no other script in the page can point the channel elsewhere. */
  function isToddleGraphql(url) {
    if (!URLCtor || !urlProtocol || !urlHostname || !urlPathname) return false;
    try {
      /* only a string: an object's own toString could say one thing now
         and another later */
      if (typeof url !== "string") return false;
      var u = new URLCtor(url, "https://web.toddleapp.com/");
      var h = urlHostname(u),
        p = urlPathname(u);
      return (
        urlProtocol(u) === "https:" &&
        (h === "toddleapp.com" || endsWith(h, ".toddleapp.com")) &&
        (endsWith(p, "/graphql") || endsWith(p, "/graphql/"))
      );
    } catch {
      return false;
    }
  }

  var api = Object.freeze({
    isToddleGraphql: isToddleGraphql,
    LG_UIDS: Object.freeze(LG_UIDS.slice()),
    GRADEBOOK: GRADEBOOK,
    GRADEBOOK_PLAIN: GRADEBOOK_PLAIN,
    CLASS_FIELDS: CLASS_FIELDS,
    studentRoster: studentRoster,
    classTeachers: classTeachers,
    CLASS_DETAILS: CLASS_DETAILS,
    classDetails: classDetails,
    studentDay: studentDay,
    studentWeek: studentWeek,
    studentHomeroom: studentHomeroom,
    studentAlerts: studentAlerts,
    staffClasses: staffClasses,
    staffProfile: staffProfile,
    classStudents: classStudents,
    MAX_CLASSES: MAX_CLASSES,
    allowed: allowed,
    allowedWrite: allowedWrite,
    WRITE_TOOL_RESPONSE: WRITE_TOOL_RESPONSE,
    WRITE_RATINGS: WRITE_RATINGS,
    WRITE_CLEAR_RATINGS: WRITE_CLEAR_RATINGS,
    TOOL_TYPES: Object.freeze(TOOL_TYPES.slice()),
    RATED_ELEMENTS: Object.freeze(RATED_ELEMENTS.slice()),
    MAX_WRITES: MAX_WRITES,
  });
  try {
    Object.defineProperty(root, "TEEQueries", { value: api });
  } catch {
    root.TEEQueries = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
