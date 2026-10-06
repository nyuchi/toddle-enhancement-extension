/**
 * The flags eye in Toddle's own student popover: while flags are blurred
 * everywhere, "Show flags" shows this student's clearly here only (they
 * are clear while pointed at, too). Free. Toddle draws the popover afresh
 * for each student, so a reveal never carries over to the next one.
 */
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { createStore, useStore } from "@/lib/store";
import { Glyph, IconsContext, type IconSource } from "@/toddle/icons";
import type { Icons } from "@/toddle/shape";

import { REVEALED } from "./blurring";

/** Toddle's popover and its flags section. */
export const POPOVER_ALERTS =
  '[class*="BasicAccessPoint__popupContainer"] [class*="BasicAccessPoint__accessPopoverRoot"] [class*="StudentAlertsSection__studentAlertsSection"]';

/* no page half to ask: the eye keeps its own glyph */
const NONE = createStore<Icons>(null);

export function PopoverEye({
  alerts,
  icons,
}: {
  alerts: Element;
  icons: IconSource | null;
}) {
  const [shown, setShown] = useState(alerts.classList.contains(REVEALED));
  const known = useStore(icons?.icons ?? NONE);
  useEffect(() => icons?.wantIcons(), [icons]);
  return (
    <IconsContext.Provider value={known}>
      <div className="tee-sb-popover-eye">
        <Button
          type="button"
          variant="outline"
          size="toddle"
          className="tee-sb-flags"
          title={
            shown
              ? "Blur this student's flags again"
              : "Show this student's flags clearly here; they stay blurred everywhere else"
          }
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            alerts.classList.toggle(REVEALED);
            setShown(alerts.classList.contains(REVEALED));
          }}
        >
          <Glyph role={shown ? "eyeOff" : "eye"} />
          <span>{shown ? "Blur flags" : "Show flags"}</span>
        </Button>
      </div>
    </IconsContext.Provider>
  );
}
