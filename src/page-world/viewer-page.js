/* Toddle Enhancement Extension — who is signed in to Toddle, page-world half (MAIN world, document_start).
 *
 * A licence is for a person or a school (src/lib/licence.ts). The email of
 * the Toddle account in use is read from Toddle's own store under React's
 * root (login.userInfo; else that user's entry in Toddle's Apollo cache),
 * which only Toddle's page world can reach. That is all this file does:
 * when the extension's world asks on a private MessageChannel
 * (src/content/viewer.ts, in build/content/start.js), it answers with the
 * address it can read now, or nothing yet. When and how often to ask, and
 * what the address means, are the extension's. It goes nowhere else.
 *
 * The channel is handed over at document_start, before Toddle's own
 * scripts run (src/content/channels.ts); nothing is posted on the window.
 */
(function () {
  "use strict";
  if (window.__TEE_VIEWER_PAGE__ === true) return;
  window.__TEE_VIEWER_PAGE__ = true;

  /* MessagePort's postMessage and MessageEvent's data, as they were at
     document_start: a page script that later replaces either does not see
     or change what is said on the port. */
  /* oxlint-disable typescript/unbound-method */
  var uncurry = Function.prototype.bind.bind(Function.prototype.call);
  var portPost = uncurry(MessagePort.prototype.postMessage);
  var dataOf = uncurry(
    Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data").get,
  );
  /* oxlint-enable typescript/unbound-method */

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

  if (typeof window.__TEE_TEST_HOOK__ === "function") {
    window.__TEE_TEST_HOOK__({ viewerEmail: viewerEmail });
    return;
  }

  var PORT = null;

  /* The one question: who is signed in? The answer is a plain string,
     "" while Toddle has not loaded its account yet. */
  function hear(ev) {
    var d = null;
    try {
      d = dataOf(ev);
    } catch {}
    if (!d || typeof d !== "object" || d.t !== "viewer?") return;
    var email = "";
    try {
      email = viewerEmail();
    } catch {}
    try {
      portPost(PORT, {
        t: "viewer",
        email: typeof email === "string" ? email.slice(0, 320) : "",
      });
    } catch {}
  }

  /* src/content/channels.ts (build/content/start.js: the extension's
     isolated world, listed after this file in the manifest) dispatches this
     event once, synchronously, at document_start, before Toddle's own
     scripts run. The first port is the only one taken, and the listener
     goes after the first task either way. */
  function takePort(ev) {
    window.removeEventListener("tee-viewer-port", takePort, true);
    var p = ev && ev.ports && ev.ports[0];
    if (PORT || !p) return;
    PORT = p;
    PORT.onmessage = hear;
  }
  window.addEventListener("tee-viewer-port", takePort, true);
  setTimeout(function () {
    window.removeEventListener("tee-viewer-port", takePort, true);
  }, 0);
})();
