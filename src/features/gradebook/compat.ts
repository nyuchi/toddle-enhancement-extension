/**
 * The gradebook's Toddle compatibility checks: what gradebook-grid.js saw of
 * Toddle's header and grid (GBX_COMPAT), as one verdict per contract
 * (src/toddle/contract.ts), with its masked shape, and whether the
 * gradebook has to pause.
 *
 * The header is what the expand controls stand on: Toddle keys each
 * assignment cell by its id and each tool cell by its column id. When
 * neither the keys nor the cells' props give those any more, the gradebook
 * pauses (nothing of ours in the gradebook at all, rather than a toolbar
 * whose controls cannot appear), and the report says what the keys look
 * like now. Pure.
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
  /** Whether any assessment Toddle lists on this gradebook has a tool the
      extension can expand (a rubric, a checklist, a score, learning
      goals). With none, a header and grid with no tool columns is what
      Toddle draws for such a class, not a change: the tool keys are not
      checked and nothing pauses for them. */
  { tools = true }: { tools?: boolean } = {},
): {
  verdicts: Verdict[];
  /** the header's keys say nothing the controls can use: pause */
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
  if (header && h.known > 0 && h.r1 > 0 && (tools || h.colKey > 0)) {
    const labelled = h.colKey + h.colProps;
    const shape = {
      cells: h.r1,
      keyed: h.colKey,
      fromProps: h.colProps,
      keys: h.r1keys.map(maskToken),
    };
    if (h.colKey > 0)
      out.push({ id: "gradebook.header.tool-key", status: "ok", shape });
    else {
      out.push({
        id: "gradebook.header.tool-key",
        status: "changed",
        shape,
        recovered: labelled > 0,
      });
      if (!labelled) pause = true;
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
    if (g.editor && g.columns > 1 && (tools || g.toolCols > 0))
      out.push({
        id: "gradebook.grid.column-id",
        status: g.toolCols > 0 ? "ok" : "changed",
        shape: {
          columns: g.columns,
          toolColumns: g.toolCols,
          ids: g.sample.map(maskToken),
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
