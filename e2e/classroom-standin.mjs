/**
 * End to end: the stand-in Google Classroom, as e2e/toddle.mjs is Toddle's.
 *
 * Two halves, neither of which reaches Google:
 *
 * - PAGES: classroom.google.com's pages, answered by the browser's route
 *   (e2e/classroom.mjs). Only the address matters to the extension (a class
 *   page is /c/<segment>, src/lms/classroom.ts), so each is a bare page.
 * - WORKER: the test build's stand-in for the teacher's Google sign-in and
 *   Classroom's API, written into build/background.js in place of
 *   chrome.identity.getAuthToken and fetch (e2e/harness.mjs). Everything
 *   else the worker does is the real code: which questions it takes, from
 *   whom, the addresses it builds and how it cuts each answer down. A test
 *   browser can neither sign in to Google nor answer Chrome's sign-in
 *   window, and the worker's own requests are not the page's, so the API is
 *   answered inside the worker, where every address it asks is recorded
 *   (self.__teeE2eAsked).
 */

export const ORIGIN = "https://classroom.google.com";

/* The teacher's two classes, and a third that is someone else's. Each
   class page's segment is in its alternateLink, as Classroom's API gives
   it; the extension matches it, never decodes it. */
export const MINE = {
  id: "61001",
  segment: "NjEwMDE",
  name: "Grade 7 Science",
};
export const OTHER = {
  id: "61002",
  segment: "NjEwMDI",
  name: "Grade 8 Science",
};
export const NOT_MINE_SEGMENT = "OTkwMDk";

export const STUDENTS = Object.freeze([
  { id: "71001", name: "Amara Okafor" },
  { id: "71002", name: "Ben Tanaka" },
  { id: "71003", name: "Chipo Ndlovu" },
]);
export const TEACHER = { id: "81001", name: "Rudo Moyo" };
/* the class's published coursework, and the grades returned on it: Ben's
   lab report is graded but not returned (a draft), so it is not exported */
export const WORK = Object.freeze([
  { id: "91001", title: "Lab report", maxPoints: 20 },
  { id: "91002", title: "=1+1 quiz", maxPoints: 10 },
]);
export const GRADES = Object.freeze([
  { courseWorkId: "91001", userId: "71001", assignedGrade: 18 },
  { courseWorkId: "91001", userId: "71002", draftGrade: 15 },
  { courseWorkId: "91002", userId: "71001", assignedGrade: 9 },
  { courseWorkId: "91002", userId: "71003", assignedGrade: 7.5 },
]);
/* what the stand-in sign-in hands the worker: it must never reach a page */
export const TOKEN = "e2e-stand-in-classroom-token";
/* the spreadsheet the stand-in Sheets API makes for a class's attendance */
export const SHEET_ID = "e2eStandInSheet0123456789abcdef";

const page = (title) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head>` +
  `<body><main><h1>${title}</h1></main></body></html>`;

export const PAGES = {
  "/": page("Classes"),
  [`/c/${MINE.segment}`]: page(MINE.name),
  [`/c/${OTHER.segment}`]: page(OTHER.name),
  [`/c/${NOT_MINE_SEGMENT}`]: page("Someone else's class"),
};

/** The worker's stand-in, as source text the harness puts first in
    build/background.js: self.__teeE2eToken in place of
    chrome.identity.getAuthToken, self.__teeE2eFetch in place of fetch. */
export function workerStandIn() {
  const data = {
    courses: [MINE, OTHER].map((c) => ({
      id: c.id,
      name: c.name,
      section: "Room 12",
      ownerId: TEACHER.id,
      courseState: "ACTIVE",
      alternateLink: `${ORIGIN}/c/${c.segment}`,
    })),
    students: STUDENTS.map((s) => ({
      userId: s.id,
      profile: { id: s.id, name: { fullName: s.name } },
    })),
    teacher: {
      userId: TEACHER.id,
      profile: { id: TEACHER.id, name: { fullName: TEACHER.name } },
    },
    work: WORK.map((w) => ({ ...w, state: "PUBLISHED" })),
    grades: GRADES,
  };
  return `
/* e2e stand-in (e2e/classroom-standin.mjs): never in what ships */
self.__teeE2eAsked = [];
self.__teeE2eToken = async () => ({ token: ${JSON.stringify(TOKEN)} });
self.__teeE2eFetch = async (url, init) => {
  const data = ${JSON.stringify(data)};
  self.__teeE2eAsked.push(String(url));
  const ok = (body) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  const u = new URL(url);
  const auth = (init && init.headers && init.headers.Authorization) || "";
  /* the Sheets API, for attendance: a class's spreadsheet made, rows appended */
  if (u.origin === "https://sheets.googleapis.com" && auth === "Bearer " + ${JSON.stringify(TOKEN)}) {
    self.__teeE2eSheets = self.__teeE2eSheets || [];
    let body = null;
    try { body = JSON.parse((init && init.body) || "null"); } catch {}
    self.__teeE2eSheets.push({ url: String(url), method: init && init.method, body });
    if (init && init.method === "POST" && u.pathname === "/v4/spreadsheets")
      return ok({ spreadsheetId: ${JSON.stringify(SHEET_ID)} });
    if (init && init.method === "POST" && u.pathname.startsWith("/v4/spreadsheets/" + ${JSON.stringify(SHEET_ID)} + "/values/"))
      return ok({ updates: { updatedRows: ((body && body.values) || []).length } });
    return new Response("", { status: 404 });
  }
  if (u.origin !== "https://classroom.googleapis.com" || auth !== "Bearer " + ${JSON.stringify(TOKEN)})
    return new Response("", { status: 401 });
  const path = u.pathname.replace(/^\\/v1\\//, "");
  const course = (id) => data.courses.find((c) => c.id === id);
  let m;
  if (path === "courses") {
    if (["me", data.teacher.userId].includes(u.searchParams.get("teacherId"))) return ok({ courses: data.courses });
    if (u.searchParams.get("studentId")) return ok({ courses: data.courses.slice(0, 1) });
  }
  if ((m = /^courses\\/(\\d+)$/.exec(path)) && course(m[1])) return ok(course(m[1]));
  if ((m = /^courses\\/(\\d+)\\/students$/.exec(path)) && course(m[1]))
    return ok({ students: data.students });
  if ((m = /^courses\\/(\\d+)\\/teachers$/.exec(path)) && course(m[1]))
    return ok({ teachers: [data.teacher] });
  if ((m = /^courses\\/(\\d+)\\/courseWork$/.exec(path)) && course(m[1]))
    return ok({ courseWork: data.work });
  if ((m = /^courses\\/(\\d+)\\/courseWork\\/-\\/studentSubmissions$/.exec(path)) && course(m[1]))
    return ok({ studentSubmissions: data.grades });
  if ((m = /^userProfiles\\/(me|\\d+)$/.exec(path))) {
    const who = m[1] === "me" ? data.teacher : data.students.find((s) => s.userId === m[1]);
    if (who) return ok(who.profile);
  }
  return new Response("", { status: 404 });
};
`;
}
