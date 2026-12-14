/**
 * Compatibility checks that run by themselves: on any Toddle page, at most
 * once every SELF_EVERY_MS, the extension asks Toddle the questions its
 * features depend on, about a record that does not exist (id "0"), so a
 * feature's status is known before anyone opens it (issue 201).
 *
 * Each question is one the gate already allows (src/page-world/queries.js),
 * word for word, through the same channel as the feature's own: no new
 * query, no student, nothing kept from the answer. What counts is whether
 * Toddle answered: an answer, even "no such record", is ok; Toddle refusing
 * the request (hook.js: "blocked") is changed. A network failure, or a page
 * not yet signed in, says nothing and is left for the next run.
 *
 * In the extension's isolated world on Toddle's page only.
 */
import { reasonOf } from "@/features/student-sidebar/reason";
import type { LmsData } from "@/lms/data";

import { noteContract } from "./record";

/** chrome.storage.local: when the checks last ran (ms since 1970). */
export const SELF_KEY = "teeCompatSelf";
export const SELF_EVERY_MS = 6 * 60 * 60 * 1000;
/** After the page has loaded and signed in. */
export const SELF_AFTER_MS = 8 * 1000;
/** No one: an id Toddle has no record for. */
const NOBODY = "0";

export interface SelfCheck {
  contract: string;
  ask: (lms: LmsData) => Promise<unknown>;
}

export const SELF_CHECKS: readonly SelfCheck[] = [
  /* the sidebar's first question: a student's profile and classes */
  {
    contract: "sidebar.page-hook.query-channel",
    ask: (lms) => lms.studentRoster(NOBODY),
  },
  /* the Attendance dashboard's "Now: class · teacher" line */
  {
    contract: "attendance.page-hook.query-channel",
    ask: (lms) => lms.classTeachers([NOBODY]),
  },
];

export type Verdict = "ok" | "blocked" | null;

/** What one outcome says of its contract. Pure. */
export function verdict(outcome: { ok: true } | { error: unknown }): Verdict {
  if ("ok" in outcome) return "ok";
  const r = reasonOf(outcome.error);
  if (r === "blocked") return "blocked";
  /* Toddle answered, if only to say it has no such record or no such
     field: the channel works */
  if (r === "not-found" || r === "refused") return "ok";
  return null;
}

/** Due when never run, or SELF_EVERY_MS ago. Pure. */
export function due(last: unknown, now: number): boolean {
  return typeof last !== "number" || now - last >= SELF_EVERY_MS;
}

/** Ask each check once; note each verdict. Resolves to the verdicts. */
export async function runSelfChecks(
  lms: LmsData,
  note: typeof noteContract = noteContract,
  checks: readonly SelfCheck[] = SELF_CHECKS,
): Promise<Verdict[]> {
  return Promise.all(
    checks.map(async (c) => {
      let v: Verdict;
      try {
        await c.ask(lms);
        v = verdict({ ok: true });
      } catch (error) {
        v = verdict({ error });
      }
      if (v === "ok") note(c.contract, "ok");
      else if (v === "blocked") note(c.contract, "changed", { blocked: true });
      return v;
    }),
  );
}

/** On a Toddle page: run the checks when due, a moment after load. */
export function startSelfChecks(lms: () => LmsData | null): void {
  setTimeout(() => {
    try {
      void chrome.storage.local
        .get(SELF_KEY)
        .then(async (got) => {
          const now = Date.now();
          const data = lms();
          if (!data || !due(got[SELF_KEY], now)) return;
          const verdicts = await runSelfChecks(data);
          /* a run that heard nothing (offline, not signed in) is tried
             again on the next page */
          if (verdicts.some((v) => v !== null))
            await chrome.storage.local.set({ [SELF_KEY]: now });
        })
        .catch(() => {
          /* the extension was updated or removed under this page */
        });
    } catch {
      /* as above, before the call */
    }
  }, SELF_AFTER_MS);
}
