/**
 * The column editor (issue 208): one expanded column, every student in it,
 * a grade for each, then Save. Opened by a click on a cell of one of the
 * extension's columns while the teacher's "Edit grades" switch is on.
 *
 * A rubric, checklist or single-point column is a drop-down of its own
 * levels, as Toddle's own gradebook lists them (their names, abbreviations
 * and grade-scale colours come from the assessment); a score is a number.
 * Nothing is saved until the teacher presses Save and confirms the
 * summary; after a save, Undo puts back what the column had.
 *
 * Every text here is Toddle's (names, levels) or the extension's own words.
 */
import { type KeyboardEvent, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { XIcon } from "@/lib/icons";

import { shown, validValue } from "./edit";
import type { Column, Student } from "./parse";
import type { Store } from "@/lib/store";
import type { CellBox } from "@/toddle/gradebook/bridge";
import { useStore } from "@/lib/store";

export type EditorPhase = "edit" | "confirm" | "saving" | "saved" | "failed";

export interface EditorState {
  /** the assessment, its title, and the column open */
  aid: string;
  title: string;
  group: string;
  col: Column;
  students: Student[];
  /** each student's new value ("" clears), as typed */
  pending: Record<string, string>;
  /** the student to start at */
  focus: string;
  /** why this column cannot be saved here, if it cannot */
  blocked: string | null;
  phase: EditorPhase;
  /** after a save: how many, and what failed */
  saved: number;
  failed: number;
  /** the last save can be undone */
  canUndo: boolean;
  /** why the last Save wrote nothing (issue 210): Toddle's grades changed
      since the column was read, or could not be read again */
  notice?: string | null;
  /** The cell being edited in the grid itself (issue 214): whose, where it
      is on screen, and its value before (Escape puts it back). */
  cell: {
    email: string;
    box: CellBox;
    before: string | undefined;
  } | null;
}

export interface EditorActions {
  set: (email: string, value: string) => void;
  review: () => void;
  back: () => void;
  confirm: () => void;
  discard: () => void;
  undo: () => void;
  close: () => void;
  /** The cell editor: done with this cell (keep what was set), put the
      cell back as it was, or keep it and move to the student above or
      below. */
  cellDone: () => void;
  cellCancel: () => void;
  cellMove: (dir: 1 | -1) => void;
}

const name = (s: Student) =>
  [s.last, s.first].filter(Boolean).join(", ") || s.email;

/** The students with a change, and what it is: for the summary. Pure. */
export function changesOf(
  st: Pick<EditorState, "col" | "pending" | "students">,
): { student: Student; from: string; to: string }[] {
  const edit = st.col.edit;
  if (!edit) return [];
  const out: { student: Student; from: string; to: string }[] = [];
  for (const s of st.students) {
    if (!Object.hasOwn(st.pending, s.email)) continue;
    const to = st.pending[s.email]!;
    const was = st.col.raw?.[s.email] ?? "";
    if (to === was || !validValue(edit, to)) continue;
    out.push({ student: s, from: shown(edit, was), to: shown(edit, to) });
  }
  return out;
}

function Cell({
  st,
  s,
  act,
  autoFocus,
  index,
}: {
  st: EditorState;
  s: Student;
  act: EditorActions;
  autoFocus: boolean;
  index: number;
}) {
  const edit = st.col.edit!;
  const was = st.col.raw?.[s.email] ?? "";
  const value = Object.hasOwn(st.pending, s.email) ? st.pending[s.email]! : was;
  const changed = value !== was;
  const bad = !validValue(edit, value);
  const ref = useRef<HTMLSelectElement & HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  /* Enter or the arrows move down and up the class, as in a spreadsheet */
  const move = (e: KeyboardEvent<HTMLElement>) => {
    const to =
      e.key === "Enter" || (edit.kind === "score" && e.key === "ArrowDown")
        ? index + 1
        : edit.kind === "score" && e.key === "ArrowUp"
          ? index - 1
          : null;
    if (to === null) return;
    e.preventDefault();
    const next = (e.currentTarget.closest("ol") as HTMLElement | null)
      ?.querySelectorAll<HTMLElement>("[data-gbx-edit]")
      .item(to);
    next?.focus();
  };
  const label = `${name(s)}: ${st.col.code}`;
  return (
    <li
      className={cn(
        "flex items-center justify-between gap-[9px] px-[14px] py-[7px]",
        changed && "bg-primary/10",
      )}
    >
      <span className="min-w-0 truncate text-sm">{name(s)}</span>
      <span className="flex shrink-0 items-center gap-[9px]">
        {changed && (
          <span className="text-xs text-muted-foreground line-through">
            {shown(edit, was) || "–"}
          </span>
        )}
        {edit.kind === "level" ? (
          <select
            ref={ref}
            data-gbx-edit=""
            aria-label={label}
            disabled={st.phase !== "edit" || !!st.blocked}
            value={value}
            onChange={(e) => act.set(s.email, e.currentTarget.value)}
            onKeyDown={move}
            className="h-8 min-w-24 rounded-[var(--radius-control-sm)] border border-input bg-background px-[9px] text-sm"
          >
            <option value="">–</option>
            {edit.options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.abbr && o.abbr !== o.label
                  ? `${o.abbr} · ${o.label}`
                  : o.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="flex items-center gap-[7px]">
            <input
              ref={ref}
              data-gbx-edit=""
              aria-label={label}
              aria-invalid={bad || undefined}
              inputMode="decimal"
              disabled={st.phase !== "edit" || !!st.blocked}
              value={value}
              onChange={(e) => act.set(s.email, e.currentTarget.value.trim())}
              onKeyDown={move}
              className="h-8 w-16 rounded-[var(--radius-control-sm)] border border-input bg-background px-[9px] text-right text-sm aria-invalid:border-destructive"
            />
            {edit.max && (
              <span className="text-xs text-muted-foreground">/{edit.max}</span>
            )}
          </span>
        )}
      </span>
    </li>
  );
}

export function ColumnEditor({
  store,
  act,
  embedded = false,
}: {
  store: Store<EditorState | null>;
  act: EditorActions;
  /** In the sidebar (issue 214): its own top bar has the title and ×. */
  embedded?: boolean;
}) {
  const st = useStore(store);
  if (!st || !st.col.edit) return null;
  const changes = changesOf(st);
  const n = changes.length;
  const anyBad = Object.values(st.pending).some(
    (v) => !validValue(st.col.edit!, v),
  );
  return (
    <section
      role={embedded ? "region" : "dialog"}
      aria-label={`Edit grades: ${st.col.code}`}
      data-gbx-editor={embedded ? "sidebar" : "panel"}
      className={cn(
        "flex flex-col gap-[9px] text-foreground",
        embedded
          ? "min-h-0"
          : "h-full w-[360px] border-l border-border bg-background p-[14px] shadow-lg",
      )}
    >
      <header className="flex items-start justify-between gap-[9px]">
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">
            {st.title}
            {st.group ? ` · ${st.group}` : ""}
          </p>
          <h2 className="text-base font-semibold" title={st.col.label}>
            {st.col.code}
          </h2>
          {st.col.label !== st.col.code && (
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {st.col.label}
            </p>
          )}
        </div>
        {!embedded && (
          <Button
            type="button"
            variant="outline"
            size="toddle-icon"
            aria-label="Close"
            onClick={act.close}
          >
            <XIcon />
          </Button>
        )}
      </header>

      {st.blocked && (
        <p role="status" className="text-sm text-muted-foreground">
          {st.blocked}
        </p>
      )}

      {st.phase === "edit" && (
        <ol
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            embedded ? "-mx-[7px]" : "-mx-[14px] overflow-y-auto",
          )}
        >
          {st.students.map((s, i) => (
            <Cell
              key={s.email}
              st={st}
              s={s}
              act={act}
              index={i}
              autoFocus={!st.cell && s.email === st.focus}
            />
          ))}
        </ol>
      )}

      {(st.phase === "confirm" || st.phase === "saving") && (
        <div className="flex min-h-0 flex-1 flex-col gap-[9px]">
          <p className="text-sm">
            Save {n} {n === 1 ? "grade" : "grades"} to Toddle for{" "}
            <strong>{st.col.code}</strong>?
          </p>
          <ol className="flex min-h-0 flex-1 flex-col gap-[7px] overflow-y-auto text-sm">
            {changes.map((c) => (
              <li
                key={c.student.email}
                className="flex justify-between gap-[9px]"
              >
                <span className="truncate">{name(c.student)}</span>
                <span className="shrink-0">
                  <span className="text-muted-foreground">{c.from || "–"}</span>
                  {" → "}
                  <strong>{c.to || "cleared"}</strong>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {st.phase === "edit" && st.notice && (
        <p role="alert" className="text-sm">
          {st.notice}
        </p>
      )}

      {(st.phase === "saved" || st.phase === "failed") && (
        <p role="status" className="text-sm">
          {st.saved > 0 &&
            `Saved ${st.saved} ${st.saved === 1 ? "grade" : "grades"} to Toddle. `}
          {st.failed > 0 &&
            `${st.failed} could not be saved; Toddle's gradebook shows what it has.`}
        </p>
      )}

      <footer className="flex flex-wrap items-center justify-end gap-[9px]">
        {st.phase === "edit" && (
          <>
            <span className="mr-auto text-xs text-muted-foreground">
              {n ? `${n} ${n === 1 ? "change" : "changes"}` : "No changes yet"}
            </span>
            {n > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="toddle-sm"
                onClick={act.discard}
              >
                Discard
              </Button>
            )}
            <Button
              type="button"
              size="toddle-sm"
              disabled={!n || anyBad || !!st.blocked}
              onClick={act.review}
            >
              Save {n || ""} {n === 1 ? "change" : "changes"}
            </Button>
          </>
        )}
        {st.phase === "confirm" && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="toddle-sm"
              onClick={act.back}
            >
              Back
            </Button>
            <Button type="button" size="toddle-sm" onClick={act.confirm}>
              Confirm and save
            </Button>
          </>
        )}
        {st.phase === "saving" && (
          <span role="status" className="text-sm text-muted-foreground">
            Saving…
          </span>
        )}
        {(st.phase === "saved" || st.phase === "failed") && (
          <>
            {st.canUndo && (
              <Button
                type="button"
                variant="outline"
                size="toddle-sm"
                onClick={act.undo}
              >
                Undo
              </Button>
            )}
            <Button type="button" size="toddle-sm" onClick={act.close}>
              Done
            </Button>
          </>
        )}
      </footer>
    </section>
  );
}
