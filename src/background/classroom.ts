/**
 * Google Classroom's API, asked for the extension's Classroom pages (the
 * worker's job 5, worker.ts). The worker holds the teacher's Google
 * sign-in (chrome.identity), so no Classroom page and no content script
 * ever sees a token.
 *
 * Read only, and only these questions: the teacher's own classes, one
 * class, its students and its teachers, a person's name, the classes a
 * student is in or a teacher teaches, and, for the grades export, a class's published coursework
 * and its students' grades. Each question is built here from fixed addresses on
 * https://classroom.googleapis.com/v1/ and ids checked to be Classroom's
 * (digits, or "me"); a content script cannot choose the address. Each
 * answer is cut down to the fields the sidebar shows (ids, names, a class's
 * section and its address on classroom.google.com), and kept nowhere.
 *
 * Without a Google sign-in client in the manifest (`oauth2`, which only the
 * extension's owner can create), every question answers "not set up".
 */

export const API = "https://classroom.googleapis.com/v1/";
/** The read-only scopes the sign-in asks for (manifest.json `oauth2`). */
export const SCOPES = [
  "https://www.googleapis.com/auth/classroom.courses.readonly",
  "https://www.googleapis.com/auth/classroom.rosters.readonly",
] as const;
/** The grades export's scopes: the same, and read-only coursework and
    grades, asked for only when a teacher first exports a class (Google's
    incremental sign-in), never for the class list. */
export const GRADE_SCOPES = [
  ...SCOPES,
  "https://www.googleapis.com/auth/classroom.coursework.students.readonly",
] as const;

/** Classroom's ids are digits; "me" is the signed-in teacher. */
const ID = /^\d{1,30}$/;
const USER = /^(?:me|\d{1,30})$/;
/* a page of a list at most, and pages at most: a class of 3,000 */
const PAGE_SIZE = 100;
const MAX_PAGES = 30;
/* a class's grades: one per student per piece of work, so more pages
   (30 students by 300 pieces of work) */
const MAX_GRADE_PAGES = 90;

export type Ask =
  | { op: "courses" }
  | { op: "course"; courseId: string }
  | { op: "students"; courseId: string }
  | { op: "teachers"; courseId: string }
  | { op: "profile"; userId: string }
  | { op: "studentCourses"; userId: string }
  | { op: "teacherCourses"; userId: string }
  | { op: "coursework"; courseId: string }
  | { op: "submissions"; courseId: string };

/** The questions of the grades export, which need GRADE_SCOPES. Pure. */
export function needsGrades(ask: Ask): boolean {
  return ask.op === "coursework" || ask.op === "submissions";
}

/** The question in a message, checked field by field, or null. Pure. */
export function askFrom(v: unknown): Ask | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  switch (o.op) {
    case "courses":
      return { op: "courses" };
    case "course":
    case "students":
    case "teachers":
    case "coursework":
    case "submissions":
      return ID.test(s("courseId"))
        ? { op: o.op, courseId: s("courseId") }
        : null;
    case "profile":
    case "studentCourses":
    case "teacherCourses":
      return USER.test(s("userId")) ? { op: o.op, userId: s("userId") } : null;
    default:
      return null;
  }
}

/** The address a question asks, on API alone. Pure. */
export function urlFor(ask: Ask, pageToken = ""): string {
  const q = new URLSearchParams();
  let path: string;
  switch (ask.op) {
    case "courses":
      path = "courses";
      q.set("teacherId", "me");
      q.set("courseStates", "ACTIVE");
      break;
    case "course":
      path = `courses/${ask.courseId}`;
      break;
    case "students":
      path = `courses/${ask.courseId}/students`;
      break;
    case "teachers":
      path = `courses/${ask.courseId}/teachers`;
      break;
    case "profile":
      path = `userProfiles/${ask.userId}`;
      break;
    case "studentCourses":
      path = "courses";
      q.set("studentId", ask.userId);
      q.set("courseStates", "ACTIVE");
      break;
    case "teacherCourses":
      path = "courses";
      q.set("teacherId", ask.userId);
      q.set("courseStates", "ACTIVE");
      break;
    case "coursework":
      path = `courses/${ask.courseId}/courseWork`;
      q.set("courseWorkStates", "PUBLISHED");
      break;
    case "submissions":
      /* "-": every piece of work in the class */
      path = `courses/${ask.courseId}/courseWork/-/studentSubmissions`;
      break;
  }
  if (ask.op !== "course" && ask.op !== "profile")
    q.set("pageSize", String(PAGE_SIZE));
  if (pageToken) q.set("pageToken", pageToken);
  const query = q.toString();
  return API + path + (query ? `?${query}` : "");
}

export interface CourseOut {
  id: string;
  name: string;
  section: string;
  /* the class's owner, its primary teacher, or "" */
  ownerId: string;
  /* its own page on classroom.google.com, or "" */
  link: string;
}
export interface PersonOut {
  id: string;
  name: string;
}
/** A piece of published coursework, as the export needs it. */
export interface WorkOut {
  id: string;
  title: string;
  /* the most points it is out of, or null when it is not graded */
  maxPoints: number | null;
}
/** A student's grade on a piece of work: the grade returned to them only
    (assignedGrade), never a draft the teacher has not returned. */
export interface GradeOut {
  workId: string;
  userId: string;
  grade: number | null;
}
export type Answer =
  | { ok: true; courses: CourseOut[] }
  | { ok: true; work: WorkOut[] }
  | { ok: true; grades: GradeOut[] }
  | { ok: true; course: CourseOut | null }
  | { ok: true; people: PersonOut[] }
  | { ok: true; person: PersonOut | null }
  | { ok: false; error: "not-set-up" | "signed-out" | "refused" | "failed" };

const str = (v: unknown, max = 200) =>
  typeof v === "string" ? v.slice(0, max) : "";
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

/** A class page's address, kept only when it is Classroom's own. Pure. */
export function classroomLink(v: unknown): string {
  const s = str(v, 300);
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname === "classroom.google.com"
      ? u.origin + u.pathname
      : "";
  } catch {
    return "";
  }
}

export function courseOut(v: unknown): CourseOut | null {
  const c = obj(v);
  const id = str(c.id, 40);
  if (!ID.test(id)) return null;
  const owner = str(c.ownerId, 40);
  return {
    id,
    name: str(c.name),
    section: str(c.section),
    ownerId: ID.test(owner) ? owner : "",
    link: classroomLink(c.alternateLink),
  };
}

/** A student or teacher in a class (its userId and profile). */
export function memberOut(v: unknown): PersonOut | null {
  const m = obj(v);
  const p = obj(m.profile);
  const id = str(m.userId, 40) || str(p.id, 40);
  if (!ID.test(id)) return null;
  return { id, name: str(obj(p.name).fullName) };
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

export function workOut(v: unknown): WorkOut | null {
  const w = obj(v);
  const id = str(w.id, 40);
  if (!ID.test(id)) return null;
  return { id, title: str(w.title), maxPoints: num(w.maxPoints) };
}

export function gradeOut(v: unknown): GradeOut | null {
  const g = obj(v);
  const workId = str(g.courseWorkId, 40);
  const userId = str(g.userId, 40);
  if (!ID.test(workId) || !ID.test(userId)) return null;
  return { workId, userId, grade: num(g.assignedGrade) };
}

export function profileOut(v: unknown): PersonOut | null {
  const p = obj(v);
  const id = str(p.id, 40);
  if (!ID.test(id)) return null;
  return { id, name: str(obj(p.name).fullName) };
}

export interface Deps {
  /** The teacher's token for these scopes, asking them to sign in only
      when interactive; null when there is none. Throws "not-set-up"
      without a client. */
  token(
    interactive: boolean,
    scopes: readonly string[],
  ): Promise<string | null>;
  /** Forget a token Google refused (signed out, or access withdrawn). */
  drop(token: string): Promise<void>;
  fetch(url: string, init: RequestInit): Promise<Response>;
}

async function getJson(
  deps: Deps,
  url: string,
  interactive: boolean,
  scopes: readonly string[] = SCOPES,
): Promise<
  | { ok: true; json: unknown }
  | { ok: false; error: "signed-out" | "refused" | "failed" | "not-set-up" }
> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let token: string | null;
    try {
      token = await deps.token(interactive, scopes);
    } catch (e) {
      return {
        ok: false,
        error:
          e instanceof Error && e.message === "not-set-up"
            ? "not-set-up"
            : "signed-out",
      };
    }
    if (!token) return { ok: false, error: "signed-out" };
    let res: Response;
    try {
      res = await deps.fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      });
    } catch {
      return { ok: false, error: "failed" };
    }
    if (res.status === 401 && attempt === 0) {
      /* a stale token: forget it, and ask once more */
      await deps.drop(token);
      continue;
    }
    if (res.status === 401) return { ok: false, error: "signed-out" };
    if (res.status === 403 || res.status === 404)
      return { ok: false, error: "refused" };
    if (!res.ok) return { ok: false, error: "failed" };
    try {
      return { ok: true, json: await res.json() };
    } catch {
      return { ok: false, error: "failed" };
    }
  }
  return { ok: false, error: "signed-out" };
}

/** A list question, page by page (MAX_PAGES at most). */
async function list<T>(
  deps: Deps,
  ask: Ask,
  key: string,
  map: (v: unknown) => T | null,
  interactive: boolean,
): Promise<
  | { ok: true; items: T[] }
  | { ok: false; error: "not-set-up" | "signed-out" | "refused" | "failed" }
> {
  const items: T[] = [];
  let token = "";
  const grades = needsGrades(ask);
  const pages = ask.op === "submissions" ? MAX_GRADE_PAGES : MAX_PAGES;
  for (let page = 0; page < pages; page++) {
    const got = await getJson(
      deps,
      urlFor(ask, token),
      interactive,
      grades ? GRADE_SCOPES : SCOPES,
    );
    if (!got.ok) return got;
    const body = obj(got.json);
    const rows = Array.isArray(body[key]) ? (body[key] as unknown[]) : [];
    for (const r of rows) {
      const m = map(r);
      if (m) items.push(m);
    }
    token = str(body.nextPageToken, 500);
    if (!token) break;
  }
  return { ok: true, items };
}

/** Answer a question (checked by askFrom) from Classroom's API. */
export async function answer(
  ask: Ask,
  deps: Deps,
  interactive = false,
): Promise<Answer> {
  switch (ask.op) {
    case "courses":
    case "studentCourses":
    case "teacherCourses": {
      const r = await list(deps, ask, "courses", courseOut, interactive);
      return r.ok ? { ok: true, courses: r.items } : r;
    }
    case "students":
    case "teachers": {
      const r = await list(deps, ask, ask.op, memberOut, interactive);
      return r.ok ? { ok: true, people: r.items } : r;
    }
    case "course": {
      const r = await getJson(deps, urlFor(ask), interactive);
      return r.ok ? { ok: true, course: courseOut(r.json) } : r;
    }
    case "profile": {
      const r = await getJson(deps, urlFor(ask), interactive);
      return r.ok ? { ok: true, person: profileOut(r.json) } : r;
    }
    case "coursework": {
      const r = await list(deps, ask, "courseWork", workOut, interactive);
      return r.ok ? { ok: true, work: r.items } : r;
    }
    case "submissions": {
      const r = await list(
        deps,
        ask,
        "studentSubmissions",
        gradeOut,
        interactive,
      );
      return r.ok ? { ok: true, grades: r.items } : r;
    }
  }
}

/** Is a message's sender this extension's own Classroom content script?
    Pure. */
export function fromClassroom(
  sender: { id?: string; url?: string; tab?: unknown } | undefined,
  selfId: string,
): boolean {
  if (!sender || sender.id !== selfId || !sender.tab) return false;
  try {
    const u = new URL(sender.url ?? "");
    return u.protocol === "https:" && u.hostname === "classroom.google.com";
  } catch {
    return false;
  }
}

/** The message a Classroom page sends, by its type. */
export const MESSAGE = "tee-classroom";

/** chrome's own: the token from chrome.identity, with the manifest's client. */
export function chromeDeps(): Deps {
  return {
    async token(interactive, scopes) {
      if (!chrome.runtime.getManifest().oauth2?.client_id)
        throw new Error("not-set-up");
      try {
        const got = await chrome.identity.getAuthToken({
          interactive,
          scopes: [...scopes],
        });
        return got?.token ?? null;
      } catch {
        return null;
      }
    },
    async drop(token) {
      try {
        await chrome.identity.removeCachedAuthToken({ token });
      } catch {
        /* already gone */
      }
    },
    fetch: (url, init) => fetch(url, init),
  };
}
