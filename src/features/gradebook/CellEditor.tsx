/**
 * Editing a grade in the gradebook's own cell (issue 214). With Edit
 * grades on, a click on one of the extension's columns draws this right on
 * that cell: the column's levels as a list under it (a rubric, single-point
 * or checklist column), or a number box in it (a score).
 *
 * What is chosen is a change not yet saved, as in the column's panel in
 * the sidebar: the grid shows it at once, marked, and nothing is written
 * to Toddle until the teacher saves it there and confirms.
 *
 * The keyboard, as in a spreadsheet: Enter keeps the value and goes to
 * the student below (Shift+Enter, above); Escape puts the cell back as it
 * was; in a list, the arrows move through the levels, and 1 to 9 pick a
 * level by its place and go on down. In a number box, the arrows keep the
 * score and move up or down.
 */
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { type Store, useStore } from "@/lib/store";

import type { EditorActions, EditorState } from "./ColumnEditor";
import { validValue } from "./edit";

/** Where the list goes: under the cell, or above it when the window has
    no room below. Pure. */
export function listPlace(
  box: { y: number; h: number },
  listHeight: number,
  viewHeight: number,
): "below" | "above" {
  const below = viewHeight - (box.y + box.h);
  return below >= listHeight || below >= box.y ? "below" : "above";
}

/** The option a digit key picks: 1 is the first level, 0 clears; null for
    any other key or a place past the end. Pure. */
export function digitPick(key: string, count: number): number | null {
  if (!/^\d$/.test(key)) return null;
  const n = Number(key);
  if (n === 0) return 0;
  return n <= count ? n : null;
}

export function CellEditor({
  store,
  act,
}: {
  store: Store<EditorState | null>;
  act: EditorActions;
}) {
  const st = useStore(store);
  const cell = st?.cell;
  const edit = st?.col.edit;
  if (!st || !cell || !edit || st.phase !== "edit" || st.blocked) return null;
  const s = st.students.find((x) => x.email === cell.email);
  if (!s) return null;
  const was = st.col.raw?.[s.email] ?? "";
  const value = Object.hasOwn(st.pending, s.email) ? st.pending[s.email]! : was;
  const name = [s.first, s.last].filter(Boolean).join(" ") || s.email;
  const label = `${name}: ${st.col.code}`;
  return edit.kind === "level" ? (
    <LevelList
      key={s.email}
      box={cell.box}
      label={label}
      value={value}
      options={[
        { id: "", text: "–", title: "Clear" },
        ...edit.options.map((o) => ({
          id: o.id,
          text: o.abbr || o.label,
          title: o.abbr && o.abbr !== o.label ? o.label : "",
        })),
      ]}
      pick={(v) => act.set(s.email, v)}
      act={act}
    />
  ) : (
    <ScoreBox
      key={s.email}
      box={cell.box}
      label={label}
      value={value}
      max={edit.max}
      bad={!validValue(edit, value)}
      set={(v) => act.set(s.email, v)}
      act={act}
    />
  );
}

const ROW = 34; // one option's height, as the list's buttons draw it

function LevelList({
  box,
  label,
  value,
  options,
  pick,
  act,
}: {
  box: { x: number; y: number; w: number; h: number };
  label: string;
  value: string;
  options: { id: string; text: string; title: string }[];
  pick: (v: string) => void;
  act: EditorActions;
}) {
  const start = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  );
  const [active, setActive] = useState(start);
  const list = useRef<HTMLUListElement>(null);
  /* after the sidebar has drawn: this cell keeps the keyboard */
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => list.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);
  const height = options.length * ROW + 8;
  const place = listPlace(box, height, window.innerHeight);
  const choose = (i: number, then: "done" | 1 | -1) => {
    const o = options[i];
    if (!o) return;
    pick(o.id);
    if (then === "done") act.cellDone();
    else act.cellMove(then);
  };
  const keys = (e: KeyboardEvent<HTMLUListElement>) => {
    const d = digitPick(e.key, options.length - 1);
    if (d !== null) {
      e.preventDefault();
      return choose(d, 1);
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        return setActive((a) => Math.min(options.length - 1, a + 1));
      case "ArrowUp":
        e.preventDefault();
        return setActive((a) => Math.max(0, a - 1));
      case "Home":
        e.preventDefault();
        return setActive(0);
      case "End":
        e.preventDefault();
        return setActive(options.length - 1);
      case "Enter":
        e.preventDefault();
        return choose(active, e.shiftKey ? -1 : 1);
      case " ":
        e.preventDefault();
        return choose(active, "done");
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        return act.cellCancel();
      case "Tab":
        /* leave the cell as it is now */
        return act.cellDone();
    }
  };
  return (
    <div
      data-gbx-cell=""
      style={{
        position: "fixed",
        left: box.x,
        top: box.y,
        width: Math.max(box.w, 120),
      }}
    >
      <div
        aria-hidden="true"
        className="rounded-[var(--radius-control-sm)] border-2 border-primary"
        style={{ height: box.h, width: box.w }}
      />
      <ul
        ref={list}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={`gbx-opt-${active}`}
        onKeyDown={keys}
        onBlur={(e) => {
          /* focus left the cell editor (a click elsewhere): done */
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            act.cellDone();
        }}
        className={cn(
          "absolute left-0 flex w-full flex-col rounded-[var(--radius-control-sm)] border border-border bg-background p-[4px] text-sm text-foreground shadow-lg outline-none",
          place === "below" ? "mt-[4px]" : "bottom-full mb-[4px]",
        )}
        style={place === "below" ? { top: box.h } : undefined}
      >
        {options.map((o, i) => (
          <li
            key={o.id || "clear"}
            id={`gbx-opt-${i}`}
            role="option"
            aria-selected={o.id === value}
            data-gbx-opt={o.id}
            title={o.title || undefined}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(i, "done")}
            className={cn(
              "flex h-[34px] cursor-pointer items-center justify-between gap-[9px] rounded-[var(--radius-control-sm)] px-[9px]",
              i === active && "bg-accent",
              o.id === value && "font-semibold",
            )}
          >
            <span className="truncate">{o.text}</span>
            {i > 0 && i <= 9 && (
              <span className="text-xs text-muted-foreground">{i}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScoreBox({
  box,
  label,
  value,
  max,
  bad,
  set,
  act,
}: {
  box: { x: number; y: number; w: number; h: number };
  label: string;
  value: string;
  max: string | undefined;
  bad: boolean;
  set: (v: string) => void;
  act: EditorActions;
}) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, []);
  /* a box that is not a valid score keeps the keyboard: Escape leaves */
  const leave = (then: "done" | 1 | -1) => {
    if (bad) return;
    if (then === "done") act.cellDone();
    else act.cellMove(then);
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "Enter":
        e.preventDefault();
        return leave(e.shiftKey ? -1 : 1);
      case "ArrowDown":
        e.preventDefault();
        return leave(1);
      case "ArrowUp":
        e.preventDefault();
        return leave(-1);
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        return act.cellCancel();
    }
  };
  return (
    <div
      data-gbx-cell=""
      className="flex items-center gap-[7px] rounded-[var(--radius-control-sm)] border-2 border-primary bg-background px-[7px]"
      style={{
        position: "fixed",
        left: box.x,
        top: box.y,
        width: Math.max(box.w, 96),
        height: box.h,
      }}
    >
      <input
        ref={input}
        aria-label={label}
        aria-invalid={bad || undefined}
        inputMode="decimal"
        value={value}
        onChange={(e) => set(e.currentTarget.value.trim())}
        onKeyDown={keys}
        onBlur={() => act.cellDone()}
        className="h-full min-w-0 flex-1 bg-transparent text-right text-sm text-foreground outline-none aria-invalid:text-destructive"
      />
      {max && <span className="text-xs text-muted-foreground">/{max}</span>}
    </div>
  );
}
