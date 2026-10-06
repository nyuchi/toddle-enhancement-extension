/**
 * The extension on a Toddle page at document_start, in its isolated world,
 * before any of Toddle's own scripts run: what has to be in place before
 * Toddle draws anything. Built by vite.content.config.ts (mode "start")
 * into build/content/start.js, injected by the manifest after the page
 * halves (src/), so their listeners are already there.
 *
 *  - Student flags: concealed at once unless the page's copy of the choice
 *    says exactly "shown" (fails closed), and the canvas half
 *    (src/flags-page.js) handed its private channel and told the same.
 *    The flags feature (build/content/toddle.js) decides the rest at
 *    document_idle, from what is stored.
 */
import { HTML_CLASS, LS_KEY } from "@/features/flags/concealing";
import { concealedAtStart, handOver } from "@/toddle/flags/page-channel";

declare global {
  interface Window {
    __TEE_START__?: unknown;
  }
}

/** The page's copy of the flags choice, or null where storage is refused. */
function flagsCopy(): string | null {
  try {
    return window.localStorage.getItem(LS_KEY);
  } catch {
    return null;
  }
}

/* Exactly true: an element with this id on Toddle's page would otherwise
   make the window property truthy (DOM clobbering) and stop this. */
if (window.__TEE_START__ !== true) {
  window.__TEE_START__ = true;
  const copy = flagsCopy();
  if (concealedAtStart(copy))
    document.documentElement?.classList.add(HTML_CLASS);
  handOver(copy);
}
