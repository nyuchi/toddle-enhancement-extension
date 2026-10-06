/**
 * The gradebook's one tooltip: a cell's level, descriptor and submission
 * status, a column's full criterion. Fixed to the window, below what it is
 * about, or above when there is no room below. Drawn in its own closed
 * shadow root; its text is Toddle's, rendered as text.
 */
import { useLayoutEffect, useRef } from "react";

import { type Store, useStore } from "@/lib/store";

export interface Tip {
  text: string;
  /** where it goes: left edge, and the top and bottom of what it is about */
  left: number;
  top: number;
  bottom: number;
}

export function Tooltip({ store }: { store: Store<Tip | null> }) {
  const tip = useStore(store);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !tip) return;
    el.style.left =
      Math.max(8, Math.min(window.innerWidth - 330, tip.left)) + "px";
    let y = tip.bottom + 8;
    if (y + el.offsetHeight > window.innerHeight - 8)
      y = Math.max(8, tip.top - el.offsetHeight - 8);
    el.style.top = y + "px";
  }, [tip]);
  if (!tip) return null;
  return (
    <div
      ref={ref}
      role="tooltip"
      data-slot="gradebook-tooltip"
      className="gbx-tip pointer-events-none fixed max-w-[320px] rounded-md bg-foreground px-[11px] py-[9px] text-[11px] leading-normal whitespace-pre-wrap text-background shadow-lg"
    >
      {tip.text}
    </div>
  );
}
