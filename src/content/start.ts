/**
 * The extension on a Toddle page at document_start, in its isolated world,
 * before any of Toddle's own scripts run: what has to be in place before
 * Toddle draws anything. Built by vite.content.config.ts (mode "start")
 * into build/content/start.js, injected by the manifest after the page
 * halves (src/), so their listeners are already there. No React.
 *
 *  - The switches and the licence (`TEESettings`, `TEELicence`), for this
 *    world: build/content/toddle.js reads the same ones at document_idle.
 *  - Each page half's private channel (channels.ts), and the home page's
 *    course list service on its channel (src/toddle/home/service.ts).
 *  - Who is signed in to Toddle, asked of the page half on its channel,
 *    for the licence (viewer.ts).
 *  - Student flags concealed at once where the stored choice says so
 *    (stored-flags.ts).
 *  - Student flags: concealed at once unless the page's copy of the choice
 *    says exactly "shown" (fails closed), and the canvas half
 *    (src/page-world/flags-page.js) handed its private channel and told the same.
 *    The flags feature (build/content/toddle.js) decides the rest at
 *    document_idle, from what is stored.
 */
import { HTML_CLASS, LS_KEY } from "@/features/flags/concealing";
import { installLicence } from "@/lib/licence";
import { installSettings } from "@/lib/settings";
import { concealedAtStart, handOver } from "@/toddle/flags/page-channel";
import { homePort } from "@/toddle/home/page-half";
import { startHomeService } from "@/toddle/home/service";

import { handOverPorts, keptPort } from "./channels";
import { concealAsStored } from "./stored-flags";
import { askViewer } from "./viewer";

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
  /* flags first: nothing else may delay concealing them */
  const copy = flagsCopy();
  if (concealedAtStart(copy))
    document.documentElement?.classList.add(HTML_CLASS);
  handOver(copy);
  handOverPorts();
  /* the home page's course list: answered from now, so Toddle's first list
     never waits for document_idle */
  startHomeService(homePort());
  installSettings();
  installLicence();
  concealAsStored();
  askViewer(keptPort("__TEE_VIEWER_PORT__"), window.TEELicence ?? null);
  /* the page-world copy of the switches (0.8 to the trim) is gone: its
     key is cleared, once, so nothing reads a stale one */
  try {
    window.localStorage.removeItem("tee-settings");
  } catch {
    /* storage refused: there is nothing there either */
  }
}
