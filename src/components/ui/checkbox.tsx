"use client";

/* Installed from api.mzizi.dev/v1/ui/checkbox (mzizi-dev/mzizi-registry
   4b488a2: components/registry/n2-primitives/checkbox.tsx, sha256
   85ce1ecd8eaeebbcce42b45e50dfbeb0ff884e9ab725b1d66ec20a44293a0f2a).

   LOCAL CHANGE (Toddle Enhancement Extension), the one difference from
   Mzizi's registry copy, as in switch.tsx: its classes key on data-checked,
   which Base UI sets and Radix does not. Radix's Checkbox (the one this file
   renders) sets data-state="checked" | "unchecked", so every data-checked:
   here is data-[state=checked]:. Tested in checkbox.test.tsx. */

import * as React from "react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";
import { CheckIcon } from "@/lib/icons";

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      data-portal="https://mzizi.dev/components/checkbox"
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-[var(--radius-sm,7px)] border border-input transition-shadow outline-none group-has-disabled/field:opacity-50 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:data-[state=checked]:bg-primary",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <CheckIcon />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
