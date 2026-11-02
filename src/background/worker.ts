/**
 * Toddle Enhancement Extension — the background worker. Built by
 * vite.worker.config.ts into build/background.js (the manifest's
 * service_worker), not minified, so what ships reads as written.
 *
 * Seven jobs, nothing else:
 *  1. When the extension is first installed, open the welcome page. Not on
 *     an update, not on a browser update, not when a developer reloads it.
 *  2. When the extension's own gradebook toolbar asks (a message from this
 *     extension, nobody else's), open the licence page. The licence page is
 *     not reachable from any web page, so it cannot be framed or probed.
 *  3. Once a day at most, and only while there is a licence key (the
 *     school's, set by Chrome policy in chrome.storage.managed, or one
 *     stored here: the school's wins, as in src/lib/licence.ts), fetch
 *     Nyuchi's signed list of revoked licence keys. A plain GET to one fixed
 *     address: no key, no id, no cookies, no query string, nothing about the
 *     teacher, the school or Toddle; the list holds SHA-256 hashes, never
 *     keys. It is used only if its Ed25519 signature checks out against the
 *     same public key the licences use (src/lib/licence.ts), it says what it is, and
 *     it is recent (revocations.ts); and only the result is kept ({revoked,
 *     iat, checkedAt, sha}, sha the SHA-256 of the key it is about), never
 *     the list. A key just entered, or just set by the school, is checked
 *     within minutes (at most once every 5 minutes). If the server cannot be
 *     reached, or the list is bad, the last result stands: a school's
 *     network outage never locks teachers out. This is the extension's
 *     second outside connection, beside the feedback form.
 *  4. When a licence has just been activated somewhere other than the
 *     welcome page (a message from this extension only), open the welcome
 *     page so the teacher can set up what they have unlocked.
 *  5. On the update from 0.8.2 or earlier (when student flags were hidden
 *     by default), conceal flags for a teacher who never touched the
 *     switch, so the update shows nothing they had covered
 *     (flags-default.ts).
 *  6. When the licence server's claim page (its /claim path, the only page
 *     the manifest's externally_connectable names, and checked
 *     again here by the sender's origin and path) hands over a claim link's
 *     token, open the licence page with it (src/lib/claim.ts). The worker
 *     only checks the token's shape and opens the extension's own page; the
 *     page redeems it. It answers {ok} and nothing else.
 *  7. When the school sets modules on or off by Chrome policy (`modules`
 *     in chrome.storage.managed, src/lib/school-modules.ts), keep a copy
 *     of it for the extension's pages and write the school's choices over
 *     the teacher's switches: on install, on startup, when the policy
 *     changes, and whenever the switches are written (so a page that
 *     wrote one the school set is put right). Reads and writes this
 *     extension's own storage only.
 *
 * No other network use, no timers, no other listeners — and
 * test/closed-loop.test.mjs holds it to that.
 */
import { DEFAULT_KEY, FLAGS_KEY } from "@/features/flags/concealing";
/* the licences' own public key: one copy, in the licence module */
import {
  LICENCE_PUBLIC_KEY,
  canonicalKey,
  checkIsFor,
  effectiveKey,
  readManagedKey,
} from "@/lib/licence";

import {
  POLICY_KEY,
  SCHOOL_KEY,
  followsSchool,
  readSchoolModules,
  withSchool,
} from "@/lib/school-modules";
import { KEY as SETTINGS_KEY, normalise } from "@/lib/settings";

import {
  CLAIM_HASH,
  CLAIM_ORIGIN,
  CLAIM_PAGE_PATH,
  CLAIM_TOKEN,
} from "@/lib/claim";

import { hidByDefault } from "./flags-default";
import { checkList, sha256Hex } from "./revocations";

const REVOCATIONS_URL = "https://licenses.nyuchi.com/v1/revocations";
const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_MS = 5 * 60 * 1000; // a key just entered: checked within 5 minutes
/* The welcome page, built from src/pages/welcome.html (scripts/lib/pages.mjs) */
const WELCOME = "build/src/pages/welcome.html";
/* The licence page (the manifest's options_page), where a claim is redeemed */
const LICENCE = "build/src/pages/options.html";

/* The update from 0.8.2 or earlier: a teacher who never touched the flags
   switch had flags hidden. Keep them covered (concealed), rather than
   showing on a projector, after an overnight update, what that teacher had
   never seen. Only when nothing is stored: a choice a teacher made stands.
   A new install stays shown. In the same write, this install's default
   (DEFAULT_KEY): no moment where the default is "shown" and the migrated
   choice not yet stored. */
function onInstalled(details: chrome.runtime.InstalledDetails | undefined) {
  applySchool();
  if (details && details.reason === "install")
    void chrome.tabs.create({ url: chrome.runtime.getURL(WELCOME) });
  if (!details || (details.reason !== "install" && details.reason !== "update"))
    return;
  const migrate =
    details.reason === "update" && hidByDefault(details.previousVersion);
  chrome.storage.local.get([FLAGS_KEY], (got) => {
    const set: Record<string, unknown> = {};
    if (migrate && got && got[FLAGS_KEY] === undefined) set[FLAGS_KEY] = true;
    set[DEFAULT_KEY] = "shown";
    void chrome.storage.local.set(set);
  });
}

function onMessage(
  message: { type?: unknown } | null | undefined,
  sender: chrome.runtime.MessageSender | undefined,
) {
  if (!sender || sender.id !== chrome.runtime.id) return;
  if (message && message.type === "GBX_OPEN_OPTIONS")
    void chrome.runtime.openOptionsPage();
  if (message && message.type === "TEE_LICENCE_CHECK") checkRevocations();
  /* A licence has just been activated somewhere that is not the welcome
     page itself. Open it: the moment a teacher has paid is the moment to
     show them what they have switched on and let them set it up. */
  if (message && message.type === "TEE_OPEN_WELCOME")
    void chrome.tabs.create({ url: chrome.runtime.getURL(WELCOME) });
}

/* A claim link's token from the licence server's claim page, after a
   person clicked "Add it to Chrome" there. Only that page, by its origin
   and path (Chrome sets sender.origin and sender.url; a page cannot), and
   only a token of the server's exact shape: then the extension's own
   licence page opens with it. Nothing is fetched here, and nothing about
   the extension is told to the page but {ok}. */
function onMessageExternal(
  message: { type?: unknown; token?: unknown } | null | undefined,
  sender: chrome.runtime.MessageSender | undefined,
  sendResponse: (reply: { ok: boolean }) => void,
) {
  if (!sender || sender.origin !== CLAIM_ORIGIN) return;
  let path = "";
  try {
    path = new URL(String(sender.url)).pathname;
  } catch {
    return;
  }
  if (path !== CLAIM_PAGE_PATH) return;
  const token =
    message && message.type === "TEE_CLAIM" && typeof message.token === "string"
      ? message.token
      : "";
  if (!CLAIM_TOKEN.test(token)) {
    sendResponse({ ok: false });
    return;
  }
  const page = LICENCE + CLAIM_HASH + token;
  void chrome.tabs.create({ url: chrome.runtime.getURL(page) });
  sendResponse({ ok: true });
}

function onStartup() {
  applySchool();
  checkRevocations();
}

/* Only with a licence key; at most once a day, or, for a key just
   entered or just set by the school (no result about it yet: iat 0), at
   most once every 5 minutes. Only the result is kept, never the list:
   { revoked, iat, checkedAt, sha }, revoked meaning the SHA-256 of the key
   in use, as issued (sha), is on the list. Whatever goes wrong, the last result
   stands. */
function checkRevocations() {
  void readManagedKey().then((managed) =>
    chrome.storage.local.get(["licence", "licenceCheck"], (stored) => {
      const got = (stored || {}) as {
        licence?: { key?: unknown };
        licenceCheck?: {
          revoked?: unknown;
          iat?: unknown;
          checkedAt?: unknown;
          sha?: unknown;
        };
      };
      /* The key as issued, the one spelling the list hashes. A key in any
         other spelling (padding, `==`, stray bits, whitespace inside) is
         not a key: the licence refuses it, so there is nothing to check. */
      const key = canonicalKey(effectiveKey(managed, got.licence?.key).key);
      if (!key) return;
      void sha256Hex(key).then((sha) => check(sha, got.licenceCheck));
    }),
  );
}

function check(
  sha: string,
  stored: { revoked?: unknown; iat?: unknown; checkedAt?: unknown } | undefined,
) {
  /* a result about another key (the school's replacing a typed one, or
     the other way round) says nothing about this one */
  const prev = stored && checkIsFor(stored, sha) ? stored : {};
  const last = typeof stored?.checkedAt === "number" ? stored.checkedAt : 0;
  const fresh = !prev.iat; // a key just entered, not yet checked
  if (Date.now() - last < (fresh ? FRESH_MS : DAY_MS)) return;
  const kept = {
    revoked: prev.revoked === true,
    iat: typeof prev.iat === "number" ? prev.iat : 0,
    checkedAt: Date.now(),
    sha,
  };
  void chrome.storage.local.set({ licenceCheck: kept });
  fetch(REVOCATIONS_URL, {
    method: "GET",
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    redirect: "error",
  })
    .then((res) => (res.ok ? (res.json() as Promise<unknown>) : null))
    .then((json) => checkList(json, Date.now(), kept.iat, LICENCE_PUBLIC_KEY))
    .then((list) => {
      if (!list) return;
      void chrome.storage.local.set({
        licenceCheck: {
          revoked: list.revoked.indexOf(sha) !== -1,
          iat: list.iat,
          checkedAt: kept.checkedAt,
          sha,
        },
      });
    })
    .catch(() => {});
}

/* The modules the school set (job 7). Writes only what differs, so its
   own write does not set it off again. */
function applySchool() {
  void readSchoolModules().then((school) =>
    chrome.storage.local.get([SETTINGS_KEY, SCHOOL_KEY], (got) => {
      const stored = (got || {}) as Record<string, unknown>;
      const set: Record<string, unknown> = {};
      if (JSON.stringify(stored[SCHOOL_KEY] ?? {}) !== JSON.stringify(school))
        set[SCHOOL_KEY] = school;
      const mine = normalise(stored[SETTINGS_KEY]);
      if (!followsSchool(mine, school))
        set[SETTINGS_KEY] = withSchool(mine, school);
      if (Object.keys(set).length) void chrome.storage.local.set(set);
    }),
  );
}

function onStorageChanged(
  changes: Record<string, chrome.storage.StorageChange>,
  area: string,
) {
  if (
    (area === "managed" && changes[POLICY_KEY]) ||
    (area === "local" && changes[SETTINGS_KEY])
  )
    applySchool();
}

chrome.runtime.onInstalled.addListener(onInstalled);
chrome.runtime.onMessage.addListener(onMessage);
chrome.runtime.onStartup.addListener(onStartup);
chrome.runtime.onMessageExternal.addListener(onMessageExternal);
chrome.storage.onChanged.addListener(onStorageChanged);
