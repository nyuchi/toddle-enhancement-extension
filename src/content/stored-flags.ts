/**
 * Student flags concealed, as stored (ISOLATED world, document_start; was
 * part of src/settings-bridge.js): conceal them at once, long before Toddle
 * draws any, even where the page's own copy of the choice (tee-blur-flags)
 * is out of date because it was changed with no Toddle tab open. Only ever
 * conceals; src/features/flags decides the rest at document_idle.
 */
import { HTML_CLASS } from "@/features/flags/concealing";
import { FLAGS_KEY, KEY, normalise } from "@/lib/settings";

export function concealAsStored(): void {
  try {
    chrome.storage.local.get([KEY, FLAGS_KEY], (got) => {
      const s = normalise(got?.[KEY]);
      /* the master switch and the flag visibility module both on: either
         off leaves flags to Toddle */
      if (
        got?.[FLAGS_KEY] === true &&
        s.enabled !== false &&
        s.flagVisibility !== false &&
        document.documentElement
      )
        document.documentElement.classList.add(HTML_CLASS);
    });
  } catch {
    /* no storage: the page's copy decided at start */
  }
}
