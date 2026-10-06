/**
 * The one way to see a student's flags while flags are concealed: the
 * student sidebar's "Show flags", for the student open in it. A person's
 * click there (Flags.tsx) sets this; the sidebar ends it when it closes,
 * when another student opens, when it leaves the student's view, or when
 * the teacher conceals flags again (model.ts). It lives in the extension's
 * isolated world only, in memory: never stored, never read from the page.
 *
 * While it is set, the flags feature (index.tsx) shows that student's
 * flags in Toddle's own page as well, where they can be tied to that
 * student and no one else:
 *
 *  - DOM flags: the sidebar's page half (src/page-world/student-sidebar.js), which
 *    can read who a flag belongs to from Toddle's React props, marks that
 *    student's flag elements with a fresh, random token on each reveal
 *    (MARK_ATTR); a style rule for that token alone (revealRule) uncovers
 *    them. A flag it cannot tie to one student is not marked: it stays
 *    concealed.
 *  - the gradebook grid: flags-page.js draws that student's row icons
 *    again, told on its private channel (src/toddle/flags/page-channel.ts).
 *
 * A page script cannot start a reveal: it cannot reach this store, click
 * the sidebar's button (a closed shadow root, and only a trusted click
 * counts), or write a rule for a token. What it could always do (take the
 * class off <html>, or read Toddle's data) is set out in
 * docs/security-review.md.
 */
import { createStore, type Store } from "@/lib/store";

import { FLAG_SELECTORS, HTML_CLASS } from "./concealing";

/** The student whose flags are shown (their numeric id), or null. */
export type RevealStore = Store<string | null>;

export function createReveal(): RevealStore {
  return createStore<string | null>(null);
}

/** The attribute the page half puts on the revealed student's flags. */
export const MARK_ATTR = "data-tee-flags";

const TOKEN = /^[0-9a-f]{32}$/;
const ID = /^\d{1,30}$/;

/** A fresh token for one reveal: 16 random bytes, as hex. */
export function newToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Only a student's numeric id can be revealed. Pure. */
export function revealable(id: unknown): id is string {
  return typeof id === "string" && ID.test(id);
}

/** The rule that uncovers the flags marked with this token, and nothing
    else; "" for anything but a token. More specific than the concealing
    rules (one more attribute), so it wins over them. Pure. */
export function revealRule(token: string): string {
  if (!TOKEN.test(token)) return "";
  const marked = FLAG_SELECTORS.map(
    (sel) => `html.${HTML_CLASS} ${sel}[${MARK_ATTR}="${token}"]`,
  ).join(",\n");
  return (
    `${marked}{filter:none!important;opacity:1!important;` +
    "pointer-events:auto!important;user-select:auto!important;" +
    "interactivity:auto!important}"
  );
}
