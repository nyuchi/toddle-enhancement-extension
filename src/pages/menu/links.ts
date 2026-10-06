/**
 * Every address the toolbar menu can open. Pages a teacher reads, opened in
 * a new tab: none of them is a request the extension makes.
 * test/closed-loop.test.mjs holds src/ to this list.
 */

/** The product page: where a licence is bought when the licence code is not
    loaded. */
export const PRODUCT_URL =
  "https://learning.nyuchi.com/toddle-enhancement-extension";

/** Help: the "How to use" collection in Nyuchi's help centre. */
export const HELP_URL =
  "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension";

/** The release notes on Nyuchi's own site, at the version the teacher is
    running (a test build's version opens the page at its newest release).
    The source and its builds stay private. */
export function changelogUrl(version: string): string {
  return (
    "https://learning.nyuchi.com/toddle-enhancement-extension/releases#v" +
    version
  );
}
