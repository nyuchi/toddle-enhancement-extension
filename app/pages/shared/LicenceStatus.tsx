import type { LicenceState } from "@/lib/extension";
import { cn } from "@/lib/utils";

import { statusView } from "./licence-status";

/** The licence, in words: a dot and Licensed or Not licensed, then what that
    means for this key. Announced when it changes. */
export function LicenceStatus({ state }: { state: LicenceState | null }) {
  const v = statusView(state);
  return (
    <div id="status" aria-live="polite" data-slot="licence-status">
      <p className="status-line flex items-center gap-2 font-semibold">
        <span
          aria-hidden="true"
          className={cn(
            "dot size-2 shrink-0 rounded-full",
            v.valid ? "on bg-success" : "off bg-muted-foreground",
          )}
        />
        <span>{v.title}</span>
      </p>
      {v.detail && (
        <p className="mt-2 text-sm text-muted-foreground">
          {v.detail}
          {v.support && (
            <>
              {" "}
              <a
                href={v.support.href}
                className="font-semibold text-link hover:text-link-hover hover:underline"
              >
                {v.support.label}
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
}
