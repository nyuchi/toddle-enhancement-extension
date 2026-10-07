/**
 * The teacher's My classes choice, kept in Toddle's site storage (one
 * browser, every school), where the course list service
 * (src/toddle/home/feed.ts) reads it as Toddle's course list goes out.
 * Present means chosen.
 */
export const LS_KEY = "tee-course-view";
const CHOSEN = "MY_CLASSES";

export function chosen(storage: Pick<Storage, "getItem"> | null = local()) {
  try {
    return storage?.getItem(LS_KEY) === CHOSEN;
  } catch {
    return false;
  }
}

export function choose(
  on: boolean,
  storage: Pick<Storage, "setItem" | "removeItem"> | null = local(),
): void {
  try {
    if (on) storage?.setItem(LS_KEY, CHOSEN);
    else storage?.removeItem(LS_KEY);
  } catch {
    /* storage refused (private mode): the choice lasts this page only */
  }
}

function local(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Is My classes applied to the list right now? Chosen, the feature running
 * (its switch and the master switch), and this school having a class of the
 * teacher's to narrow to. The course list service (feed.ts) makes the same
 * decision for the list Toddle is asked for. Pure.
 */
export function applied(s: {
  running: boolean;
  haveMine: boolean;
  chosen: boolean;
}): boolean {
  return s.running && s.haveMine && s.chosen;
}
