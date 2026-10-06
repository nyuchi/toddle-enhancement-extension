/* Toddle Enhancement Extension — the gradebook's private channel (ISOLATED world, document_start).
 *
 * The gradebook is the extension's own, in this isolated world
 * (build/content/toddle.js, app/features/gradebook). What only Toddle's
 * page holds (the sign-in for its queries, Toddle's list of assessments,
 * the canvas grid) is reached by hook.js, in the page's world. The two talk
 * on one MessageChannel, set up here, as the sidebar's is
 * (src/sidebar-bridge.js):
 *
 *  - this runs at document_start, after hook.js (the manifest lists it
 *    later) and before any of Toddle's scripts;
 *  - hook.js's end of the channel goes to it in an event dispatched
 *    synchronously, so only the listeners already there hear it: hook.js's,
 *    and none of Toddle's scripts, which have not run yet. Nothing is posted
 *    on the window, so a script that arrives later cannot overhear the
 *    gradebook's queries and their answers, answer first, or paint columns
 *    into the grid. One that was in this window first can: a same-origin
 *    opener can set up a popup's window before it loads
 *    (docs/security-review.md, "What the page world cannot promise"). So
 *    the gradebook reads everything it hears as data
 *    (app/toddle/gradebook/bridge.ts), and nothing it hears can unlock a
 *    licensed feature or reach more than Toddle's page already can;
 *  - this world's end is kept for build/content/toddle.js, which starts at
 *    document_idle. Messages wait on the port until it listens.
 */
(function () {
  "use strict";
  if (window.__TEE_GRADEBOOK_BRIDGE__ === true) return;
  window.__TEE_GRADEBOOK_BRIDGE__ = true;

  try {
    var channel = new MessageChannel();
    Object.defineProperty(window, "__TEE_GRADEBOOK_PORT__", {
      value: channel.port1,
    });
    window.dispatchEvent(
      new MessageEvent("tee-gradebook-port", { ports: [channel.port2] }),
    );
  } catch {}
})();
