/**
 * Toddle (web.toddleapp.com): where each kind of page is.
 *
 * Moved as they were from src/features/registry.ts; no feature runs on a
 * page it did not run on before.
 */
import type { LmsAdapter } from "./adapter";
import type { LmsData } from "./data";
/* its hosts, as the manifest names them (scripts/manifest.mjs) */
import { host_permissions } from "./toddle.manifest.json";

/* Toddle's admin portal (School setup: /platform/school/<orgId>/…). The
   sidebar does not run there for now: Toddle's own student click goes
   through, and the page half takes nothing over: it is told "on" for one
   address only, and is off on any other (src/page-world/student-sidebar.js). */
export const ADMIN_PORTAL = /^\/+platform\/+school(?:\/|$)/i;

export const TODDLE: LmsAdapter = Object.freeze({
  id: "toddle",
  name: "Toddle",
  hosts: Object.freeze([...host_permissions]),
  pages: Object.freeze({
    /* Most features find their place on a page by Toddle's markup, not by
       its address, so they are declared for every Toddle page. */
    any: /^\//,
    /* Every Toddle page but the admin portal. Any case, repeated slashes:
       as a router that ignores them would read it. */
    teaching: /^\/(?!\/*platform\/+school(?:\/|$))/i,
    gradebook: /\/gradebook\//,
    attendance: /\/attendance/,
  }),
  /** Percent-decoded, as Toddle's router reads it: so
      `/platform/%73chool/…` is the admin portal too. */
  pagePath(pathname: string): string {
    try {
      return decodeURIComponent(pathname);
    } catch {
      return pathname;
    }
  },
  /** src/toddle/roster.js, in the extension's isolated world: its own
      property only, so an element id="TEE_ROSTER" on Toddle's page (DOM
      clobbering) is never taken for it. */
  data(): LmsData | null {
    try {
      const r = Object.getOwnPropertyDescriptor(window, "TEE_ROSTER")?.value as
        | LmsData
        | undefined;
      return r && typeof r.studentRoster === "function" ? r : null;
    } catch {
      return null;
    }
  },
});
