/**
 * Settings, General, Learning platforms: every LMS the extension works on
 * (src/lms/adapters.json), where, and whether Chrome lets it run there now.
 * One extension for all of them, so a school on two LMSs installs one thing.
 *
 * An LMS whose hosts every install has (Toddle) is on wherever Chrome's
 * site access allows it. One whose hosts are optional (Google Classroom)
 * is the teacher's to turn on: Turn on asks Chrome, which asks the
 * teacher; Turn off gives the hosts back. The worker registers or removes
 * that LMS's content script as Chrome grants or takes back its hosts
 * (src/background/lms-scripts.ts).
 */
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  hasHosts,
  removeHosts,
  requestHosts,
  requiredHosts,
} from "@/lib/extension";
import { ADAPTERS } from "@/lms/active";
import type { LmsAdapter } from "@/lms/adapter";

export interface LmsRow {
  readonly id: string;
  readonly name: string;
  /** Where, as people read an address: the hosts' names. */
  readonly where: string;
  readonly hosts: readonly string[];
  /** Its hosts are optional: the teacher turns it on. */
  readonly optional: boolean;
}

/** One row per LMS, in the adapters' order. Pure. */
export function lmsRows(
  adapters: readonly LmsAdapter[],
  required: readonly string[] = [],
): LmsRow[] {
  return adapters.map((a) => ({
    id: a.id,
    name: a.name,
    where: a.hosts
      .map((h) => h.replace(/^[^:]+:\/\//, "").replace(/\/.*$/, ""))
      .join(", "),
    hosts: a.hosts,
    optional: a.hosts.some((h) => !required.includes(h)),
  }));
}

/** What a row says of an LMS, by whether Chrome grants its hosts. Pure. */
export function lmsState(
  granted: boolean | undefined,
  optional = false,
): string {
  if (granted === undefined) return "Checking…";
  if (granted) return "On";
  return optional ? "Off" : "Off: allow it in Chrome's site access";
}

export function LmsList() {
  const [rows] = useState(() => lmsRows(ADAPTERS, requiredHosts()));
  const [granted, setGranted] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const check = (r: LmsRow) =>
    hasHosts([...r.hosts]).then(
      (on) => setGranted((g) => ({ ...g, [r.id]: on })),
      () => setGranted((g) => ({ ...g, [r.id]: false })),
    );
  useEffect(() => {
    for (const r of rows) void check(r);
  }, [rows]);
  async function turn(r: LmsRow, on: boolean) {
    setBusy(r.id);
    try {
      /* on the teacher's click: Chrome asks them before it grants */
      await (on ? requestHosts([...r.hosts]) : removeHosts([...r.hosts]));
    } catch {
      /* refused or closed: the row says what Chrome now grants */
    } finally {
      await check(r);
      setBusy(null);
    }
  }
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
            <span className="flex items-center gap-md">
              <span className="text-muted-foreground">
                {lmsState(granted[r.id], r.optional)}
              </span>
              {r.optional && granted[r.id] !== undefined && (
                <Button
                  variant="outline"
                  size="toddle"
                  data-lms-turn={granted[r.id] ? "off" : "on"}
                  disabled={busy === r.id}
                  onClick={() => void turn(r, !granted[r.id])}
                >
                  {granted[r.id] ? "Turn off" : "Turn on"}
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {rows.some((r) => r.optional) && (
        <p className="text-muted-foreground">
          Turning on Google Classroom lets the extension run on
          classroom.google.com. The first time you open a class list there,
          Google asks you to sign in and to let the extension read your classes
          and their students. Nothing is kept or sent anywhere else.
        </p>
      )}
    </div>
  );
}
