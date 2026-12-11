/**
 * The Firefox manifest, made from the Chrome one: the same extension, the
 * same files, two differences Firefox needs.
 *
 *  - background: Firefox runs a Manifest V3 background as an event page
 *    (`scripts`), not a service worker. build/background.js is plain
 *    script either way.
 *  - browser_specific_settings.gecko: the add-on's id on addons.mozilla.org,
 *    Firefox 140 at least (the first to read data_collection_permissions,
 *    and the current ESR, which schools run), and the data the add-on
 *    sends, as Mozilla asks every add-on to declare. gecko_android: Firefox
 *    for Android 142, the first there to read that declaration. Below
 *    those, Mozilla's validator warns that the declaration is not read.
 *
 * `storage.managed_schema` is dropped too: Firefox reads a school's policy
 * from its own policies.json ("3rdparty"), not from a schema. So is
 * `minimum_chrome_version`, Chrome's own floor (gecko's strict_min_version
 * is Firefox's). Pure.
 */

/** The add-on's id on addons.mozilla.org. Fixed for good once listed. */
export const GECKO_ID = "toddle-enhancement@nyuchi.com";

export function firefoxManifest(chrome) {
  const m = structuredClone(chrome);
  delete m.key;
  delete m.minimum_chrome_version;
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
      strict_min_version: "140.0",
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
    gecko_android: {
      strict_min_version: "142.0",
    },
  };
  return m;
}
