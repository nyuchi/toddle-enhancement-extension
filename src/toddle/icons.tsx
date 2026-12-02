/**
 * The sidebar's icons: the extension's own, always. Since 0.12.0 nothing
 * is read from Toddle's icon module (the page half no longer borrows
 * Toddle's webpack loader): Toddle renamed or reshaped its icons without
 * notice before, and a missing icon is a broken-looking button.
 *
 * The shapes are Mzizi's icon set (mzizi-icons, which is Lucide: ISC
 * licence, lucide.dev), drawn here as fixed shapes, nothing from
 * the page: a 24-unit box, round caps and joins, in currentColor, at
 * Toddle's 1.5 stroke so they sit naturally beside Toddle's own outline
 * icons. One size, 20px (the eye, 16px), which the stylesheet then sets
 * for each button.
 */
import type { ReactNode } from "react";

/** The sidebar's buttons that carry an icon. */
export const ICON_ROLES = [
  "close",
  "profile",
  "message",
  "mail",
  "copy",
  "people",
  "eye",
  "eyeOff",
  /* the sidebar's tabs (issue 171): beside each tab's word, so a tab is
     known at a glance */
  "student",
  "family",
  "timetable",
  "teachers",
  "teaches",
  "lists",
] as const;
export type IconRole = (typeof ICON_ROLES)[number];

const OUTLINE = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/* Lucide's x, contact, message-square-text, mail, copy, users, eye and
   eye-off, and for the tabs user, house, calendar, presentation, book-open
   and list: fixed shapes, nothing from the page. */
const OWN: Record<IconRole, ReactNode> = {
  close: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
  profile: (
    <>
      <path d="M16 2v2" />
      <path d="M7 22v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2" />
      <path d="M8 2v2" />
      <circle cx="12" cy="11" r="3" />
      <rect x="3" y="4" width="18" height="18" rx="2" />
    </>
  ),
  message: (
    <>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      <path d="M13 8H7" />
      <path d="M17 12H7" />
    </>
  ),
  mail: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="14" height="14" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  people: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  eye: (
    <>
      <path
        strokeWidth={2}
        d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"
      />
      <circle strokeWidth={2} cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path
        strokeWidth={2}
        d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"
      />
      <path strokeWidth={2} d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path
        strokeWidth={2}
        d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"
      />
      <path strokeWidth={2} d="m2 2 20 20" />
    </>
  ),
  student: (
    <>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </>
  ),
  family: (
    <>
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </>
  ),
  timetable: (
    <>
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M3 10h18" />
    </>
  ),
  teachers: (
    <>
      <path d="M2 3h20" />
      <path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3" />
      <path d="m7 21 5-5 5 5" />
    </>
  ),
  teaches: (
    <>
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </>
  ),
  lists: (
    <>
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
      <path d="M3 6h.01" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M8 6h13" />
    </>
  ),
};

/** One icon, the extension's own for this role. */
export function Glyph({ role }: { role: IconRole }) {
  const size = role === "eye" || role === "eyeOff" ? "16" : "20";
  return (
    <svg
      {...OUTLINE}
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-tee-icon={`own:${role}`}
    >
      {OWN[role]}
    </svg>
  );
}
