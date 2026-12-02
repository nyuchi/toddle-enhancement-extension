import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import type { SwitchView } from "../menu/model";

/**
 * One of the menu's switches: its name and what it does on the left, the
 * switch on the right, the whole row its label. A locked switch says why in
 * words beside it, not only by being grey.
 */
export function SwitchRow({
  id,
  name,
  description,
  view,
  lockable = false,
  badge,
  describedBy: also,
  className,
  onChange,
}: {
  id: string;
  name: string;
  description: string;
  view: SwitchView;
  /** Say "Locked" in a line of its own under the description. */
  lockable?: boolean;
  /** A small tag beside the name, such as "Licence". */
  badge?: string;
  /** Another element that describes this switch, such as a notice that
      says why it is locked. */
  describedBy?: string;
  /** Extra classes on the row, such as a tile's border. */
  className?: string;
  onChange: (on: boolean) => void;
}) {
  const describedBy = [`${id}-desc`, lockable && `${id}-lock`, also]
    .filter(Boolean)
    .join(" ");
  return (
    <label
      id={`${id}-row`}
      data-slot="menu-switch-row"
      className={cn(
        "flex cursor-pointer items-center gap-base px-base py-3.5",
        view.disabled && "cursor-default",
        view.lock && "locked",
        className,
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-xs-plus">
          <span id={`${id}-name`} className="font-semibold">
            {name}
          </span>
          {badge && (
            <Badge
              variant="outline"
              className="h-4 rounded-sm px-1 text-[10px] leading-none font-semibold text-muted-foreground"
            >
              {badge}
            </Badge>
          )}
        </span>
        <span
          id={`${id}-desc`}
          className="block text-xs leading-4 text-muted-foreground"
        >
          {description}
        </span>
        {lockable && (
          <span
            id={`${id}-lock`}
            hidden={!view.lock}
            className="mt-xxs block text-xs leading-4 font-semibold text-foreground"
          >
            {view.lock}
          </span>
        )}
      </span>
      <Switch
        id={id}
        checked={view.checked}
        disabled={view.disabled}
        onCheckedChange={onChange}
        aria-labelledby={`${id}-name`}
        aria-describedby={describedBy}
        className="data-[state=checked]:bg-switch-on"
      />
    </label>
  );
}
