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
 *    course list service on its channel (app/toddle/home/service.ts).
 *  - The switches and licence into the page (settings-bridge.ts).
 *  - Student flags: concealed at once unless the page's copy of the choice
 *    says exactly "shown" (fails closed), and the canvas half
 *    (src/flags-page.js) handed its private channel and told the same.
 *    The flags feature (build/content/toddle.js) decides the rest at
 *    document_idle, from what is stored.
 */
import { HTML_CLASS, LS_KEY } from "@/features/flags/concealing";
import { installLicence } from "@/lib/licence";
import { installSettings } from "@/lib/settings";
import { concealedAtStart, handOver } from "@/toddle/flags/page-channel";
import { homePort } from "@/toddle/home/page-half";
import { startHomeService } from "@/toddle/home/service";

import { handOverPorts } from "./channels";
import { startSettingsBridge } from "./settings-bridge";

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
  /* the settings nonce next: nothing else may leave it on <html> */
  const settingsBridge = startSettingsBridge();
  handOverPorts();
  /* the home page's course list: answered from now, so Toddle's first list
     never waits for document_idle */
  startHomeService(homePort());
  installSettings();
  installLicence();
  settingsBridge.follow(window.TEELicence ?? null);
}
