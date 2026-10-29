/**
 * Licence verification (was src/licence.js): in the isolated world on
 * Toddle's pages (build/content/start.js) and on the extension's own pages.
 *
 * A key is a signed statement, not a lookup: it carries who it is for, what
 * plan, and when it expires, signed with a key Nyuchi holds. This verifies it
 * against the public half, embedded below. Checking a key never talks to a
 * network.
 *
 * Who it is for. A key carries `bind`: an individual key the buyer's email
 * ({email}), an organisation key the school's email domains ({domains}).
 * It is compared with the email of the teacher signed in to Toddle, which the
 * page-world half reads from Toddle's own page (viewer-page.js) and the
 * extension's world asks it for on a private channel (src/content/viewer.ts)
 * and passes here. Until a Toddle page has been seen, the licence counts
 * as valid but not yet confirmed. Keys issued before `bind` keep working
 * until they expire.
 *
 * Revoked keys. Once a day, while a key is stored (and within minutes of a
 * new key being entered), the background worker fetches Nyuchi's signed
 * list of revoked keys (SHA-256 of each key, never the key) and keeps only
 * the result for the stored key: {revoked, iat, checkedAt}. A revoked key
 * stops working. If the list cannot be fetched, the last result stands: a
 * school's network outage never locks teachers out.
 *
 * A key set by the school. A school's IT team can set the key centrally,
 * through Chrome's policy for this extension (`licenceKey`, managed_schema.json;
 * docs/enterprise-deploy.md). Chrome puts it in chrome.storage.managed, which
 * only policy can write. When it is there it is the key, whatever a teacher
 * typed (effectiveKey()); it is checked exactly as a typed key is (signature,
 * expiry, who it is for, revocation), and the pages show it as provided by
 * the school, never its text. On a browser no one manages, the area is
 * empty, or missing, and nothing changes.
 *
 * An organisation key (plan "org") is accepted only from there. A school's
 * key is set up by its IT admin and is not handed to teachers, so it is
 * refused when typed into the form, and one stored here from before (typed
 * or synced) is removed, here and from the Chrome account's synced copy.
 * Individual keys are typed, stored and synced as before.
 *
 * One instance per world, shared through `window.TEELicence`
 * (`installLicence()`); every instance reads the same storage and follows
 * its changes, so they agree.
 *
 * A licence is a receipt, not a lock. Anyone determined can read this file and
 * defeat it in their own browser; what it is for is giving a school that
 * wants to pay something to pay for, and giving us a record of who has paid.
 */

/* Public half of the Ed25519 licence keypair. Safe to ship: it can verify a
   key, never mint one. Replace together with the private half, never alone.
   The background worker carries the same value, for the revocation list. */
export const LICENCE_PUBLIC_KEY = "_DYqYoauBoTp0hrsThiRulXcqyjIXWGa5BcOhbNKxJc";

const STORAGE_KEY = "licence";
const VIEWER_KEY = "licenceViewer"; // the Toddle account last seen
const CHECK_KEY = "licenceCheck"; // the worker's result: {revoked, iat, checkedAt, sha}
/** The policy property a school's IT team sets (managed_schema.json). */
export const MANAGED_KEY = "licenceKey";
/** Why a typed organisation key is refused. */
export const ORG_KEY_REFUSED =
  "This is a school licence. Your school's IT admin sets it up in Google Admin, so it can't be entered here.";
export const SUPPORT = "support@nyuchi.com";
export const PURCHASE_URL =
  "https://learning.nyuchi.com/toddle-enhancement-extension#pricing";

/* The two plans, and where each is bought: Buy Me a Coffee, whose webhook
   has the licence server mint and email the key (nyuchi-licence-server). An
   individual key is bound to the buyer's email; an organisation key to the
   school's email domain. Prices as the store item and the product page
   have them; change all three together. */
export const PLANS = {
  individual: {
    price: "US$5",
    url: "https://buymeacoffee.com/bryany/e/581737",
  },
  org: {
    price: "US$149.99",
    url: "https://buymeacoffee.com/bryany/e/581738",
  },
} as const;

/* An individual licence's holder upgrading their school: this code takes
   US$7 off the organisation licence (Buy Me a Coffee, that item only).
   Plain constants, not frozen: a call at the top level would keep them in
   the background worker's bundle, which opens no pages. */
export const UPGRADE = { code: "BXXF20VA", off: "US$7" } as const;

/* What an unlicensed copy still does.
 *
 * The flag switch stays free, deliberately. It is the part that protects a
 * student, and putting a price on that would be the wrong thing to do —
 * quite apart from it being the feature that gets the extension installed
 * and talked about. The gradebook columns are the time saving, and the time
 * saving is what a school will pay for.
 *
 * My classes (the home page filter) is free too. The student sidebar and
 * the primary teacher names are licensed. */
export const FREE = Object.freeze({
  flags: true,
  myClasses: true,
  columns: false,
  export: false,
  sidebar: false,
  teacherNames: false,
  attendance: false,
});
export const LICENSED = Object.freeze({
  flags: true,
  myClasses: true,
  columns: true,
  export: true,
  sidebar: true,
  teacherNames: true,
  attendance: true,
});
export type Features = Readonly<Record<keyof typeof FREE, boolean>>;

export type Binding = "legacy" | "unconfirmed" | "ok" | "mismatch";
export type Bind = { email?: unknown; domains?: unknown } | null | undefined;

/* ================= pure helpers ================= */

/** An email as keys carry it, normalised exactly as the licence server
    does it (nyuchi-licence-server src/address.js, normaliseEmail): the part
    before the @ must already be printable ASCII; an internationalised domain
    is converted to its ASCII (punycode) form *before* anything is folded,
    so "lehrer@schüle.de" is "lehrer@xn--schle-mva.de"; then NFKC and lower
    case, and a plain address. "" for anything else: a fullwidth or other
    look-alike letter ("ｋate@…", "a@ｓchool.org") is refused, never folded
    into the address it imitates. */
export function normEmail(s: unknown): string {
  if (typeof s !== "string") return "";
  const raw = s.trim();
  if (!raw) return "";
  const at = raw.lastIndexOf("@");
  let ascii = raw;
  if (at > 0 && !/^[\x21-\x7e]+$/.test(raw)) {
    const domain = asciiDomain(raw.slice(at + 1));
    ascii = domain ? `${raw.slice(0, at)}@${domain}` : "";
  }
  if (!ascii || !/^[\x21-\x7e]+$/.test(ascii)) return "";
  const e = ascii.normalize("NFKC").toLowerCase();
  if (!/^[\x21-\x7e]+$/.test(e)) return "";
  if (!/^[^@\s<>"?&%=,;:/\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e)) return "";
  return e;
}

/** A domain as keys carry it, as the licence server's normaliseDomain does
    it: converted to its ASCII form first (a trailing dot dropped), then
    NFKC and lower case. "" for anything that isn't a plain domain. */
export function normDomain(s: unknown): string {
  if (typeof s !== "string") return "";
  const d = asciiDomain(s.trim().replace(/\.$/, ""));
  if (!d || !/^[\x21-\x7e]+$/.test(d)) return "";
  const folded = d.normalize("NFKC").toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(folded) ? folded : "";
}

/**
 * A domain as DNS spells it, the way the licence server converts it
 * (nyuchi-licence-server src/address.js, asciiDomain): ASCII as it is; an
 * IDN converted to punycode by the URL parser (UTS #46, as Chrome does).
 * "" when the parser refuses it, when a Unicode label would come out as an
 * ASCII one (a zero-width space dropped), or when the number of labels
 * changes (an ideographic full stop read as a dot).
 */
export function asciiDomain(raw: string): string {
  if (!raw) return "";
  if (/^[\x21-\x7e]+$/.test(raw)) return raw;
  for (const ch of raw) {
    if (ch.charCodeAt(0) < 0x80 && !/^[A-Za-z0-9.-]$/.test(ch)) return "";
    if (/[\p{White_Space}\p{Cc}\p{Cf}]/u.test(ch)) return "";
  }
  let host: string;
  try {
    /* Parsed, never fetched. Any special scheme converts the host the same
       way; ws: keeps an http address out of a bundle whose every address
       is audited (test/bundle.test.mjs). */
    host = new URL(`ws://${raw}`).hostname;
  } catch {
    return "";
  }
  const before = raw.split(".");
  const after = host.split(".");
  if (before.length !== after.length) return "";
  for (const [i, label] of before.entries()) {
    const out = after[i] ?? "";
    if (/^[\x21-\x7e]+$/.test(label)) {
      if (out !== label.toLowerCase()) return "";
    } else if (!out.startsWith("xn--")) {
      return "";
    }
  }
  return host;
}

/** "alex.moyo@school.org" -> "a…@school.org". */
export function maskEmail(email: unknown): string {
  const e = normEmail(email);
  if (!e) return "";
  return e.charAt(0) + "…" + e.slice(e.lastIndexOf("@"));
}

/** Who a key is for, against who is signed in to Toddle. */
export function bindStatus(bind: Bind, viewer: unknown): Binding {
  if (!bind || typeof bind !== "object") return "legacy";
  const v = normEmail(viewer);
  if (!viewer) return "unconfirmed";
  if (!v) return "mismatch";
  if (typeof bind.email === "string") {
    const want = normEmail(bind.email);
    return want && want === v ? "ok" : "mismatch";
  }
  if (Array.isArray(bind.domains)) {
    const domain = v.slice(v.lastIndexOf("@") + 1);
    for (const one of bind.domains as unknown[]) {
      const d = normDomain(one);
      if (d && d === domain) return "ok";
    }
    return "mismatch";
  }
  return "mismatch";
}

/** What to say when the signed-in Toddle account is not the licence's. */
export function mismatchMessage(bind: Bind): string {
  const who =
    bind && typeof bind.email === "string"
      ? maskEmail(bind.email)
      : bind && Array.isArray(bind.domains)
        ? (bind.domains as unknown[])
            .map(normDomain)
            .filter(Boolean)
            .join(" or ")
        : "";
  return (
    "This licence is for " +
    (who || "another account") +
    "; you're signed in to Toddle as another account."
  );
}

/* ================= the key in use ================= */

/** The key in a chrome.storage.managed read: a non-empty string, trimmed,
    or "". Anything else a policy holds counts as no key. */
export function managedKey(got: unknown): string {
  if (!got || typeof got !== "object") return "";
  const v = (got as Record<string, unknown>)[MANAGED_KEY];
  return typeof v === "string" ? v.trim() : "";
}

/** The key the extension uses: the school's, when policy sets one, wins
    over one typed here (or synced from another device). */
export function effectiveKey(
  managed: string,
  typed: unknown,
): { key: string; managed: boolean } {
  if (managed) return { key: managed, managed: true };
  return { key: typeof typed === "string" ? typed.trim() : "", managed: false };
}

/** The school's key from chrome.storage.managed, or "" when there is none:
    a browser no one manages, an area this browser lacks, or a read that
    fails. Never rejects. */
export function readManagedKey(): Promise<string> {
  try {
    const area = chrome.storage.managed;
    if (!area) return Promise.resolve("");
    return Promise.resolve(area.get([MANAGED_KEY])).then(managedKey, () => "");
  } catch {
    return Promise.resolve("");
  }
}

/** SHA-256 of a text, as lower-case hex: what the revocation list holds,
    and what the worker's result names (`sha`), never the key itself. */
export function sha256Hex(text: string): Promise<string> {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(text))
    .then((buf) => {
      const b = new Uint8Array(buf);
      let h = "";
      for (let i = 0; i < b.length; i++)
        h += (b[i]! < 16 ? "0" : "") + b[i]!.toString(16);
      return h;
    });
}

/** Is the worker's revocation result about this key? A result from before
    results named their key (no `sha`) is taken to be about the key stored. */
export function checkIsFor(check: unknown, hash: string): boolean {
  const sha = (check as { sha?: unknown } | null | undefined)?.sha;
  return typeof sha !== "string" || sha === hash;
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  let t = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Bytes as base64url, unpadded: the one spelling the licence server
    writes (nyuchi-licence-server src/licence.js, b64url). */
function bytesToB64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url that is spelled exactly as the server would spell its bytes,
    decoded; null for anything else. Only the base64url alphabet, no
    padding, no whitespace, and no stray bits in the last character: those
    all decode to the same bytes as the canonical spelling, so accepting
    them would give one key many spellings (and many SHA-256 hashes). */
function canonicalBytes(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) return null;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = b64urlToBytes(s);
  } catch {
    return null;
  }
  return bytesToB64url(bytes) === s ? bytes : null;
}

/* A key, exactly: the prefix, a base64url body and an 86-character
   base64url signature (64 bytes). Nothing else, and no whitespace inside. */
const KEY_SHAPE = /^TEE1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{86})$/;

export interface ParsedKey {
  /** the key as the server issued it: what is hashed for revocation */
  key: string;
  /** the base64url body, whose ASCII the signature covers */
  body: string;
  payload: Uint8Array<ArrayBuffer>;
  signature: Uint8Array<ArrayBuffer>;
}

/** A key string, parsed strictly, or null. Leading and trailing whitespace
    is dropped (a key pasted with a newline); anything else that is not the
    server's own spelling is refused, never re-encoded: `==` on the end,
    whitespace inside, padding, a signature of the wrong length, or a last
    character whose unused bits are set. Ed25519 would verify most of these
    (the decoded bytes are the same), but each has a different SHA-256 and
    so would slip past the revocation list. */
export function parseKey(input: unknown): ParsedKey | null {
  if (typeof input !== "string") return null;
  const key = input.trim();
  const m = KEY_SHAPE.exec(key);
  if (!m) return null;
  const body = m[1]!;
  const payload = canonicalBytes(body);
  const signature = canonicalBytes(m[2]!);
  if (!payload || !signature || signature.length !== 64) return null;
  return { key, body, payload, signature };
}

/** The key as revocation knows it: the one spelling every copy of a key
    shares, which is the key exactly as issued (so its SHA-256 is the one on
    the server's list). "" for a key that is not in that spelling: it is not
    a key at all, and is never re-encoded into one. */
export function canonicalKey(input: unknown): string {
  return parseKey(input)?.key ?? "";
}

/** The `typ` a licence key may carry: none (every key issued so far), or
    this. Anything else, in particular "tee-revocations" (the revocation
    list, signed by the same key), is not a licence. */
export const LICENCE_TYP = "tee-licence";

/** Is this signed payload a licence's? Every key the server has issued
    carries `v: 1` and a whole-second `exp`; a payload without them, or with
    another document's `typ`, is something else the same key signed. */
export function isLicencePayload(p: unknown): p is Payload {
  if (!p || typeof p !== "object" || Array.isArray(p)) return false;
  const o = p as Record<string, unknown>;
  if ("typ" in o && o.typ !== LICENCE_TYP) return false;
  return o.v === 1 && typeof o.exp === "number" && Number.isInteger(o.exp);
}

/* ================= the licence ================= */

export interface Payload {
  sub?: string;
  plan?: string;
  exp?: number;
  bind?: Bind;
  [k: string]: unknown;
}
export interface Verified {
  ok: boolean;
  reason?: string;
  payload?: Payload;
}

export interface State {
  ready: boolean;
  valid: boolean;
  reason: string;
  email: string;
  plan: string;
  expires: Date | null;
  /** who it is for, and whether that is the Toddle account in use */
  binding: Binding;
  viewer: string;
  revoked: boolean;
  /** the key is the school's, set by Chrome policy: not shown, not
      replaceable or removable here */
  managed: boolean;
  support: string;
  features: Features;
}

export interface Licence {
  readonly state: State;
  can(feature: string): boolean;
  onChange(fn: (state: State) => void): void;
  verify(key: string): Promise<Verified>;
  activate(key: string): Promise<State>;
  clear(): void;
  reload(): void;
  setViewer(email: string): void;
  readonly PURCHASE_URL: string;
  readonly PLANS: typeof PLANS;
  readonly UPGRADE: typeof UPGRADE;
}

type Stored = Record<string, unknown>;

/** A licence for this world. `publicKey` and `readManaged` are for tests
    only. Storage is not read until `reload()` (installLicence() calls it). */
export function createLicence(
  publicKey = LICENCE_PUBLIC_KEY,
  readManaged: () => Promise<string> = readManagedKey,
): Licence {
  const state: State = {
    ready: false,
    valid: false,
    reason: "no key",
    email: "",
    plan: "",
    expires: null,
    binding: "legacy",
    viewer: "",
    revoked: false,
    managed: false,
    support: SUPPORT,
    features: FREE,
  };
  const listeners: ((s: State) => void)[] = [];

  function notify() {
    for (const fn of listeners) {
      try {
        fn(state);
      } catch {
        /* one listener's failure is its own */
      }
    }
  }

  /** Verify a key string. Never throws. Only a key in the server's own
      spelling is checked at all (parseKey). */
  function verify(key: string): Promise<Verified> {
    const parsed = parseKey(key);
    if (!parsed)
      return Promise.resolve({
        ok: false,
        reason: "That does not look like a licence key.",
      });
    const subtle = globalThis.crypto?.subtle;
    if (!subtle)
      return Promise.resolve({
        ok: false,
        reason: "This browser cannot check the key.",
      });
    return subtle
      .importKey("raw", b64urlToBytes(publicKey), { name: "Ed25519" }, false, [
        "verify",
      ])
      .then((pk) =>
        subtle.verify(
          { name: "Ed25519" },
          pk,
          parsed.signature,
          new TextEncoder().encode(parsed.body),
        ),
      )
      .then((ok): Verified => {
        if (!ok) return { ok: false, reason: "That key is not valid." };
        let payload: unknown;
        try {
          payload = JSON.parse(
            new TextDecoder("utf-8", { fatal: true }).decode(parsed.payload),
          );
        } catch {
          return { ok: false, reason: "That key is damaged." };
        }
        /* signed by our key, but not a licence (the revocation list is
           signed by the same key) */
        if (!isLicencePayload(payload))
          return { ok: false, reason: "That key is not valid." };
        if (payload.exp! * 1000 < Date.now())
          return { ok: false, reason: "That licence has expired.", payload };
        return { ok: true, payload };
      })
      .catch(() => ({
        /* Ed25519 landed in Chrome 137. An older browser cannot verify, and
           saying so is better than implying the key is bad. */
        ok: false,
        reason: "This browser is too old to check the key. Update Chrome.",
      }));
  }

  function applyPayload(
    result: Verified,
    extra: { viewer?: string; revoked?: boolean },
  ): State {
    const p: Payload = result.payload || {};
    state.email = p.sub || "";
    state.plan = result.ok ? p.plan || "" : "";
    state.expires = p.exp ? new Date(p.exp * 1000) : null;
    state.viewer = extra.viewer || "";
    state.binding = result.ok ? bindStatus(p.bind, state.viewer) : "legacy";
    state.revoked = !!(result.ok && extra.revoked);
    if (!result.ok) {
      state.valid = false;
      state.reason = result.reason || "";
    } else if (state.revoked) {
      state.valid = false;
      state.reason =
        "This licence has been revoked. Contact " +
        SUPPORT +
        " if you think this is a mistake.";
    } else if (state.binding === "mismatch") {
      state.valid = false;
      state.reason = mismatchMessage(p.bind);
    } else {
      state.valid = true;
      state.reason = "";
    }
    state.features = state.valid ? LICENSED : FREE;
    state.ready = true;
    notify();
    return state;
  }

  function stored(cb: (got: Stored) => void) {
    try {
      chrome.storage.local.get([STORAGE_KEY, VIEWER_KEY, CHECK_KEY], (got) =>
        reconcile((got as Stored) || {}, cb),
      );
    } catch {
      cb({});
    }
  }

  /* The key follows the person, not the device. It is also kept in
     chrome.storage.sync, which Chrome carries to every device signed in to
     the same Chrome account and keeps across updates, so a licence entered
     once works everywhere. The newest record wins: one entered on another
     device replaces this device's, and a removal (a record with no key)
     removes it here too. A device holding a key the synced copy lacks (one
     entered before the key was synced) copies it up. Who the key is for,
     and the revocation result, stay per device: they are about this
     browser's Toddle account and this device's last check. */
  function reconcile(got: Stored, cb: (got: Stored) => void) {
    const area = syncArea();
    if (!area) return cb(got);
    try {
      area.get([STORAGE_KEY], (synced) => {
        const here = asRecord(got[STORAGE_KEY]);
        const there = asRecord((synced as Stored | undefined)?.[STORAGE_KEY]);
        if (there && (!here || newer(there, here))) {
          if (!there.key) {
            void chrome.storage.local.remove([STORAGE_KEY]);
            const { [STORAGE_KEY]: _gone, ...rest } = got;
            return cb(rest);
          }
          const adopted: Stored = {
            [STORAGE_KEY]: { key: there.key, at: there.at },
          };
          /* the revocation result is about a key: a different key starts
             unchecked, the same key keeps what is known of it */
          if (there.key !== here?.key) adopted[CHECK_KEY] = freshCheck(got);
          void chrome.storage.local.set(adopted);
          return cb({ ...got, ...adopted });
        }
        if (here?.key && (!there || newer(here, there)))
          void area.set({ [STORAGE_KEY]: { key: here.key, at: here.at } });
        cb(got);
      });
    } catch {
      cb(got);
    }
  }

  /* Check the key in use against the signature, who it is for and the
     revocation list (the worker's result, if it is about this key). */
  function evaluate(key: string, got: Stored): Promise<State> {
    return verify(key).then((result) => {
      const v = got[VIEWER_KEY] as { email?: unknown } | undefined;
      const viewer = typeof v?.email === "string" ? v.email : "";
      if (!result.ok) return applyPayload(result, { viewer });
      const check = got[CHECK_KEY] as { revoked?: unknown } | undefined;
      if (check?.revoked !== true)
        return applyPayload(result, { viewer, revoked: false });
      /* the key as issued: verify() accepted it, so it is in the one
         spelling the revocation list hashes */
      return sha256Hex(canonicalKey(key)).then((hash) =>
        applyPayload(result, { viewer, revoked: checkIsFor(check, hash) }),
      );
    });
  }

  /* What is stored here, and the school's key: both, then the key in use. */
  function current(
    cb: (got: Stored, use: { key: string; managed: boolean }) => void,
  ) {
    readManaged()
      .catch(() => "")
      .then((managed) =>
        stored((got) => {
          const rec = got[STORAGE_KEY] as { key?: unknown } | undefined;
          cb(got, effectiveKey(managed, rec?.key));
        }),
      )
      .catch(() => failClosed());
  }

  /* A check that failed for any reason other than the key (a bug, not a
     bad key: verify() already turns every crypto failure into an answer):
     not licensed, and saying so, rather than "checking" for ever. */
  function failClosed() {
    state.valid = false;
    state.reason = "The licence could not be checked. Reload the page.";
    state.plan = "";
    state.expires = null;
    state.revoked = false;
    state.features = FREE;
    state.ready = true;
    notify();
  }

  function noKey(reason = "no key") {
    state.ready = true;
    state.valid = false;
    state.reason = reason;
    state.email = "";
    state.plan = "";
    state.expires = null;
    state.binding = "legacy";
    state.revoked = false;
    state.managed = false;
    state.features = FREE;
    notify();
  }

  function load() {
    current((got, use) => {
      const typed = (got[STORAGE_KEY] as { key?: unknown } | undefined)?.key;
      const removeTyped =
        typeof typed === "string" && typed
          ? verify(typed).then((r) => {
              if (r.payload?.plan !== "org") return false;
              forget();
              return true;
            })
          : Promise.resolve(false);
      removeTyped
        .catch(() => false)
        .then((removed) => {
          if (!use.key || (removed && !use.managed))
            return noKey(removed ? ORG_KEY_REFUSED : "no key");
          state.managed = use.managed;
          evaluate(use.key, got).catch(failClosed);
          askForRevocations();
        })
        .catch(failClosed);
    });
  }

  /* Ask the background worker to look at the revocation list (it does so at
     most once a day, and only while a key is stored). */
  function askForRevocations() {
    try {
      if (chrome.runtime?.sendMessage)
        chrome.runtime.sendMessage({ type: "TEE_LICENCE_CHECK" }, () => {
          void chrome.runtime.lastError;
        });
    } catch {
      /* no worker to ask: the last result stands */
    }
  }

  /** Save a key after checking its signature (stored even when it is for
      another Toddle account: that may be the right one on another
      sign-in). Resolves to the resulting state. While the school sets the
      key, nothing typed is stored: the school's key is the one in use. */
  function activate(key: string): Promise<State> {
    if (state.managed)
      return Promise.resolve({
        ...state,
        valid: false,
        reason:
          "Your school provides the licence for this browser, so a key cannot be entered here.",
      });
    return verify(key).then((r) => {
      /* a school's key comes from its IT admin, through policy, only */
      if (r.payload?.plan === "org")
        return { ...state, valid: false, reason: ORG_KEY_REFUSED };
      if (r.ok) {
        try {
          const at = Date.now();
          const record: Stored = {
            [STORAGE_KEY]: { key: String(key).trim(), at },
          };
          /* a different key: the last check was about the old one; clear
             it (iat 0) so the worker checks this one within minutes */
          stored((got) => {
            const old = (got[STORAGE_KEY] as { key?: unknown } | undefined)
              ?.key;
            if (old !== String(key).trim()) record[CHECK_KEY] = freshCheck(got);
            chrome.storage.local.set(record, askForRevocations);
            try {
              void syncArea()?.set({ [STORAGE_KEY]: record[STORAGE_KEY] });
            } catch {
              /* not synced: this device still has it */
            }
          });
        } catch {
          /* not stored: the state below says what the key is */
        }
      }
      return new Promise<State>((resolve) => {
        stored((got) => {
          evaluate(key, got).then(resolve, () => {
            failClosed();
            resolve(state);
          });
        });
      });
    });
  }

  /** The Toddle account in use, from the page (src/content/viewer.ts). Only a
      plain address is kept. A page script could change it in its own
      browser only, which locks or unlocks nothing anyone else uses. */
  function setViewer(email: string) {
    const e = normEmail(email);
    if (!e || e === state.viewer) return;
    try {
      void chrome.storage.local.set({
        [VIEWER_KEY]: { email: e, at: Date.now() },
      });
    } catch {
      /* not stored: the licence stays unconfirmed */
    }
  }

  /** Remove the typed key. The school's key, if policy sets one, stays:
      only policy can change it. */
  function clear() {
    if (state.managed) return;
    forget();
    state.valid = false;
    state.reason = "no key";
    state.email = "";
    state.plan = "";
    state.expires = null;
    state.binding = "legacy";
    state.revoked = false;
    state.features = FREE;
    state.ready = true;
    notify();
  }

  /* Remove the typed key here and from the Chrome account's copy: a record
     with no key, not a removal, so the other devices see a removal newer
     than the key they hold. */
  function forget() {
    try {
      void chrome.storage.local.remove([STORAGE_KEY]);
      void syncArea()?.set({ [STORAGE_KEY]: { key: "", at: Date.now() } });
    } catch {
      /* nothing stored to remove */
    }
  }

  return {
    get state() {
      return state;
    },
    can: (feature) => !!(state.features as Record<string, boolean>)[feature],
    onChange(fn) {
      listeners.push(fn);
      if (state.ready) fn(state);
    },
    verify,
    activate,
    clear,
    reload: load,
    setViewer,
    PURCHASE_URL,
    PLANS,
    UPGRADE,
  };
}

/** chrome.storage.sync where the browser has it (it can be missing, or
    switched off by policy): null otherwise. */
function syncArea(): chrome.storage.StorageArea | null {
  try {
    return chrome.storage?.sync ?? null;
  } catch {
    return null;
  }
}

/** A stored licence record, read defensively: records from before keys
    were synced have no `at` and count as the oldest. */
function asRecord(v: unknown): { key: string; at: number } | null {
  if (!v || typeof v !== "object") return null;
  const r = v as { key?: unknown; at?: unknown };
  if (typeof r.key !== "string") return null;
  return { key: r.key, at: typeof r.at === "number" ? r.at : 0 };
}

/** Is record `a` newer than `b`? Later `at` wins; at the same `at` (two
    keys entered before syncing, both 0) the larger key wins, so every
    device picks the same one and they settle instead of taking turns
    overwriting each other. The same record is never newer than itself. */
function newer(
  a: { key: string; at: number },
  b: { key: string; at: number },
): boolean {
  return a.at > b.at || (a.at === b.at && a.key > b.key);
}

/** A revocation result that says nothing yet (iat 0), so the background
    worker checks a new key within minutes; when it last looked is kept. */
function freshCheck(got: Stored): {
  revoked: false;
  iat: 0;
  checkedAt: number;
} {
  const prev = (got[CHECK_KEY] as { checkedAt?: unknown }) || {};
  return {
    revoked: false,
    iat: 0,
    checkedAt: typeof prev.checkedAt === "number" ? prev.checkedAt : 0,
  };
}

/** `window.TEELicence`, once per world, read-only: loaded from storage at
    once, and checked again whenever another tab activates a licence, a new
    Toddle account is seen, or a new revocation result comes in. */
export function installLicence(): void {
  if (Object.getOwnPropertyDescriptor(window, "TEELicence")) return;
  const licence = createLicence();
  try {
    Object.defineProperty(window, "TEELicence", { value: licence });
  } catch {
    return;
  }
  licence.reload();
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (
        (area === "local" &&
          (changes[STORAGE_KEY] ||
            changes[VIEWER_KEY] ||
            changes[CHECK_KEY])) ||
        (area === "sync" && changes[STORAGE_KEY]) ||
        (area === "managed" && changes[MANAGED_KEY])
      )
        licence.reload();
    });
  } catch {
    /* no storage events: the next page load checks again */
  }
}
