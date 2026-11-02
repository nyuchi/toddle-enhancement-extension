/**
 * The gradebook toolbar, above Toddle's grid: expand or collapse every
 * visible tool, pick one assessment, filter by task type and kind, switch
 * between columns in the grid and a table, export it (Excel, the default,
 * or CSV beside it). Mzizi's Button
 * and NativeSelect, in Toddle's sizes, on Toddle's tokens.
 *
 * A locked control (no licence) is dimmed but still clickable: a click
 * opens the licence page, which is more use than a control that silently
 * does nothing. Every handler is told whether the event was a person's
 * (isTrusted), and the licence page opens on a person's action only.
 */
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

import {
  type GradebookState,
  allVisibleOpen,
  chipRows,
  focusOptions,
  note,
  useInline,
} from "./model";

/* Plain function properties, not methods: none uses `this`. */
export interface ToolbarActions {
  toggleAll: (trusted: boolean) => void;
  /** `select` is put back to what is shown when the pick is refused. */
  pick: (value: string, trusted: boolean, select: HTMLSelectElement) => void;
  chip: (which: "tasks" | "kinds", key: string) => void;
  toggleView: () => void;
  /** the table view as an Excel workbook: the default */
  exportXlsx: (trusted: boolean) => void;
  /** the long list as CSV */
  exportCsv: (trusted: boolean) => void;
  licence: (trusted: boolean) => void;
}

/* Three columns, the middle and right ones lighter: "more columns". */
function ColumnsIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      className="gbx-icon size-[13px] fill-current"
    >
      <rect x="0.8" y="2.5" width="3.4" height="11" rx="1" />
      <rect x="5.2" y="2.5" width="3.4" height="11" rx="1" opacity="0.7" />
      <rect x="9.6" y="2.5" width="3.4" height="11" rx="1" opacity="0.5" />
    </svg>
  );
}

/* A small table: the export is the table view */
function TableIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      className="gbx-icon size-[13px] fill-none stroke-current"
      strokeWidth="1.4"
    >
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
      <path d="M1.5 6.5h13M6 6.5v7" />
    </svg>
  );
}

const BTN = "gbx-btn h-8 gap-[7px] px-3 text-xs";

export function Toolbar({
  state,
  unlocked,
  version,
  actions,
}: {
  state: GradebookState;
  /** licensed("columns"), read when drawn */
  unlocked: boolean;
  version: string;
  actions: ToolbarActions;
}) {
  const inline = useInline(state);
  const { rows } = chipRows(state);
  const options = focusOptions(state);
  const text = note(state);
  return (
    <div
      className="gbx-bar flex flex-wrap items-center gap-2 text-xs leading-none"
      data-slot="gradebook-toolbar"
    >
      <Button
        size="toddle-sm"
        className={cn(BTN, !unlocked && "gbx-locked opacity-55")}
        onClick={(e) => actions.toggleAll(e.nativeEvent.isTrusted)}
      >
        <ColumnsIcon />
        <span>{allVisibleOpen(state) ? "Collapse all" : "Expand all"}</span>
      </Button>
      <NativeSelect
        size="sm"
        className="gbx-select max-w-[230px] text-xs"
        aria-label="Assessment"
        value={state.focus}
        onChange={(e) =>
          actions.pick(
            e.currentTarget.value,
            e.nativeEvent.isTrusted,
            e.currentTarget,
          )
        }
      >
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {rows.length > 0 && (
        <span className="gbx-chips inline-flex flex-col gap-1">
          {rows.map((row) => (
            <span
              key={row.which}
              className="gbx-chip-row inline-flex flex-wrap items-center gap-1.5"
            >
              <span className="gbx-chip-label min-w-[76px] text-[11px] font-medium text-muted-foreground">
                {row.label}
              </span>
              {row.chips.map((c) => (
                <Button
                  key={c.key}
                  variant="outline"
                  size="toddle-sm"
                  className={cn(
                    "gbx-chip-btn h-6 rounded-full bg-background px-2.5 text-[11px] text-muted-foreground",
                    c.on && "on border-link bg-link/10 text-link",
                  )}
                  aria-pressed={c.on}
                  disabled={c.disabled}
                  title={
                    c.disabled
                      ? "Turn on Assessment above to filter by summative and formative"
                      : undefined
                  }
                  onClick={() => actions.chip(row.which, c.key)}
                >
                  {c.text}
                </Button>
              ))}
            </span>
          ))}
        </span>
      )}
      <Button
        variant="outline"
        size="toddle-sm"
        className={cn(BTN, "gbx-ghost")}
        disabled={state.prefer === "inline" && !inline}
        onClick={() => actions.toggleView()}
      >
        {inline ? "View: in grid" : "View: table"}
      </Button>
      {/* Export: Excel by default, CSV the quieter one beside it; both
          behind the same licence (gate.ts "export"), and drawn only while
          the export's own switch is on */}
      {state.exportOn && (
        <span
          role="group"
          aria-label="Export"
          className={cn(
            "gbx-export inline-flex items-center gap-1",
            !unlocked && "gbx-locked opacity-55",
          )}
        >
          <Button
            variant="outline"
            size="toddle-sm"
            className={cn(BTN, "gbx-ghost gbx-export-xlsx")}
            title="Download the table as an Excel workbook (.xlsx)"
            onClick={(e) => actions.exportXlsx(e.nativeEvent.isTrusted)}
          >
            <TableIcon />
            <span>Export Excel</span>
          </Button>
          <Button
            variant="ghost"
            size="toddle-sm"
            className="gbx-btn gbx-export-csv h-8 px-2.5 text-[11px] font-normal text-muted-foreground"
            aria-label="Export CSV"
            title="Download a CSV file instead: one row per student and item"
            onClick={(e) => actions.exportCsv(e.nativeEvent.isTrusted)}
          >
            CSV
          </Button>
        </span>
      )}
      {!unlocked && (
        <Button
          variant="outline"
          size="toddle-sm"
          className="gbx-licence h-7 rounded-full px-3 text-[11px] font-semibold"
          title="Open the licence page. Concealing student flags stays free."
          onClick={(e) => actions.licence(e.nativeEvent.isTrusted)}
        >
          Columns need a licence — $5/year
        </Button>
      )}
      <span className="gbx-note leading-[1.4] text-muted-foreground">
        {text}
      </span>
      <span className="gbx-ver text-[10px] tracking-[0.02em] text-muted-foreground/70">
        {version ? "v" + version : ""}
      </span>
    </div>
  );
}
