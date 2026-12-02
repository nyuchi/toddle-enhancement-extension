/**
 * The flag visibility switch in Toddle's top bar, beside its own icons: a
 * flag while student flags are shown, the flag with a slash while they are
 * concealed. Toddle's header button look (28px, 8px corners, its focus
 * ring), on Mzizi's Button. Pressed means shown.
 */
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* A flag and a slash, on a 100-unit box like Toddle's own icons. */
const FLAG_PATH =
  "M21 8.5a3.5 3.5 0 0 1 3.5 3.5v2.2c5.9-3 12.3-3.4 19.4-.7 6.3 2.4 11.9 2.4 18.6-.6l6.9-3.1A3.5 3.5 0 0 1 74.3 13v40.5a3.5 3.5 0 0 1-2.1 3.2l-7.3 3.3c-8.4 3.8-16 3.8-23.9.8-6.3-2.4-11.6-2.2-16.5.9V88a3.5 3.5 0 1 1-7 0V12A3.5 3.5 0 0 1 21 8.5m3.5 14.1v30.6c6.3-2.8 12.9-2.8 19.6-.2 6.2 2.4 11.9 2.4 18.2-.4l5-2.3V18.4l-2 .9c-8.4 3.8-16 3.8-23.9.8-6.3-2.4-11.6-2.2-16.9.5";
const SLASH_PATH =
  "M12.3 16.7a3.5 3.5 0 0 1 4.9-.4l69 58a3.5 3.5 0 1 1-4.5 5.4l-69-58a3.5 3.5 0 0 1-.4-5";

/** The switch's name: the setting, in either state. */
export const SWITCH_NAME = "Show student flags";

export function FlagsSwitch({
  shown,
  onToggle,
}: {
  shown: boolean;
  onToggle: () => void;
}) {
  const tip = shown
    ? "Student flags are shown. Click to conceal them for a shared screen."
    : "Student flags are concealed. Click to show them.";
  return (
    <Button
      id="gbx-flags-toggle"
      data-gbx="flags-toggle"
      /* in Toddle's own top bar, drawn as Toddle draws that bar's icons
         (the one exception to the icon-button standard: e2e/spacing.mjs) */
      data-tee-toddle-bar=""
      variant="ghost"
      size="toddle-icon"
      /* one name, the setting's; pressed says whether flags are shown */
      aria-label={SWITCH_NAME}
      aria-pressed={shown}
      title={tip}
      className={cn(
        /* Toddle's header icon: the colour Toddle draws its own in (read
           from its help icon, index.tsx), a faint tint of it on hover (the
           header may be light or dark), never a filled box */
        /* Toddle's own header button size, measured (index.tsx headerLook) */
        "size-[var(--tee-header-btn,28px)] cursor-pointer rounded-lg p-0 text-[color:var(--tee-header-icon,var(--tee-live-icon-primary,currentColor))] hover:bg-[color-mix(in_srgb,currentColor_12%,transparent)] hover:text-[color:var(--tee-header-icon,var(--tee-live-icon-primary,currentColor))]",
        !shown && "gbx-flags-off",
      )}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
    >
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
        /* Toddle's own header icon size, measured; never faded */
        className="size-[var(--tee-header-glyph,20px)] fill-current"
      >
        <path fillRule="evenodd" d={FLAG_PATH} />
        {!shown && <path className="gbx-flag-slash" d={SLASH_PATH} />}
      </svg>
    </Button>
  );
}
