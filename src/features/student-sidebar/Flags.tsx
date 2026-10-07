/**
 * The open student's flags, as a component of its own in the panel: each
 * flag's type, title and text, its links and attached documents (when
 * Toddle gives them), and "Open in Toddle", which brings up Toddle's own
 * student popover, where its flags, links and documents always are.
 *
 * Asked of Toddle afresh each time the panel opens, kept only while it is
 * open: the flags Toddle's server gives this teacher's own session, nothing
 * more (docs/data-schema.md). While the teacher has concealed
 * student flags, the list is concealed like Toddle's (no colour, nothing
 * readable, nothing a pointer or focus brings back); "Show flags", a
 * person's click, shows this student's flags here and in Toddle's own page
 * (their popover, their flag icons, their gradebook row), for them alone,
 * until the panel closes or moves on (src/features/flags/reveal.ts). In
 * its own slot (Part): if it fails, only it says so.
 */
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { log } from "@/lib/observability";
import { cn } from "@/lib/utils";
import { Glyph } from "@/toddle/icons";

import { flagTextBlocks, safeLink, type Inline } from "./logic";
import { Section, useModel, useSidebar } from "./parts";
import type { OpenStudent } from "./StudentView";
import type { Flag } from "./types";

/** What "Open in Toddle" says when Toddle's popover is not on the page. */
export const NOT_HERE =
  "Toddle's own flags open from this student's photo, which isn't on this page.";

/** The flags failed to load, or the component itself failed. */
export function FlagsFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Section title="Flags" className="tee-sb-flagsection">
      <div className="tee-sb-tt-error" role="alert">
        <span>Couldn&apos;t load flags</span>
        <Button
          type="button"
          variant="outline"
          size="toddle-sm"
          className="tee-sb-textbtn tee-sb-retry"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRetry();
          }}
        >
          Retry
        </Button>
      </div>
    </Section>
  );
}

export function StudentFlags({ who }: { who: OpenStudent }) {
  const model = useModel();
  const { flagsConcealed, flagsShownFor } = useSidebar();
  const shown = flagsShownFor === who.id;
  const [note, setNote] = useState("");
  const [round, setRound] = useState(0);
  const [list, setList] = useState<Flag[] | "loading" | "error">("loading");
  useEffect(() => {
    let live = true;
    setList("loading");
    model.data.flags(who.id).then(
      (l) => {
        if (live) setList(l);
      },
      (e: unknown) => {
        if (!live) return;
        log.warn("Couldn't load the student's flags", {
          module: "student-sidebar",
          error: e instanceof Error ? e : new Error(String(e)),
        });
        setList("error");
      },
    );
    return () => {
      live = false;
    };
  }, [who.id, model, round]);

  if (list === "error")
    return <FlagsFailed onRetry={() => setRound((r) => r + 1)} />;
  const concealed = flagsConcealed && !shown;
  return (
    <Section
      title="Flags"
      className="tee-sb-flagsection"
      heading={<OpenInToddle who={who} onNote={setNote} />}
    >
      {note ? (
        <div className="tee-sb-mailnote" role="status" aria-live="polite">
          {note}
        </div>
      ) : null}
      {flagsConcealed && Array.isArray(list) && list.length ? (
        <Button
          type="button"
          variant="outline"
          size="toddle"
          className="tee-sb-flags"
          aria-pressed={shown}
          data-tee-tip={
            shown
              ? "Conceal this student's flags again, here and on the page"
              : "Show this student's flags, here and on the page, for this student only"
          }
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            /* a person's click only: a script's synthetic click shows
               nothing, here or in Toddle's page */
            if (!e.nativeEvent.isTrusted) return;
            model.showFlags(who.id, !shown);
          }}
        >
          <Glyph role={shown ? "eyeOff" : "eye"} />
          <span>{shown ? "Conceal flags" : "Show flags"}</span>
        </Button>
      ) : null}
      <div
        className={cn("tee-sb-flaglist", concealed && "tee-sb-concealed")}
        data-tee-concealed={concealed ? "true" : undefined}
        /* concealed: nothing in it to focus, select or follow either */
        inert={concealed && Array.isArray(list) && list.length > 0}
      >
        {list === "loading" ? (
          <div role="status" aria-label="Loading flags">
            <Skeleton className="tee-sb-skel" />
          </div>
        ) : !list.length ? (
          <div className="tee-sb-muted">No flags</div>
        ) : (
          list.map((f) => <FlagItem key={f.id} flag={f} />)
        )}
      </div>
    </Section>
  );
}

function FlagItem({ flag: f }: { flag: Flag }) {
  const links = (f.attachments ?? [])
    .map((a) => ({ name: a.name, href: safeLink(a.url) }))
    .filter((a) => a.href);
  return (
    <div className="tee-sb-flag">
      <div className="tee-sb-flag-title">
        {f.type ? (
          <Badge variant="secondary" className="tee-sb-badge">
            {f.type}
          </Badge>
        ) : null}
        <span>{f.title || "—"}</span>
      </div>
      {f.description ? (
        <FlagText text={f.description} />
      ) : null}
      {links.length ? (
        <ul className="tee-sb-flag-links">
          {links.map((a, i) => (
            <li key={`${a.href}:${i}`}>
              <a
                className="tee-sb-flag-link"
                href={a.href}
                target="_blank"
                rel="noopener noreferrer"
                title={a.href}
              >
                {a.name || a.href}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** "Open in Toddle": Toddle's own student popover for this student, beside
    their photo on the page, where Toddle shows its flags with their links
    and documents. Only on a person's click. */
function OpenInToddle({
  who,
  onNote,
}: {
  who: OpenStudent;
  onNote: (text: string) => void;
}) {
  const model = useModel();
  return (
    <Button
      type="button"
      variant="outline"
      size="toddle-sm"
      className="tee-sb-textbtn tee-sb-flags-toddle"
      aria-label={`Open ${who.name}'s flags in Toddle`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        /* a person's click only: a script's synthetic click opens nothing */
        if (!e.nativeEvent.isTrusted) return;
        onNote("");
        void model.page
          .popover(who.id)
          .then((ok) => onNote(ok ? "" : NOT_HERE));
      }}
    >
      Open in Toddle
    </Button>
  );
}

/** A flag's text, drawn from its Markdown (logic.ts, flagTextBlocks) as
    elements: nothing in it is ever HTML on Toddle's page. */
function FlagText({ text }: { text: string }) {
  return (
    <div className="tee-sb-muted tee-sb-flag-text">
      {flagTextBlocks(text).map((b, i) => {
        if (b.kind === "h")
          return (
            <p key={i} className="tee-sb-flag-heading">
              <Inlines c={b.c} />
            </p>
          );
        if (b.kind === "p")
          return (
            <p key={i}>
              {b.lines.map((l, j) => (
                <span key={j}>
                  {j ? <br /> : null}
                  <Inlines c={l} />
                </span>
              ))}
            </p>
          );
        const items = b.items.map((it, j) => (
          <li key={j}>
            <Inlines c={it} />
          </li>
        ));
        return b.kind === "ul" ? <ul key={i}>{items}</ul> : <ol key={i}>{items}</ol>;
      })}
    </div>
  );
}

function Inlines({ c }: { c: Inline[] }) {
  return (
    <>
      {c.map((x, i) =>
        x.t === "text" ? (
          <span key={i}>{x.v}</span>
        ) : x.t === "code" ? (
          <code key={i}>{x.v}</code>
        ) : x.t === "strong" ? (
          <strong key={i}>
            <Inlines c={x.c} />
          </strong>
        ) : x.t === "em" ? (
          <em key={i}>
            <Inlines c={x.c} />
          </em>
        ) : (
          <a
            key={i}
            className="tee-sb-flag-link"
            href={x.href}
            target="_blank"
            rel="noopener noreferrer"
            title={x.href}
          >
            <Inlines c={x.c} />
          </a>
        ),
      )}
    </>
  );
}
