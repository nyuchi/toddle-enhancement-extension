/**
 * N1 tokens: Toddle's live styling, adopted only when it checks out.
 *
 * Since 0.12.0 the extension's own token values are the source of truth
 * (the fallbacks in toddle.css, toddle-page.css and gradebook.ts: the
 * values sampled from live Toddle, so nothing looks different). Toddle's
 * own CSS custom properties are adopted on top, one by one, only when each
 * is there and parses as what it should be (a colour, a size in a sane
 * range, a weight, a shadow): then its value is set on Toddle's page as
 * `--tee-live-<name>` (one <style> of ours), which every one of our rules
 * reads first. A value that is missing or does not check out is simply not
 * adopted: our own stands, silently, and the compatibility panel says so
 * (contract `look.style.tokens`).
 *
 * The only place a Toddle variable is read. No rule of ours names one
 * directly (src/tokens/toddle.test.ts).
 */
import { noteContract } from "@/toddle/compat/record";

export type TokenKind =
  | "colour"
  | "space"
  | "font"
  | "radius"
  | "weight"
  | "shadow"
  | "width";

/** Toddle's variables the extension follows, and what each must be. */
export const LIVE_TOKENS: Readonly<Record<string, TokenKind>> = {
  "surface-primary-enabled": "colour",
  "surface-primary-hover": "colour",
  "surface-secondary-enabled": "colour",
  "surface-decorative-subtle-blue": "colour",
  "text-primary": "colour",
  "text-secondary": "colour",
  "text-semantic-error": "colour",
  "text-semantic-success": "colour",
  "text-link-default": "colour",
  "text-link-hover": "colour",
  "interactive-primary": "colour",
  "interactive-secondary": "colour",
  "interactive-neutral": "colour",
  "border-primary": "colour",
  "border-secondary": "colour",
  "border-hover": "colour",
  "border-active": "colour",
  "border-focus": "colour",
  "icon-primary": "colour",
  "icon-hover": "colour",
  "icon-selected": "colour",
  "icon-disabled": "colour",
  "neutral-600": "colour",
  "border-width-focus": "width",
  "radius-4": "radius",
  "radius-container-small": "radius",
  "radius-height-20": "radius",
  "radius-height-28": "radius",
  "radius-height-36": "radius",
  "elevation-1-left": "shadow",
  "space-4": "space",
  "space-8": "space",
  "space-12": "space",
  "space-16": "space",
  "space-20": "space",
  "space-24": "space",
  "font-size-heading-6": "font",
  "font-size-body-base": "font",
  "font-size-body-small": "font",
  "font-size-label-base": "font",
  "font-size-label-small": "font",
  "line-height-heading-6": "font",
  "line-height-body-base": "font",
  "line-height-body-small": "font",
  "line-height-label-base": "font",
  "line-height-label-small": "font",
  "font-weight-heading": "weight",
  "font-weight-body": "weight",
  "font-weight-label": "weight",
};

const NUM = String.raw`-?\d{1,4}(?:\.\d{1,4})?`;
const CHANNEL = String.raw`\d{1,3}(?:\.\d{1,4})?%?`;
const COLOUR = new RegExp(
  String.raw`^(?:#[0-9a-fA-F]{3,8}|rgba?\(\s*${CHANNEL}\s*[, ]\s*${CHANNEL}\s*[, ]\s*${CHANNEL}\s*(?:[,/]\s*(?:0|1|0?\.\d{1,4}|\d{1,3}%)\s*)?\))$`,
);
const PX = /^(\d{1,3}(?:\.\d{1,3})?)px$/;
const SHADOW = new RegExp(
  String.raw`^(?:(?:${NUM}px|0)\s+){2,3}(?:(?:${NUM}px|0)\s+)?(?:#[0-9a-fA-F]{3,8}|rgba?\([\d.,\s/%]{5,40}\))$`,
);

/* the sane range of each kind of size, in px */
const RANGE: Partial<Record<TokenKind, [number, number]>> = {
  space: [0, 48],
  font: [8, 40],
  radius: [0, 32],
  width: [1, 4],
};

/** One value as Toddle has it, checked: the value to adopt, or null. Pure. */
export function checkToken(kind: TokenKind, raw: string): string | null {
  const v = raw.trim();
  if (!v || v.length > 80) return null;
  if (kind === "colour") return COLOUR.test(v) ? v : null;
  if (kind === "weight") return /^[1-9]00$/.test(v) ? v : null;
  if (kind === "shadow") return SHADOW.test(v) ? v : null;
  const m = PX.exec(v);
  const range = RANGE[kind];
  if (!m || !range) return null;
  const n = Number(m[1]);
  return n >= range[0] && n <= range[1] ? v : null;
}

export interface LiveResult {
  /** --tee-live-<name>: value, for those that checked out */
  adopted: Record<string, string>;
  /** set by Toddle, but not as it should be: not adopted */
  invalid: string[];
  /** not set on this page */
  missing: string[];
}

/** Every token, read through `read` (Toddle's computed value), checked. */
export function readLive(read: (name: string) => string): LiveResult {
  const out: LiveResult = { adopted: {}, invalid: [], missing: [] };
  for (const [name, kind] of Object.entries(LIVE_TOKENS)) {
    let raw = "";
    try {
      raw = read(`--${name}`);
    } catch {
      raw = "";
    }
    if (!raw || !raw.trim()) {
      out.missing.push(name);
      continue;
    }
    const ok = checkToken(kind, raw);
    if (ok) out.adopted[name] = ok;
    else out.invalid.push(name);
  }
  return out;
}

/** The one rule of ours that carries what was adopted. Every value has
    passed checkToken, so none can close the rule or start another. */
export function liveRule(adopted: Record<string, string>): string {
  const decls = Object.entries(adopted)
    .filter(([n, v]) => n in LIVE_TOKENS && checkToken(LIVE_TOKENS[n]!, v))
    .map(([n, v]) => `--tee-live-${n}:${v}`);
  return decls.length ? `:root{${decls.join(";")}}` : "";
}

const STYLE_ID = "tee-live-tokens";

/**
 * On a Toddle page: read Toddle's tokens, adopt those that check out, and
 * say how it went. Looked at again a little later if Toddle had set none
 * yet (its theme can arrive after the page). Without any, our own stand.
 */
export function adoptLiveTokens(
  doc: Document = document,
  again = true,
): LiveResult {
  const at = doc.body ?? doc.documentElement;
  const cs = getComputedStyle(at);
  const r = readLive((n) => cs.getPropertyValue(n));
  const rule = liveRule(r.adopted);
  let style = doc.getElementById(STYLE_ID);
  if (rule) {
    if (!style) {
      style = doc.createElement("style");
      style.id = STYLE_ID;
      (doc.head || doc.documentElement).appendChild(style);
    }
    if (style.textContent !== rule) style.textContent = rule;
  } else style?.remove();
  const adopted = Object.keys(r.adopted).length;
  if (!adopted && again) {
    setTimeout(() => adoptLiveTokens(doc, false), 3000);
    return r;
  }
  noteContract(
    "look.style.tokens",
    r.invalid.length ? "changed" : adopted ? "ok" : "missing",
    {
      adopted,
      invalid: r.invalid.slice(0, 12),
      missing: r.missing.length,
    },
  );
  return r;
}

/** On Toddle's pages (build/content/toddle.js): adopt while the extension
    is on; with the master switch off, nothing of ours is left. */
export function startLiveTokens(): void {
  const KEY = "teeSettings";
  const on = (stored: unknown) =>
    !(
      stored &&
      typeof stored === "object" &&
      (stored as { enabled?: unknown }).enabled === false
    );
  const apply = (stored: unknown) => {
    if (on(stored)) adoptLiveTokens();
    else document.getElementById(STYLE_ID)?.remove();
  };
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[KEY]) apply(changes[KEY].newValue);
    });
    void chrome.storage.local
      .get(KEY)
      .then((got) => apply(got[KEY]))
      .catch(() => apply(undefined));
  } catch {
    apply(undefined);
  }
}
