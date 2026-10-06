/**
 * The sidebar's icons: Toddle's own where the page has them (shape.ts),
 * drawn by React from checked shapes; else the sidebar's own outline
 * glyphs in Toddle's style, below. One size, 20px (the eye, 16px), which
 * the stylesheet then sets for each button.
 */
import {
  createContext,
  createElement,
  useContext,
  type ReactNode,
} from "react";

import type { Store } from "@/lib/store";

import type { IconRole, Icons, Shape } from "./shape";

/** Toddle's icons, once the page half has found them. */
export const IconsContext = createContext<Icons>(null);

/** Where Toddle's icons come from: the student sidebar's page half
    (features/student-sidebar/page.ts), which reads Toddle's icon module. */
export interface IconSource {
  readonly icons: Store<Icons>;
  /** Ask for them, unless they are known or will not come. */
  wantIcons(): void;
}

function drawn(shape: Shape, key?: number): ReactNode {
  return createElement(
    shape.tag,
    { ...shape.attrs, key },
    ...shape.children.map((c, i) => drawn(c, i)),
  );
}

const OUTLINE = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/* The sidebar's own glyphs: fixed shapes, nothing from the page. */
const OWN: Record<IconRole, ReactNode> = {
  profile: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="11" r="2.5" />
      <path d="M5.5 17c.6-1.8 2-2.8 3.5-2.8s2.9 1 3.5 2.8" />
      <path d="M15 10h3M15 13.5h3" />
    </>
  ),
  message: (
    <>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  people: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19c.7-3 2.9-4.8 5.5-4.8s4.8 1.8 5.5 4.8" />
      <path d="M15.5 6a3 3 0 0 1 0 5.4M17.5 14.6c1.6.6 2.6 2.2 3 4.4" />
    </>
  ),
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="M4 7l8 6 8-6" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  eye: (
    <>
      <path strokeWidth={2} d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <circle strokeWidth={2} cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <path
      strokeWidth={2}
      d="M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a18 18 0 0 1-3.2 4M6.6 6.6C3.4 8.6 1 12 1 12s4 7 11 7a10.8 10.8 0 0 0 5.4-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2"
    />
  ),
};

/** One icon: Toddle's for this role when the page has it, else ours. */
export function Glyph({ role }: { role: IconRole }) {
  const icons = useContext(IconsContext);
  const size = role === "eye" || role === "eyeOff" ? "16" : "20";
  const toddle = icons?.[role];
  if (toddle) {
    const { width: _w, height: _h, ...attrs } = toddle.shape.attrs;
    return createElement(
      "svg",
      {
        ...attrs,
        width: size,
        height: size,
        fill: attrs["fill"] ?? "currentColor",
        "aria-hidden": "true",
        focusable: "false",
        "data-tee-icon": `toddle:${toddle.name}`,
      },
      ...toddle.shape.children.map((c, i) => drawn(c, i)),
    );
  }
  return (
    <svg
      {...OUTLINE}
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      {OWN[role]}
    </svg>
  );
}
