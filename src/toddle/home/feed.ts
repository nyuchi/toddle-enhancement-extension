/**
 * Toddle's home page course list, as the extension reads and narrows it
 * (ISOLATED world, from document_start: build/content/start.js).
 *
 * The page half (src/page-world/courses-page.js) is the only part that sees Toddle's
 * getCoursesFeed request go out and come back. It adds a fixed set of
 * fields to the classes Toddle asks for (who teaches each class, and who
 * is ticked Primary teacher) and hands every answer here, on its private
 * port, before Toddle gets it. Everything about it is decided here:
 *
 *  - who teaches each class, and its primary teacher(s) (processFeed);
 *  - whether My classes is in force for a request (the teacher's choice,
 *    the switch, and whether this school has a class of theirs at all:
 *    haveMine), and narrowing the list to their classes;
 *  - the added fields taken out again, so Toddle gets exactly the shape it
 *    asked for;
 *  - the first page, kept for a short while, and handed back in place of
 *    asking Toddle again when My classes was just switched on or off.
 *
 * What the page half says is checked for shape before anything here uses
 * it (readBefore, readAfter); a script that was in the window before the
 * extension could play the page half (docs/security-review.md, "What the
 * page world cannot promise"), and could at most show the extension, or
 * Toddle, a course list of its own. The home page features in
 * build/content/toddle.js read the result through `homeService()`.
 */
import type { ClassTeachers, PageState } from "./page-half";

/** Toddle's localStorage: "MY_CLASSES" while the filter is chosen
    (src/features/my-classes/choice.ts writes it). */
export const LS_KEY = "tee-course-view";
/** How long a kept first page may stand in for asking Toddle again. */
export const FIRST_PAGE_FOR_MS = 120000;
/** After the extension asks for the list again, how long the next first
    page may be answered from the kept one. */
export const SERVE_WINDOW_MS = 5000;

/* ================= pure helpers ================= */

interface Person {
  id?: unknown;
  firstName?: unknown;
  lastName?: unknown;
}

export function teacherName(node: Person | null | undefined): string {
  if (!node) return "";
  return [node.firstName, node.lastName]
    .filter((s) => s && String(s as string).trim())
    .map((s) => String(s as string))
    .join(" ")
    .trim();
}

/** "Ada Huang", or "Ada Huang, Sam Price" when a class has a primary
    teacher per subject, from a class's userMap. "" when none is set. */
export function primaryTeachers(userMap: unknown): string {
  const edges =
    userMap &&
    typeof userMap === "object" &&
    Array.isArray((userMap as { edges?: unknown }).edges)
      ? ((userMap as { edges: unknown[] }).edges as unknown[])
      : [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const e of edges) {
    const node = (e as { node?: unknown } | null)?.node as
      | { isRemovedFromClass?: unknown; entities?: unknown }
      | undefined;
    if (!node || node.isRemovedFromClass || !Array.isArray(node.entities))
      continue;
    for (const en of node.entities as unknown[]) {
      const u = (en as { user?: Person } | null)?.user;
      if (!u || seen.has(String(u.id))) continue;
      seen.add(String(u.id));
      const name = teacherName(u);
      if (name) names.push(name);
    }
  }
  return names.join(", ");
}

export interface Processed {
  teachers: Record<string, ClassTeachers>;
  anyMine: boolean;
  applied: boolean;
}

/**
 * Read the teachers out of one getCoursesFeed result, take out the fields
 * the page half added, and (myClasses) keep only the classes `me` teaches.
 * Mutates `result`. `known`: this school is already known to have a class
 * `me` teaches (an earlier page had one), so a page or a search with none
 * of them is still filtered, not shown whole. Pure.
 */
export function processFeed(
  result: unknown,
  me: string | null,
  myClasses: boolean,
  known: boolean,
): Processed {
  /* no prototype: a setter on Object.prototype for a class id is never
     handed that class's teachers */
  const teachers = Object.create(null) as Record<string, ClassTeachers>;
  let anyMine = false;
  const lc = (
    result as {
      data?: { node?: { learningCourses?: { edges?: unknown } } };
    } | null
  )?.data?.node?.learningCourses;
  if (!lc || !Array.isArray(lc.edges))
    return { teachers, anyMine: false, applied: false };
  const edges = lc.edges as ({ node?: { classes?: unknown } } | null)[];

  for (const edge of edges) {
    const course = edge?.node;
    if (!course || !Array.isArray(course.classes)) continue;
    for (const cls of course.classes as Record<string, unknown>[]) {
      if (!cls || typeof cls !== "object") continue;
      const collab = cls.collaborator as { edges?: unknown } | undefined;
      const list = (Array.isArray(collab?.edges) ? collab.edges : [])
        .map((e) => (e as { node?: Person } | null)?.node)
        .filter(Boolean) as Person[];
      const t = {
        primary: primaryTeachers(cls.userMap),
        mine: !!me && list.some((p) => String(p.id) === String(me)),
      };
      teachers[String(cls.id)] = t;
      if (t.mine) anyMine = true;
      delete cls.collaborator;
      delete cls.userMap;
    }
  }

  /* "My classes" narrows a list; it does not empty one. The choice is
     remembered per browser, not per school, so in a school where the
     teacher is on no class it would match nothing, and the home page would
     look broken. So it applies only where this feed has a class of theirs,
     or an earlier page of this school's feed had one (`known`; a later page
     or a search may have none, and must not spill everyone else's classes
     into the list). */
  const applied = myClasses && (anyMine || known);
  if (applied) {
    for (const edge of edges) {
      const course = edge?.node;
      if (!course || !Array.isArray(course.classes)) continue;
      course.classes = (course.classes as Record<string, unknown>[]).filter(
        (cls) => teachers[String(cls?.id)]?.mine,
      );
    }
    lc.edges = edges.filter(
      (edge) =>
        Array.isArray(edge?.node?.classes) &&
        (edge.node.classes as unknown[]).length > 0,
    );
  }
  return { teachers, anyMine, applied };
}

/** Whether a school has a class of the viewer's, after one feed page.
    `seen` is per school: { mine: true } once any page showed one, and
    { none: true } only once a whole walk of the unfiltered list, from its
    first page to its last, showed none. A page by itself never turns the
    answer off: the viewer's classes may be further down the list. `walk`
    is the walk in progress ({ mine } so far), or null. Pure. */
export function haveMine(
  seen: { mine?: boolean; none?: boolean },
  walk: { mine: boolean } | null,
  page: {
    first: boolean;
    last: boolean;
    sawMine: boolean;
    unfiltered: boolean;
  },
): { have: boolean; walk: { mine: boolean } | null } {
  let w = page.first ? { mine: false } : walk;
  if (w && page.sawMine) w = { mine: true };
  if (page.sawMine) seen.mine = true;
  if (w && page.last) {
    if (!w.mine && page.unfiltered && !seen.mine) seen.none = true;
    w = null;
  }
  return { have: !!seen.mine || !seen.none, walk: w };
}

/** No search and no narrowing: every course of the school is listed. Pure. */
export function unfiltered(filters: unknown): boolean {
  if (!filters || typeof filters !== "object") return true;
  return Object.values(filters as Record<string, unknown>).every(
    (v) => !v || (Array.isArray(v) && !v.length),
  );
}

/** An answer worth keeping: one result, with a course list and no errors. */
export function readable(json: unknown): boolean {
  const r = (Array.isArray(json) ? json[0] : json) as {
    errors?: unknown;
    data?: { node?: { learningCourses?: unknown } };
  } | null;
  return !!(r && !r.errors && r.data?.node?.learningCourses);
}

/** One request's facts, from its variables as the page half sent them
    (text). null when they are not an object. Pure. */
export interface Facts {
  me: string | null;
  org: string | null;
  first: boolean;
  filtersOpen: boolean;
  /** the variables as sent: which first page a kept one stands for */
  key: string;
}
export function factsOf(variablesText: string): Facts | null {
  let v: unknown;
  try {
    v = JSON.parse(variablesText);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const cf = o.classesFilters as { userId?: unknown } | undefined;
  const me =
    cf && (typeof cf.userId === "string" || typeof cf.userId === "number")
      ? String(cf.userId)
      : null;
  const org =
    o.organizationId != null &&
    (typeof o.organizationId === "string" ||
      typeof o.organizationId === "number")
      ? String(o.organizationId)
      : null;
  return {
    me,
    org,
    first: !o.after,
    filtersOpen: unfiltered(o.filters),
    key: variablesText,
  };
}

/* ================= what the page half says ================= */

const MAX_OPS = 20;
const MAX_VARIABLES = 100000;
const MAX_ANSWER = 50 * 1024 * 1024;

export interface Before {
  id: string;
  ops: string[];
  batched: boolean;
}
export interface After extends Before {
  targets: number[];
  text: string;
}

function readOps(d: Record<string, unknown>): string[] | null {
  const ops = d.ops;
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) return null;
  for (const o of ops)
    if (typeof o !== "string" || o.length > MAX_VARIABLES) return null;
  return ops as string[];
}

/** A request about to go out, checked for shape; null otherwise. Pure. */
export function readBefore(data: unknown): Before | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.type !== "before" || typeof d.id !== "string" || d.id.length > 40)
    return null;
  const ops = readOps(d);
  if (!ops || typeof d.batched !== "boolean") return null;
  return { id: d.id, ops, batched: d.batched };
}

/** An answer come back, checked for shape; null otherwise. Pure. */
export function readAfter(data: unknown): After | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.type !== "after" || typeof d.id !== "string" || d.id.length > 40)
    return null;
  const ops = readOps(d);
  if (!ops || typeof d.batched !== "boolean") return null;
  if (typeof d.text !== "string" || d.text.length > MAX_ANSWER) return null;
  const t = d.targets;
  if (
    !Array.isArray(t) ||
    t.length !== ops.length ||
    !t.every(
      (i) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < 100,
    )
  )
    return null;
  return {
    id: d.id,
    ops,
    batched: d.batched,
    targets: t as number[],
    text: d.text,
  };
}

/* ================= the course list, read ================= */

export interface FeedOptions {
  now?: () => number;
  /** Toddle's localStorage, for the teacher's My classes choice */
  storage?: Pick<Storage, "getItem"> | null;
}

/**
 * Everything the extension knows about Toddle's course list on this page,
 * and the answers to the page half. One per page.
 */
export function createFeed(opts: FeedOptions = {}) {
  const now = opts.now ?? (() => Date.now());
  const storage =
    opts.storage === undefined
      ? (() => {
          try {
            return window.localStorage;
          } catch {
            return null;
          }
        })()
      : opts.storage;

  let teachers = new Map<string, ClassTeachers>();
  let haveMineNow = true;
  let feedAt = 0;
  let lastAsked = 0;
  const mineIn = new Set<string>();
  const seen = new Map<string, { mine?: boolean; none?: boolean }>();
  const walks = new Map<string, { mine: boolean } | null>();
  let firstPage: { key: string; at: number; text: string } | null = null;
  let serveUntil = 0;
  /* the switches: unknown until read, and then as stored */
  let myClassesSwitch = true;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* one listener's failure is its own */
      }
    }
  };

  function chosen(): boolean {
    try {
      return storage?.getItem(LS_KEY) === "MY_CLASSES";
    } catch {
      return false;
    }
  }

  /** On only where it means something: chosen, switched on, and with a
      class of the teacher's in this school to narrow to. */
  function myClassesOn(): boolean {
    return myClassesSwitch && haveMineNow && chosen();
  }

  /** The answer the page half hands Toddle, narrowed and read. */
  function read(
    json: unknown,
    targets: number[],
    facts: Facts[],
    myClasses: boolean,
    keep: boolean,
  ): unknown {
    if (keep && readable(json))
      firstPage = {
        key: facts[0]!.key,
        at: now(),
        text: JSON.stringify(json),
      };
    const results = (Array.isArray(json) ? json : [json]) as unknown[];
    let sawMine = false;
    let last = false;
    let me: string | null = null;
    let org: string | null = null;
    let first = false;
    let filtersOpen = true;
    const next = new Map(teachers);
    targets.forEach((i, n) => {
      const f = facts[n]!;
      me = f.me ?? me;
      org = f.org ?? org;
      first = f.first;
      filtersOpen = f.filtersOpen;
      const r = results[i];
      if (!r) return;
      const lc = (
        r as {
          data?: { node?: { learningCourses?: { pageInfo?: unknown } } };
        }
      ).data?.node?.learningCourses;
      if (
        (lc?.pageInfo as { hasNextPage?: unknown } | undefined)?.hasNextPage ===
        false
      )
        last = true;
      const known = !!(f.org && mineIn.has(f.org));
      const out = processFeed(r, f.me, myClasses, known);
      for (const [id, t] of Object.entries(out.teachers)) next.set(id, t);
      if (out.anyMine) sawMine = true;
    });
    teachers = next;
    if (org && sawMine) mineIn.add(org);
    /* what this school has, for the next decision: only from a feed that
       could be read, and never switched off by a page without the
       teacher's classes once this school is known to have some */
    if (me && org) {
      if (!seen.has(org)) seen.set(org, {});
      const res = haveMine(seen.get(org)!, walks.get(org) ?? null, {
        first,
        last,
        sawMine,
        unfiltered: filtersOpen,
      });
      walks.set(org, res.walk);
      haveMineNow = res.have;
    } else if (me) haveMineNow = haveMineNow || sawMine;
    feedAt = now();
    notify();
    return json;
  }

  function factsAll(ops: string[]): Facts[] | null {
    const out: Facts[] = [];
    for (const o of ops) {
      const f = factsOf(o);
      if (!f) return null;
      out.push(f);
    }
    return out;
  }

  return {
    /** The state the home page features draw from. */
    state(): PageState {
      return { teachers, haveMine: haveMineNow, feedAt };
    },
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    /** The My classes switch, as stored (the master switch counted). */
    setSwitch(on: boolean) {
      myClassesSwitch = on;
    },
    /** The extension asks for the list again: unless it has come since
        `since`, the next first page may be answered from the kept one.
        true when the page half should ask Toddle's client. */
    refetch(since: number): boolean {
      if (!Number.isFinite(since) || lastAsked >= since) return false;
      serveUntil = now() + SERVE_WINDOW_MS;
      return true;
    },
    /** Teachers of classes the list did not bring (a student's profile). */
    addTeachers(byId: ReadonlyMap<string, ClassTeachers>) {
      const next = new Map(teachers);
      for (const [id, t] of byId) if (!next.has(id)) next.set(id, t);
      teachers = next;
      notify();
    },
    has(id: string): boolean {
      return teachers.has(id);
    },
    /** A request about to go out: is My classes in force, and is there a
        kept first page to hand back instead? */
    before(b: Before): { myClasses: boolean; serve: string | null } {
      lastAsked = now();
      const myClasses = myClassesOn();
      const facts = factsAll(b.ops);
      const kept = firstPage;
      const single = !b.batched && b.ops.length === 1 && !!facts?.[0]?.first;
      if (
        facts &&
        single &&
        kept &&
        kept.key === facts[0]!.key &&
        now() < serveUntil &&
        now() - kept.at < FIRST_PAGE_FOR_MS
      ) {
        serveUntil = 0;
        try {
          const again = read(
            JSON.parse(kept.text),
            [0],
            facts,
            myClasses,
            false,
          );
          return { myClasses, serve: JSON.stringify(again) };
        } catch {
          /* ask Toddle */
        }
      }
      return { myClasses, serve: null };
    },
    /** An answer come back: narrowed and read, as Toddle will get it, by
        this world's own decision on My classes, whatever the page half
        asked Toddle for (a request that went before the answer to "before"
        came still gets narrowed). null when it cannot be read (the page
        half hands Toddle its own, the added fields taken out). */
    after(a: After): string | null {
      const facts = factsAll(a.ops);
      if (!facts) return null;
      let json: unknown;
      try {
        json = JSON.parse(a.text);
      } catch {
        return null;
      }
      if (!json || typeof json !== "object") return null;
      const single = !a.batched && a.ops.length === 1 && facts[0]!.first;
      return JSON.stringify(
        read(json, a.targets, facts, myClassesOn(), single),
      );
    },
  };
}

export type Feed = ReturnType<typeof createFeed>;
