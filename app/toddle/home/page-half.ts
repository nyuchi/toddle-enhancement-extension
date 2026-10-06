/**
 * The home page's page half (src/courses-page.js, Toddle's own world), as
 * the extension's world talks to it.
 *
 * It is the only part that can see Toddle's course list arrive: it extends
 * Toddle's getCoursesFeed request and learns each class's primary teachers
 * and whether the signed-in teacher is on it. It tells that here, on a
 * MessageChannel of the two halves' own: app/content/settings-bridge.ts (this
 * world, document_start) keeps one end as __TEE_HOME_PORT__ and hands the
 * page half the other in an event dispatched synchronously, before Toddle's
 * own scripts run. Nothing is posted on the window, so a script that
 * arrives later cannot overhear the answers, answer in their place or take
 * the port.
 *
 * A script that was in the window first can (a same-origin opener can set
 * up a popup's window before it loads: SECURITY.md, "The honest limit").
 * So what comes from the port is checked for shape before anything here
 * uses it (N4): such a script can at most make a name wrong, never put
 * markup or anything but short text on the page, and never switch a
 * feature on (that is decided here, from the extension's own storage and
 * licence).
 */

/** What the page half knows about one class. */
export interface ClassTeachers {
  /** "Ada Huang", or "Ada Huang, Sam Price"; "" when none is set. */
  readonly primary: string;
  /** Is the signed-in teacher one of its teachers? */
  readonly mine: boolean;
}

export interface PageState {
  readonly teachers: ReadonlyMap<string, ClassTeachers>;
  /** Does this school have a class the signed-in teacher is on? Assumed so
      until a list says otherwise. */
  readonly haveMine: boolean;
  /** When the course list last arrived (Date.now()), 0 for not yet. */
  readonly feedAt: number;
}

export const EMPTY_STATE: PageState = {
  teachers: new Map(),
  haveMine: true,
  feedAt: 0,
};

const MAX_CLASSES = 5000;
const MAX_NAME = 500;
const DIGITS = /^\d{1,30}$/;

/** A message from the page half, checked for shape: null for anything
    that is not exactly a state. Pure. */
export function readState(data: unknown): PageState | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d["type"] !== "state") return null;
  const { teachers, haveMine, feedAt } = d;
  if (typeof haveMine !== "boolean") return null;
  if (typeof feedAt !== "number" || !Number.isFinite(feedAt) || feedAt < 0)
    return null;
  if (!teachers || typeof teachers !== "object" || Array.isArray(teachers))
    return null;
  const out = new Map<string, ClassTeachers>();
  for (const [id, t] of Object.entries(teachers as Record<string, unknown>)) {
    if (out.size >= MAX_CLASSES) break;
    if (!DIGITS.test(id) || !t || typeof t !== "object") continue;
    const { primary, mine } = t as Record<string, unknown>;
    if (typeof primary !== "string" || typeof mine !== "boolean") continue;
    out.set(id, { primary: primary.slice(0, MAX_NAME), mine });
  }
  return { teachers: out, haveMine, feedAt };
}

/** What this world can ask the page half. */
export interface PageHalf {
  /** Ask Toddle's own client for the course list again, unless it has
      arrived since `since` (Toddle loads it again itself when its own
      filter changed). */
  refetch(since: number): void;
  /** The teachers of classes the course list did not bring (a student's
      profile): the page half asks the roster, once per class. */
  classTeachers(ids: readonly string[]): void;
}

/** The most class ids the page half takes in one request
    (src/courses-page.js classIds): more are sent in several. */
export const MAX_ASK = 200;

declare global {
  interface Window {
    /** app/content/settings-bridge.ts: this world's end of the home page's channel. */
    __TEE_HOME_PORT__?: unknown;
  }
}

/** This world's end of the channel, as app/content/settings-bridge.ts left it: an own
    property of this world's window holding a real MessagePort, never an
    element of Toddle's page that happens to have the same id (DOM
    clobbering). null when there is none. */
export function homePort(win: Window = window): MessagePort | null {
  let v: unknown;
  try {
    v = Object.getOwnPropertyDescriptor(win, "__TEE_HOME_PORT__")?.value;
  } catch {
    return null;
  }
  return v instanceof MessagePort ? v : null;
}

/**
 * Listen to the page half, and say what this world asks of it, on the port
 * app/content/settings-bridge.ts kept. null when there is none (the bridge did not run
 * on this page): then the home page features have nothing to show and
 * show nothing.
 */
export function connectPageHalf(
  onState: (s: PageState) => void,
  win: Window = window,
): PageHalf | null {
  const port = homePort(win);
  if (!port) return null;
  port.onmessage = (ev: MessageEvent) => {
    const s = readState(ev.data);
    if (s) onState(s);
  };
  const send = (msg: object) => {
    try {
      port.postMessage(msg);
    } catch {
      /* the page is going away */
    }
  };
  return {
    refetch: (since) => send({ type: "refetch", since }),
    classTeachers: (ids) => {
      const plain = ids.filter((id) => DIGITS.test(id));
      for (let i = 0; i < plain.length; i += MAX_ASK)
        send({ type: "classTeachers", ids: plain.slice(i, i + MAX_ASK) });
    },
  };
}
