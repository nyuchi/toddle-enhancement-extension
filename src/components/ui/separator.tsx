"use client";

/* Installed from api.mzizi.dev/v1/ui/separator (mzizi-dev/mzizi-registry
   4b488a2: components/registry/n2-primitives/separator.tsx, sha256
   d84505d53a30ef4aac9fce67c05c5f6cb65c62b03e7ff7d2a2ee4433c9c36a0a).

   LOCAL CHANGE (Toddle Enhancement Extension), as in switch.tsx: the
   registry's classes key on Base UI's data attributes, and the primitive
   here is Radix's, which sets data-state / data-orientation instead:
   data-horizontal: -> data-[orientation=horizontal]: (2); data-vertical: -> data-[orientation=vertical]: (2). Nothing else differs. */

import * as React from "react";
import { Separator as SeparatorPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";

function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      data-portal="https://mzizi.dev/components/separator"
      decorative={decorative}
      orientation={orientation}
      className={cn(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
        className,
      )}
      {...props}
    />
  );
}

export { Separator };
