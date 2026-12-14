/**
 * Why something the sidebar asked for is not there, in words a teacher can
 * act on. Every failed read carries one (data.ts, timetable.ts), and every
 * panel says "<what> not found: <why>" instead of a bare "could not load".
 *
 * The reasons come from the query channel (src/page-world/hook.js):
 * `blocked` when Toddle answered a bare probe but refused the request
 * itself, `offline` when it answered nothing, `not-ready` before Toddle
 * has signed the page in; and from Toddle's own GraphQL errors. Pure.
 */
import { lmsName } from "@/lms/active";

export type Reason =
  | "blocked"
  | "offline"
  | "not-ready"
  | "not-found"
  | "refused"
  | "unsupported";

export interface Failed {
  failed: Reason;
}

export const failed = (reason: Reason): Failed => ({ failed: reason });

export function isFailed(v: unknown): v is Failed {
  return (
    !!v && typeof v === "object" && typeof (v as Failed).failed === "string"
  );
}

/** The reason behind an error from the roster (src/toddle/roster.js),
    which carries hook.js's code or Toddle's own GraphQL message. */
export function reasonOf(e: unknown): Reason {
  const m = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (m === "blocked") return "blocked";
  if (m === "offline") return "offline";
  if (m === "not-ready") return "not-ready";
  if (
    /deleted|unavailable|not found|does not exist|no access|permission/i.test(m)
  )
    return "not-found";
  return "refused";
}

/** Why, in one sentence, for the LMS the page is on. */
export function why(reason: Reason): string {
  const lms = lmsName();
  switch (reason) {
    case "blocked":
      return `${lms} refused the extension's request. ${lms} itself is working; the extension's settings show which features are affected.`;
    case "offline":
      return `${lms} could not be reached. Check your connection, then try again.`;
    case "not-ready":
      return `${lms} has not finished signing this page in. Reload the page.`;
    case "not-found":
      return `${lms} has no record of it that you can see. It may be archived or deleted.`;
    case "unsupported":
      return `this is not available on ${lms}.`;
    case "refused":
      return `${lms} did not answer the question. It may have changed how it keeps this.`;
  }
}

/** "Student details not found: Toddle refused the extension's request…" */
export function notFound(what: string, reason: Reason): string {
  return `${what} not found: ${why(reason)}`;
}
