/**
 * The private channels to the page halves (ISOLATED world, document_start;
 * was src/sidebar-bridge.js,
 * src/gradebook-bridge.js and part of src/settings-bridge.js).
 *
 * What only Toddle's page holds is read by the page-world halves in src/.
 * Each talks to the extension's world on one MessageChannel of its own, set
 * up here:
 *
 *  - this runs in build/content/start.js, at document_start, after the page
 *    halves (the manifest lists them earlier) and before any of Toddle's
 *    scripts;
 *  - a page half's end of its channel goes to it in an event dispatched
 *    synchronously, so only the listeners already there hear it: the page
 *    half's, and none of Toddle's scripts, which have not run yet. Nothing
 *    is posted on the window, so a script that arrives later cannot
 *    overhear it, answer first or take the port. One that was in this
 *    window first can: a same-origin opener can set up a popup's window
 *    before it loads (docs/security-review.md, "What the page world cannot
 *    promise"). So the extension's world checks everything it hears again,
 *    and nothing it hears can reach more than Toddle's page already can;
 *  - this world's end is kept, as an own read-only property of the
 *    isolated world's window, for build/content/toddle.js, which starts at
 *    document_idle. Messages wait on the port until it listens.
 */

/** Each page half's channel: the event its page half listens for, and the
    window property this world's end is kept under. */
export const CHANNELS = [
  /* the home page's half, src/page-world/courses-page.js (src/toddle/home/page-half.ts) */
  { event: "tee-home-port", keep: "__TEE_HOME_PORT__" },
  /* the sidebar's half, src/page-world/student-sidebar.js (src/features/student-sidebar/page.ts) */
  { event: "tee-sidebar-port", keep: "__TEE_SIDEBAR_PORT__" },
  /* the Attendance dashboard's half, src/page-world/attendance-page.js (src/toddle/attendance/page-channel.ts) */
  { event: "tee-attendance-port", keep: "__TEE_ATTENDANCE_PORT__" },
  /* who is signed in to Toddle, src/page-world/viewer-page.js (viewer.ts) */
  { event: "tee-viewer-port", keep: "__TEE_VIEWER_PORT__" },
  /* the gradebook's half, src/page-world/gradebook-grid.js (src/toddle/gradebook/bridge.ts) */
  { event: "tee-gradebook-port", keep: "__TEE_GRADEBOOK_PORT__" },
] as const;

/** Make one channel: hand the page half its end, keep this world's. */
export function handOverPort(event: string, keep: string): void {
  try {
    const channel = new MessageChannel();
    Object.defineProperty(window, keep, { value: channel.port1 });
    window.dispatchEvent(new MessageEvent(event, { ports: [channel.port2] }));
  } catch {
    /* no channel: that feature hears nothing, and shows nothing of it */
  }
}

/** Every page half's channel. */
export function handOverPorts(): void {
  for (const c of CHANNELS) handOverPort(c.event, c.keep);
}

/** This world's end of a channel, as handOverPort() kept it: an own
    property that is a real MessagePort (an element of Toddle's page with
    that id is no port), else null. */
export function keptPort(
  keep: string,
  win: Window = window,
): MessagePort | null {
  let v: unknown;
  try {
    v = Object.getOwnPropertyDescriptor(win, keep)?.value;
  } catch {
    return null;
  }
  return v instanceof MessagePort ? v : null;
}
