/**
 * Every address the toolbar menu can open. Pages a teacher reads, opened in
 * a new tab: none of them is a request the extension makes.
 * test/closed-loop.test.mjs holds app/ to this list.
 */

/** The product page: where a licence is bought when the licence code is not
    loaded. */
export const PRODUCT_URL =
  "https://learning.nyuchi.com/toddle-enhancement-extension";

/** Help: the "How to use" collection in Nyuchi's help centre. */
export const HELP_URL =
  "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension";

/** This version's release on GitHub, whose notes are its changelog: what
    changed in the version the teacher is running, not in the latest one. */
export function changelogUrl(version: string): string {
  return (
    "https://github.com/nyuchi/toddle-enhancement-extension/releases/tag/v" +
    version
  );
}
