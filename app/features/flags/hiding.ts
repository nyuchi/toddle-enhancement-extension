/**
 * Student flags, hidden or shown across Toddle (ISOLATED world).
 *
 * Ported from src/flags.js unchanged in behaviour:
 *  - the choice is chrome.storage.local `gbxHideFlags`, true only once a
 *    teacher hides them (absent means shown, since 0.8.4), mirrored to the
 *    page origin's localStorage for flags-page.js at document_start;
 *  - flags Toddle draws in the DOM are hidden by a class on <html> and the
 *    rules below (src/flags.css carries the same rules, injected before the
 *    page is drawn, so nothing flashes);
 *  - canvas grids are the page world's (src/flags-page.js), told the state
 *    by a message carrying the page half's nonce (settings-bridge.js);
 *  - the master switch off: nothing hidden, nothing of ours on the page.
 */

export const FLAGS_KEY = "gbxHideFlags"; // chrome.storage.local
const LS_KEY = "gbx-hide-flags"; // the page-origin mirror flags-page.js reads
export const HTML_CLASS = "gbx-hide-flags";
const STYLE_ID = "gbx-flags-hide-style";

/* Toddle's student-flag components. CSS-module hashes change per release,
   so these match on the stable "Component__part" prefix.
   (StudentAlertsWrapper__* also wraps the student NAME: never matched.) */
export const FLAG_SELECTORS = [
  '[class*="StudentAlerts__container"]',
  '[class*="StudentAlerts__iconContainer"]',
  // the Standards gradebook's student headers, and the "•" after them
  '[class*="StudentAlertIcons__alertIconsWrapper"]',
  '[class*="StudentAlertIcons__alertIconsWrapper"] + [class*="__subLabelDot"]',
  /* the alerts section in the student popover and sidebar, unless its eye
     button (student-sidebar.js) revealed it for that one student */
  '[class*="StudentAlertsSection__studentAlertsSection"]:not(.tee-flags-revealed)',
];

/** The hiding rules, under the class on <html>. Pure. */
export function hideRules(): string {
  return (
    FLAG_SELECTORS.map((sel) => `html.${HTML_CLASS} ${sel}`).join(",\n") +
    "{display:none!important}"
  );
}

/** Only an explicit `true` hides: anything else stored is "shown". Pure. */
export function hiddenFrom(stored: unknown): boolean {
  return stored === true;
}

export interface FlagsState {
  /** The teacher's choice: hide flags. */
  hidden: boolean;
  /** The master switch: off, nothing is hidden and nothing shown of ours. */
  extensionOn: boolean;
}

/** Are flags being hidden right now? Both have to agree. Pure. */
export function hidingNow(s: FlagsState): boolean {
  return s.extensionOn && s.hidden;
}

export function mirror(hidden: boolean): void {
  try {
    window.localStorage.setItem(LS_KEY, hidden ? "1" : "0");
  } catch {
    /* storage refused (private mode): flags-page.js reads the message */
  }
}

export function ensureHideStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = hideRules();
  (document.head || document.documentElement).appendChild(s);
}

declare global {
  interface Window {
    /** settings-bridge.js: the page half's secret, so only we can say. */
    __TEE_FLAGS_NONCE__?: string;
  }
}

/** Tell the page world (flags-page.js, canvas grids) the state. */
export function tellPage(hiding: boolean, reason: string): void {
  try {
    window.postMessage(
      {
        source: "GBX_FLAGS",
        type: "GBX_FLAGS_STATE",
        hidden: hiding,
        nonce: window.__TEE_FLAGS_NONCE__ || "",
        reason,
      },
      window.location.origin,
    );
  } catch {
    /* no page to tell */
  }
}

/** The class on <html> follows the state. */
export function applyClass(hiding: boolean): void {
  document.documentElement.classList.toggle(HTML_CLASS, hiding);
}
