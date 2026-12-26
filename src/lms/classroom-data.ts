/**
 * What Google Classroom answers (src/lms/data.ts), asked of the
 * extension's worker, which holds the teacher's Google sign-in and asks
 * Classroom's API (src/background/classroom.ts). Nothing here sees a token
 * or chooses an address: it sends a question by name, with ids.
 *
 * Classroom has no timetable, homeroom, student flags or a class's
 * subjects and grades, so those optional questions are left out, and the
 * sidebar leaves those parts out. Its names are Classroom's text, shown
 * only as text.
 */
import type {
  ClassEntry,
  ClassStudent,
  LmsData,
  Person,
  Roster,
  StaffClass,
  Student,
} from "./data";

/** The worker's message type (src/background/classroom.ts MESSAGE). */
const MESSAGE = "tee-classroom";

interface CourseOut {
  id: string;
  name: string;
  section: string;
  ownerId: string;
  link: string;
}
interface PersonOut {
  id: string;
  name: string;
}
/** A piece of published coursework (src/background/classroom.ts WorkOut). */
export interface WorkOut {
  id: string;
  title: string;
  maxPoints: number | null;
}
/** A student's returned grade on it (src/background/classroom.ts GradeOut). */
export interface GradeOut {
  workId: string;
  userId: string;
  grade: number | null;
}
/** A class's grades, as the export needs them. */
export interface ClassGrades {
  students: PersonOut[];
  work: WorkOut[];
  grades: GradeOut[];
}

type Ask =
  | { op: "courses" }
  | { op: "course"; courseId: string }
  | { op: "students"; courseId: string }
  | { op: "teachers"; courseId: string }
  | { op: "profile"; userId: string }
  | { op: "studentCourses"; userId: string }
  | { op: "teacherCourses"; userId: string }
  | { op: "coursework"; courseId: string }
  | { op: "submissions"; courseId: string };

/** Why a question was not answered, as the worker says it. */
export type ClassroomError = "not-set-up" | "signed-out" | "refused" | "failed";

/** The marks a teacher can choose (src/background/attendance.ts MARKS). */
export const MARKS = ["Present", "Absent", "Late", "Excused"] as const;
export type Mark = (typeof MARKS)[number];
/** A class's attendance, as the teacher saves it. */
export interface Take {
  courseId: string;
  className: string;
  date: string;
  time: string;
  rows: { name: string; mark: Mark }[];
}
/** What a save did: how many rows, the spreadsheet's address, and whether
    it was made just now. */
export interface Saved {
  saved: number;
  link: string;
  created: boolean;
}

export class ClassroomRefused extends Error {
  constructor(readonly reason: ClassroomError) {
    super(reason);
  }
}

/** How a question reaches the worker: chrome.runtime.sendMessage. */
export type Send = (msg: unknown) => Promise<unknown>;

const chromeSend: Send = (msg) => chrome.runtime.sendMessage(msg);

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

function person(p: PersonOut): Person {
  return { id: p.id, name: p.name, email: "", title: "" };
}

/** A class as the sidebar shows it: Classroom's name, its section as the
    course line, its owner as the primary teacher. Pure. */
export function classEntry(c: CourseOut, teachers: PersonOut[]): ClassEntry {
  const all = teachers.map(person);
  return {
    id: c.id,
    title: c.name,
    course: c.section,
    primaryTeachers: all.filter((t) => t.id === c.ownerId),
    teachers: all,
  };
}

/** A student as the sidebar shows them: Classroom gives a name and an id,
    nothing else, so every other field is empty and left out. Pure. */
export function studentOf(p: PersonOut): Student {
  return {
    id: p.id,
    name: p.name,
    email: "",
    studentId: "",
    photo: "",
    enrolled: "",
    grade: "",
    yearGroup: "",
    contacts: [],
    familyAccounts: [],
    dob: "",
    additional: [],
  };
}

export interface ClassroomData extends LmsData {
  /** Sign in to Google, asking the teacher if needed: called on their
      click only. Resolves to why not, or null when signed in. */
  signIn(): Promise<ClassroomError | null>;
  /** The teacher's own classes (each with its address on Classroom). */
  courses(): Promise<CourseOut[]>;
  /** The signed-in teacher, by their Classroom id and name: called after
      signIn() only, so Google never asks again here. */
  me(): Promise<Person>;
  /** A class's students, published coursework and returned grades, for
      the export: called on the teacher's click only, so Google may ask
      them once for read-only access to coursework and grades. */
  grades(courseId: string): Promise<ClassGrades>;
  /** Save a class's attendance to its Google Sheet: called on the
      teacher's Save only, so Google may ask them once for access to the
      files the extension makes in their Drive. */
  takeAttendance(take: Take): Promise<Saved>;
}

export function classroomData(send: Send = chromeSend): ClassroomData {
  async function ask(
    a: Ask,
    interactive = false,
  ): Promise<Record<string, unknown>> {
    return call({ t: MESSAGE, ask: a, interactive });
  }
  async function call(msg: unknown): Promise<Record<string, unknown>> {
    let got: unknown;
    try {
      got = await send(msg);
    } catch {
      throw new ClassroomRefused("failed");
    }
    if (!isObj(got)) throw new ClassroomRefused("failed");
    if (got.ok !== true) {
      const e = got.error;
      throw new ClassroomRefused(
        e === "not-set-up" || e === "signed-out" || e === "refused"
          ? e
          : "failed",
      );
    }
    return got;
  }
  const courses = async (a: Ask): Promise<CourseOut[]> => {
    const r = await ask(a);
    return Array.isArray(r.courses) ? (r.courses as CourseOut[]) : [];
  };
  const people = async (a: Ask): Promise<PersonOut[]> => {
    const r = await ask(a);
    return Array.isArray(r.people) ? (r.people as PersonOut[]) : [];
  };
  const one = async (courseId: string): Promise<ClassEntry | null> => {
    const r = await ask({ op: "course", courseId });
    const c = isObj(r.course) ? (r.course as unknown as CourseOut) : null;
    if (!c) return null;
    return classEntry(c, await people({ op: "teachers", courseId }));
  };

  return {
    async signIn() {
      try {
        await ask({ op: "profile", userId: "me" }, true);
        return null;
      } catch (e) {
        return e instanceof ClassroomRefused ? e.reason : "failed";
      }
    },
    courses: () => courses({ op: "courses" }),

    async me(): Promise<Person> {
      const r = await ask({ op: "profile", userId: "me" });
      const p = isObj(r.person) ? (r.person as unknown as PersonOut) : null;
      if (!p) throw new ClassroomRefused("refused");
      return person(p);
    },

    async staffClasses(id: string): Promise<StaffClass[]> {
      return (await courses({ op: "teacherCourses", userId: id })).map((c) => ({
        id: c.id,
        title: c.name,
        course: c.section,
      }));
    },

    async grades(courseId: string): Promise<ClassGrades> {
      /* the coursework first, on the click: the one question that may
         ask the teacher, so the next two never do */
      const w = await ask({ op: "coursework", courseId }, true);
      const g = await ask({ op: "submissions", courseId });
      const students = await people({ op: "students", courseId });
      return {
        students,
        work: Array.isArray(w.work) ? (w.work as WorkOut[]) : [],
        grades: Array.isArray(g.grades) ? (g.grades as GradeOut[]) : [],
      };
    },

    async takeAttendance(take: Take): Promise<Saved> {
      const r = await call({ t: MESSAGE, take, interactive: true });
      return {
        saved: typeof r.saved === "number" ? r.saved : 0,
        link: typeof r.link === "string" ? r.link : "",
        created: r.created === true,
      };
    },

    async studentRoster(id: string): Promise<Roster> {
      const r = await ask({ op: "profile", userId: id });
      const p = isObj(r.person) ? (r.person as unknown as PersonOut) : null;
      if (!p) throw new ClassroomRefused("refused");
      const theirs = await courses({ op: "studentCourses", userId: id });
      return {
        student: studentOf(p),
        classes: theirs.map((c) => classEntry(c, [])),
      };
    },
    async classTeachers(ids: string[]): Promise<Record<string, ClassEntry>> {
      const out: Record<string, ClassEntry> = {};
      for (const id of ids) {
        const c = await one(id);
        if (c) out[id] = c;
      }
      return out;
    },
    async classStudents(id: string): Promise<ClassStudent[]> {
      return (await people({ op: "students", courseId: id })).map((p) => ({
        id: p.id,
        name: p.name,
        email: "",
      }));
    },
    async staffProfile(id: string): Promise<Person | null> {
      const r = await ask({ op: "profile", userId: id });
      return isObj(r.person) ? person(r.person as unknown as PersonOut) : null;
    },
  };
}
