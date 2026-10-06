/**
 * Switches and licence into the page (ISOLATED world, document_start; was
 * app/content/settings-bridge.ts).
 *
 * Page-world scripts can read neither chrome.storage nor the licence. This
 * copies both into a localStorage mirror they read at start-up —
 *
 *   { settings: { sidebar, teacherNames, … }, features: { sidebar, … } }
 *
 * — and announces every change, so a switch flipped in the toolbar menu, or
 * a licence activated, takes effect at once without a reload. A feature runs
 * when its switch is on AND the licence allows it.
 *
 * The page half (src/page-settings.js) left a secret on <html> at
 * document_start. It is taken here, before any page script runs, and
 * removed: these messages carry it, a page script's cannot. The page half's
 * TEE_VIEWER message (the signed-in Toddle account, for the licence's "who
 * it is for" check) carries it back.
 */
import type { Licence } from "@/lib/licence";
import { FLAGS_KEY, KEY, MIRROR, normalise } from "@/lib/settings";

import { HTML_CLASS } from "@/features/flags/concealing";

/** Take an attribute off <html> and return it ("" for none). */
function take(attr: string): string {
  const el = document.documentElement;
  const v = el?.getAttribute(attr) ?? "";
  el?.removeAttribute(attr);
  return v;
}

/** Takes the page half's secret off <html> at once; `follow()` then
    carries the switches and the licence into the page. */
export function startSettingsBridge(): {
  follow(licence: Licence | null): void;
} {
  const nonce = take("data-tee-sn");
  return { follow: (licence) => follow(nonce, licence) };
}

function follow(nonce: string, licence: Licence | null): void {
  const current: {
    settings: ReturnType<typeof normalise>;
    features: Record<string, boolean> | null;
  } = { settings: normalise(null), features: null };

  function publish() {
    try {
      window.localStorage.setItem(MIRROR, JSON.stringify(current));
    } catch {
      /* storage refused: the page half waits for the message */
    }
    if (!nonce) return; // the page half is not listening for us
    window.postMessage(
      { source: "TEE_SETTINGS", state: current, nonce },
      window.location.origin,
    );
  }

  try {
    chrome.storage.local.get([KEY, FLAGS_KEY], (got) => {
      current.settings = normalise(got?.[KEY]);
      publish();
      /* Student flags concealed, as stored: conceal them now, long before
         Toddle draws any, even where the page's own copy of the choice
         (tee-blur-flags) is out of date because it was changed with no
         Toddle tab open. Only ever conceals; app/features/flags decides
         the rest at document_idle. */
      if (
        got?.[FLAGS_KEY] === true &&
        current.settings.enabled !== false &&
        document.documentElement
      )
        document.documentElement.classList.add(HTML_CLASS);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[KEY]) {
        current.settings = normalise(changes[KEY].newValue);
        publish();
      }
    });
  } catch {
    /* no storage: the mirror stays as it was, and can only switch off */
  }

  /* The Toddle account in use, from the page half (with the secret), for
     the licence's "who it is for" check. Only a plain address is kept. */
  window.addEventListener("message", (ev: MessageEvent) => {
    const d: unknown = ev.data;
    if (ev.source !== window || !d || typeof d !== "object") return;
    const m = d as { source?: unknown; nonce?: unknown; email?: unknown };
    if (m.source !== "TEE_VIEWER") return;
    if (!nonce || m.nonce !== nonce || typeof m.email !== "string") return;
    licence?.setViewer(m.email);
  });

  licence?.onChange((state) => {
    if (!state.ready) return;
    current.features = { ...state.features };
    publish();
  });
}
