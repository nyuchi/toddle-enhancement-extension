/**
 * What the sidebar shows, asked of Toddle through the shared roster
 * (src/toddle/roster.js, in this isolated world). The roster sends
 * each question through hook.js's query channel, which runs only the
 * extension's own read-only queries (src/page-world/queries.js), and keeps answers a
 * few minutes. The student's day is not here: today's timetable asks for it
 * itself (timetable.ts).
 *
 * Each read below is a cache: it starts the request the first time and
 * says "loading" until the answer comes, then `changed` is called and the
 * sidebar draws again. Asking again is free, so components can simply ask
 * for what they show.
 */
import { type Week, mergePeople } from "./logic";
import type {
  ClassDetails,
  ClassEntry,
  ClassStudent,
  Flag,
  Person,
  Roster,
  LmsData,
  StaffClass,
} from "@/lms/data";

export type Loaded<T> = T | "loading" | "error";

export interface SidebarData {
  /** The student, their contacts and their classes. */
  details(id: string): Loaded<Roster>;
  /** A class's teachers, their emails and titles. */
  classInfo(id: string): Loaded<ClassEntry>;
  /** A class's subjects and grades: a request of its own, which may fail
      on its own (its field names on Toddle are not confirmed). */
  classDetails(id: string): Loaded<ClassDetails>;
  /** A student's timetable for a week (no marks), for the Timetable
      tab's week and a class view's room and meeting times. */
  week(
    id: string,
    from: string,
    to: string,
    year: string,
    v3: boolean,
  ): Loaded<Week>;
  /** The student's homeroom advisors in that academic year. */
  homeroom(id: string, year: string): Loaded<Person[]>;
  /** A student's flags: never kept, asked for each time they are shown. */
  flags(id: string): Promise<Flag[]>;
  /** A staff member's active classes, for their class lists: a request
      of its own, which may fail on its own (not confirmed on Toddle). */
  staffClasses(id: string): Loaded<StaffClass[]>;
  /** One class's students: asked for when its list is opened. */
  classStudents(id: string): Loaded<ClassStudent[]>;
  /** A staff member's own record: asked when their view opens, to fill
      what the click did not carry (their email, title, photo, subjects). */
  staffProfile(id: string): Loaded<Person | null>;
  /** A staff member, by id, from everything already loaded (the classes'
      teachers, the homeroom advisors): what is known of them, or null. */
  knownStaff(id: string): Person | null;
}

export function sidebarData(
  roster: LmsData | null,
  changed: () => void,
): SidebarData {
  const details: Record<string, Loaded<Roster>> = {};
  const classes: Record<string, Loaded<ClassEntry>> = {};
  const extras: Record<string, Loaded<ClassDetails>> = {};
  const homerooms: Record<string, Loaded<Person[]>> = {};
  const staffLists: Record<string, Loaded<StaffClass[]>> = {};
  const staffProfiles: Record<string, Loaded<Person | null>> = {};
  const classLists: Record<string, Loaded<ClassStudent[]>> = {};
  const weeks: Record<string, Loaded<Week>> = {};
  /* Toddle refused the subjects and grades once: not asked again on this
     page, so field names it does not know cost one request, not one per
     class. */
  let extrasRefused = false;

  /* a request's end, right or wrong: draw again */
  function settle<T>(p: Promise<T>, ok: (v: T) => void, fail: () => void) {
    p.then(ok, fail).then(changed, changed);
  }

  function classInfo(id: string): Loaded<ClassEntry> {
    const known = classes[id];
    if (known) return known;
    if (!roster) return (classes[id] = "error");
    classes[id] = "loading";
    settle(
      roster.classTeachers([id]),
      (byId) => (classes[id] = byId[id] ?? "error"),
      () => (classes[id] = "error"),
    );
    return "loading";
  }

  return {
    details(id) {
      const known = details[id];
      if (known) return known;
      if (!roster) return (details[id] = "error");
      details[id] = "loading";
      settle(
        roster.studentRoster(id),
        (r) => (details[id] = r),
        () => (details[id] = "error"),
      );
      return "loading";
    },
    classInfo,
    classDetails(id) {
      const known = extras[id];
      if (known) return known;
      if (!roster?.classDetails || extrasRefused) return (extras[id] = "error");
      extras[id] = "loading";
      settle(
        roster.classDetails([id]),
        (byId) => (extras[id] = byId[id] ?? "error"),
        () => {
          extrasRefused = true;
          extras[id] = "error";
        },
      );
      return "loading";
    },
    homeroom(id, year) {
      const key = `${id}:${year}`;
      const known = homerooms[key];
      if (known) return known;
      if (!roster?.studentHomeroom) return (homerooms[key] = "error");
      homerooms[key] = "loading";
      settle(
        roster.studentHomeroom(id, year),
        (list) => (homerooms[key] = list),
        () => (homerooms[key] = "error"),
      );
      return "loading";
    },
    flags(id) {
      return roster?.studentAlerts
        ? roster.studentAlerts(id)
        : Promise.reject(new Error("no flags on this LMS"));
    },
    week(id, from, to, year, v3) {
      const key = [id, from, to, year, v3 ? 3 : 2].join(":");
      const known = weeks[key];
      if (known) return known;
      if (!roster?.studentWeek) return (weeks[key] = "error");
      weeks[key] = "loading";
      settle(
        roster.studentWeek(id, from, to, year, v3),
        (w) => (weeks[key] = w),
        () => (weeks[key] = "error"),
      );
      return "loading";
    },
    staffClasses(id) {
      const known = staffLists[id];
      if (known) return known;
      if (!roster?.staffClasses) return (staffLists[id] = "error");
      staffLists[id] = "loading";
      settle(
        roster.staffClasses(id),
        (list) => (staffLists[id] = list),
        () => (staffLists[id] = "error"),
      );
      return "loading";
    },
    staffProfile(id) {
      const known = staffProfiles[id];
      if (known !== undefined) return known;
      if (!roster?.staffProfile) return (staffProfiles[id] = "error");
      staffProfiles[id] = "loading";
      settle(
        roster.staffProfile(id),
        (p) => (staffProfiles[id] = p),
        () => (staffProfiles[id] = "error"),
      );
      return "loading";
    },
    classStudents(id) {
      const known = classLists[id];
      if (known) return known;
      if (!roster?.classStudents) return (classLists[id] = "error");
      classLists[id] = "loading";
      settle(
        roster.classStudents(id),
        (list) => (classLists[id] = list),
        () => (classLists[id] = "error"),
      );
      return "loading";
    },
    knownStaff(id) {
      const seen: Person[] = [];
      for (const c of Object.values(classes))
        if (typeof c === "object")
          seen.push(...c.primaryTeachers, ...c.teachers);
      for (const d of Object.values(details))
        if (typeof d === "object")
          for (const c of d.classes)
            seen.push(...c.primaryTeachers, ...c.teachers);
      for (const h of Object.values(homerooms))
        if (Array.isArray(h)) seen.push(...h);
      return mergePeople(seen.filter((t) => String(t?.id) === id));
    },
  };
}
