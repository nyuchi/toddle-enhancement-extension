/**
 * Where the flags switch goes in Toddle's top bar: just before the help
 * ("Learn and inspire") button in Toddle's group of header icons, else at
 * the start of that group. Toddle has shipped two headers; both are found.
 * The one place that knows Toddle's header markup.
 */
export const HEADER =
  '[data-test-id="globalHeaderWrapper-globalHeader-container"]';

const HELP_BUTTONS = [
  'button[data-test-id$="-help-goToSelectedUtilityMenu"]',
  'button[aria-label="Learn and inspire"]',
  'button[title="Learn and inspire"]',
  'button[data-test-id*="utilityMenu"][data-test-id*="-help-"]',
];

const ICON_GROUPS = [
  '[data-test-id$="validUtilityMenuItemsList"]',
  '[class*="UserUtilityMenu__infoIconsContainer"]',
  '[class*="UserMenuButton__menuContainer"]',
];

/** The group the switch goes in, and the element it goes before (null:
    first in the group). null when Toddle's header is not on the page. */
export function placeInHeader(
  doc: ParentNode = document,
): { group: Element; before: Element | null } | null {
  const header = doc.querySelector(HEADER);
  if (!header) return null;
  for (const sel of HELP_BUTTONS) {
    const help = header.querySelector(sel);
    if (help?.parentElement) return { group: help.parentElement, before: help };
  }
  for (const sel of ICON_GROUPS) {
    const group = header.querySelector(sel);
    if (group) return { group, before: group.firstElementChild };
  }
  return null;
}
