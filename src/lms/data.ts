/**
 * What the extension reads from an LMS, in the shapes every feature uses:
 * plain strings, numbers and lists. Each LMS's adapter answers it its own
 * way (Toddle: src/toddle/roster.js, from Toddle's GraphQL). Every piece is
 * still the LMS's text, so it is only ever rendered as text.
 *
 * Questions an LMS cannot answer are optional: a feature leaves that part
 * out (Classroom has no timetable, homeroom or student flags).
 */

export interface Person {
  id: string;
  name: string;
  /* a plain address, or "" (src/toddle/roster.js isEmail) */
  email: string;
  /* the staff member's Display Title */
  title: string;
  /* their designation, the generic type ("Teacher") */
  role?: string;
  /* an https address, or "": only where Toddle's answer had one */
  photo?: string;
  /* a staff member's subjects, from their own record (getStaffBasicDetails) */
  subjects?: string[];
}

export interface ClassEntry {
  id: string;
  title: string;
  /* the parent course, when it has another name */
  course: string;
  /* the parent course, whatever its name */
  parentCourse?: string;
  primaryTeachers: Person[];
  teachers: Person[];
}

/** A class's subjects and grades (getCourseDetailsByIds): names only. */
export interface ClassDetails {
  subjects: string[];
  grades: string[];
}

export interface Contact {
  id: string;
  /* the family account Toddle's chat opens, or "" */
  accountId: string;
  name: string;
  relationship: string;
  email: string;
  phones: string[];
}

export interface Student {
  id: string;
  name: string;
  email: string;
  studentId: string;
  photo: string;
  enrolled: string;
  grade: string;
  yearGroup: string;
  contacts: Contact[];
  familyAccounts: Contact[];
  dob: string;
  /* the eight additional profile fields, as strings */
  additional: string[];
}

export interface Roster {
  student: Student;
  classes: ClassEntry[];
}

/** An attendance code: its words, its short form, Toddle's colour for it. */
export interface Mark {
  label: string;
  abbreviation: string;
  color: string;
}

export interface Slot {
  id: string;
  periodId: string;
  label: string;
  start: number | null;
  end: number | null;
  course: { id: string; title: string } | null;
  room: string;
  teachers: Person[];
}

export interface Day {
  slots: Slot[];
  marks: Record<string, Mark>;
  byCourse: Record<string, Mark>;
  daily: Mark | null;
}

/** A link or document attached to a flag. */
export interface FlagAttachment {
  name: string;
  /* checked again before it becomes a link (logic.ts safeLink) */
  url: string;
}

export interface Flag {
  id: string;
  title: string;
  description: string;
  type: string;
  createdAt: string;
  /* Links and attached documents. Not asked of Toddle yet: the field's
     name on Toddle's GraphQL is not confirmed (docs/data-schema.md),
     so this is always empty until it is. */
  attachments?: FlagAttachment[];
}

/** One of a teacher's classes, as their class lists name it. */
export interface StaffClass {
  id: string;
  title: string;
  /* the learning course's title, or "" */
  course: string;
}

/** A student on a class list: name and school email, nothing else. */
export interface ClassStudent {
  id: string;
  name: string;
  /* a plain address, or "" */
  email: string;
}

/** What an LMS answers (docs/lms-adapters.md, step 4). */
export interface LmsData {
  studentRoster(id: string): Promise<Roster>;
  classTeachers(ids: string[]): Promise<Record<string, ClassEntry>>;
  /* optional: without it, the class view shows no subjects or grades */
  classDetails?(ids: string[]): Promise<Record<string, ClassDetails>>;
  /* optional: a student's day (Toddle's academic year and programme);
     without it, no Today timetable */
  studentDay?(
    id: string,
    day: string,
    academicYearId: string,
    programmeId: string,
    v3: boolean,
  ): Promise<Day>;
  /* optional: a student's timetable from one date to another (a week at
     most); without it, no week and no class timetable */
  studentWeek?(
    id: string,
    from: string,
    to: string,
    academicYearId: string,
    v3: boolean,
  ): Promise<Record<string, Slot[]>>;
  /* optional: without it, no homeroom */
  studentHomeroom?(id: string, academicYearId: string): Promise<Person[]>;
  /* optional: without it, no flags in the sidebar */
  studentAlerts?(id: string): Promise<Flag[]>;
  /* optional: without them, a teacher's view shows no class lists */
  staffClasses?(id: string): Promise<StaffClass[]>;
  staffProfile?(id: string): Promise<Person | null>;
  classStudents?(id: string): Promise<ClassStudent[]>;
}

declare global {
  interface Window {
    /* Toddle's answers, in the extension's isolated world (src/toddle/roster.js) */
    TEE_ROSTER?: LmsData;
  }
}
