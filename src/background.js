/* Toddle Enhancement Extension — the background worker.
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
 *     same public key the licences use (licence.js), it says what it is, and
 *     it is recent; and only the result is kept ({revoked, iat, checkedAt}),
 *     never the list. A key just entered is checked within minutes (at most
 *     once every 5 minutes). If the server cannot be reached, or the list is
 *     bad, the last result stands: a school's network outage never locks
 *     teachers out. This is the extension's second outside connection,
 *     beside the feedback form.
 *  4. When a licence has just been activated somewhere other than the
 *     welcome page (a message from this extension only), open the welcome
 *     page so the teacher can set up what they have unlocked.
 *  5. Once, on the update that replaced hiding student flags with blurring
 *     them: forget the old "hide flags" choice (gbxHideFlags), so every
 *     teacher gets Toddle's own flags back, and blurring stays an opt-in.
 *     A marker (FLAGS_DONE) makes it once: a teacher who chooses to blur
 *     flags after that keeps the choice through every later update. A
 *     fresh install sets the marker too, having no old choice to forget.
 *     (Toddle's own copy, gbx-hide-flags in its localStorage, is removed by
 *     the flags feature on Toddle's pages: app/features/flags/blurring.ts.)
 *
 * No other network use, no timers, no other listeners — and
 * test/closed-loop.test.mjs holds it to that.
 */
var REVOCATIONS_URL = "https://licences.nyuchi.dev/v1/revocations";
/* The licences' public key (licence.js has the same; a test checks). */
var LICENCE_PUBLIC_KEY = "_DYqYoauBoTp0hrsThiRulXcqyjIXWGa5BcOhbNKxJc";
var DAY_MS = 24 * 60 * 60 * 1000;
var FRESH_MS = 5 * 60 * 1000; // a key just entered: checked within 5 minutes
var MAX_AGE_S = 30 * 24 * 60 * 60; // a list older than 30 days is not taken
var SKEW_S = 5 * 60; // nor one from more than 5 minutes in the future
/* The welcome page, built from app/pages/welcome.html (scripts/lib/pages.mjs) */
var WELCOME = "build/app/pages/welcome.html";
/* The flags choice's key, and the marker that it now means "blur". */
var FLAGS_KEY = "gbxHideFlags";
var FLAGS_DONE = "teeFlagsBlur";

chrome.runtime.onInstalled.addListener(function (details) {
  if (details && details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL(WELCOME) });
    chrome.storage.local.set({ teeFlagsBlur: true });
  }
  if (details && details.reason === "update") forgetHiddenFlags();
});

/* Once: the old "hide flags" choice is forgotten, then the marker set. */
function forgetHiddenFlags() {
  chrome.storage.local.get([FLAGS_DONE], function (got) {
    if (got && got[FLAGS_DONE] === true) return;
    chrome.storage.local.remove(FLAGS_KEY, function () {
      /* the marker only once the old choice is really gone: a failed
         removal is tried again on the next update, never marked done */
      if (chrome.runtime.lastError) return;
      chrome.storage.local.set({ teeFlagsBlur: true });
    });
  });
}

chrome.runtime.onMessage.addListener(function (message, sender) {
  if (!sender || sender.id !== chrome.runtime.id) return;
  if (message && message.type === "GBX_OPEN_OPTIONS")
    chrome.runtime.openOptionsPage();
  if (message && message.type === "TEE_LICENCE_CHECK") checkRevocations();
  /* A licence has just been activated somewhere that is not the welcome page
     itself. Open it: the moment a teacher has paid is the moment to show them
     what they have switched on and let them set it up, rather than leaving
     them on a form that now says "Activated" and nothing else. */
  if (message && message.type === "TEE_OPEN_WELCOME")
    chrome.tabs.create({ url: chrome.runtime.getURL(WELCOME) });
});

chrome.runtime.onStartup.addListener(function () {
  checkRevocations();
});

function b64urlToBytes(s) {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  var bin = atob(s);
  var out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A fetched list, if it is genuine and newer than the last one seen:
    { iat, revoked } or null. The signature is over the payload text as
    sent (the base64url string), as with licence keys. */
function checkList(json, nowMs, keptIat) {
  if (
    !json ||
    typeof json.payload !== "string" ||
    typeof json.sig !== "string" ||
    json.payload.length > 1000000
  )
    return Promise.resolve(null);
  return crypto.subtle
    .importKey(
      "raw",
      b64urlToBytes(LICENCE_PUBLIC_KEY),
      { name: "Ed25519" },
      false,
      ["verify"],
    )
    .then(function (key) {
      return crypto.subtle.verify(
        { name: "Ed25519" },
        key,
        b64urlToBytes(json.sig),
        new TextEncoder().encode(json.payload),
      );
    })
    .then(function (ok) {
      if (!ok) return null;
      var p = JSON.parse(new TextDecoder().decode(b64urlToBytes(json.payload)));
      var now = Math.floor(nowMs / 1000);
      if (!p || p.typ !== "tee-revocations") return null;
      if (typeof p.iat !== "number" || p.iat !== Math.floor(p.iat)) return null;
      if (p.iat > now + SKEW_S || now - p.iat > MAX_AGE_S) return null;
      if (typeof keptIat === "number" && keptIat > 0 && p.iat <= keptIat)
        return null;
      if (!Array.isArray(p.revoked)) return null;
      for (var i = 0; i < p.revoked.length; i++)
        if (
          typeof p.revoked[i] !== "string" ||
          !/^[0-9a-f]{64}$/.test(p.revoked[i])
        )
          return null;
      return { iat: p.iat, revoked: p.revoked.slice() };
    })
    .catch(function () {
      return null;
    });
}

function sha256Hex(text) {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(text))
    .then(function (buf) {
      var b = new Uint8Array(buf),
        h = "";
      for (var i = 0; i < b.length; i++)
        h += (b[i] < 16 ? "0" : "") + b[i].toString(16);
      return h;
    });
}

/* Only with a licence stored; at most once a day, or, for a key just
   entered (its result cleared: iat 0), at most once every 5 minutes. Only
   the result is kept, never the list: { revoked, iat, checkedAt }, revoked
   meaning the stored key's SHA-256 is on the list. Whatever goes wrong, the
   last result stands. */
function checkRevocations() {
  chrome.storage.local.get(["licence", "licenceCheck"], function (got) {
    got = got || {};
    if (!got.licence || !got.licence.key) return;
    var kept = got.licenceCheck || {};
    var last = typeof kept.checkedAt === "number" ? kept.checkedAt : 0;
    var fresh = !kept.iat; // a key just entered, not yet checked
    if (Date.now() - last < (fresh ? FRESH_MS : DAY_MS)) return;
    var key = String(got.licence.key).trim();
    kept = {
      revoked: kept.revoked === true,
      iat: typeof kept.iat === "number" ? kept.iat : 0,
      checkedAt: Date.now(),
    };
    chrome.storage.local.set({ licenceCheck: kept });
    fetch(REVOCATIONS_URL, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
    })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (json) {
        return checkList(json, Date.now(), kept.iat);
      })
      .then(function (list) {
        if (!list) return;
        return sha256Hex(key).then(function (hash) {
          chrome.storage.local.set({
            licenceCheck: {
              revoked: list.revoked.indexOf(hash) !== -1,
              iat: list.iat,
              checkedAt: kept.checkedAt,
            },
          });
        });
      })
      .catch(function () {});
  });
}
