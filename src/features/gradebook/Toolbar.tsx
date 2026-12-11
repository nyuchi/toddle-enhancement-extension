/**
 * The gradebook toolbar, above Toddle's grid: expand or collapse every
 * visible tool, pick one assessment, filter by task type and kind, switch
 * between columns in the grid and a table, export it (Excel, the default,
 * or CSV beside it), and open the class's list in the sidebar (issue 184).
 * Mzizi's Button
 * and NativeSelect, in Toddle's sizes, on Toddle's tokens.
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
  toggleAll: () => void;
  pick: (value: string) => void;
  chip: (which: "tasks" | "kinds", key: string) => void;
  toggleView: () => void;
  /** the table view as an Excel workbook: the default */
  exportXlsx: () => void;
  /** the long list as CSV */
  exportCsv: () => void;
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

/* Three lines with a dot each: a list of people */
function ListIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      className="gbx-icon size-[13px] fill-none stroke-current"
      strokeWidth="1.4"
      strokeLinecap="round"
    >
      <path d="M5.5 4h9M5.5 8h9M5.5 12h9M2 4h.01M2 8h.01M2 12h.01" />
    </svg>
  );
}

const BTN = "gbx-btn h-8 gap-[7px] px-3 text-xs";

export function Toolbar({
  state,
  version,
  actions,
  classList = null,
}: {
  state: GradebookState;
  version: string;
  actions: ToolbarActions;
  /** Opens the class on screen's list in the sidebar; null: no button (the
      sidebar or its Class lists part is off, or no class on screen). */
  classList?: (() => void) | null;
}) {
  const inline = useInline(state);
  const { rows } = chipRows(state);
  const options = focusOptions(state);
  const text = note(state);
  return (
    /* 12px between controls (Mzizi: 9px at least between neighbouring
       controls; e2e/spacing.mjs). One row on any screen, so it never pushes
       the grades down (a teacher's report, 9 December 2026: three rows on a
       laptop). Expand all and the picker stay put; on a narrow screen the
       rest scrolls sideways, with no scrollbar drawn (the owner: "the slider
       needs to be hidden") */
    <div
      className="gbx-bar flex flex-nowrap items-center gap-3 py-0.5 text-xs leading-none whitespace-nowrap"
      data-slot="gradebook-toolbar"
    >
      <Button
        size="toddle-sm"
        className={cn(BTN, "shrink-0")}
        onClick={() => actions.toggleAll()}
      >
        <ColumnsIcon />
        <span>{allVisibleOpen(state) ? "Collapse all" : "Expand all"}</span>
      </Button>
      <NativeSelect
        size="sm"
        className="gbx-select max-w-[180px] shrink-0 text-xs"
        aria-label="Assessment"
        value={state.focus}
        onChange={(e) => actions.pick(e.currentTarget.value)}
      >
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {classList && (
        <Button
          variant="outline"
          size="toddle-sm"
          className={cn(BTN, "gbx-ghost gbx-classlist shrink-0")}
          title="This class's students, in the sidebar"
          onClick={() => classList()}
        >
          <ListIcon />
          <span>Class list</span>
        </Button>
      )}
      <div className="gbx-bar-scroll flex min-w-0 flex-1 flex-nowrap items-center gap-3 overflow-x-auto overflow-y-hidden py-0.5 [scrollbar-width:none] *:shrink-0 [&::-webkit-scrollbar]:hidden">
        {rows.length > 0 && (
          <span className="gbx-chips inline-flex flex-row items-center gap-3">
            {rows.map((row) => (
              <span
                key={row.which}
                className="gbx-chip-row inline-flex flex-wrap items-center gap-3"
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
        {/* Export: Excel by default, CSV the quieter one beside it; drawn
          only while the export's own switch is on */}
        {state.exportOn && (
          <span
            role="group"
            aria-label="Export"
            className="gbx-export inline-flex items-center gap-3"
          >
            <Button
              variant="outline"
              size="toddle-sm"
              className={cn(BTN, "gbx-ghost gbx-export-xlsx")}
              title="Download the table as an Excel workbook (.xlsx)"
              onClick={() => actions.exportXlsx()}
            >
              <TableIcon />
              <span>Export Excel</span>
            </Button>
            <Button
              variant="ghost"
              size="toddle-sm"
              className="gbx-btn gbx-export-csv h-8 px-3 text-[11px] font-normal text-muted-foreground"
              aria-label="Export CSV"
              title="Download a CSV file instead: one row per student and item"
              onClick={() => actions.exportCsv()}
            >
              CSV
            </Button>
          </span>
        )}
        <span className="gbx-note leading-[1.4] text-muted-foreground">
          {text}
        </span>
        <span className="gbx-ver text-[10px] tracking-[0.02em] text-muted-foreground/70">
          {version ? "v" + version : ""}
        </span>
      </div>
    </div>
  );
}
