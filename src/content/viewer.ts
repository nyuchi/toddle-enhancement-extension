/**
 * Who is signed in to Toddle, for the licence's "who it is for" check
 * (ISOLATED world, document_start; was the TEE_VIEWER message of
 * src/settings-bridge.js and src/page-settings.js).
 *
 * The page half (src/page-world/viewer-page.js) can read the address from Toddle's
 * store; this asks it, on their private channel (src/content/channels.ts),
 * half a second after start and then every two seconds until it has one,
 * thirty times at most, and hands it to the licence, which keeps only a
 * plain, normalised address. A script that took the port first could
 * answer with another address: that changes the licence in that browser
 * only, which unlocks nothing anyone else uses (docs/security-review.md).
 */
import type { Licence } from "@/lib/licence";

export const FIRST_ASK_MS = 500;
export const ASK_EVERY_MS = 2000;
export const ASK_TIMES = 30;

/** The address in an answer, or "" for none. Pure. */
export function viewerFrom(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const d = data as { t?: unknown; email?: unknown };
  return d.t === "viewer" && typeof d.email === "string"
    ? d.email.slice(0, 320)
    : "";
}

export function askViewer(
  port: MessagePort | null,
  licence: Licence | null,
  set: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
): void {
  if (!port || !licence) return;
  let asked = 0;
  let found = false;
  port.onmessage = (ev: MessageEvent) => {
    const email = viewerFrom(ev.data);
    if (!email || found) return;
    found = true;
    licence.setViewer(email);
  };
  const ask = () => {
    if (found || asked >= ASK_TIMES) return;
    asked++;
    try {
      port.postMessage({ t: "viewer?" });
    } catch {
      return;
    }
    set(ask, ASK_EVERY_MS);
  };
  set(ask, FIRST_ASK_MS);
}
