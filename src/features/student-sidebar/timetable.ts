/**
 * Today's timetable, on its own: the one place that asks Toddle for a
 * student's day and knows what came back. Only the Today's timetable
 * components (TodayTimetable.tsx) read it, and only while they are shown;
 * nothing else in the sidebar waits on it or reads it, so the panel's
 * header, its buttons, the details and the contacts never depend on it.
 *
 * The day is asked through the shared roster (src/toddle/roster.js), on the query
 * channel, with the page's own session: never the background worker.
 * Answers are kept for the session by student and date. One that arrives
 * for a student who is no longer shown is kept under that student and
 * never drawn for another; an older answer never overwrites a newer one.
 * Tested in timetable.test.ts.
 */
import { createStore, type Store } from "@/lib/store";
import { log } from "@/lib/observability";

import type { Day, LmsData } from "@/lms/data";
import type { Block } from "./types";
import { type DayState, type ViewBlock, dayState, pickNow } from "./logic";
import { type Reason, reasonOf } from "./reason";

/** What is known of one student's day. "none-set": Toddle says the
    student has no timetable at all. Toddle's day answer does not say so
    today (an empty list of periods is all it gives, for a day without
    classes and for a student without a timetable alike), so the sidebar
    says "No classes today" for both; the state is here for the day it
    can be told. */
export type Today =
  | { kind: "loading" }
  | { kind: "day"; day: Day }
  | { kind: "none-set" }
  | { kind: "error"; reason: Reason }
  /* the page's address names no programme: the day cannot be asked */
  | { kind: "no-programme" }
  /* the academic year Toddle is showing is not known yet */
  | { kind: "no-year" };

export interface DayAsk {
  studentId: string;
  /* "YYYY-MM-DD", the page's today */
  date: string;
  year: string | null;
  programme: string | null;
  v3: boolean;
}

export interface TimetableSource {
  /** Drawn again when this changes. */
  readonly version: Store<number>;
  /** What is known of the day asked about; the first read asks Toddle,
      and a read two minutes after the last answer asks again for fresh
      marks (the last answer is kept meanwhile). */
  read(ask: DayAsk): Today;
  /** Forget a failed answer and ask again. */
  retry(ask: DayAsk): void;
}

/* Marks change during the day: a day shown is asked again after this. */
export const REFRESH_MS = 2 * 60 * 1000;

interface Entry {
  /* the year, programme and model asked with: another asks afresh */
  params: string;
  state: Today;
  /* when the last request went out */
  at: number;
  /* the request whose answer counts; an older one is ignored */
  ticket: number;
  busy: boolean;
}

export function createTimetable(
  roster: LmsData | null,
  clock: () => number = Date.now,
): TimetableSource {
  const version = createStore(0);
  const changed = () => version.set(version.get() + 1);
  const cache = new Map<string, Entry>();
  let tickets = 0;

  function ask(key: string, a: DayAsk, entry: Entry) {
    const ticket = ++tickets;
    entry.ticket = ticket;
    entry.busy = true;
    entry.at = clock();
    const current = () => cache.get(key)?.ticket === ticket;
    if (!roster?.studentDay) {
      entry.busy = false;
      entry.state = { kind: "error", reason: "unsupported" };
      return;
    }
    roster.studentDay(a.studentId, a.date, a.year!, a.programme!, a.v3).then(
      (day) => {
        if (!current()) return;
        entry.busy = false;
        entry.state = { kind: "day", day };
        changed();
      },
      (e: unknown) => {
        if (!current()) return;
        entry.busy = false;
        log.warn("Couldn't load today's timetable", {
          module: "student-sidebar",
          error: e instanceof Error ? e : new Error(String(e)),
        });
        /* a day already shown stays: only a first answer fails */
        if (entry.state.kind !== "day")
          entry.state = { kind: "error", reason: reasonOf(e) };
        changed();
      },
    );
  }

  return {
    version,
    read(a) {
      if (!a.programme) return { kind: "no-programme" };
      if (!a.year) return { kind: "no-year" };
      const key = `${a.studentId}:${a.date}`;
      const params = `${a.year}:${a.programme}:${a.v3 ? 3 : 2}`;
      let entry = cache.get(key);
      if (!entry || entry.params !== params) {
        entry = {
          params,
          state: { kind: "loading" },
          at: 0,
          ticket: 0,
          busy: false,
        };
        cache.set(key, entry);
        ask(key, a, entry);
      } else if (
        entry.state.kind === "day" &&
        !entry.busy &&
        clock() - entry.at >= REFRESH_MS
      )
        ask(key, a, entry);
      return entry.state;
    },
    retry(a) {
      cache.delete(`${a.studentId}:${a.date}`);
      changed();
    },
  };
}

/* ---------- what the components draw, from what is known ---------- */

/** What the Now card says: a block (now, next), the day over, or one of
    the timetable's own states. `dash`: the Attendance dashboard's own
    "Now" for the student, used only while the academic year is unknown. */
export type NowState =
  | (DayState & { fromDashboard?: boolean })
  | { kind: "none-set" }
  | { kind: "error"; reason: Reason }
  | { kind: "no-programme" }
  | { kind: "no-year" };

export function nowFrom(
  today: Today,
  minutes: number,
  dash: Block | null,
): NowState {
  if (today.kind === "day") return dayState(today.day, minutes);
  if (today.kind === "no-year" && dash)
    return { kind: "now", block: dash, fromDashboard: true };
  return today;
}

/** A class view's block: the one it was opened in (a dashboard line, a
    Today row), its room filled from today's timetable when the line had
    none; or, opened from the full list, the block the student is in now,
    when it is that class's. null when there is none. Pure. */
export function classBlock(
  given: ViewBlock | null,
  classId: string,
  day: Day | null,
  minutes: number,
): ViewBlock | null {
  if (given) {
    if (given.room || !day) return given;
    const hit = day.slots.find(
      (s) => s.course?.id === classId && s.start === given.start,
    );
    return hit ? { ...given, room: hit.room, teachers: hit.teachers } : given;
  }
  const b = day ? pickNow(day, minutes) : null;
  if (!b || b.course?.id !== classId) return null;
  return {
    label: b.label,
    time: b.time,
    start: b.start,
    end: b.end,
    room: b.room,
    teachers: b.teachers,
    today: true,
  };
}
