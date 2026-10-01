/* Toddle Enhancement Extension — licence verification (ISOLATED world).
 *
 * Loaded before content.js, which reads TEELicence off the shared isolated-world
 * window.
 *
 * A key is a signed statement, not a lookup: it carries who it is for, what
 * plan, and when it expires, signed with a key Nyuchi holds. This verifies it
 * against the public half, embedded below.
 *
 * Nothing here talks to a network. That is the point — a licence server would
 * mean every teacher's browser calling us on a schedule, which trades the
 * extension's central privacy claim for revocation it barely needs, since an
 * annual key expires on its own. It also means the extension keeps working on
 * a bad connection, which is the situation these schools are actually in.
 *
 * A licence is a receipt, not a lock. Anyone determined can read this file and
 * defeat it; what it is for is giving a school that wants to pay something to
 * pay for, and giving us a record of who has paid.
 */
(function () {
  "use strict";

  /* Public half of the Ed25519 licence keypair. Safe to ship: it can verify a
     key, never mint one. Replace together with the private half, never alone. */
  var LICENCE_PUBLIC_KEY = "_DYqYoauBoTp0hrsThiRulXcqyjIXWGa5BcOhbNKxJc";

  var STORAGE_KEY = "licence";
  var PREFIX = "TEE1";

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
  };
  var LICENSED = {
    flags: true,
    myClasses: true,
    columns: true,
    csv: true,
    sidebar: true,
    teacherNames: true,
  };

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
    features: FREE,
  };
  var listeners = [];

  function notify() {
    listeners.forEach(function (fn) {
      try {
        fn(state);
      } catch (e) {}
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
        } catch (e) {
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

  function applyPayload(result) {
    if (result.ok) {
      state.valid = true;
      state.reason = "";
      state.email = result.payload.sub || "";
      state.plan = result.payload.plan || "";
      state.expires = result.payload.exp
        ? new Date(result.payload.exp * 1000)
        : null;
      state.features = LICENSED;
    } else {
      state.valid = false;
      state.reason = result.reason;
      state.email = (result.payload && result.payload.sub) || "";
      state.plan = "";
      state.expires =
        result.payload && result.payload.exp
          ? new Date(result.payload.exp * 1000)
          : null;
      state.features = FREE;
    }
    state.ready = true;
    notify();
    return state;
  }

  function load() {
    try {
      chrome.storage.local.get([STORAGE_KEY], function (got) {
        var stored = got && got[STORAGE_KEY];
        if (!stored || !stored.key) {
          state.ready = true;
          state.reason = "no key";
          notify();
          return;
        }
        verify(stored.key).then(applyPayload);
      });
    } catch (e) {
      state.ready = true;
      notify();
    }
  }

  /** Save a key after checking it. Resolves to the resulting state. */
  function activate(key) {
    return verify(key).then(function (result) {
      if (result.ok) {
        try {
          var record = {};
          record[STORAGE_KEY] = { key: String(key).trim() };
          chrome.storage.local.set(record);
        } catch (e) {}
      }
      return applyPayload(result);
    });
  }

  function clear() {
    try {
      chrome.storage.local.remove([STORAGE_KEY]);
    } catch (e) {}
    state.valid = false;
    state.reason = "no key";
    state.email = "";
    state.plan = "";
    state.expires = null;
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
    PURCHASE_URL:
      "https://learning.nyuchi.com/toddle-enhancement-extension#pricing",
  };

  load();

  // Another tab activating a licence should unlock this one without a reload.
  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === "local" && changes[STORAGE_KEY]) load();
    });
  } catch (e) {}
})();
