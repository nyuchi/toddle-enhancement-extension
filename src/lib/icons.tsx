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
