/* Toddle Enhancement Extension — is a feature on? (MAIN world, document_start).
 *
 * The page-world half of app/content/settings-bridge.ts. A feature is on when its switch
 * in the toolbar menu is on AND the licence allows it:
 *
 *   window.TEE_FEATURES.on("sidebar")         → true / false
 *   window.TEE_FEATURES.onChange(function () { ...re-check... })
 *
 * At start-up it reads the last state the bridge mirrored into localStorage,
 * so a page load does not wait for the extension; the bridge's message then
 * brings it up to date. Until any licence state is known, licensed features
 * are off — never on by default.
 */
(function () {
  "use strict";
  if (window.TEE_FEATURES) return;

  var MIRROR = "tee-settings"; // app/lib/settings.ts MIRROR
  var state = { settings: {}, features: null };
  var listeners = [];

  /** Pure: is `name` on in this state? (tested in test/page-settings.test.mjs)
   *
   * Three things have to agree: the master switch, the feature's own switch,
   * and the licence. The master switch is checked first and alone, so that
   * turning the extension off cannot be undone by a per-feature switch left
   * on — off is off, including for features that are free. */
  function isOn(st, name) {
    var settings = (st && st.settings) || {};
    var features = st && st.features;
    if (settings.enabled === false) return false; // master switch off
    if (settings[name] === false) return false; // switched off
    return !!(features && features[name] === true); // and licensed
  }

  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__({ isOn: isOn, switchedOn: switchedOn });
    return;
  }

  /* The mirror can only turn things off: a licensed feature is never on
     until the extension itself (app/content/settings-bridge.ts) says so on this page
     load. A page script can write localStorage, but without the secret that
     turns nothing on. One already listening when the bridge publishes can
     read the secret (SECURITY.md, "The honest limit"). */
  try {
    var saved = JSON.parse(window.localStorage.getItem(MIRROR) || "null");
    if (saved && typeof saved === "object")
      state = { settings: saved.settings || {}, features: null };
  } catch {}

  var NONCE = "";
  try {
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    for (var b = 0; b < bytes.length; b++)
      NONCE += (bytes[b] < 16 ? "0" : "") + bytes[b].toString(16);
    document.documentElement.setAttribute("data-tee-sn", NONCE);
  } catch {
    NONCE = "";
  }

  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (ev.source !== window || !d || d.source !== "TEE_SETTINGS" || !d.state)
      return;
    if (!NONCE || d.nonce !== NONCE) return; // only the extension's bridge
    state = d.state;
    listeners.forEach(function (fn) {
      try {
        fn();
      } catch {}
    });
  });

  /** Pure: is `name` switched on, ignoring the licence? For features that are
      free — they must not be held off while licence state is unknown — but
      still answer to their own switch and to the master switch. */
  function switchedOn(st, name) {
    var settings = (st && st.settings) || {};
    if (settings.enabled === false) return false;
    return settings[name] !== false;
  }

  Object.defineProperty(window, "TEE_FEATURES", {
    value: Object.freeze({
      on: function (name) {
        return isOn(state, name);
      },
      switchedOn: function (name) {
        return switchedOn(state, name);
      },
      onChange: function (fn) {
        listeners.push(fn);
      },
    }),
  });

  /* ---------- who is signed in to Toddle, for the licence ---------- */

  /* A licence is for a person or a school (app/lib/licence.ts). The email of the
     Toddle account in use is read from Toddle's own store under React's
     root (login.userInfo; else that user's entry in Toddle's Apollo cache)
     and handed to the extension's bridge, with the secret, once a page.
     It goes nowhere else. */
  function reactRoot() {
    var el = document.getElementById && document.getElementById("root");
    if (!el) return null;
    var key = Object.keys(el).filter(function (k) {
      return k.indexOf("__reactContainer$") === 0;
    })[0];
    return key ? el[key] : null;
  }
  function find(pick) {
    var queue = [reactRoot()];
    for (var seen = 0; queue.length && seen < 3000; seen++) {
      var f = queue.shift();
      if (!f) continue;
      var p = f.memoizedProps || f.pendingProps;
      var hit = p && typeof p === "object" && pick(p);
      if (hit) return hit;
      queue.push(f.child, f.sibling);
    }
    return null;
  }
  function viewerEmail() {
    var store = find(function (p) {
      return p.store && typeof p.store.getState === "function" ? p.store : null;
    });
    var login = store && store.getState() && store.getState().login;
    var info = login && login.userInfo;
    var email = info && (info.email || info.emailId);
    if (typeof email === "string" && email) return email;
    var id = info && info.id;
    var client =
      id &&
      find(function (p) {
        return p.client &&
          p.client.cache &&
          typeof p.client.cache.extract === "function"
          ? p.client
          : null;
      });
    if (!client) return "";
    var all = client.cache.extract();
    var entry = all["Staff:" + id] || all["Student:" + id] || all["User:" + id];
    return entry && typeof entry.email === "string" ? entry.email : "";
  }
  var tries = 0;
  function reportViewer() {
    var email = "";
    try {
      email = viewerEmail();
    } catch {}
    if (email && NONCE) {
      window.postMessage(
        {
          source: "TEE_VIEWER",
          email: String(email).slice(0, 320),
          nonce: NONCE,
        },
        window.location.origin,
      );
      return;
    }
    if (++tries < 30) setTimeout(reportViewer, 2000);
  }
  if (typeof setTimeout === "function") setTimeout(reportViewer, 500);
})();
