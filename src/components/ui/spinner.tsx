/* Installed from api.mzizi.dev/v1/ui/spinner (mzizi-dev/mzizi-registry
   4b488a2: components/registry/n2-primitives/spinner.tsx, sha256
   eae79d2133d9ae33bef3b0ab4d11628f27fae029627a0dfd369bca6a56ee1ca0). */

import { cn } from "@/lib/utils";
import { Loader2Icon } from "@/lib/icons";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon
      role="status"
      aria-label="Loading"
      data-slot="spinner"
      data-portal="https://mzizi.dev/components/spinner"
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
