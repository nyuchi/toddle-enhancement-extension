/**
 * Which LMS a page is. One extension runs on every LMS in
 * src/lms/adapters.json (the same list the manifest is written from,
 * scripts/manifest.mjs); on a page, the adapter is the one whose hosts the
 * page's address matches. Chrome injects each LMS's content scripts on its
 * own hosts only, so on any page the extension's code runs on, exactly one
 * adapter matches (lms.test.ts).
 */
import { adapters } from "./adapters.json";
import type { LmsAdapter } from "./adapter";
import { CLASSROOM } from "./classroom";
import { TODDLE } from "./toddle";

const KNOWN: Readonly<Record<string, LmsAdapter>> = {
  toddle: TODDLE,
  classroom: CLASSROOM,
};

/** Every LMS the extension supports, in src/lms/adapters.json's order. */
export const ADAPTERS: readonly LmsAdapter[] = Object.freeze(
  adapters.map((id) => {
    const a = KNOWN[id];
    if (!a) throw new Error(`src/lms/adapters.json: no adapter for ${id}`);
    return a;
  }),
);

/** Does `url` match a manifest match pattern (scheme, host, path)? Pure. */
export function matchesHost(pattern: string, url: string): boolean {
  const p = /^(https?|\*):\/\/(\*|(?:\*\.)?[^/*]+)(\/.*)$/.exec(pattern);
  if (!p) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const [, scheme = "", host = "", path = ""] = p;
  const proto = u.protocol.slice(0, -1);
  if (scheme === "*" ? !/^https?$/.test(proto) : proto !== scheme) return false;
  if (host !== "*") {
    const h = u.hostname.toLowerCase();
    const want = host.replace(/^\*\./, "").toLowerCase();
    if (
      host.startsWith("*.") ? h !== want && !h.endsWith(`.${want}`) : h !== want
    )
      return false;
  }
  return globMatches(path, u.pathname + u.search);
}

/** Does `text` match `glob`, where `*` stands for any run of characters
    and every other character for itself? Plain string matching, no
    regular expression built from the pattern. Pure. */
function globMatches(glob: string, text: string): boolean {
  const parts = glob.split("*");
  const first = parts[0] ?? "";
  if (!text.startsWith(first)) return false;
  if (parts.length === 1) return text === first;
  const last = parts.at(-1) ?? "";
  let at = first.length;
  for (const mid of parts.slice(1, -1)) {
    const i = text.indexOf(mid, at);
    if (i < 0) return false;
    at = i + mid.length;
  }
  return text.length - last.length >= at && text.endsWith(last);
}

/** The LMS whose hosts `url` matches, or null. Pure. */
export function lmsFor(
  url: string,
  among: readonly LmsAdapter[] = ADAPTERS,
): LmsAdapter | null {
  return among.find((a) => a.hosts.some((h) => matchesHost(h, url))) ?? null;
}

/** The LMS of the page this code runs on: null on the extension's own
    pages, and anywhere no adapter's hosts match. */
export function currentLms(): LmsAdapter | null {
  const href = globalThis.location?.href;
  return href ? lmsFor(href) : null;
}

/** A page's path as its LMS's router reads it (as it is, off an LMS). */
export function pagePath(pathname: string): string {
  return currentLms()?.pagePath(pathname) ?? pathname;
}

/** The supported LMSs' names, as a sentence reads them: "Toddle",
    "Toddle or Google Classroom", "A, B or C". Pure. */
export function lmsNames(among: readonly LmsAdapter[] = ADAPTERS): string {
  const n = among.map((a) => a.name);
  return n.length < 2
    ? (n[0] ?? "")
    : `${n.slice(0, -1).join(", ")} or ${n.at(-1)}`;
}

/** The LMS a teacher is on, by name: this page's, or, off every LMS (the
    extension's own pages), every supported one's. */
export function lmsName(): string {
  return currentLms()?.name ?? lmsNames();
}

/** Where a teacher opens an LMS: its first host's address, or null when
    that host is a pattern (a wildcard). Pure. */
export function lmsHome(a: LmsAdapter): string | null {
  const first = a.hosts[0] ?? "";
  if (first.includes("*.") || !first.startsWith("https:")) return null;
  try {
    return new URL(first.replace(/\*$/, "")).origin;
  } catch {
    return null;
  }
}
