/**
 * The Firefox manifest, made from the Chrome one: the same extension, the
 * same files, three differences Firefox needs.
 *
 *  - background: Firefox runs a Manifest V3 background as an event page
 *    (`scripts`), not a service worker. build/background.js is plain
 *    script either way.
 *  - externally_connectable: Chrome only. On Firefox the licence server's
 *    claim page cannot hand a link's token to the extension, so a teacher
 *    pastes the claim link into the licence page instead (src/lib/claim.ts
 *    parseClaim), which works today.
 *  - browser_specific_settings.gecko: the add-on's id on addons.mozilla.org,
 *    Firefox 128 at least (content scripts in the page's own world), and
 *    the data the add-on sends, as Mozilla asks every add-on to declare.
 *
 * `storage.managed_schema` is dropped too: Firefox reads a school's policy
 * from its own policies.json ("3rdparty"), not from a schema. Pure.
 */

/** The add-on's id on addons.mozilla.org. Fixed for good once listed. */
export const GECKO_ID = "toddle-enhancement@nyuchi.com";

export function firefoxManifest(chrome) {
  const m = structuredClone(chrome);
  delete m.externally_connectable;
  delete m.key;
  if (m.storage) {
    delete m.storage.managed_schema;
    if (!Object.keys(m.storage).length) delete m.storage;
  }
  const worker = m.background && m.background.service_worker;
  if (!worker) throw new Error("the Chrome manifest has no background worker");
  m.background = { scripts: [worker] };
  /* options_ui is Firefox's name for the options page */
  if (m.options_page) {
    m.options_ui = { page: m.options_page, open_in_tab: true };
    delete m.options_page;
  }
  m.browser_specific_settings = {
    gecko: {
      id: GECKO_ID,
      strict_min_version: "128.0",
      /* Nothing is collected on its own. A teacher may choose to send
         feedback or a compatibility report (no student data in either).
         The feedback form sends what the teacher types, and the email
         address if they give one, to Formspree (src/pages/menu/feedback.ts):
         so the optional categories name the message and the address as
         well as the report's technical details. */
      data_collection_permissions: {
        required: ["none"],
        optional: [
          "technicalAndInteraction",
          "personalCommunications",
          "personallyIdentifyingInfo",
        ],
      },
    },
  };
  return m;
}
