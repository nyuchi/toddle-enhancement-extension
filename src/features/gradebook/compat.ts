/**
 * The gradebook's Toddle compatibility checks: what gradebook-grid.js saw of
 * Toddle's header and grid (GBX_COMPAT), as one verdict per contract
 * (src/toddle/contract.ts), with its masked shape, and whether the
 * gradebook has to pause.
 *
 * What pauses and what doesn't (issue 225, owner, 18 Dec 2026): the
 * gradebook never pauses because of how a class is graded. Toddle keys each
 * assignment cell by its id and each tool cell (a rubric's, a checklist's)
 * by its column id. When the assignment cells give no id at all, nothing of
 * ours can sit on the header, and the gradebook pauses. When the tool
 * cells give none, only the expand controls on those cells are missing:
 * the toolbar, the table view and export carry on, and the report says
 * what the keys look like now (amber, not red).
 *
 * Not every header has a tool column: an assessment marked with a score or
 * a grade only shows `<aid>__<aid>-GRADE_SCALE-1`-style columns and totals.
 * So the tool checks take how many tool columns Toddle's own list of
 * assessments says the grid should show (`expected`): none expected and
 * none found is ok, not a change. Pure.
 */
import { maskToken } from "@/toddle/compat/mask";
import type { CheckStatus } from "@/toddle/compat/record";
import type { GridCompat } from "@/toddle/gradebook/bridge";

export interface Verdict {
  id: string;
  status: CheckStatus;
  shape?: unknown;
  recovered?: boolean;
}

export function gradebookVerdicts(
  c: GridCompat,
  /** how many tool columns Toddle's list of assessments says to expect;
      undefined while that list is not in */
  expected?: number,
): {
  verdicts: Verdict[];
  /** the assignment cells give no id at all: pause. Never for tools. */
  pause: boolean;
} {
  const h = c.header;
  const out: Verdict[] = [];
  /* not a gradebook page: nothing relied on, nothing to say */
  if (!h.page && !h.table) return { verdicts: out, pause: false };

  out.push({
    id: "gradebook.grid.container",
    status: h.container ? "ok" : "missing",
  });
  const header = h.table && h.rows >= 2;
  /* no header to put controls in: the toolbar and the table view still
     work, so the gradebook carries on (amber) */
  out.push(
    header
      ? {
          id: "gradebook.header.table",
          status: "ok",
          shape: { rows: h.rows, cells: [h.r0, h.r1] },
        }
      : {
          id: "gradebook.header.table",
          status: h.table ? "changed" : "missing",
          shape: { rows: h.rows },
        },
  );

  /* Until Toddle's list of assessments is in, an unlabelled header says
     nothing yet. */
  let pause = false;
  /* Toddle's list says no assessment here has a tool to expand: no tool
     column is the header as it should be */
  const noTools = expected === 0;
  if (header && h.known > 0 && h.r0 > 0) {
    const labelled = h.aidKey + h.aidProps;
    const shape = {
      cells: h.r0,
      keyed: h.aidKey,
      fromProps: h.aidProps,
      keys: h.r0keys.map(maskToken),
    };
    if (h.aidKey > 0)
      out.push({ id: "gradebook.header.assignment-key", status: "ok", shape });
    else {
      out.push({
        id: "gradebook.header.assignment-key",
        status: "changed",
        shape,
        recovered: labelled > 0,
      });
      if (!labelled) pause = true;
    }
  }
  if (header && h.known > 0 && h.r1 > 0) {
    const labelled = h.colKey + h.colProps;
    const shape = {
      cells: h.r1,
      keyed: h.colKey,
      fromProps: h.colProps,
      keys: h.r1keys.map(maskToken),
    };
    if (h.colKey > 0)
      out.push({ id: "gradebook.header.tool-key", status: "ok", shape });
    else if (noTools && h.colProps === 0)
      out.push({
        id: "gradebook.header.tool-key",
        status: "ok",
        shape: { ...shape, expected: 0 },
      });
    else {
      /* never a pause: only the controls on tool cells step aside (issue 225) */
      out.push({
        id: "gradebook.header.tool-key",
        status: "changed",
        shape,
        recovered: labelled > 0,
      });
    }
  }

  /* the canvas grid, where there is one */
  const g = c.grid;
  if (g.host) {
    out.push({
      id: "gradebook.grid.data-editor",
      status: g.editor ? "ok" : "changed",
      shape: { columns: g.columns },
    });
    if (g.editor && g.columns > 1)
      out.push({
        id: "gradebook.grid.column-id",
        status: g.toolCols > 0 || noTools ? "ok" : "changed",
        shape: {
          columns: g.columns,
          toolColumns: g.toolCols,
          ids: g.sample.map(maskToken),
          ...(noTools ? { expected: 0 } : {}),
        },
      });
  }

  /* Toddle's own list of assessments */
  const l = c.lists;
  if (l.pages > 0)
    out.push({
      id: "gradebook.graphql.getGradebookAssignments",
      status: "ok",
      shape: { pages: l.pages },
    });
  else if (l.refused > 0)
    out.push({
      id: "gradebook.graphql.getGradebookAssignments",
      status: "changed",
      shape: { answers: l.refused, fields: l.fields.map(maskToken) },
    });

  return { verdicts: out, pause };
}
