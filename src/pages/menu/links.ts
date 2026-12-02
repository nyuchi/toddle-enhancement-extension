/**
 * Every address the toolbar menu can open. Pages a teacher reads, opened in
 * a new tab: none of them is a request the extension makes.
 * test/closed-loop.test.mjs holds src/ to this list.
 */

/** The product page. */
export const PRODUCT_URL =
  "https://learning.nyuchi.com/toddle-enhancement-extension";

/** Support the project: the product page's own section, which says how
    (a donation, a report, a contribution). */
export const SUPPORT_URL = PRODUCT_URL + "#support";

/** The source code, under the Apache License 2.0. */
export const SOURCE_URL =
  "https://github.com/nyuchi/toddle-enhancement-extension";
export const LICENSE_URL = SOURCE_URL + "/blob/main/LICENSE";

/** Help: the "How to use" collection in Nyuchi's help centre. */
export const HELP_URL =
  "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension";

/** The release notes on Nyuchi's own site, at the version the teacher is
    running (a test build's version opens the page at its newest release). */
export function changelogUrl(version: string): string {
  return (
    "https://learning.nyuchi.com/toddle-enhancement-extension/releases#v" +
    version
  );
}
