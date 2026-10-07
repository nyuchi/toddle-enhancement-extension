import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** A button that reads as a link: it opens a page or another view. Toddle's
    link colour, underlined on hover. */
export function LinkButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="link-button"
      className={cn(
        "cursor-pointer rounded-sm p-0 font-semibold text-link underline-offset-2 hover:text-link-hover hover:underline",
        className,
      )}
      {...props}
    />
  );
}
