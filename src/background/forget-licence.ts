/**
 * What the licences of 0.21 and earlier kept, deleted on the update to the
 * free, open-source extension (0.22.0): the licence key, here and in
 * Chrome's synced storage; the result of the last check for cancelled keys;
 * and the email of the Toddle account last seen, which was kept only to
 * check who a licence was for. Nothing reads them any more. Deleting a key
 * that is not there does nothing, so running it again is harmless.
 */

/** The storage keys src/lib/licence.ts used, before it was removed. */
export const LOCAL_KEYS = ["licence", "licenceViewer", "licenceCheck"];
export const SYNC_KEYS = ["licence"];

export function forgetLicence(): void {
  try {
    void chrome.storage.local.remove(LOCAL_KEYS);
  } catch {
    /* no local storage: nothing kept */
  }
  try {
    void chrome.storage.sync?.remove(SYNC_KEYS);
  } catch {
    /* sync storage switched off or missing: nothing kept there */
  }
}
