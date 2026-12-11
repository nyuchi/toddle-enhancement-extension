/**
 * The flag visibility switch in Toddle's top bar, beside its own icons: a
 * flag while student flags are shown, the flag with a slash while they are
 * concealed. Toddle's header button look (28px, 8px corners, its focus
 * ring), on Mzizi's Button. Pressed means shown.
 */
import { Button } from "@/components/ui/button";
import { Flag, FlagOff } from "@/lib/icons";
import { cn } from "@/lib/utils";

/* A flag, and the flag struck through while flags are hidden: Mzizi's
   icons (@/lib/icons, Lucide), not hand-drawn ones (owner, 11 December
   2026). */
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
  const FlagIcon = shown ? Flag : FlagOff;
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
      <FlagIcon
        aria-hidden="true"
        focusable="false"
        /* Toddle's own header icon size, measured; never faded */
        className="size-[var(--tee-header-glyph,20px)]"
      />
    </Button>
  );
}
