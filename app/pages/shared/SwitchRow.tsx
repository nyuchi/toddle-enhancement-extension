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
  onChange,
}: {
  id: string;
  name: string;
  description: string;
  view: SwitchView;
  lockable?: boolean;
  onChange: (on: boolean) => void;
}) {
  const describedBy = lockable ? `${id}-desc ${id}-lock` : `${id}-desc`;
  return (
    <label
      id={`${id}-row`}
      data-slot="menu-switch-row"
      className={cn(
        "flex cursor-pointer items-center gap-3 px-3 py-1.5",
        view.disabled && "cursor-default",
        view.lock && "locked",
      )}
    >
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className="block font-semibold">
          {name}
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
            className="mt-0.5 block text-xs leading-4 font-semibold text-foreground"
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
