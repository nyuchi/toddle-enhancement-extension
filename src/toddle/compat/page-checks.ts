/**
 * Toddle compatibility checks that belong to no one feature, on Toddle's
 * pages (build/content/toddle.js).
 *
 * The licence's: who is signed in to Toddle, read by the page half
 * (src/page-world/viewer-page.js) from Toddle's app state for the licence
 * (src/content/viewer.ts), which keeps the address as `licenceViewer`.
 * Looked at once, a few seconds after a page of Toddle's app has loaded:
 * an account found is ok, none is missing. Only whether one was found is
 * noted, never who.
 */
import { noteContract } from "./record";

export function startPageChecks(win: Window = window): void {
  if (!win.location.pathname.startsWith("/platform/")) return;
  setTimeout(() => {
    try {
      chrome.storage.local.get("licenceViewer", (got) => {
        const v = got?.["licenceViewer"] as { email?: unknown } | undefined;
        const found = typeof v?.email === "string" && !!v.email;
        noteContract("licence.app-state.viewer", found ? "ok" : "missing", {
          found,
        });
      });
    } catch {
      /* a check never stops anything */
    }
  }, 6000);
}
