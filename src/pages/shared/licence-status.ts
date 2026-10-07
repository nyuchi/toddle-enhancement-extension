/**
 * The licence, in words, for the licence and welcome pages: pure, tested in
 * licence-status.test.ts. (The toolbar menu's one line is menu/model.ts.)
 */
import type { LicenceState } from "@/lib/extension";

export interface StatusView {
  title: "Checking your licence…" | "Licensed" | "Not licensed";
  valid: boolean;
  detail: string;
  /** A revoked key: who to write to, and the subject to use. */
  support: { href: string; label: string } | null;
  /** There is a key to remove (a valid one, or one that failed a check). */
  removable: boolean;
}

export const FREE_AND_LICENSED =
  "Concealing student flags and My classes work without a licence. The " +
  "gradebook columns, CSV export, student sidebar and primary teacher " +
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
    };
  if (state.valid)
    return {
      title: "Licensed",
      valid: true,
      detail:
        (state.plan === "org" ? "Organisation licence" : "Individual licence") +
        " for " +
        (state.email ?? "") +
        (state.expires ? ", until " + formatDate(state.expires) : "") +
        "." +
        (state.binding === "unconfirmed"
          ? " Not yet checked against your Toddle account: it will be the next time you open Toddle."
          : ""),
      support: null,
      removable: true,
    };
  if (state.reason && state.reason !== "no key")
    return {
      title: "Not licensed",
      valid: false,
      detail: state.reason,
      support:
        state.revoked && state.support
          ? {
              href: `mailto:${state.support}?subject=Revoked%20licence`,
              label: "Contact support",
            }
          : null,
      removable: true,
    };
  return {
    title: "Not licensed",
    valid: false,
    detail: FREE_AND_LICENSED,
    support: null,
    removable: false,
  };
}
