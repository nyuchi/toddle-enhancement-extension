/**
 * The LMS this build runs on. One adapter per build: a Google Classroom
 * build would set its own here (docs/lms-adapters.md).
 */
import type { LmsAdapter } from "./adapter";
import { TODDLE } from "./toddle";

export const LMS: LmsAdapter = TODDLE;

/** A page's path as the active LMS's router reads it. */
export function pagePath(pathname: string): string {
  return LMS.pagePath(pathname);
}
