/**
 * Flag visibility (ISOLATED world): student flags shown, as Toddle draws
 * them, or concealed across Toddle while a teacher chooses it, for a
 * screen shown to a class.
 *
 *  - Shown (the default): Toddle's flags and its student popover are
 *    untouched. Nothing of ours acts on them.
 *  - Concealed: every flag Toddle draws is a faint grey smudge (CONCEAL):
 *    no colour, no readable text, icon or count, nothing to point at.
 *    Nothing on the page brings one back: no hover, no focus, no click.
 *    The one way to see a student's flags is the student sidebar's "Show
 *    flags", for the student open in it (reveal.ts), on a person's click,
 *    until the sidebar closes or moves on.
 *
 * Concealing only ever covers what Toddle already drew for this teacher: it
 * never adds a flag, and never shows one Toddle would not.
 *
 *  - the choice is chrome.storage.local `gbxHideFlags` (its long-standing
 *    key): true means concealed, anything else shown. Mirrored to the page
 *    origin's localStorage (`tee-blur-flags`, also a long-standing name)
 *    for flags-page.js at document_start;
 *  - flags Toddle draws in the DOM are concealed by a class on <html> and
 *    the rules below (src/flags.css carries the same rules, injected before
 *    the page is drawn, so nothing flashes);
 *  - canvas grids are the page world's (src/flags-page.js), told the state
 *    by a message carrying the page half's nonce (settings-bridge.js): the
 *    gradebook grid draws its cells without their flag icons;
 *  - the master switch off: nothing concealed, nothing of ours on the page.
 *
 * Before this, the same key hid flags altogether, then blurred them (until
 * pointed at). A teacher's choice carries over: what was hidden or blurred
 * is now concealed, so nothing they had covered shows on a shared screen.
 * The oldest page mirror, `gbx-hide-flags`, is removed here
 * (forgetOldHide).
 */

export const FLAGS_KEY = "gbxHideFlags"; // chrome.storage.local: concealed
/* the page-origin mirror flags-page.js reads; its name is from when
   concealing was blurring, kept so an update needs no migration */
export const LS_KEY = "tee-blur-flags";
/* the mirror of the old "hide flags" choice: never read again */
export const OLD_LS_KEY = "gbx-hide-flags";
export const HTML_CLASS = "tee-conceal-flags";
const STYLE_ID = "tee-flags-conceal-style";

/* Toddle's student-flag components. CSS-module hashes change per release,
   so these match on the stable "Component__part" prefix.
   (StudentAlertsWrapper__* also wraps the student NAME: never matched.)
   src/student-sidebar.js keeps the same list, to tie a flag to its
   student (a test holds them equal). */
export const FLAG_SELECTORS = [
  '[class*="StudentAlerts__container"]',
  '[class*="StudentAlerts__iconContainer"]',
  // the Standards gradebook's student headers
  '[class*="StudentAlertIcons__alertIconsWrapper"]',
  // the flags in Toddle's student popover: concealed, the popover never hidden
  '[class*="StudentAlertsSection__studentAlertsSection"]',
];

/** How a concealed flag looks: grey (no hue: grayscale, then contrast(0)
    flattens every pixel to one mid grey), smeared (blur), and faint
    (opacity), so its colour, words, icon and count cannot be read from
    across a room. A filter and opacity paint over the flag where it is:
    nothing moves, nothing reflows, Toddle's layout stays. */
export const CONCEAL_FILTER = "grayscale(1) contrast(0) blur(8px)";
export const CONCEAL_OPACITY = "0.35";

/** The declarations every concealed flag gets. Nothing to point at, select,
    Tab to or press either (inert): Toddle's own tooltip or detail on a
    flag never opens, from a pointer or the keyboard. */
export const CONCEAL =
  `filter:${CONCEAL_FILTER}!important;` +
  `opacity:${CONCEAL_OPACITY}!important;` +
  "pointer-events:none!important;" +
  "user-select:none!important;" +
  "interactivity:inert!important;" +
  "transition:none!important";

/** The concealing rules, under the class on <html>. No :hover, no :focus,
    nothing a click sets: only the sidebar reveals (reveal.ts). Pure. */
export function concealRules(): string {
  const all = FLAG_SELECTORS.map((sel) => `html.${HTML_CLASS} ${sel}`).join(
    ",\n",
  );
  return `${all}{${CONCEAL}}`;
}

/** chrome.storage.local: "shown" once the background worker has set this
    install's default (on install, and on every update after its 0.8.2
    migration). Until then nothing stored is not yet "shown": a tab restored
    on the update's first start can read before the worker has written. */
export const DEFAULT_KEY = "teeFlagsDefault";

/** The teacher's choice: `true` conceals and `false` shows; nothing stored
    is shown only once this install's default is set (DEFAULT_KEY), and
    concealed until then. (A teacher who had hidden, then blurred, flags
    stored `true`.) Pure. */
export function concealedFrom(stored: unknown, byDefault?: unknown): boolean {
  if (stored === true) return true;
  if (stored === false) return false;
  return byDefault !== "shown";
}

export interface FlagsState {
  /** The teacher's choice: conceal flags. */
  concealed: boolean;
  /** The master switch: off, nothing is concealed and nothing shown of ours. */
  extensionOn: boolean;
}

/** Are flags being concealed right now? Both have to agree. Pure. */
export function concealingNow(s: FlagsState): boolean {
  return s.extensionOn && s.concealed;
}

export function mirror(concealed: boolean): void {
  try {
    window.localStorage.setItem(LS_KEY, concealed ? "1" : "0");
  } catch {
    /* storage refused (private mode): flags-page.js reads the message */
  }
}

/** The old "hide flags" mirror, from before flags were blurred, then
    concealed: removed, so nothing reads it again. Harmless when absent. */
export function forgetOldHide(): void {
  try {
    window.localStorage.removeItem(OLD_LS_KEY);
  } catch {
    /* storage refused: there is nothing there either */
  }
}

/** The concealing rules on the page while flags are concealed; gone when
    they are shown (nothing of ours left on the page). */
export function concealStyle(on: boolean): void {
  const el = document.getElementById(STYLE_ID);
  if (!on) return el?.remove();
  if (el) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = concealRules();
  (document.head || document.documentElement).appendChild(s);
}

/** Can Chrome make an element inert from CSS (`interactivity: inert`,
    Chrome 135 and later)? Where it cannot, the flags feature sets the
    `inert` attribute on concealed flags itself (index.tsx). */
export function cssInert(): boolean {
  try {
    return CSS.supports("interactivity", "inert");
  } catch {
    return false;
  }
}

declare global {
  interface Window {
    /** settings-bridge.js: the page half's secret, so only we can say. */
    __TEE_FLAGS_NONCE__?: string;
  }
}

/** Tell the page world (flags-page.js, canvas grids) the state. `hidden`:
    the grid draws its cells without flag icons (a canvas cannot be
    covered). `reveal`: the one student whose icons it draws after all,
    while the sidebar shows their flags (reveal.ts); null for none. */
export function tellPage(
  concealing: boolean,
  reason: string,
  reveal: string | null = null,
): void {
  try {
    window.postMessage(
      {
        source: "GBX_FLAGS",
        type: "GBX_FLAGS_STATE",
        hidden: concealing,
        reveal: concealing ? reveal : null,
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
export function applyClass(concealing: boolean): void {
  document.documentElement.classList.toggle(HTML_CLASS, concealing);
}
