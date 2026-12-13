/**
 * What the extension needs to know about the LMS it runs on, in one place
 * (docs/lms-adapters.md).
 *
 * Features say which kind of page they run on ("the gradebook"), never an
 * LMS's address. The adapter answers where that page is on its LMS. Toddle
 * is the only adapter so far (./toddle.ts); Google Classroom is planned as
 * the next one. Which adapter a build runs is ./active.ts.
 */

/**
 * The kinds of page a feature can run on.
 *
 *  - `any`: every page of the LMS.
 *  - `teaching`: every page a teacher works in, so not the school's admin
 *    pages.
 *  - `gradebook`: a class's gradebook.
 *  - `attendance`: the school's attendance dashboard.
 */
export type PageKind = "any" | "teaching" | "gradebook" | "attendance";

import type { LmsData } from "./data";

export interface LmsAdapter {
  /** Stable id, kebab-case. */
  readonly id: string;
  /** What the LMS is called. */
  readonly name: string;
  /**
   * Where it runs, as manifest match patterns: the content scripts'
   * `matches` and `host_permissions` (lms.test.ts holds the two together).
   */
  readonly hosts: readonly string[];
  /**
   * Each kind of page, by its path, as the LMS's router reads it
   * (pagePath). null where this LMS has no such page: a feature declared
   * only for it never runs there.
   */
  readonly pages: Readonly<Record<PageKind, RegExp | null>>;
  /** A page's path as the LMS's router reads it. */
  pagePath(pathname: string): string;
  /**
   * What the LMS answers about classes, students and staff (./data.ts), or
   * null where it cannot be read on this page yet.
   */
  data(): LmsData | null;
}

/** Is a path of `lms` one of the kinds of page given? */
export function onPage(
  lms: LmsAdapter,
  kinds: readonly PageKind[],
  path: string,
): boolean {
  return kinds.some((k) => lms.pages[k]?.test(path) ?? false);
}
