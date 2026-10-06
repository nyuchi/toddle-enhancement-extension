/**
 * The sidebar's clock: the page's. Which block is "Now" has to agree with
 * the Attendance dashboard's own "Now" (attendance-page.js, in the page's
 * world), so the sidebar keeps the page's time: the page half sends its
 * time with every message, and the sidebar keeps the difference from its
 * own. On a teacher's computer the two are the same clock.
 */
let skew = 0;

/** The page half's time, as it sent it (milliseconds since 1970). */
export function pageTime(ms: unknown): void {
  if (typeof ms === "number" && Number.isFinite(ms)) skew = ms - Date.now();
}

export function now(): Date {
  return new Date(Date.now() + skew);
}
