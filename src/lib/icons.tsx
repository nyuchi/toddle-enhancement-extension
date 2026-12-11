/**
 * The few icons the extension's own components draw, as React components
 * (Mzizi's primitives import them from here). Outline, 24-unit box, drawn in
 * currentColor, like Toddle's.
 */
import type { SVGProps } from "react";

export function ChevronDownIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function CheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

export function Loader2Icon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

/** The sidebar's open and close button (components/ui/sidebar.tsx). */
export function PanelLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18" />
    </svg>
  );
}

/** A close button's cross (components/ui/sheet.tsx). */
export function XIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

/* The settings sidebar's section icons (pages/options/SettingsPage.tsx),
   one beside each row, as in shadcn's sidebar-07. */
function outline(props: SVGProps<SVGSVGElement>, d: string[]) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {d.map((p) => (
        <path key={p} d={p} />
      ))}
    </svg>
  );
}

/** General: three sliders. */
export function SlidersIcon(props: SVGProps<SVGSVGElement>) {
  return outline(props, [
    "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1",
    "M15 4v4M9 10v4M17 16v4",
  ]);
}

/** Features: a puzzle piece. */
export function PuzzleIcon(props: SVGProps<SVGSVGElement>) {
  return outline(props, [
    "M10 4a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v4h-4v-2a2 2 0 1 0-4 0v2H6v-4h2a2 2 0 1 0 0-4H6V6h4z",
  ]);
}

/** Toddle compatibility: a shield with a tick. */
export function ShieldCheckIcon(props: SVGProps<SVGSVGElement>) {
  return outline(props, [
    "M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z",
    "M9 12l2 2 4-4",
  ]);
}

/** About: an i in a circle. */
export function InfoIcon(props: SVGProps<SVGSVGElement>) {
  return outline(props, [
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
    "M12 11v5M12 8h.01",
  ]);
}
