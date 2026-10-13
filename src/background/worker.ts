/**
 * Toddle Enhancement Extension — the background worker. Built by
 * vite.worker.config.ts into build/background.js (the manifest's
 * service_worker), not minified, so what ships reads as written.
 *
 * Five jobs, nothing else:
 *  1. When the extension is first installed, open the welcome page. Not on
 *     an update, not on a browser update, not when a developer reloads it.
 *  2. When the extension's own gradebook toolbar asks (a message from this
 *     extension, nobody else's), open the licence page. The licence page is
 *     not reachable from any web page, so it cannot be framed or probed.
 *  3. Once a day at most, and only while a licence key is stored, fetch
 *     Nyuchi's signed list of revoked licence keys. A plain GET to one fixed
 *     address: no key, no id, no cookies, no query string, nothing about the
 *     teacher, the school or Toddle; the list holds SHA-256 hashes, never
 *     keys. It is used only if its Ed25519 signature checks out against the
 *     same public key the licences use (src/lib/licence.ts), it says what it is, and
 *     it is recent (revocations.ts); and only the result is kept ({revoked,
 *     iat, checkedAt}), never the list. A key just entered is checked within
 *     minutes (at most once every 5 minutes). If the server cannot be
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
 *
 * No other network use, no timers, no other listeners — and
 * test/closed-loop.test.mjs holds it to that.
 */
import { DEFAULT_KEY, FLAGS_KEY } from "@/features/flags/concealing";
/* the licences' own public key: one copy, in the licence module */
import { LICENCE_PUBLIC_KEY, canonicalKey } from "@/lib/licence";

import { hidByDefault } from "./flags-default";
import { checkList, sha256Hex } from "./revocations";

const REVOCATIONS_URL = "https://licenses.nyuchi.com/v1/revocations";
const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_MS = 5 * 60 * 1000; // a key just entered: checked within 5 minutes
/* The welcome page, built from src/pages/welcome.html (scripts/lib/pages.mjs) */
const WELCOME = "build/src/pages/welcome.html";

/* The update from 0.8.2 or earlier: a teacher who never touched the flags
   switch had flags hidden. Keep them covered (concealed), rather than
   showing on a projector, after an overnight update, what that teacher had
   never seen. Only when nothing is stored: a choice a teacher made stands.
   A new install stays shown. In the same write, this install's default
   (DEFAULT_KEY): no moment where the default is "shown" and the migrated
   choice not yet stored. */
function onInstalled(details: chrome.runtime.InstalledDetails | undefined) {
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

function onStartup() {
  checkRevocations();
}

/* Only with a licence stored; at most once a day, or, for a key just
   entered (its result cleared: iat 0), at most once every 5 minutes. Only
   the result is kept, never the list: { revoked, iat, checkedAt }, revoked
   meaning the stored key's SHA-256 is on the list. Whatever goes wrong, the
   last result stands. */
function checkRevocations() {
  chrome.storage.local.get(["licence", "licenceCheck"], (stored) => {
    const got = (stored || {}) as {
      licence?: { key?: unknown };
      licenceCheck?: { revoked?: unknown; iat?: unknown; checkedAt?: unknown };
    };
    if (!got.licence || !got.licence.key) return;
    /* The key as issued, the one spelling the list hashes. A key in any
       other spelling (padding, `==`, stray bits, whitespace inside) is
       not a key: the licence refuses it, so there is nothing to check. */
    const key = canonicalKey(got.licence.key);
    if (!key) return;
    const prev = got.licenceCheck || {};
    const last = typeof prev.checkedAt === "number" ? prev.checkedAt : 0;
    const fresh = !prev.iat; // a key just entered, not yet checked
    if (Date.now() - last < (fresh ? FRESH_MS : DAY_MS)) return;
    const kept = {
      revoked: prev.revoked === true,
      iat: typeof prev.iat === "number" ? prev.iat : 0,
      checkedAt: Date.now(),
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
        return sha256Hex(key).then((hash) => {
          void chrome.storage.local.set({
            licenceCheck: {
              revoked: list.revoked.indexOf(hash) !== -1,
              iat: list.iat,
              checkedAt: kept.checkedAt,
            },
          });
        });
      })
      .catch(() => {});
  });
}

chrome.runtime.onInstalled.addListener(onInstalled);
chrome.runtime.onMessage.addListener(onMessage);
chrome.runtime.onStartup.addListener(onStartup);
