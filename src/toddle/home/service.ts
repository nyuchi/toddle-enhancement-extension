/**
 * The home page's course list service (ISOLATED world, document_start, in
 * build/content/start.js): the extension's end of the page half's channel
 * (src/page-world/courses-page.js), answering it as Toddle's course list goes out and
 * comes back (feed.ts), and keeping what it learns for the home page
 * features in build/content/toddle.js (homeService(), page-half.ts).
 *
 * It starts at document_start, with the channel, so Toddle's first course
 * list is never held waiting for document_idle. It tells the page half
 * whether to touch the list at all (My classes or teacher names switched
 * on), from the extension's own storage.
 */
import { KEY, normalise, switchedOn } from "@/lib/settings";

import { type Feed, createFeed, readAfter, readBefore } from "./feed";
import type { ClassTeachers, PageState } from "./page-half";

/** What the home page features (build/content/toddle.js) use. */
export interface HomeService {
  state(): PageState;
  subscribe(fn: () => void): () => void;
  /** Ask Toddle's own client for the list again, unless it has come since
      `since` (Toddle loads it again itself when its own filter changed). */
  refetch(since: number): void;
  /** The teachers of classes the list did not bring (a student's profile),
      from the roster in this world, once per class. */
  classTeachers(ids: readonly string[]): void;
}

declare global {
  interface Window {
    /** this file: the service, for build/content/toddle.js */
    __TEE_HOME_SERVICE__?: unknown;
  }
}

interface RosterLike {
  classTeachers(ids: string[]): Promise<Record<string, unknown>>;
  names(list: unknown): string;
}

/** The roster in this world (src/page-world/queries.js and src/toddle/roster.js, at
    document_idle), its own property only. */
function roster(): RosterLike | null {
  try {
    const r = Object.getOwnPropertyDescriptor(window, "TEE_ROSTER")?.value as
      | RosterLike
      | undefined;
    return r && typeof r.classTeachers === "function" ? r : null;
  } catch {
    return null;
  }
}

const DIGITS = /^\d{1,30}$/;

export function startHomeService(
  port: MessagePort | null,
  feed: Feed = createFeed(),
): HomeService {
  const say = (msg: object) => {
    try {
      port?.postMessage(msg);
    } catch {
      /* the page is going away */
    }
  };

  /* The switches are read from storage once, at document_start. Until
     they are, nothing is decided: the page half's first questions wait
     for them (within its own wait), so a first course list is never
     narrowed for a teacher who switched My classes off. */
  let readSwitches: () => void = () => {};
  const switchesRead = new Promise<void>((resolve) => {
    readSwitches = resolve;
  });

  if (port)
    port.onmessage = (ev: MessageEvent) => {
      const b = readBefore(ev.data);
      if (b) {
        void switchesRead.then(() => {
          const r = feed.before(b);
          say({
            type: "answer",
            id: b.id,
            myClasses: r.myClasses,
            serve: r.serve,
          });
        });
        return;
      }
      const a = readAfter(ev.data);
      if (a)
        void switchesRead.then(() => {
          let text: string | null = null;
          try {
            text = feed.after(a);
          } catch {
            text = null;
          }
          say({ type: "answer", id: a.id, text });
        });
    };

  /* The switches: the page half touches Toddle's list only while My
     classes or teacher names is switched on (the switches, not the
     licence: the first list of a page goes out before the licence is
     known). */
  const follow = (stored: unknown) => {
    const s = normalise(stored);
    feed.setSwitch(switchedOn(s, "myClasses"));
    say({
      type: "feed",
      on: switchedOn(s, "myClasses") || switchedOn(s, "teacherNames"),
    });
  };
  try {
    chrome.storage.local.get([KEY], (got) => {
      follow(got?.[KEY]);
      readSwitches();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[KEY]) follow(changes[KEY].newValue);
    });
  } catch {
    /* no storage: the defaults stand, and nothing waits for them */
    readSwitches();
  }

  const asked = new Set<string>();
  const service: HomeService = Object.freeze({
    state: () => feed.state(),
    subscribe: (fn: () => void) => feed.subscribe(fn),
    refetch(since: number) {
      if (feed.refetch(since)) say({ type: "refetch" });
    },
    classTeachers(ids: readonly string[]) {
      const R = roster();
      const fresh = ids.filter(
        (id) => DIGITS.test(id) && !asked.has(id) && !feed.has(id),
      );
      if (!R || !fresh.length) return;
      for (const id of fresh) asked.add(id);
      R.classTeachers(fresh.slice(0, 200)).then(
        (byId) => {
          const out = new Map<string, ClassTeachers>();
          for (const [id, c] of Object.entries(byId ?? {}))
            if (DIGITS.test(id))
              out.set(id, {
                primary: String(
                  R.names(
                    (c as { primaryTeachers?: unknown })?.primaryTeachers,
                  ) || "",
                ),
                mine: false,
              });
          if (out.size) feed.addTeachers(out);
        },
        () => {
          /* let go rather than retried in a loop */
        },
      );
    },
  });
  try {
    Object.defineProperty(window, "__TEE_HOME_SERVICE__", { value: service });
  } catch {
    /* already there: this page has one */
  }
  return service;
}

/** The service, as start.js left it: an own property of this world's
    window, never an element of Toddle's page with the same id. */
export function homeService(win: Window = window): HomeService | null {
  try {
    const v = Object.getOwnPropertyDescriptor(win, "__TEE_HOME_SERVICE__")
      ?.value as HomeService | undefined;
    return v && typeof v.state === "function" ? v : null;
  } catch {
    return null;
  }
}
