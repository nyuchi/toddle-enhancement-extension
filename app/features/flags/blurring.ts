/**
 * Student flags, blurred across Toddle while a teacher chooses it
 * (ISOLATED world). An opt-in for when the screen is shown to a class.
 *
 * Toddle's own flag icons and its student popover are never hidden: they
 * hold the flags' links and attached documents, and teachers need them.
 * Blurring keeps every one of them on the page and working: a flag is
 * clear while it is pointed at or focused, and stays clear once clicked.
 *
 *  - the choice is chrome.storage.local `gbxHideFlags` (its long-standing
 *    key), true only once a teacher chooses to blur flags; absent means
 *    clear. Mirrored to the page origin's localStorage (`tee-blur-flags`)
 *    for flags-page.js at document_start;
 *  - flags Toddle draws in the DOM are blurred by a class on <html> and the
 *    rules below (src/flags.css carries the same rules, injected before the
 *    page is drawn, so nothing flashes);
 *  - canvas grids are the page world's (src/flags-page.js), told the state
 *    by a message carrying the page half's nonce (settings-bridge.js). A
 *    canvas cannot be blurred, so while flags are blurred the gradebook
 *    grid draws its cells without their flag icons;
 *  - the master switch off: nothing blurred, nothing of ours on the page.
 *
 * Before this, the same key hid flags altogether (display: none, Toddle's
 * popover section included). A teacher's choice carries over: what was
 * hidden is now blurred, so nothing they had hidden shows on a shared
 * screen. The old page mirror, `gbx-hide-flags`, is removed here
 * (forgetOldHide); the new one is `tee-blur-flags`.
 */

export const FLAGS_KEY = "gbxHideFlags"; // chrome.storage.local: blur
const LS_KEY = "tee-blur-flags"; // the page-origin mirror flags-page.js reads
/* the mirror of the old "hide flags" choice: never read again */
export const OLD_LS_KEY = "gbx-hide-flags";
export const HTML_CLASS = "tee-blur-flags";
const STYLE_ID = "tee-flags-blur-style";
/* a flag clicked while blurred: clear from then on (and the popover eye's
   "Show flags", PopoverEye.tsx) */
export const REVEALED = "tee-flags-revealed";

/* Toddle's student-flag components. CSS-module hashes change per release,
   so these match on the stable "Component__part" prefix.
   (StudentAlertsWrapper__* also wraps the student NAME: never matched.) */
export const FLAG_SELECTORS = [
  '[class*="StudentAlerts__container"]',
  '[class*="StudentAlerts__iconContainer"]',
  // the Standards gradebook's student headers
  '[class*="StudentAlertIcons__alertIconsWrapper"]',
  // the flags in Toddle's student popover: blurred, the popover never hidden
  '[class*="StudentAlertsSection__studentAlertsSection"]',
];

/** How much a blurred flag is blurred: enough that its words and icon
    cannot be read from across a room. */
export const BLUR = "blur(6px)";

/** How long a pointer must rest on a flag before it clears: a pointer
    passing over a flag on a shared screen does not show it. */
export const CLEAR_AFTER = "0.4s";

/** The blurring rules, under the class on <html>: a flag is blurred unless
    it is pointed at (for CLEAR_AFTER), focused, or was clicked. Nothing is
    hidden. Blurring again is at once; clearing waits. Pure. */
export function blurRules(): string {
  const blurred = FLAG_SELECTORS.map(
    (sel) =>
      `html.${HTML_CLASS} ${sel}:not(:hover):not(:focus-within):not(.${REVEALED})`,
  ).join(",\n");
  const all = FLAG_SELECTORS.map((sel) => `html.${HTML_CLASS} ${sel}`).join(
    ",\n",
  );
  const revealed = FLAG_SELECTORS.map(
    (sel) => `html.${HTML_CLASS} ${sel}.${REVEALED}`,
  ).join(",\n");
  return (
    `${all}{transition:filter .12s ease ${CLEAR_AFTER}!important}\n` +
    // shown on purpose (a click, the eye): clear at once
    `${revealed}{transition:none!important}\n` +
    `${blurred}{filter:${BLUR}!important;transition:filter .12s ease!important}`
  );
}

/** Only an explicit `true` blurs: anything else stored is "clear". Pure. */
export function blurredFrom(stored: unknown): boolean {
  return stored === true;
}

export interface FlagsState {
  /** The teacher's choice: blur flags. */
  blurred: boolean;
  /** The master switch: off, nothing is blurred and nothing shown of ours. */
  extensionOn: boolean;
}

/** Are flags being blurred right now? Both have to agree. Pure. */
export function blurringNow(s: FlagsState): boolean {
  return s.extensionOn && s.blurred;
}

export function mirror(blurred: boolean): void {
  try {
    window.localStorage.setItem(LS_KEY, blurred ? "1" : "0");
  } catch {
    /* storage refused (private mode): flags-page.js reads the message */
  }
}

/** The old "hide flags" mirror, from before flags were blurred instead:
    removed, so nothing reads it again. Harmless when it is not there. */
export function forgetOldHide(): void {
  try {
    window.localStorage.removeItem(OLD_LS_KEY);
  } catch {
    /* storage refused: there is nothing there either */
  }
}

export function ensureBlurStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = blurRules();
  (document.head || document.documentElement).appendChild(s);
}

declare global {
  interface Window {
    /** settings-bridge.js: the page half's secret, so only we can say. */
    __TEE_FLAGS_NONCE__?: string;
  }
}

/** Tell the page world (flags-page.js, canvas grids) the state. `hidden`:
    the grid draws its cells without flag icons (a canvas cannot blur). */
export function tellPage(blurring: boolean, reason: string): void {
  try {
    window.postMessage(
      {
        source: "GBX_FLAGS",
        type: "GBX_FLAGS_STATE",
        hidden: blurring,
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
export function applyClass(blurring: boolean): void {
  document.documentElement.classList.toggle(HTML_CLASS, blurring);
}

/** The flag a person's click landed on, while flags are blurred, to keep
    clear from then on; null for anything else. */
export function flagAt(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  return target.closest(FLAG_SELECTORS.join(","));
}
