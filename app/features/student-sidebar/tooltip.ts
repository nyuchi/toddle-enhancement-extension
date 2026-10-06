/**
 * Tooltips on the sidebar's icon buttons: quick on hover, at once on
 * keyboard focus, in Toddle's look. The browser's own `title` tooltip
 * shows only after a second's hover, unstyled, and never on focus.
 *
 * The text is the control's `data-tee-tip`, else its aria-label. The
 * aria-label stays the control's accessible name, so the tooltip is
 * aria-hidden, and its words come through CSS (attr(data-tip)), never as
 * text: nothing reading the panel meets a name twice. One tooltip element,
 * inside the panel (so it takes the panel's tokens), position: fixed so
 * the panel cannot clip it.
 */
import { useEffect, type RefObject } from "react";

const DELAY = 300; // hover only; keyboard focus shows at once
const TIPPED = "[data-tee-tip], .tee-sb-iconbtn";

/** Where the tooltip goes: above the control, centred on it; below when
    there is no room above; kept 8px inside the window. Pure. */
export function placeTip(
  r: { top: number; bottom: number; left: number; width: number },
  tip: { width: number; height: number },
  windowWidth: number,
): { left: number; top: number; side: "above" | "below" } {
  const gap = 8;
  let top = r.top - tip.height - gap;
  const below = top < gap;
  if (below) top = r.bottom + gap;
  let left = r.left + r.width / 2 - tip.width / 2;
  left = Math.max(gap, Math.min(left, windowWidth - tip.width - gap));
  return {
    left: Math.round(left),
    top: Math.round(top),
    side: below ? "below" : "above",
  };
}

export function useTooltips(
  panelRef: RefObject<HTMLElement | null>,
  tipRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const panel = panelRef.current;
    const tip = tipRef.current;
    if (!panel || !tip) return;
    let tipFor: Element | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const textOf = (n: Element) =>
      n.getAttribute("data-tee-tip") || n.getAttribute("aria-label") || "";
    const targetOf = (n: EventTarget | null) =>
      n instanceof Element ? n.closest(TIPPED) : null;

    function hide() {
      if (timer) clearTimeout(timer);
      timer = null;
      tipFor = null;
      tip!.classList.remove("tee-sb-tip-on");
    }
    function show(node: Element) {
      if (timer) clearTimeout(timer);
      timer = null;
      const text = textOf(node);
      if (!text || !node.isConnected || !panel!.contains(node)) return hide();
      tip!.setAttribute("data-tip", text);
      tipFor = node;
      tip!.style.left = "0px";
      tip!.style.top = "0px";
      const at = placeTip(
        node.getBoundingClientRect(),
        { width: tip!.offsetWidth, height: tip!.offsetHeight },
        window.innerWidth,
      );
      tip!.style.left = `${at.left}px`;
      tip!.style.top = `${at.top}px`;
      tip!.setAttribute("data-side", at.side);
      tip!.classList.add("tee-sb-tip-on");
    }

    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const t = targetOf(e.target);
      if (!t || t === tipFor) return;
      hide();
      tipFor = t;
      timer = setTimeout(() => {
        if (tipFor === t) show(t);
      }, DELAY);
    };
    const out = (e: PointerEvent) => {
      const t = targetOf(e.target);
      if (!t || t !== tipFor) return;
      /* still inside the same control: its glyph, its label */
      if (e.relatedTarget instanceof Node && t.contains(e.relatedTarget))
        return;
      hide();
    };
    const focusIn = (e: FocusEvent) => {
      const t = targetOf(e.target);
      if (!t) return;
      /* keyboard focus only: a tooltip popping up under the pointer at the
         moment of a click is noise */
      let keyboard = false;
      try {
        keyboard = t.matches(":focus-visible");
      } catch {
        keyboard = false;
      }
      if (keyboard) show(t);
    };
    const focusOut = (e: FocusEvent) => {
      if (targetOf(e.target) === tipFor) hide();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };

    panel.addEventListener("pointerover", over, true);
    panel.addEventListener("pointerout", out, true);
    panel.addEventListener("focusin", focusIn, true);
    panel.addEventListener("focusout", focusOut, true);
    /* anything that moves the control out from under the tooltip */
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("scroll", hide, true);
    panel.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", key, true);
    return () => {
      hide();
      panel.removeEventListener("pointerover", over, true);
      panel.removeEventListener("pointerout", out, true);
      panel.removeEventListener("focusin", focusIn, true);
      panel.removeEventListener("focusout", focusOut, true);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("scroll", hide, true);
      panel.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", key, true);
    };
  }, [panelRef, tipRef]);
}
