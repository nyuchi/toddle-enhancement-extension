/* Toddle Enhancement Extension — licence verification (ISOLATED world, and the
 * extension's own pages).
 *
 * Loaded before the rebuilt features (build/content/toddle.js; the gradebook's
 * app/features/gradebook/gate.ts), which read TEELicence off the shared
 * isolated-world window.
 *
 * A key is a signed statement, not a lookup: it carries who it is for, what
 * plan, and when it expires, signed with a key Nyuchi holds. This verifies it
 * against the public half, embedded below. Checking a key never talks to a
 * network.
 *
 * Who it is for. A key carries `bind`: an individual key the buyer's email
 * ({email}), an organisation key the school's email domains ({domains}).
 * It is compared with the email of the teacher signed in to Toddle, which the
 * page-world half reads from Toddle's own page (page-settings.js) and the
 * bridge passes here. Until a Toddle page has been seen, the licence counts
 * as valid but not yet confirmed. Keys issued before `bind` keep working
 * until they expire.
 *
 * Revoked keys. Once a day, while a key is stored (and within minutes of a
 * new key being entered), background.js fetches Nyuchi's signed list of
 * revoked keys (SHA-256 of each key, never the key) and keeps only the
 * result for the stored key: {revoked, iat, checkedAt}. A revoked key stops
 * working. If the list cannot be fetched, the last result stands: a
 * school's network outage never locks teachers out.
 *
 * A licence is a receipt, not a lock. Anyone determined can read this file and
 * defeat it in their own browser; what it is for is giving a school that
 * wants to pay something to pay for, and giving us a record of who has paid.
 */
(function () {
  "use strict";

  /* Public half of the Ed25519 licence keypair. Safe to ship: it can verify a
     key, never mint one. Replace together with the private half, never alone.
     background.js carries the same value, for the revocation list. */
  var LICENCE_PUBLIC_KEY = "_DYqYoauBoTp0hrsThiRulXcqyjIXWGa5BcOhbNKxJc";

  var STORAGE_KEY = "licence";
  var VIEWER_KEY = "licenceViewer"; // the Toddle account last seen
  var CHECK_KEY = "licenceCheck"; // background.js's result: {revoked, iat, checkedAt}
  var PREFIX = "TEE1";
  var SUPPORT = "support@nyuchi.com";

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
  var FREE = {
    flags: true,
    myClasses: true,
    columns: false,
    csv: false,
    sidebar: false,
    teacherNames: false,
    attendance: false,
  };
  var LICENSED = {
    flags: true,
    myClasses: true,
    columns: true,
    csv: true,
    sidebar: true,
    teacherNames: true,
    attendance: true,
  };

  /* ================= pure helpers (tested in test/licence.test.mjs) ================= */

  /** An email as keys carry it: NFKC, lower case, trimmed; ASCII only, one
      @, a plain domain. "" for anything else (a look-alike letter from
      another script never matches). */
  function normEmail(s) {
    if (typeof s !== "string") return "";
    var e = s.normalize("NFKC").trim().toLowerCase();
    if (!/^[\x21-\x7e]+$/.test(e)) return "";
    if (!/^[^@\s<>"?&%=,;:/\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e)) return "";
    return e;
  }

  function normDomain(s) {
    if (typeof s !== "string") return "";
    var d = s.normalize("NFKC").trim().toLowerCase();
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : "";
  }

  /** "alex.moyo@school.org" -> "a…@school.org". */
  function maskEmail(email) {
    var e = normEmail(email);
    if (!e) return "";
    var at = e.lastIndexOf("@");
    return e.charAt(0) + "…" + e.slice(at);
  }

  /** Who a key is for, against who is signed in to Toddle:
      "legacy" (a key without bind), "unconfirmed" (no Toddle account seen
      yet), "ok", or "mismatch". */
  function bindStatus(bind, viewer) {
    if (!bind || typeof bind !== "object") return "legacy";
    var v = normEmail(viewer);
    if (!viewer) return "unconfirmed";
    if (!v) return "mismatch";
    if (typeof bind.email === "string") {
      var want = normEmail(bind.email);
      return want && want === v ? "ok" : "mismatch";
    }
    if (Array.isArray(bind.domains)) {
      var domain = v.slice(v.lastIndexOf("@") + 1);
      for (var i = 0; i < bind.domains.length; i++) {
        var d = normDomain(bind.domains[i]);
        if (d && d === domain) return "ok";
      }
      return "mismatch";
    }
    return "mismatch";
  }

  /** What to say when the signed-in Toddle account is not the licence's. */
  function mismatchMessage(bind) {
    var who =
      bind && typeof bind.email === "string"
        ? maskEmail(bind.email)
        : bind && Array.isArray(bind.domains)
          ? bind.domains.map(normDomain).filter(Boolean).join(" or ")
          : "";
    return (
      "This licence is for " +
      (who || "another account") +
      "; you're signed in to Toddle as another account."
    );
  }

  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__({
      normEmail: normEmail,
      maskEmail: maskEmail,
      bindStatus: bindStatus,
      mismatchMessage: mismatchMessage,
    });
    return;
  }

  function b64urlToBytes(s) {
    s = String(s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function utf8(bytes) {
    return new TextDecoder().decode(bytes);
  }

  var state = {
    ready: false,
    valid: false,
    reason: "no key",
    email: "",
    plan: "",
    expires: null,
    /* who it is for, and whether that is the Toddle account in use */
    binding: "legacy", // legacy | unconfirmed | ok | mismatch
    viewer: "",
    revoked: false,
    support: SUPPORT,
    features: FREE,
  };
  var listeners = [];

  function notify() {
    listeners.forEach(function (fn) {
      try {
        fn(state);
      } catch {}
    });
  }

  /** Verify a key string. Resolves to {ok, reason, payload}. Never throws. */
  function verify(key) {
    var parts = String(key || "")
      .trim()
      .split(".");
    if (parts.length !== 3 || parts[0] !== PREFIX) {
      return Promise.resolve({
        ok: false,
        reason: "That does not look like a licence key.",
      });
    }
    var body = parts[1],
      signature = parts[2];

    if (!window.crypto || !window.crypto.subtle) {
      return Promise.resolve({
        ok: false,
        reason: "This browser cannot check the key.",
      });
    }

    return window.crypto.subtle
      .importKey(
        "raw",
        b64urlToBytes(LICENCE_PUBLIC_KEY),
        { name: "Ed25519" },
        false,
        ["verify"],
      )
      .then(function (publicKey) {
        return window.crypto.subtle.verify(
          { name: "Ed25519" },
          publicKey,
          b64urlToBytes(signature),
          new TextEncoder().encode(body),
        );
      })
      .then(function (ok) {
        if (!ok) return { ok: false, reason: "That key is not valid." };
        var payload;
        try {
          payload = JSON.parse(utf8(b64urlToBytes(body)));
        } catch {
          return { ok: false, reason: "That key is damaged." };
        }
        if (!payload.exp || payload.exp * 1000 < Date.now()) {
          return {
            ok: false,
            reason: "That licence has expired.",
            payload: payload,
          };
        }
        return { ok: true, payload: payload };
      })
      .catch(function () {
        /* Ed25519 landed in Chrome 137. An older browser cannot verify, and
           saying so is better than implying the key is bad. */
        return {
          ok: false,
          reason: "This browser is too old to check the key. Update Chrome.",
        };
      });
  }

  /* extra: { viewer, revoked } */
  function applyPayload(result, extra) {
    extra = extra || {};
    var p = result.payload || {};
    state.email = p.sub || "";
    state.plan = result.ok ? p.plan || "" : "";
    state.expires = p.exp ? new Date(p.exp * 1000) : null;
    state.viewer = extra.viewer || "";
    state.binding = result.ok ? bindStatus(p.bind, state.viewer) : "legacy";
    state.revoked = !!(result.ok && extra.revoked);
    if (!result.ok) {
      state.valid = false;
      state.reason = result.reason;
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

  function stored(cb) {
    try {
      chrome.storage.local.get(
        [STORAGE_KEY, VIEWER_KEY, CHECK_KEY],
        function (got) {
          cb(got || {});
        },
      );
    } catch {
      cb({});
    }
  }

  /* Check the stored key against the signature, who it is for and the
     revocation list. */
  function evaluate(key, got) {
    return verify(key).then(function (result) {
      var viewer = (got[VIEWER_KEY] && got[VIEWER_KEY].email) || "";
      if (!result.ok) return applyPayload(result, { viewer: viewer });
      return applyPayload(result, {
        viewer: viewer,
        revoked: !!(got[CHECK_KEY] && got[CHECK_KEY].revoked === true),
      });
    });
  }

  /* A check that failed for any reason other than the key (a bug, not a
     bad key: verify() already turns every crypto failure into an answer):
     not licensed, and saying so, rather than "checking" for ever. Licensed
     features stay off either way; this makes it visible. */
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

  function load() {
    stored(function (got) {
      var rec = got[STORAGE_KEY];
      if (!rec || !rec.key) {
        state.ready = true;
        state.valid = false;
        state.reason = "no key";
        state.email = "";
        state.plan = "";
        state.expires = null;
        state.binding = "legacy";
        state.revoked = false;
        state.features = FREE;
        notify();
        return;
      }
      evaluate(rec.key, got).catch(failClosed);
      askForRevocations();
    });
  }

  /* Ask background.js to look at the revocation list (it does so at most
     once a day, and only while a key is stored). */
  function askForRevocations() {
    try {
      if (chrome.runtime && chrome.runtime.sendMessage)
        chrome.runtime.sendMessage({ type: "TEE_LICENCE_CHECK" }, function () {
          void chrome.runtime.lastError;
        });
    } catch {}
  }

  /** Save a key after checking its signature (stored even when it is for
      another Toddle account: that may be the right one on another sign-in).
      Resolves to the resulting state. */
  function activate(key) {
    return verify(key).then(function (r) {
      if (r.ok) {
        try {
          var record = {};
          record[STORAGE_KEY] = { key: String(key).trim() };
          /* a different key: the last check was about the old one; clear
             it (iat 0) so background.js checks this one within minutes */
          stored(function (got) {
            var old = got[STORAGE_KEY] && got[STORAGE_KEY].key;
            if (old !== record[STORAGE_KEY].key) {
              var prev = got[CHECK_KEY] || {};
              record[CHECK_KEY] = {
                revoked: false,
                iat: 0,
                checkedAt:
                  typeof prev.checkedAt === "number" ? prev.checkedAt : 0,
              };
            }
            chrome.storage.local.set(record, askForRevocations);
          });
        } catch {}
      }
      return new Promise(function (resolve) {
        stored(function (got) {
          evaluate(key, got).then(resolve, function () {
            failClosed();
            resolve(state);
          });
        });
      });
    });
  }

  /** The Toddle account in use, from the page (via the bridge). Only a plain
      address is kept. A page script could change it in its own browser
      only, which locks or unlocks nothing anyone else uses. */
  function setViewer(email) {
    var e = normEmail(email);
    if (!e || e === state.viewer) return;
    try {
      var record = {};
      record[VIEWER_KEY] = { email: e, at: Date.now() };
      chrome.storage.local.set(record);
    } catch {}
  }

  function clear() {
    try {
      chrome.storage.local.remove([STORAGE_KEY]);
    } catch {}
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

  window.TEELicence = {
    get state() {
      return state;
    },
    can: function (feature) {
      return !!state.features[feature];
    },
    onChange: function (fn) {
      listeners.push(fn);
      if (state.ready) fn(state);
    },
    verify: verify,
    activate: activate,
    clear: clear,
    reload: load,
    setViewer: setViewer,
    PURCHASE_URL:
      "https://learning.nyuchi.com/toddle-enhancement-extension#pricing",
  };

  load();

  /* Another tab activating a licence, a new Toddle account, or a new
     revocation list: re-check without a reload. */
  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (
        area === "local" &&
        (changes[STORAGE_KEY] || changes[VIEWER_KEY] || changes[CHECK_KEY])
      )
        load();
    });
  } catch {}
})();
