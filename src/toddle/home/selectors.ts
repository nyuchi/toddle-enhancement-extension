/**
 * Toddle's home page and student profile, as the extension finds its way
 * around them: the one place that knows their markup. When Toddle changes
 * it, this file changes.
 *
 *  - The class rows of the home page's "Courses and classes", and the
 *    classes on a student's profile, with the class id each stands for and
 *    the place a teacher's name goes beside it.
 *  - The course filter's radio group (All courses, My courses), its Apply
 *    and Cancel buttons, and the section's heading.
 *
 * Everything here only reads Toddle's page: data-test-ids and the stable
 * "Component__part" prefix of Toddle's CSS-module class names.
 */

export const CLASS_PREFIX = "course-feed-table-class-";
export const PROFILE_PREFIX = "studentProfile-classes-";

/** A row of Toddle's that stands for one class. */
export interface ClassRow {
  /** Toddle's class id (digits). */
  readonly id: string;
  /** The row: the element a name belongs to. */
  readonly row: Element;
  /** Where the name goes, inside the row. */
  readonly home: Element;
  /** The child of `home` the name goes before; null: at its end. */
  readonly before: Element | null;
  /** Is this a student profile's class (its teachers come from the roster,
      not the home page's own request)? */
  readonly profile: boolean;
}

const DIGITS = /^\d{1,30}$/;

/* The home page: at the end of the class's row, after the class name and
   just before the row's own arrow button (owner's request, 2 December
   2026), so the names line up down the column instead of trailing each
   class name. */
function homeRows(doc: ParentNode): ClassRow[] {
  const out: ClassRow[] = [];
  for (const el of doc.querySelectorAll(`[data-test-id^="${CLASS_PREFIX}"]`)) {
    const id = (el.getAttribute("data-test-id") ?? "").slice(
      CLASS_PREFIX.length,
    );
    if (!DIGITS.test(id)) continue;
    const arrow =
      [...el.children].find((c) => c.tagName === "BUTTON") ?? null;
    out.push({ id, row: el, home: el, before: arrow, profile: false });
  }
  return out;
}

/* A student's profile: every row has a remove button and, where you can
   open the class, a navigate button; either carries the class id. Rows are
   found by those buttons' ids; the buttons themselves are never touched.
   The name goes inside the class title itself, on the same line. */
const PROFILE_BUTTON = /-(?:navigateToClass|removeClass)-(\d{1,30})-button$/;
function profileRows(doc: ParentNode): ClassRow[] {
  const out: ClassRow[] = [];
  const seen = new Set<Element>();
  for (const el of doc.querySelectorAll(
    `[data-test-id^="${PROFILE_PREFIX}"]`,
  )) {
    const id = PROFILE_BUTTON.exec(el.getAttribute("data-test-id") ?? "")?.[1];
    if (!id) continue;
    const row = el.closest('[class*="Classes__classContainer"]') ?? el;
    if (seen.has(row)) continue;
    seen.add(row);
    const home =
      row.querySelector('[class*="Classes__titleLabel___"]') ??
      row.querySelector('[class*="titleLabel"]') ??
      row;
    out.push({ id, row, home, before: null, profile: true });
  }
  return out;
}

/** Every class row on the page, home page and profile alike. */
export function classRows(doc: ParentNode = document): ClassRow[] {
  return [...homeRows(doc), ...profileRows(doc)];
}

/* ---------------- the course filter ---------------- */

const OPTION = (view: string) =>
  `[data-test-id="learningCoursesList-FilterHeader-courseView-${view}-radio-button"]`;
export const MY_COURSES = OPTION("MY_COURSES");
export const ALL_COURSES = OPTION("ALL_COURSES");

/** Toddle's course filter, while its popup is in the page. */
export interface CourseFilter {
  /** Toddle's "My courses" option (its label). */
  readonly theirs: Element;
  /** The radio group holding Toddle's options. */
  readonly group: Element;
  /** The element each option's wrapper sits in: ours is added at its end. */
  readonly list: Element;
  /** The wrapper around one of Toddle's options (its class is copied, so
      ours is spaced like Toddle's). */
  readonly item: Element;
  /** Is the popup showing (not just in the page)? */
  readonly open: boolean;
}

export function courseFilter(doc: ParentNode = document): CourseFilter | null {
  const theirs = doc.querySelector(MY_COURSES);
  const group = theirs?.closest('[role="radiogroup"]');
  const item = theirs?.parentElement;
  const list = item?.parentElement;
  if (!theirs || !group || !item || !list || !group.contains(list)) return null;
  return {
    theirs,
    group,
    list,
    item,
    open: (theirs as HTMLElement).offsetParent !== null,
  };
}

/** Toddle's own option labels in the group (never ours: ours is in a
    shadow root, which this does not reach). */
export function toddleOptions(group: Element): Element[] {
  return [...group.querySelectorAll('[data-test-id$="-radio-button"]')];
}

/** Toddle's own radio inputs in the group. */
export function toddleRadios(group: Element): HTMLInputElement[] {
  return [...group.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
}

/* Toddle's filter popup: every part of it is a "FiltersPopup__…" CSS-module
   class (its inner container, its panes, the radio group's section). */
const POPUP_PART = /(?:^|\s)FiltersPopup__/;

/** The filter popup the radio group is in: its outermost "FiltersPopup__"
    part. null when the group is not in one. */
export function filterPopup(group: Element): Element | null {
  let popup: Element | null = null;
  for (
    let el: Element | null = group;
    el && el !== el.ownerDocument.body;
    el = el.parentElement
  )
    if (POPUP_PART.test(el.getAttribute("class") ?? "")) popup = el;
  return popup;
}

/** The popup's button with these words, inside the filter popup the radio
    group is in and nowhere else: a button elsewhere on Toddle's page, or
    in another popup, is never picked up (nor clicked, for Cancel). null
    when the group is not in Toddle's filter popup. */
export function popupButton(
  group: Element,
  words: "Apply" | "Cancel",
): HTMLButtonElement | null {
  const popup = filterPopup(group);
  if (!popup) return null;
  for (const b of popup.querySelectorAll("button"))
    if (b.textContent?.trim() === words) return b;
  return null;
}

/* ---------------- the section heading ---------------- */

const TITLE = "Courses and classes";
const BLOCKS = "h1, h2, h3, h4, h5, h6, div:not([data-tee-feature])";

/** The "Courses and classes" heading: the innermost element whose text
    starts with it (the extension's own badge host inside it is skipped). */
export function coursesHeading(doc: ParentNode = document): Element | null {
  for (const el of doc.querySelectorAll(
    "h1, h2, h3, h4, h5, h6, div:not([data-tee-feature]), span",
  ))
    if (el.textContent?.trim().startsWith(TITLE) && !el.querySelector(BLOCKS))
      return el;
  return null;
}
