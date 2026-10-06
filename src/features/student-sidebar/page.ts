/**
 * The sidebar's private channel to its page half (src/page-world/student-sidebar.js,
 * in Toddle's own world), set up by src/content/channels.ts at
 * document_start. Only the two halves hold its ends: no page script can
 * post on it or read from it.
 *
 * The page half shares Toddle's world, though, and reads what Toddle's
 * page shows it (React's props, Toddle's caches), which a script on the
 * page could have arranged. So everything that comes from it is checked
 * here, field by field, before the sidebar uses it (readFromPage), and it
 * can only ever ask the sidebar to open for someone. Tested in
 * page.test.ts.
 */
import { pageTime } from "@/toddle/clock";
import type { ViewBlock } from "./logic";
import type { Mark } from "./types";
import { createStore } from "@/lib/store";
import type { IconSource } from "@/toddle/icons";

import {
  FIELD_LABEL_SETTINGS,
  SCHOOL_SETTINGS,
  schoolFrom,
} from "@/toddle/school";
import {
  cleanIcon,
  TODDLE_ICONS,
  type IconRole,
  type Icons,
  type ToddleIcon,
} from "@/toddle/shape";
import { blockIn } from "@/toddle/attendance/blocks";
import { profileUrl } from "./logic";

const ID = /^\d{1,30}$/;

function str(v: unknown, max = 200): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}
function id(v: unknown): string | null {
  return typeof v === "string" && ID.test(v) ? v : null;
}
function minutes(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1440
    ? v
    : null;
}
function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

/** A class and the block it is in, from a dashboard row. */
export interface ClassAt {
  classId: string;
  title: string;
  block: ViewBlock | null;
}

export type OpenRequest =
  | {
      kind: "student";
      id: string;
      name: string;
      /* the profile link the click came from, or "": checked again before
         it becomes a link (logic.ts profileHrefFor) */
      href: string;
      /* the "Now:" line under their name was clicked: open its class too */
      now: ClassAt | null;
    }
  | {
      kind: "staff";
      id: string;
      name: string;
      /* their row's class, in its block (the dashboard's Periods tab) */
      cls: ClassAt | null;
    };

/** What the Attendance dashboard already loaded about the student now. */
export interface DashNow {
  label: string;
  time: string;
  start: number | null;
  end: number | null;
  course: { id: string; title: string } | null;
  mark: Mark | null;
}

export interface PageContext {
  /* the academic year Toddle is showing, once known */
  year: string | null;
  /* the school is on Toddle's newer timetable */
  v3: boolean;
  /* the eight additional fields' labels (i18n keys), once found */
  labels: string[] | null;
  /* Toddle's chat can open from here */
  chat: boolean;
  /* for the student asked about (null when none was) */
  id: string | null;
  dashNow: DashNow | null;
  /* the "Now:" line in the open student's dashboard row */
  dash: ClassAt | null;
}

export type FromPage =
  | { t: "open"; open: OpenRequest }
  | { t: "context"; context: PageContext }
  | {
      t: "icons";
      icons: Partial<Record<IconRole, ToddleIcon>> | null;
      final: boolean;
    }
  | { t: "chatted"; seq: number; ok: boolean }
  /* Toddle's own student popover: opened (true) or not on this page */
  | { t: "popped"; seq: number; ok: boolean }
  /* the page's clock moved on (every 30 seconds while the sidebar is on) */
  | { t: "tick" }
  /* the academic year Toddle asked for on this page, as soon as it did */
  | { t: "year"; year: string };

export type ToPage =
  /* on or off for this address (the page half takes clicks only there),
     and whether the panel can build a profile address on it */
  | { t: "on"; on: boolean; path: string; programme: boolean }
  /* what the page holds, and which of the school's settings to read */
  | {
      t: "context?";
      id: string | null;
      settings: readonly string[];
      /* the read is complete once one of these is found */
      hold: readonly string[];
    }
  /* Toddle's icons, by the names Toddle exports them under, per role */
  | { t: "icons?"; want: typeof TODDLE_ICONS }
  | { t: "chat"; seq: number; id: string; family: boolean }
  | { t: "popover"; seq: number; id: string }
  /* while flags are concealed: mark this student's flags on Toddle's page
     with this reveal's token (src/features/flags/reveal.ts); id null:
     unmark them all */
  | { t: "flags"; id: string | null; token: string };

function viewBlock(v: unknown, today: boolean): ViewBlock | null {
  const b = obj(v);
  if (!b) return null;
  return {
    label: str(b["label"]),
    time: str(b["time"]),
    start: minutes(b["start"]),
    end: minutes(b["end"]),
    /* whether it is today's is the sidebar's to say, not the page's */
    today,
  };
}

/** A dashboard "Now:" line's class and block, from its host's attributes
    as the page half read them (`data-tee-class`, `-title`, `-block`,
    `-time`, `-start`, `-end`, written by src/features/attendance-now).
    Pure. */
export function lineAt(v: unknown): ClassAt | null {
  const a = obj(v);
  if (!a) return null;
  const num = (x: unknown) => {
    const n = Number(typeof x === "string" ? x : "");
    return Number.isNaN(n) ? null : n;
  };
  return classAt(
    {
      classId: str(a["class"]),
      title: str(a["title"]),
      block: {
        label: str(a["block"]),
        time: str(a["time"]),
        start: num(a["start"]),
        end: num(a["end"]),
      },
    },
    true,
  );
}

/** The page half's `on` message for one address. Pure. */
export function onFor(on: boolean, path: string): ToPage {
  return {
    t: "on",
    on,
    path,
    programme: profileUrl(path, "0") !== null,
  };
}

function classAt(v: unknown, today: boolean): ClassAt | null {
  const c = obj(v);
  const classId = c && id(c["classId"]);
  if (!c || !classId) return null;
  return {
    classId,
    title: str(c["title"]),
    block: viewBlock(c["block"], today),
  };
}

function mark(v: unknown): Mark | null {
  const m = obj(v);
  if (!m) return null;
  const label = str(m["label"]);
  if (!label) return null;
  return {
    label,
    abbreviation: str(m["abbreviation"], 20),
    color: str(m["color"], 60),
  };
}

function dashNow(v: unknown): DashNow | null {
  const n = obj(v);
  if (!n) return null;
  const c = obj(n["course"]);
  const courseId = c && id(c["id"]);
  return {
    label: str(n["label"]),
    time: str(n["time"]),
    start: minutes(n["start"]),
    end: minutes(n["end"]),
    course: c && courseId ? { id: courseId, title: str(c["title"]) } : null,
    mark: mark(n["mark"]),
  };
}

/** A dashboard row's block (the Periods tab), from the words of its cells
    as the page half read them: the first with a time range. Its date is
    not known to be today. Pure. */
export function blockOfCells(v: unknown): ViewBlock | null {
  if (!Array.isArray(v)) return null;
  for (const cell of v.slice(0, 20)) {
    const b = blockIn(str(cell));
    if (b)
      return {
        label: b.label,
        time: b.time,
        start: b.start,
        end: b.end,
        today: false,
      };
  }
  return null;
}

/** The student's "Now" from what the Attendance dashboard loaded
    (src/toddle/attendance/page-channel.ts nowFor), checked as anything
    from the page half is. Pure. */
export const dashNowFrom = (v: unknown): DashNow | null => dashNow(v);

/** A message from the page half, checked; null for anything else. Pure. */
export function readFromPage(raw: unknown): FromPage | null {
  const d = obj(raw);
  if (!d) return null;
  switch (d["t"]) {
    case "open": {
      const who = obj(d["who"]);
      const whoId = who && id(who["id"]);
      if (!who || !whoId) return null;
      const name = str(d["name"]);
      if (who["type"] === "student")
        return {
          t: "open",
          open: {
            kind: "student",
            id: whoId,
            name,
            href: str(d["href"], 500),
            /* a dashboard "Now:" line shows only for today */
            now: lineAt(d["now"]),
          },
        };
      if (who["type"] === "staff") {
        const cls = obj(d["cls"]);
        const clsId = cls && id(cls["id"]);
        return {
          t: "open",
          open: {
            kind: "staff",
            id: whoId,
            name,
            cls: clsId
              ? {
                  classId: clsId,
                  title: str(cls["title"]),
                  /* a Periods-tab row's date is not known to be today */
                  block: blockOfCells(d["cells"]),
                }
              : null,
          },
        };
      }
      return null;
    }
    case "context": {
      const school = schoolFrom(d["school"]);
      return {
        t: "context",
        context: {
          year: id(d["year"]),
          v3: school.v3,
          labels: school.labels,
          chat: d["chat"] === true,
          id: id(d["id"]),
          /* filled in from the Attendance dashboard's page half (pageHalf's
             `dashboardNow`), never from this one */
          dashNow: null,
          dash: lineAt(d["dash"]),
        },
      };
    }
    case "icons": {
      const shapes = obj(d["shapes"]);
      let icons: Partial<Record<IconRole, ToddleIcon>> | null = null;
      if (shapes) {
        icons = {};
        for (const [role, value] of Object.entries(shapes)) {
          const icon = cleanIcon(role, value);
          if (icon) icons[role as IconRole] = icon;
        }
      }
      return { t: "icons", icons, final: d["final"] === true };
    }
    case "chatted":
    case "popped":
      return typeof d["seq"] === "number"
        ? {
            t: d["t"] === "chatted" ? "chatted" : "popped",
            seq: d["seq"],
            ok: d["ok"] === true,
          }
        : null;
    case "tick":
      return { t: "tick" };
    case "year": {
      const year = id(d["year"]);
      return year ? { t: "year", year } : null;
    }
    default:
      return null;
  }
}

/** The extension's end of the channel. */
export interface PageHalf extends IconSource {
  say(msg: ToPage): void;
  listen(fn: (msg: FromPage) => void): void;
  /** Ask the page half to open Toddle's chat with one person (or a
      student's family channel). Resolves to whether it did. */
  chat(userId: string, family: boolean): Promise<boolean>;
  /** Ask the page half to bring up Toddle's own student popover (its
      flags, their links and documents) for a student shown on the page.
      Resolves to whether it could. */
  popover(studentId: string): Promise<boolean>;
}

/* The academic year Toddle is showing, kept in Toddle's site storage
   between pages: the page half reads it from Toddle's own requests on
   this page, and until Toddle has asked for one here, the last one stands. */
const YEAR_KEY = "tee-academic-year";
export function keptYear(year: string | null): string | null {
  try {
    if (year) {
      window.localStorage.setItem(YEAR_KEY, year);
      return year;
    }
    return id(window.localStorage.getItem(YEAR_KEY));
  } catch {
    return year;
  }
}

/** The settings the page half is asked to read with every context, and
    those that complete the read (the fields' labels). */
export const CONTEXT_SETTINGS = SCHOOL_SETTINGS;
export const CONTEXT_HOLD = FIELD_LABEL_SETTINGS;

declare global {
  interface Window {
    /** src/content/channels.ts: this world's end of the channel. */
    __TEE_SIDEBAR_PORT__?: unknown;
  }
}

export function pageHalf(
  port: MessagePort | null = window.__TEE_SIDEBAR_PORT__ instanceof MessagePort
    ? window.__TEE_SIDEBAR_PORT__
    : null,
  /* the student's "Now" on the Attendance dashboard, from what it loaded
     (the attendance channel's nowFor): asked with every context */
  dashboardNow: ((studentId: string) => Promise<unknown>) | null = null,
): PageHalf {
  const listeners: ((m: FromPage) => void)[] = [];
  const waiting = new Map<number, (ok: boolean) => void>();
  const icons = createStore<Icons>(null);
  let iconsFinal = false;
  /* the contexts heard: only the newest is told its dashboard "Now" */
  let contexts = 0;
  /* the dashboard's "Now" last told, for which student on which page */
  let known: { where: string; now: DashNow | null } = { where: "", now: null };
  let iconsAsked = 0;
  let seq = 0;
  if (port)
    port.onmessage = (ev: MessageEvent) => {
      const msg = readFromPage(ev.data);
      if (!msg) return;
      if (msg.t === "year") return void keptYear(msg.year);
      if (msg.t === "context") msg.context.year = keptYear(msg.context.year);
      pageTime((ev.data as { at?: unknown }).at);
      if (msg.t === "chatted" || msg.t === "popped") {
        waiting.get(msg.seq)?.(msg.ok);
        waiting.delete(msg.seq);
        return;
      }
      if (msg.t === "icons") {
        iconsFinal = msg.final || !!msg.icons;
        if (msg.icons) icons.set(msg.icons);
        return;
      }
      /* The dashboard's "Now" for that student, asked of the attendance
         channel. The context goes at once, carrying the "Now" last known
         for the same student on the same page (so a refresh never blanks
         it), and is told again when the answer brings another, unless a
         newer context came first. Another student or page starts afresh. */
      if (msg.t !== "context") {
        for (const fn of listeners) fn(msg);
        return;
      }
      const mine = ++contexts;
      const ctx = msg.context;
      const where = `${ctx.id ?? ""}|${location.pathname}`;
      if (where !== known.where) known = { where, now: null };
      ctx.dashNow = known.now;
      for (const fn of listeners) fn(msg);
      if (!ctx.id || !dashboardNow) return;
      void dashboardNow(ctx.id)
        .then(
          (v) => dashNowFrom(v),
          () => null,
        )
        .then((n) => {
          if (mine !== contexts || known.where !== where) return;
          if (JSON.stringify(n) === JSON.stringify(known.now)) return;
          known = { where, now: n };
          const again: FromPage = {
            t: "context",
            context: { ...ctx, dashNow: n },
          };
          for (const fn of listeners) fn(again);
        });
    };
  const say = (msg: ToPage) => {
    try {
      port?.postMessage(msg);
    } catch {
      /* the page half is gone: nothing to tell */
    }
  };
  /* a request the page half answers by its number, within a second */
  const ask = (msg: (n: number) => ToPage): Promise<boolean> => {
    if (!port) return Promise.resolve(false);
    const n = ++seq;
    return new Promise((resolve) => {
      waiting.set(n, resolve);
      say(msg(n));
      setTimeout(() => {
        if (waiting.delete(n)) resolve(false);
      }, 1000);
    });
  };
  return {
    say,
    listen: (fn) => void listeners.push(fn),
    icons,
    wantIcons() {
      /* once a second at most: the page half looks three times, then stops */
      if (!port || icons.get() || iconsFinal || Date.now() - iconsAsked < 1000)
        return;
      iconsAsked = Date.now();
      say({ t: "icons?", want: TODDLE_ICONS });
    },
    chat: (userId, family) =>
      ask((n) => ({ t: "chat", seq: n, id: userId, family })),
    popover: (studentId) =>
      ask((n) => ({ t: "popover", seq: n, id: studentId })),
  };
}
