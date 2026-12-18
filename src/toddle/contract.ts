/**
 * The Toddle contract: everything the extension relies on in Toddle's own
 * page, per feature, in one list. Toddle publishes none of it and changes
 * it without notice, so each entry is what a feature checks at the moment
 * it relies on it (src/toddle/compat/record.ts), and what a compatibility
 * report names (src/toddle/compat/report.ts).
 *
 * Every entry is documented in docs/data-schema.md ("Toddle compatibility")
 * and the document lists no entry that is not here (src/toddle/contract.test.ts).
 *
 * `runtime`: checked while the feature runs, so a report says ok, missing or
 * changed. Without it, the entry is listed (and documented) but not yet
 * checked: a report says "not checked".
 * `required`: the feature pauses when it is broken (red); otherwise the
 * feature carries on with less (amber).
 */

export type FeatureId =
  | "gradebook"
  | "attendance"
  | "sidebar"
  | "flags"
  | "home";

export const FEATURES: readonly { id: FeatureId; title: string }[] = [
  { id: "gradebook", title: "Gradebook columns and export" },
  { id: "attendance", title: "Attendance dashboard and excusals" },
  { id: "sidebar", title: "Student sidebar" },
  { id: "flags", title: "Student flags switch" },
  { id: "home", title: "Home page: My classes and teacher names" },
];

export type ContractKind =
  | "dom"
  | "react-key"
  | "react-props"
  | "graphql"
  | "app-state"
  | "app-action"
  | "page-hook"
  | "style";

export interface Contract {
  id: string;
  feature: FeatureId;
  kind: ContractKind;
  /** What is relied on: a selector, a key format, an operation name. */
  what: string;
  /** For GraphQL: the fields read. */
  fields?: readonly string[];
  runtime: boolean;
  required: boolean;
}

export const CONTRACTS: readonly Contract[] = [
  /* ---------- the gradebook ---------- */
  {
    id: "gradebook.grid.container",
    feature: "gradebook",
    kind: "dom",
    what: '[class*="AssessmentGradebookDataGrid__container"]',
    runtime: true,
    required: true,
  },
  {
    id: "gradebook.header.table",
    feature: "gradebook",
    kind: "dom",
    what: 'table.gradebook-table-header or table[class*="NewDataGridAdapters__headerTable"], two header rows',
    runtime: true,
    required: false,
  },
  {
    id: "gradebook.header.assignment-key",
    feature: "gradebook",
    kind: "react-key",
    what: "<digits> (the assignment id), on the header's first row",
    runtime: true,
    required: true,
  },
  {
    id: "gradebook.header.tool-key",
    feature: "gradebook",
    kind: "react-key",
    what: "<aid>__evaluationStatus__<anchor>, on the header's second row (none when no listed assessment has a tool to expand)",
    runtime: true,
    required: false,
  },
  {
    id: "gradebook.grid.data-editor",
    feature: "gradebook",
    kind: "react-props",
    what: '[class*="gdg-"] host; a fiber above it with columns[] and getCellContent',
    runtime: true,
    required: false,
  },
  {
    id: "gradebook.grid.column-id",
    feature: "gradebook",
    kind: "react-props",
    what: "column ids <aid>__evaluationStatus__<toolId>_<TOOL_TYPE> (none when no listed assessment has a tool to expand)",
    runtime: true,
    required: false,
  },
  {
    id: "gradebook.grid.student-cell",
    feature: "gradebook",
    kind: "react-props",
    what: "student cell: copyData (email), data.tooltip.props (id, userType)",
    runtime: false,
    required: false,
  },
  {
    id: "gradebook.graphql.getGradebookAssignments",
    feature: "gradebook",
    kind: "graphql",
    what: "getGradebookAssignments",
    fields: ["id", "contentType", "title", "assessmentType", "assessmentTools"],
    runtime: true,
    required: true,
  },
  {
    id: "gradebook.graphql.getAssignmentBasicDetails",
    feature: "gradebook",
    kind: "graphql",
    what: "getAssignmentBasicDetails",
    runtime: true,
    required: false,
  },
  {
    id: "gradebook.page-hook.grid-render",
    feature: "gradebook",
    kind: "page-hook",
    what: "the DataEditor's render, patched (gradebook-grid.js)",
    runtime: false,
    required: false,
  },

  /* ---------- the Attendance dashboard ---------- */
  {
    id: "attendance.dom.students-row",
    feature: "attendance",
    kind: "dom",
    what: '[class*="StudentsAttendanceDetailsTable__avatarWithSubtextContainer"]',
    runtime: true,
    required: true,
  },
  {
    id: "attendance.graphql.getStudentTabsAllAttendanceDetails",
    feature: "attendance",
    kind: "graphql",
    what: "getStudentTabsAllAttendanceDetails",
    runtime: false,
    required: true,
  },
  {
    id: "attendance.dom.excusals-row",
    feature: "attendance",
    kind: "dom",
    what: '[class*="StudentDetails__studentNametext"], [class*="DurationText__durationDateText"]',
    runtime: false,
    required: false,
  },
  {
    id: "attendance.graphql.getOrganizationAttendanceExcusal",
    feature: "attendance",
    kind: "graphql",
    what: "getOrganizationAttendanceExcusal",
    runtime: false,
    required: false,
  },
  {
    id: "attendance.graphql.getCurriculumProgramPeriodSet",
    feature: "attendance",
    kind: "graphql",
    what: "getCurriculumProgramPeriodSet",
    runtime: false,
    required: false,
  },
  {
    id: "attendance.graphql.getRoutineRotationDays",
    feature: "attendance",
    kind: "graphql",
    what: "getRoutineRotationDays",
    runtime: false,
    required: false,
  },

  /* ---------- the student sidebar ---------- */
  {
    id: "sidebar.dom.avatar-label",
    feature: "sidebar",
    kind: "dom",
    what: '[aria-label^="Show profile details for"]',
    runtime: false,
    required: true,
  },
  {
    id: "sidebar.react-props.person",
    feature: "sidebar",
    kind: "react-props",
    what: "id and userType in the props above an avatar",
    runtime: false,
    required: true,
  },
  {
    id: "sidebar.app-state.chat",
    feature: "sidebar",
    kind: "app-state",
    what: "login.messagingChatId, login.isGlobalTrayEnabled",
    runtime: false,
    required: false,
  },
  {
    id: "sidebar.app-state.school-settings",
    feature: "sidebar",
    kind: "app-state",
    what: "Apollo cache settings …Toddle2.0Timetable, …AdditionalFieldLabel",
    runtime: false,
    required: false,
  },
  {
    id: "sidebar.app-action.chat",
    feature: "sidebar",
    kind: "app-action",
    what: "SET_MESSAGING_USER_ID, SET_GLOBAL_TRAY_RETRACTED_STATE",
    runtime: false,
    required: false,
  },

  /* ---------- student flags ---------- */
  {
    id: "flags.dom.alerts",
    feature: "flags",
    kind: "dom",
    what: '[class*="StudentAlerts__"], [class*="StudentAlertIcons__"], [class*="StudentAlertsSection__"]',
    runtime: true,
    required: true,
  },
  {
    id: "flags.grid.alert-icons",
    feature: "flags",
    kind: "react-props",
    what: "the gradebook's student cell: data.alertIcons",
    runtime: false,
    required: true,
  },

  /* ---------- the home page ---------- */
  {
    id: "home.graphql.getCoursesFeed",
    feature: "home",
    kind: "graphql",
    what: "getCoursesFeed",
    fields: ["id", "title"],
    runtime: true,
    required: true,
  },
  {
    id: "home.dom.course-row",
    feature: "home",
    kind: "dom",
    what: '[data-test-id^="course-feed-table-class-"]',
    runtime: false,
    required: false,
  },
  {
    id: "home.page-hook.apollo",
    feature: "home",
    kind: "page-hook",
    what: "Toddle's Apollo client, from the React container",
    runtime: false,
    required: false,
  },

  /* ---------- the query channel (hook.js), for the gradebook and the
     sidebar alike ---------- */
  {
    id: "gradebook.page-hook.requests",
    feature: "gradebook",
    kind: "page-hook",
    what: "Toddle's own GraphQL requests: endpoint and sign-in headers (hook.js)",
    runtime: false,
    required: true,
  },
  /* Toddle answering the extension's own queries at all. From 14 December
     2026 Toddle refused requests by operation name ("tee…", "gbx…"); hook.js
     now reports such a refusal as `blocked` (Toddle answers a bare
     `{ __typename }` but not the query), and these turn red. */
  {
    id: "gradebook.page-hook.query-channel",
    feature: "gradebook",
    kind: "page-hook",
    what: "the extension's queries, under Toddle's own operation names, answered (hook.js: not blocked)",
    runtime: true,
    required: true,
  },
  /* the gradebook's writes (issue 208): Toddle taking a saved grade */
  {
    id: "gradebook.page-hook.write-channel",
    feature: "gradebook",
    kind: "page-hook",
    what: "a grade saved: handleAssessmentToolResponse, createIBPYPElementRatings, deleteMultipleIBPYPElementRatings (hook.js runWrite)",
    runtime: true,
    required: false,
  },
  {
    id: "attendance.page-hook.query-channel",
    feature: "attendance",
    kind: "page-hook",
    what: "the extension's queries, under Toddle's own operation names, answered (hook.js: not blocked)",
    runtime: true,
    required: true,
  },
  {
    id: "sidebar.page-hook.query-channel",
    feature: "sidebar",
    kind: "page-hook",
    what: "the extension's queries, under Toddle's own operation names, answered (hook.js: not blocked)",
    runtime: true,
    required: true,
  },
];

export function contract(id: string): Contract | undefined {
  return CONTRACTS.find((c) => c.id === id);
}
