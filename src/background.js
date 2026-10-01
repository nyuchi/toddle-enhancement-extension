/* Toddle Enhancement Extension — the background worker.
 *
 * Three jobs, nothing else:
 *  1. When the extension is first installed, open the welcome page. Not on
 *     an update, not on a browser update, not when a developer reloads it.
 *  2. When the extension's own gradebook toolbar asks (a message from this
 *     extension, nobody else's), open the licence page. The licence page is
 *     not reachable from any web page, so it cannot be framed or probed.
 *  3. Once a day at most, and only while a licence key is stored, fetch
 *     Nyuchi's signed list of revoked licence keys. A plain GET to one fixed
 *     address: no key, no id, no cookies, no query string, nothing about the
 *     teacher, the school or Toddle; the list holds SHA-256 hashes, never
 *     keys. It is kept only if its Ed25519 signature checks out against the
 *     same public key the licences use (licence.js), it says what it is, and
 *     it is recent. If the server cannot be reached, or the list is bad, the
 *     last good one stands: a school's network outage never locks teachers
 *     out. This is the extension's second outside connection, beside the
 *     feedback form.
 *
 * No other network use, no timers, no other listeners — and
 * test/closed-loop.test.mjs holds it to that.
 */
var REVOCATIONS_URL = "https://licences.nyuchi.dev/v1/revocations";
/* The licences' public key (licence.js has the same; a test checks). */
var LICENCE_PUBLIC_KEY = "_DYqYoauBoTp0hrsThiRulXcqyjIXWGa5BcOhbNKxJc";
var DAY_MS = 24 * 60 * 60 * 1000;
var MAX_AGE_S = 30 * 24 * 60 * 60; // a list older than 30 days is not taken
var SKEW_S = 5 * 60; // nor one from more than 5 minutes in the future

chrome.runtime.onInstalled.addListener(function (details) {
  if (details && details.reason === "install")
    chrome.tabs.create({ url: chrome.runtime.getURL("src/welcome.html") });
});

chrome.runtime.onMessage.addListener(function (message, sender) {
  if (!sender || sender.id !== chrome.runtime.id) return;
  if (message && message.type === "GBX_OPEN_OPTIONS")
    chrome.runtime.openOptionsPage();
  if (message && message.type === "TEE_LICENCE_CHECK") checkRevocations();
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

/** A fetched list, if it is genuine and newer than the one kept:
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
      if (typeof keptIat === "number" && p.iat <= keptIat) return null;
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

/* At most once a day, only with a licence stored. Whatever happens, the
   last good list is kept unless a newer genuine one arrives. */
function checkRevocations() {
  chrome.storage.local.get(
    ["licence", "revocations", "revocationsCheckedAt"],
    function (got) {
      got = got || {};
      if (!got.licence || !got.licence.key) return;
      var last = got.revocationsCheckedAt;
      if (typeof last === "number" && Date.now() - last < DAY_MS) return;
      chrome.storage.local.set({ revocationsCheckedAt: Date.now() });
      var keptIat = got.revocations && got.revocations.iat;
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
          return checkList(json, Date.now(), keptIat);
        })
        .then(function (list) {
          if (list) chrome.storage.local.set({ revocations: list });
        })
        .catch(function () {});
    },
  );
}
