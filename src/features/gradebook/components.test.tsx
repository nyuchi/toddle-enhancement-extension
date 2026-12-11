import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ExpandToggle } from "./ExpandToggle";
import { type GradebookState, INITIAL } from "./model";
import type { Assessment } from "./parse";
import { TableView } from "./TableView";
import { Toolbar, type ToolbarActions } from "./Toolbar";

afterEach(cleanup);

const essay = {
  assignmentId: "4001",
  title: "Essay",
  assessmentType: "SA",
  tools: ["CHECKLIST"],
  toolIds: ["72_CHECKLIST"],
};
const sheet = {
  assignmentId: "4002",
  title: "Lab",
  assessmentType: "worksheet",
  tools: ["SCORE"],
  toolIds: ["73_SCORE"],
};
const state = (p: Partial<GradebookState> = {}): GradebookState => ({
  ...INITIAL,
  on: true,
  exportOn: true,
  assignments: [essay, sheet],
  ...p,
});
const actions = (): ToolbarActions => ({
  toggleAll: vi.fn(),
  pick: vi.fn(),
  chip: vi.fn(),
  toggleView: vi.fn(),
  exportXlsx: vi.fn(),
  exportCsv: vi.fn(),
});

describe("the toolbar", () => {
  it("Class list: drawn only when the sidebar can open it, and opens it in one click (#184)", () => {
    const open = vi.fn();
    const { getByText, unmount } = render(
      <Toolbar
        state={state()}
        version=""
        actions={actions()}
        classList={open}
      />,
    );
    fireEvent.click(getByText("Class list"));
    expect(open).toHaveBeenCalledTimes(1);
    unmount();
    const { queryByText } = render(
      <Toolbar state={state()} version="" actions={actions()} />,
    );
    expect(queryByText("Class list")).toBeNull();
  });

  it("free: nothing locked, no licence button, and the version", () => {
    const a = actions();
    const { container, getByText, queryByText } = render(
      <Toolbar state={state()} version="1.2.3" actions={a} />,
    );
    expect(container.querySelector(".gbx-locked")).toBeNull();
    expect(queryByText(/licence/i)).toBeNull();
    fireEvent.click(getByText("Expand all"));
    expect(a.toggleAll).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".gbx-ver")!.textContent).toBe("v1.2.3");
  });

  it("chips filter, the list picks one", () => {
    const a = actions();
    const { container, getByText } = render(
      <Toolbar state={state()} version="" actions={a} />,
    );
    const rows = [...container.querySelectorAll(".gbx-chip-row")].map((r) =>
      [...r.children].map((c) => c.textContent),
    );
    expect(rows).toEqual([["Task type", "Assessment", "Worksheet"]]);
    const chip = getByText("Worksheet", { selector: "button" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chip);
    expect(a.chip).toHaveBeenCalledWith("tasks", "worksheet");
    const select = container.querySelector("select")!;
    fireEvent.change(select, { target: { value: "4001" } });
    expect(a.pick).toHaveBeenCalledWith("4001");
    fireEvent.click(getByText("Export Excel"));
    expect(a.exportXlsx).toHaveBeenCalledTimes(1);
    expect(a.exportCsv).not.toHaveBeenCalled();
  });

  it("export: Excel the default, CSV beside it, each named for a screen reader", () => {
    const a = actions();
    const { getByRole } = render(
      <Toolbar state={state()} version="" actions={a} />,
    );
    const group = getByRole("group", { name: "Export" });
    const buttons = [...group.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Export Excel", "CSV"]);
    const xlsx = getByRole("button", { name: "Export Excel" });
    const csv = getByRole("button", { name: "Export CSV" });
    expect(xlsx.className).toContain("gbx-export-xlsx");
    expect(csv.className).toContain("gbx-export-csv");
    /* the default is the louder of the two */
    expect(xlsx.getAttribute("data-variant")).toBe("outline");
    expect(csv.getAttribute("data-variant")).toBe("ghost");
    /* real buttons: Tab reaches them, Enter and Space press them */
    expect(xlsx.tagName).toBe("BUTTON");
    expect(csv.tagName).toBe("BUTTON");
    expect(xlsx.tabIndex).toBe(0);
    fireEvent.click(csv);
    expect(a.exportCsv).toHaveBeenCalledTimes(1);
    expect(a.exportXlsx).not.toHaveBeenCalled();
  });

  it("export switched off (a part of the gradebook module): no export buttons, the rest stays", () => {
    const { queryByRole, getByRole } = render(
      <Toolbar
        state={state({ exportOn: false })}
        version=""
        actions={actions()}
      />,
    );
    expect(queryByRole("group", { name: "Export" })).toBeNull();
    expect(queryByRole("button", { name: "Export CSV" })).toBeNull();
    expect(getByRole("button", { name: /Expand all/ })).toBeTruthy();
  });

  it("the view button cannot be pressed while the grid cannot take columns", () => {
    const { getByText } = render(
      <Toolbar state={state()} version="" actions={actions()} />,
    );
    expect(
      getByText("View: table").closest("button")!.hasAttribute("disabled"),
    ).toBe(true);
  });
});

describe("a header toggle", () => {
  it("says what it does, and reports the click once, not to Toddle's cell", () => {
    const onToggle = vi.fn();
    const outer = vi.fn();
    const { getByRole } = render(
      <div onClick={outer}>
        <ExpandToggle
          kind="tool"
          target="4001__evaluationStatus__72_CHECKLIST"
          on={false}
          glyph="›"
          title="Expand Checklist into columns"
          onToggle={onToggle}
        />
      </div>,
    );
    const b = getByRole("button", { name: "Expand Checklist into columns" });
    expect(b.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(b);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });
  /* #172: Toddle re-renders its header cells (its cell is a popover
     trigger); a toggle remounted between the press and the release never
     got the click, so the press did nothing */
  const toggle = (onToggle: () => void) =>
    render(
      <ExpandToggle
        kind="all"
        target="4001"
        on={false}
        glyph="»"
        title="Expand all 2 tools of Essay"
        onToggle={onToggle}
      />,
    );

  it("a press acts on the press: remounted before the release, it still took", () => {
    const onToggle = vi.fn();
    const { getByRole, unmount } = toggle(onToggle);
    fireEvent.pointerDown(getByRole("button"), { button: 0 });
    unmount(); // Toddle's re-render takes the cell away before the release
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("a press and its click are one toggle; a keyboard's click is one too", () => {
    const onToggle = vi.fn();
    const { getByRole } = toggle(onToggle);
    const b = getByRole("button");
    fireEvent.pointerDown(b, { button: 0 });
    fireEvent.click(b);
    expect(onToggle).toHaveBeenCalledTimes(1);
    fireEvent.click(b); // Enter or Space: a click with no press before it
    expect(onToggle).toHaveBeenCalledTimes(2);
  });

  it("a right-button press does nothing", () => {
    const onToggle = vi.fn();
    const { getByRole } = toggle(onToggle);
    fireEvent.pointerDown(getByRole("button"), { button: 2 });
    expect(onToggle).not.toHaveBeenCalled();
  });
});

describe("the table view", () => {
  const data: Assessment = {
    error: null,
    skipped: [],
    status: { a: "" },
    students: [
      { email: "a", addr: "a@x", first: "Al", last: "Ant", sourceId: "" },
    ],
    groups: [
      {
        anchor: "72_CHECKLIST",
        toolType: "CHECKLIST",
        title: "Checklist",
        cols: [
          {
            key: "k",
            code: "Step 1",
            label: "Step 1",
            cells: {
              a: {
                t: "<b>x</b>",
                badge: "#336699",
                value: "",
                label: "",
                tip: "t",
              },
            },
          },
        ],
      },
    ],
  };

  it("nothing while nothing is open", () => {
    const { container } = render(
      <TableView state={state({ data: { "4001": data } })} showTip={vi.fn()} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("Toddle's text as text, its colour in a badge; hovering a cell asks for its tooltip", () => {
    const showTip = vi.fn();
    const { container } = render(
      <TableView
        state={state({
          data: { "4001": data },
          open: { "4001__evaluationStatus__72_CHECKLIST": true },
        })}
        showTip={showTip}
      />,
    );
    const badge = container.querySelector<HTMLElement>(".gbx-badge")!;
    expect(badge.textContent).toBe("<b>x</b>");
    expect(container.querySelector("b")).toBeNull();
    expect(badge.style.background).toBe("rgb(51, 102, 153)");
    fireEvent.mouseOver(badge);
    expect(showTip).toHaveBeenCalledWith(
      "t\n—\nChecklist · Step 1",
      expect.anything(),
    );
  });
});
