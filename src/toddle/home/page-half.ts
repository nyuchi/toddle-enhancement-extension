/**
 * The home page's course list, as the home page features see it
 * (build/content/toddle.js, ISOLATED world).
 *
 * The page half (src/page-world/courses-page.js, Toddle's own world) is the only part
 * that sees Toddle's course list arrive; it hands every list, as it comes,
 * to the extension's course list service (service.ts, feed.ts), which runs
 * from document_start in build/content/start.js on the page half's private
 * MessageChannel (src/content/channels.ts keeps this world's end as
 * __TEE_HOME_PORT__). The service reads each class's primary teachers and
 * whether the signed-in teacher is on it, checking everything the page
 * half says for shape first (N4). Nothing about it is posted on the
 * window. The features here read the service's state, and ask it for the
 * list again or for a profile's classes' teachers (connectPageHalf).
 */
import { homeService } from "./service";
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

const DIGITS = /^\d{1,30}$/;

export const EMPTY_STATE: PageState = {
  teachers: new Map(),
  haveMine: true,
  feedAt: 0,
};

/** What this world can ask the page half. */
export interface PageHalf {
  /** Ask Toddle's own client for the course list again, unless it has
      arrived since `since` (Toddle loads it again itself when its own
      filter changed). */
  refetch(since: number): void;
  /** The teachers of classes the course list did not bring (a student's
      profile): the service asks the roster, once per class. */
  classTeachers(ids: readonly string[]): void;
}

/** The most class ids asked of the roster at once: more go in several. */
export const MAX_ASK = 200;

declare global {
  interface Window {
    /** src/content/channels.ts: this world's end of the home page's channel. */
    __TEE_HOME_PORT__?: unknown;
  }
}

/** This world's end of the channel, as src/content/channels.ts left it: an own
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
 * Follow the course list service (service.ts), and ask it for more. null
 * when there is none (start.js did not run on this page): then the home
 * page features have nothing to show and show nothing.
 */
export function connectPageHalf(
  onState: (s: PageState) => void,
  win: Window = window,
): PageHalf | null {
  const service = homeService(win);
  if (!service) return null;
  service.subscribe(() => onState(service.state()));
  onState(service.state());
  return {
    refetch: (since) => service.refetch(since),
    classTeachers: (ids) => {
      const plain = ids.filter((id) => DIGITS.test(id));
      for (let i = 0; i < plain.length; i += MAX_ASK)
        service.classTeachers(plain.slice(i, i + MAX_ASK));
    },
  };
}
