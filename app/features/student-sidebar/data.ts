/**
 * What the sidebar shows, asked of Toddle through the shared roster
 * (src/roster.js, loaded in this isolated world too). The roster sends
 * each question through hook.js's query channel, which runs only the
 * extension's own read-only queries (src/queries.js), and keeps answers a
 * few minutes. Nothing here is new to that channel: the same five queries
 * the sidebar has always asked.
 *
 * Each read below is a cache: it starts the request the first time and
 * says "loading" until the answer comes, then `changed` is called and the
 * sidebar draws again. Asking again is free, so components can simply ask
 * for what they show.
 */
import { localDay } from "./logic";
import type { ClassEntry, Day, Flag, Person, Roster, RosterApi } from "./types";

export type Loaded<T> = T | "loading" | "error";

export interface SidebarData {
  /** The student, their contacts and their classes. */
  details(id: string): Loaded<Roster>;
  /** A class's teachers, their emails and titles. */
  classInfo(id: string): Loaded<ClassEntry>;
  /** The student's day: today's slots and marks, asked again every two
      minutes at most, the last answer shown meanwhile. null: it cannot be
      asked yet (the academic year is not known). */
  day(
    id: string,
    at: Date,
    year: string | null,
    programme: string | null,
    v3: boolean,
  ): Loaded<Day> | null;
  /** The student's homeroom advisors in that academic year. */
  homeroom(id: string, year: string): Loaded<Person[]>;
  /** A student's flags: never kept, asked for each time they are shown. */
  flags(id: string): Promise<Flag[]>;
  /** A teacher, by id, from any class already loaded (with their email). */
  knownStaff(id: string): Person | null;
}

export function sidebarData(
  roster: RosterApi | null,
  changed: () => void,
): SidebarData {
  const details: Record<string, Loaded<Roster>> = {};
  const classes: Record<string, Loaded<ClassEntry>> = {};
  const days: Record<string, Loaded<Day>> = {};
  const lastDay: Record<string, Day | "none"> = {};
  const homerooms: Record<string, Loaded<Person[]>> = {};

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
    day(id, at, year, programme, v3) {
      if (!roster || !year || !programme) return null;
      const date = localDay(at);
      const key = `${id}:${date}:${Math.floor(at.getTime() / 120000)}`;
      const last = `${id}:${date}`;
      if (!days[key]) {
        days[key] = "loading";
        settle(
          roster.studentDay(id, date, year, programme, v3),
          (r) => {
            days[key] = r;
            lastDay[last] = r;
          },
          () => {
            days[key] = "error";
            lastDay[last] ??= "none";
          },
        );
      }
      const d = lastDay[last];
      return d === "none" ? "error" : (d ?? "loading");
    },
    homeroom(id, year) {
      const key = `${id}:${year}`;
      const known = homerooms[key];
      if (known) return known;
      if (!roster) return (homerooms[key] = "error");
      homerooms[key] = "loading";
      settle(
        roster.studentHomeroom(id, year),
        (list) => (homerooms[key] = list),
        () => (homerooms[key] = "error"),
      );
      return "loading";
    },
    flags(id) {
      return roster
        ? roster.studentAlerts(id)
        : Promise.reject(new Error("no roster"));
    },
    knownStaff(id) {
      const all: ClassEntry[] = [];
      for (const c of Object.values(classes))
        if (typeof c === "object") all.push(c);
      for (const d of Object.values(details))
        if (typeof d === "object") all.push(...d.classes);
      for (const c of all)
        for (const t of [...c.primaryTeachers, ...c.teachers])
          if (String(t.id) === id && t.email) return t;
      return null;
    },
  };
}
