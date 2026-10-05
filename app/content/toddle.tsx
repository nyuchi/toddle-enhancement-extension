/**
 * The extension on a Toddle page, in its isolated world: every feature
 * rebuilt so far (docs/rebuild-plan.md), each in its own closed shadow
 * root, each from one place. Built by vite.content.config.ts into
 * build/content/toddle.js, injected by the manifest at document_idle.
 */
import { startFlags } from "@/features/flags";

import css from "./toddle.css?inline";

declare global {
  interface Window {
    __TEE_TODDLE__?: boolean;
  }
}

if (!window.__TEE_TODDLE__) {
  window.__TEE_TODDLE__ = true;
  startFlags(css);
}
