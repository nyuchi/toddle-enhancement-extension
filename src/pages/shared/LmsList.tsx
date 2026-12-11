/**
 * Settings, General, Learning platforms: every LMS the extension works on
 * (src/lms/adapters.json), where, and whether Chrome lets it run there now.
 * One extension for all of them, so a school on two LMSs installs one thing.
 */
import { useEffect, useState } from "react";

import { hasHosts } from "@/lib/extension";
import { ADAPTERS } from "@/lms/active";
import type { LmsAdapter } from "@/lms/adapter";

export interface LmsRow {
  readonly id: string;
  readonly name: string;
  /** Where, as people read an address: the hosts' names. */
  readonly where: string;
  readonly hosts: readonly string[];
}

/** One row per LMS, in the adapters' order. Pure. */
export function lmsRows(adapters: readonly LmsAdapter[]): LmsRow[] {
  return adapters.map((a) => ({
    id: a.id,
    name: a.name,
    where: a.hosts
      .map((h) => h.replace(/^[^:]+:\/\//, "").replace(/\/.*$/, ""))
      .join(", "),
    hosts: a.hosts,
  }));
}

/** What a row says of an LMS, by whether Chrome grants its hosts. Pure. */
export function lmsState(granted: boolean | undefined): string {
  if (granted === undefined) return "Checking…";
  return granted ? "On" : "Off: allow it in Chrome's site access";
}

export function LmsList() {
  const rows = lmsRows(ADAPTERS);
  const [granted, setGranted] = useState<Record<string, boolean>>({});
  useEffect(() => {
    /* the adapters are fixed for the build: asked once */
    for (const r of lmsRows(ADAPTERS))
      void hasHosts([...r.hosts]).then(
        (on) => setGranted((g) => ({ ...g, [r.id]: on })),
        () => setGranted((g) => ({ ...g, [r.id]: false })),
      );
  }, []);
  return (
    <div className="flex max-w-prose flex-col gap-md text-sm">
      <p className="text-muted-foreground">
        One extension works on every learning platform below, so a school on
        more than one installs it once. On each, it uses the same switches.
      </p>
      <ul
        id="lms-list"
        className="divide-y divide-border-subtle rounded-[var(--r-card)] border border-border-subtle bg-card"
      >
        {rows.map((r) => (
          <li
            key={r.id}
            data-lms={r.id}
            className="flex items-center justify-between gap-md px-base py-3.5"
          >
            <span>
              <span className="block font-semibold">{r.name}</span>
              <span className="block text-muted-foreground">{r.where}</span>
            </span>
            <span className="text-muted-foreground">
              {lmsState(granted[r.id])}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
