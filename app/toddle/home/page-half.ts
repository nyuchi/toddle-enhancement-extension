/**
 * The home page's page half (src/courses-page.js, Toddle's own world), as
 * the extension's world talks to it.
 *
 * It is the only part that can see Toddle's course list arrive: it extends
 * Toddle's getCoursesFeed request and learns each class's primary teachers
 * and whether the signed-in teacher is on it. It tells that here, on a
 * MessageChannel port this world hands it once, with the page load's secret
 * (settings-bridge.js took it off <html> before any page script ran). The
 * answers travel on the port only: no other script on the page hears them.
 *
 * What it sends is checked for shape before anything here uses it (N4): a
 * page script that got hold of the port (one already listening when it was
 * handed over: SECURITY.md, "The honest limit") can at most make a name
 * wrong, never put markup or anything but short text on the page, and
 * never switch a feature on (that is decided here, from the extension's
 * own storage and licence).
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

declare global {
  interface Window {
    /** settings-bridge.js: the home page half's secret. */
    __TEE_HOME_NONCE__?: string;
  }
}

/** The page half's secret, as settings-bridge.js left it: an own property
    of this world's window, never an element of Toddle's page that happens
    to have the same id. "" when there is none. */
export function homeNonce(win: Window = window): string {
  const v: unknown = Object.getOwnPropertyDescriptor(
    win,
    "__TEE_HOME_NONCE__",
  )?.value;
  return typeof v === "string" && /^[0-9a-f]{32}$/.test(v) ? v : "";
}

/**
 * Connect to the page half: one port, handed over once. null when there is
 * no secret (the page half is not on this page, or the bridge did not run):
 * then the home page features have nothing to show and show nothing.
 */
export function connectPageHalf(
  onState: (s: PageState) => void,
  win: Window = window,
): PageHalf | null {
  const nonce = homeNonce(win);
  if (!nonce) return null;
  const channel = new MessageChannel();
  channel.port1.onmessage = (ev: MessageEvent) => {
    const s = readState(ev.data);
    if (s) onState(s);
  };
  win.postMessage(
    { source: "TEE_HOME", type: "connect", nonce },
    win.location.origin,
    [channel.port2],
  );
  const send = (msg: object) => {
    try {
      channel.port1.postMessage(msg);
    } catch {
      /* the page is going away */
    }
  };
  return {
    refetch: (since) => send({ type: "refetch", since }),
    classTeachers: (ids) =>
      send({ type: "classTeachers", ids: ids.filter((id) => DIGITS.test(id)) }),
  };
}
