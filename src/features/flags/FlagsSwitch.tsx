/**
 * The flag visibility switch in Toddle's top bar, beside its own icons: a
 * flag while student flags are shown, the flag with a slash while they are
 * concealed. The extension's one icon button, Mzizi's (owner, 11 December
 * 2026: "We use Mzizi now purely"), even in Toddle's own bar. Pressed
 * means shown.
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
      /* the icon-button standard (e2e/spacing.mjs holds it there) */
      variant="outline"
      size="toddle-icon"
      /* one name, the setting's; pressed says whether flags are shown */
      aria-label={SWITCH_NAME}
      aria-pressed={shown}
      title={tip}
      className={cn("cursor-pointer", !shown && "gbx-flags-off")}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
    >
      <FlagIcon aria-hidden="true" focusable="false" />
    </Button>
  );
}
