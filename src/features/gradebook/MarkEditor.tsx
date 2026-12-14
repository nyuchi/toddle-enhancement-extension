/**
 * The card for setting one mark, beside the cell that was clicked: pick a
 * level, confirm the change in words, then the result as Toddle has it
 * after a fresh read. In its own closed shadow root; every word of Toddle's
 * (names, levels) is rendered as text.
 */
import { useEffect, useLayoutEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { type Store, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

import { type Target, levelName } from "./edit";
import type { Level } from "./parse";

export type EditPhase =
  | { kind: "pick" }
  | { kind: "confirm"; level: Level }
  | { kind: "saving"; level: Level }
  | { kind: "saved"; level: Level }
  | { kind: "failed"; message: string };

export interface EditView {
  target: Target;
  phase: EditPhase;
  /** the cell, in the window's coordinates */
  left: number;
  top: number;
  bottom: number;
}

export interface EditActions {
  pick: (level: Level) => void;
  back: () => void;
  save: () => void;
  close: () => void;
}

export function MarkEditor({
  store,
  actions,
}: {
  store: Store<EditView | null>;
  actions: EditActions;
}) {
  const view = useStore(store);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !view) return;
    el.style.left =
      Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, view.left)) +
      "px";
    let y = view.bottom + 6;
    if (y + el.offsetHeight > window.innerHeight - 8)
      y = Math.max(8, view.top - el.offsetHeight - 6);
    el.style.top = y + "px";
  }, [view]);
  useEffect(() => {
    if (!view) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && view.phase.kind !== "saving") actions.close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [view, actions]);
  if (!view) return null;
  const { target: t, phase } = view;
  const now = levelName(t, t.current);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={"Set " + t.code + " for " + t.student}
      data-slot="gradebook-mark-editor"
      className="gbx-edit fixed flex w-[280px] flex-col gap-2 rounded-md border border-border bg-background p-4 text-[12px] leading-snug text-foreground shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{t.student}</div>
          <div className="truncate text-muted-foreground" title={t.label}>
            {t.code}
            {t.label && t.label !== t.code ? " · " + t.label : ""}
          </div>
        </div>
        {phase.kind !== "saving" && (
          <Button
            variant="outline"
            size="toddle-icon"
            className="shrink-0"
            aria-label="Close"
            onClick={actions.close}
          >
            ×
          </Button>
        )}
      </div>

      {phase.kind === "pick" && (
        <>
          <div className="text-muted-foreground">Now: {now}</div>
          <div
            className="flex flex-wrap gap-2.5"
            role="group"
            aria-label="Levels"
          >
            {t.edit.levels.map((l) => (
              <Button
                key={l.id}
                variant={l.id === t.current ? "default" : "outline"}
                size="toddle-sm"
                className={cn("px-2 text-[12px]")}
                title={l.label}
                aria-pressed={l.id === t.current}
                disabled={l.id === t.current}
                data-gbx-level={l.id}
                onClick={() => actions.pick(l)}
              >
                {l.text || l.label}
              </Button>
            ))}
          </div>
        </>
      )}

      {phase.kind === "confirm" && (
        <>
          <p className="m-0" data-slot="gradebook-mark-confirm">
            Change {t.student}'s {t.code} from <b>{now}</b> to{" "}
            <b>{phase.level.label}</b> in Toddle?
          </p>
          <div className="flex justify-end gap-2.5">
            <Button variant="outline" size="toddle-sm" onClick={actions.back}>
              Back
            </Button>
            <Button size="toddle-sm" data-gbx-save="" onClick={actions.save}>
              Save to Toddle
            </Button>
          </div>
        </>
      )}

      {phase.kind === "saving" && (
        <p className="m-0" role="status">
          Saving {phase.level.label} to Toddle, then checking it…
        </p>
      )}

      {phase.kind === "saved" && (
        <>
          <p className="m-0" role="status" data-slot="gradebook-mark-saved">
            ✓ Saved and checked: Toddle now has <b>{phase.level.label}</b>.
          </p>
          <p className="m-0 text-muted-foreground">
            Toddle's own columns show it after the page reloads.
          </p>
        </>
      )}

      {phase.kind === "failed" && (
        <p className="m-0" role="alert" data-slot="gradebook-mark-failed">
          {phase.message}
        </p>
      )}
    </div>
  );
}
