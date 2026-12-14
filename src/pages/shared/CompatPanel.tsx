/**
 * Toddle compatibility, on the licence page: per feature, whether it works
 * with Toddle's page as it is now (green), works with less (amber) or has
 * paused because Toddle changed something it needs (red), and when it was
 * last checked. "Copy report" puts the report on the clipboard; "Send
 * report" sends it through the feedback form; the opt-in sends one
 * automatically when something changes (src/pages/shared/compat.ts).
 *
 * And CompatLine: the same in one line, for the toolbar menu.
 */
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { COMPAT_KEY, type CompatRecord } from "@/toddle/compat/record";
import type { FeatureId } from "@/toddle/contract";
import { type Level, featureHealth, summary } from "@/toddle/compat/report";

import { LinkButton } from "./LinkButton";
import {
  AUTO_KEY,
  type Stored,
  autoSend,
  loadStored,
  reportFor,
  sendReport,
  setAuto,
} from "./compat";

const DOT: Record<Level, string> = {
  green: "bg-success",
  amber: "bg-warning",
  red: "bg-destructive",
  grey: "bg-muted-foreground",
};
const WORD: Record<Level, string> = {
  green: "Working",
  amber: "Working, Toddle changed something",
  red: "Paused: Toddle changed",
  grey: "Not checked yet",
};
/** When a feature not checked yet will be: by itself on any Toddle page
    (src/toddle/compat/selfcheck.ts), or when its page is open. */
const WHEN_CHECKED: Record<FeatureId, string> = {
  gradebook: "checked when a gradebook opens",
  attendance: "checked by itself on your next Toddle page",
  sidebar: "checked by itself on your next Toddle page",
  flags: "checked when a page with student flags opens",
  home: "checked on Toddle's home page",
};

/** What is stored, kept up to date as Toddle tabs check. */
function useCompat(): Stored | null {
  const [s, setS] = useState<Stored | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void loadStored().then((x) => live && setS(x));
    load();
    const changed = (c: Record<string, unknown>, area: string) => {
      if (area === "local" && (c[COMPAT_KEY] || c[AUTO_KEY])) load();
    };
    try {
      chrome.storage.onChanged.addListener(changed);
    } catch {
      /* no storage events (a test) */
    }
    return () => {
      live = false;
      try {
        chrome.storage.onChanged.removeListener(changed);
      } catch {
        /* as above */
      }
    };
  }, []);
  return s;
}

/** When, in words a teacher reads. */
function when(ms: number): string {
  if (!ms) return "never";
  return new Date(ms).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function CompatPanel({ version }: { version: string }) {
  const s = useCompat();
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);

  /* An opted-in teacher's report goes when this page opens, if one is due. */
  useEffect(() => {
    void autoSend(version);
  }, [version]);

  const record: CompatRecord = s?.record ?? { v: 1, at: 0, checks: {} };
  const health = featureHealth(record);

  const copy = () => {
    /* a person's click only: a script cannot write the clipboard */
    void navigator.clipboard?.writeText(reportFor(record, version)).then(
      () => setStatus("Report copied. Paste it into an email to support."),
      () => setStatus("Could not copy. Your browser blocked the clipboard."),
    );
  };
  const send = async () => {
    if (sending) return;
    setSending(true);
    setStatus("Sending the report…");
    const r = await sendReport(record, version);
    setSending(false);
    setStatus(r.ok ? "Report sent to Nyuchi Learning. Thank you." : r.message);
  };

  return (
    <div className="flex flex-col gap-md text-sm">
      <p className="max-w-prose text-muted-foreground">
        Toddle changes its pages without notice. The extension checks, while you
        use Toddle, that each feature still finds what it needs. A feature that
        does not pauses rather than showing anything broken.
      </p>
      <ul
        id="compat-features"
        className="divide-y divide-border-subtle rounded-[var(--r-card)] border border-border-subtle"
      >
        {health.map((f) => (
          <li
            key={f.id}
            id={`compat-${f.id}`}
            data-level={f.level}
            className="flex items-start gap-sm px-base py-3.5"
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-1.5 size-2 shrink-0 rounded-full",
                DOT[f.level],
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{f.title}</span>
              <span className="block text-xs text-muted-foreground">
                {f.checkedAt
                  ? `${WORD[f.level]} · last checked ${when(f.checkedAt)}`
                  : `${WORD[f.level]}: ${WHEN_CHECKED[f.id]}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-md">
        <Button id="compat-copy" variant="outline" size="sm" onClick={copy}>
          Copy report
        </Button>
        <Button
          id="compat-send"
          size="sm"
          disabled={sending}
          onClick={() => void send()}
        >
          {sending ? "Sending…" : "Send report"}
        </Button>
      </div>
      <label
        id="compat-auto-row"
        className="flex cursor-pointer items-start gap-base rounded-[var(--r-card)] border border-border-subtle p-base"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            Automatically send compatibility reports
          </span>
          <span
            id="compat-auto-desc"
            className="block text-xs text-muted-foreground"
          >
            Sends only what changed in Toddle&apos;s page structure, never
            student data: no names, emails, marks, comments or ids. Off unless
            you switch it on.
          </span>
        </span>
        <Switch
          id="compat-auto"
          checked={!!s?.auto}
          aria-describedby="compat-auto-desc"
          onCheckedChange={(on) => void setAuto(on)}
        />
      </label>
      <p
        id="compat-status"
        role="status"
        aria-live="polite"
        className="text-xs"
      >
        {status}
      </p>
    </div>
  );
}

/** One line for the toolbar menu: how Toddle compatibility stands. */
export function CompatLine({
  version,
  onDetails,
}: {
  version: string;
  onDetails: () => void;
}) {
  const s = useCompat();
  useEffect(() => {
    void autoSend(version);
  }, [version]);
  const line = summary(s?.record ?? { v: 1, at: 0, checks: {} });
  return (
    <p
      id="compat-line"
      data-level={line.level}
      className="flex items-start gap-sm text-xs leading-4 text-muted-foreground"
    >
      <span
        aria-hidden="true"
        className={cn("mt-1 size-2 shrink-0 rounded-full", DOT[line.level])}
      />
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-foreground">
          Toddle compatibility:
        </span>{" "}
        <span id="compat-line-text">{line.text}</span>{" "}
        <LinkButton id="compat-details" onClick={onDetails}>
          Details
        </LinkButton>
      </span>
    </p>
  );
}
