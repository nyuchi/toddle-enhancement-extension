/**
 * The table view, under the toolbar: the open tools of the visible
 * assessments as a table, when the teacher asks for it or when Toddle's
 * canvas will not take the columns. Mzizi's Table, on Toddle's tokens.
 *
 * A cell's colour is the submission status, as everywhere in Toddle's
 * gradebook; a level whose grade scale has a colour in Toddle sits in a
 * badge of that colour. Every text is Toddle's, rendered as text.
 */
import type { MouseEvent } from "react";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

import {
  type GradebookState,
  activeAssignments,
  tableGrid,
  useInline,
} from "./model";

/** Show a tooltip for the element under the mouse, or hide it (null). */
export type ShowTip = (text: string | null, rect?: DOMRect) => void;

/** A click on one of the table's cells: its column key, the student's
    email and where the cell is (for the card that sets a mark). */
export type CellClick = (key: string, email: string, rect: DOMRect) => void;

/** Is the table drawn? (Then Toddle's grid steps aside for it.) */
export function tableShown(s: GradebookState): boolean {
  return !useInline(s) && activeAssignments(s).length > 0;
}

const TH = "h-auto border-r border-b border-border-subtle bg-muted p-0";

export function TableView({
  state,
  showTip,
  onCell,
}: {
  state: GradebookState;
  showTip: ShowTip;
  onCell?: CellClick;
}) {
  if (!tableShown(state)) return null;
  /* model.ts tableGrid: the same grid the workbook's Table sheet holds */
  const { top, cols: second, rows: people, stillLoading } = tableGrid(state);

  const onOver = (e: MouseEvent) => {
    const el = (e.target as Element).closest?.("[data-gbx-tip]");
    if (el)
      showTip(el.getAttribute("data-gbx-tip"), el.getBoundingClientRect());
  };
  const onOut = (e: MouseEvent) => {
    if ((e.target as Element).closest?.("[data-gbx-tip]")) showTip(null);
  };

  return (
    <div
      className="gbx-panel mb-4"
      data-slot="gradebook-table"
      onMouseOver={onOver}
      onMouseOut={onOut}
    >
      <Table
        containerClassName="gbx-scroll max-h-[68vh] overflow-auto rounded border border-border-subtle bg-background"
        className="gbx-table w-auto border-separate border-spacing-0 text-xs leading-[1.4] text-foreground"
      >
        <TableHeader className="[&_tr]:border-0">
          <TableRow className="hover:bg-transparent">
            <TableHead
              rowSpan={2}
              className={cn(
                TH,
                "gbx-corner sticky top-0 left-0 z-[5] w-[220px] min-w-[220px] px-3 py-2.5 font-semibold",
              )}
            >
              Students
            </TableHead>
            {top.map((h) => (
              <TableHead
                key={h.key}
                colSpan={h.span}
                data-gbx-tip={h.tip}
                className={cn(
                  TH,
                  "gbx-group sticky top-0 z-[3] h-[38px] px-2.5 leading-[38px] font-semibold",
                )}
              >
                {h.text}
              </TableHead>
            ))}
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {second.map((h) => (
              <TableHead
                key={h.key}
                data-gbx-tip={h.tip}
                style={
                  h.width ? { minWidth: h.width, maxWidth: h.width } : undefined
                }
                className={cn(
                  TH,
                  "gbx-std sticky top-[38px] z-[3] h-[34px] max-w-[92px] min-w-[92px] cursor-default overflow-hidden px-2 py-1.5 text-center text-[11px] leading-[1.3] font-semibold text-ellipsis",
                  h.muted &&
                    "gbx-muted font-normal text-muted-foreground italic",
                )}
              >
                {h.text}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {!people.length && (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={second.length + 1}
                className="gbx-empty px-3 py-3.5 text-muted-foreground italic"
              >
                {stillLoading
                  ? "Loading students and results…"
                  : "No students found for these assessments."}
              </TableCell>
            </TableRow>
          )}
          {people.map((st) => (
            <TableRow key={st.key} className="border-0 hover:bg-transparent">
              <TableCell className="gbx-name sticky left-0 z-[2] h-11 w-[220px] min-w-[220px] border-r border-b border-border-subtle bg-background px-3 py-2">
                <div className="gbx-name-main font-medium">{st.name}</div>
                <div className="gbx-name-sub mt-px text-[11px] text-muted-foreground">
                  {st.sub}
                </div>
              </TableCell>
              {st.cells.map((cell, i) => {
                const td =
                  "gbx-cell h-11 border-r border-b border-border-subtle bg-background px-1 py-1.5 text-center";
                if (!cell) return <TableCell key={i} className={td} />;
                const v = cell.paint;
                return (
                  <TableCell
                    key={cell.key}
                    className={td}
                    data-gbx-key={cell.key}
                    onClick={
                      onCell
                        ? (e: MouseEvent<HTMLTableCellElement>) =>
                            onCell(
                              cell.key,
                              st.key,
                              e.currentTarget.getBoundingClientRect(),
                            )
                        : undefined
                    }
                  >
                    <span
                      className={cn(
                        "gbx-chip inline-block min-w-11 cursor-default rounded px-2 py-[3px] text-[11px] leading-[1.35] font-semibold",
                        cell.empty && "gbx-chip-empty font-normal",
                        cell.text &&
                          "gbx-chip-text block max-w-full overflow-hidden text-left font-normal text-ellipsis whitespace-nowrap",
                      )}
                      style={{ background: v.bg, color: v.fg }}
                      data-gbx-tip={cell.tip}
                    >
                      {v.badge ? (
                        <Badge
                          className="gbx-badge -mx-1 -my-px h-auto rounded px-1 py-px text-[11px] leading-[1.35] font-semibold"
                          style={{ background: v.badge, color: v.ink }}
                        >
                          {v.t}
                        </Badge>
                      ) : (
                        v.t
                      )}
                    </span>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
