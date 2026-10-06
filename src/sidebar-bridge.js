/* Toddle Enhancement Extension — the sidebar's private channel (ISOLATED world, document_start).
 *
 * The student sidebar is the extension's own, in this isolated world
 * (build/content/toddle.js, app/features/student-sidebar). What only
 * Toddle's page holds (who an avatar is, the academic year, Toddle's chat
 * and icons) is read by its page half, student-sidebar.js, in the page's
 * world. The two talk on one MessageChannel, set up here:
 *
 *  - this runs at document_start, after student-sidebar.js (the manifest
 *    lists it later) and before any of Toddle's scripts;
 *  - the page half's end of the channel goes to it in an event dispatched
 *    synchronously, so only the listeners already there hear it: the page
 *    half's, and none of Toddle's scripts, which have not run yet. Nothing is
 *    posted on the window, so a script that arrives later cannot overhear it
 *    or answer first. One that was in this window first can: a same-origin
 *    opener can set up a popup's window before it loads (SECURITY.md, "The
 *    honest limit"). So the sidebar checks everything it hears again
 *    (app/features/student-sidebar/page.ts), and nothing it hears can reach
 *    more than Toddle's page already can;
 *  - this world's end is kept for build/content/toddle.js, which starts at
 *    document_idle. Messages wait on the port until it listens.
 */
(function () {
  "use strict";
  if (window.__TEE_SIDEBAR_BRIDGE__ === true) return;
  window.__TEE_SIDEBAR_BRIDGE__ = true;

  try {
    var channel = new MessageChannel();
    Object.defineProperty(window, "__TEE_SIDEBAR_PORT__", {
      value: channel.port1,
    });
    window.dispatchEvent(
      new MessageEvent("tee-sidebar-port", { ports: [channel.port2] }),
    );
  } catch {}
})();
