/**
 * The licence, in words, for the licence and welcome pages: pure, tested in
 * licence-status.test.ts. (The toolbar menu's one line is menu/model.ts.)
 */
import type { LicenceState } from "@/lib/extension";
import { ORG_KEY_REFUSED } from "@/lib/licence";

export interface StatusView {
  title: "Checking your licence…" | "Licensed" | "Not licensed";
  valid: boolean;
  detail: string;
  /** A revoked key: who to write to, and the subject to use. */
  support: { href: string; label: string } | null;
  /** There is a key to remove (a valid one, or one that failed a check).
      Never the school's: only policy can change that. */
  removable: boolean;
  /** The key is the school's, set by Chrome policy: no key to show, enter
      or remove here. */
  managed: boolean;
}

export const PROVIDED_BY_SCHOOL = "Provided by your school.";

/** For a teacher whose school has a licence: there is nothing to paste. */
export const SCHOOL_LICENCES =
  "School licences are set up by your school's IT admin in Google Admin, " +
  "not entered here.";

export const FREE_AND_LICENSED =
  "Concealing student flags and My classes work without a licence. The " +
  "gradebook columns, Excel and CSV export, student sidebar and primary teacher " +
  "names need one.";

export function formatLongDate(d: Date): string {
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function statusView(
  state: LicenceState | null,
  formatDate: (d: Date) => string = formatLongDate,
): StatusView {
  if (!state?.ready)
    return {
      title: "Checking your licence…",
      valid: false,
      detail: "",
      support: null,
      removable: false,
      managed: false,
    };
  const managed = !!state.managed;
  const school = managed ? PROVIDED_BY_SCHOOL + " " : "";
  if (state.valid)
    return {
      title: "Licensed",
      valid: true,
      detail:
        school +
        (state.plan === "org" ? "Organisation licence" : "Individual licence") +
        " for " +
        (state.email ?? "") +
        (state.expires ? ", until " + formatDate(state.expires) : "") +
        "." +
        (state.binding === "unconfirmed"
          ? " Not yet checked against your Toddle account: it will be the next time you open Toddle."
          : ""),
      support: null,
      removable: !managed,
      managed,
    };
  if (state.reason && state.reason !== "no key")
    return {
      title: "Not licensed",
      valid: false,
      detail:
        school +
        state.reason +
        (managed && !state.revoked
          ? " Ask your school's IT admin about the licence."
          : ""),
      support:
        state.revoked && state.support
          ? {
              href: `mailto:${state.support}?subject=Revoked%20licence`,
              label: "Contact support",
            }
          : null,
      removable: !managed && state.reason !== ORG_KEY_REFUSED,
      managed,
    };
  return {
    title: "Not licensed",
    valid: false,
    detail: FREE_AND_LICENSED,
    support: null,
    removable: false,
    managed: false,
  };
}
