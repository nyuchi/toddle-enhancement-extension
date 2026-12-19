import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStore } from "@/lib/store";

import { CellEditor, digitPick, listPlace } from "./CellEditor";
import type { EditorActions, EditorState } from "./ColumnEditor";
import type { Column, Student } from "./parse";

afterEach(cleanup);
/* the editor takes the keyboard on the next frame, after the sidebar */
beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => {
    f(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

const students: Student[] = ["Ada", "Ben"].map((n, i) => ({
  email: `${n.toLowerCase()}@x.org`,
  addr: `${n.toLowerCase()}@x.org`,
  first: n,
  last: "Test",
  sourceId: "",
  studentId: String(10 + i),
  parentId: String(20 + i),
}));
const rubric: Column = {
  key: "4001_7_1",
  code: "N-RN.1",
  label: "Explain rational exponents",
  cells: {},
  raw: { "ada@x.org": "me" },
  edit: {
    kind: "level",
    toolType: "STANDARD_BASED_RUBRIC",
    toolId: "7",
    rowId: "1",
    options: [
      { id: "nye", label: "Not yet evident", abbr: "NYE" },
      { id: "me", label: "Meeting expectations", abbr: "ME" },
    ],
  },
};
const BOX = { x: 200, y: 120, w: 90, h: 34 };
const state = (p: Partial<EditorState> = {}): EditorState => ({
  aid: "4001",
  title: "Math 2",
  group: "Standards-based rubric",
  col: rubric,
  students,
  pending: {},
  focus: "ada@x.org",
  blocked: null,
  phase: "edit",
  saved: 0,
  failed: 0,
  canUndo: false,
  cell: { email: "ada@x.org", box: BOX, before: undefined },
  ...p,
});
function actions(store: ReturnType<typeof createStore<EditorState | null>>) {
  const act: EditorActions = {
    set: vi.fn((email: string, value: string) => {
      const st = store.get()!;
      store.set({ ...st, pending: { ...st.pending, [email]: value } });
    }),
    review: vi.fn(),
    back: vi.fn(),
    confirm: vi.fn(),
    discard: vi.fn(),
    undo: vi.fn(),
    close: vi.fn(),
    cellDone: vi.fn(),
    cellCancel: vi.fn(),
    cellMove: vi.fn(),
  };
  return act;
}

describe("the cell editor's pure parts", () => {
  it("the list goes below the cell, or above when the window has no room below", () => {
    expect(listPlace({ y: 100, h: 34 }, 200, 800)).toBe("below");
    expect(listPlace({ y: 700, h: 34 }, 200, 800)).toBe("above");
    /* no room either way: the side with more */
    expect(listPlace({ y: 60, h: 34 }, 900, 800)).toBe("below");
  });

  it("1 to 9 pick a level by its place, 0 clears; anything else is no pick", () => {
    expect(digitPick("1", 3)).toBe(1);
    expect(digitPick("3", 3)).toBe(3);
    expect(digitPick("4", 3)).toBeNull();
    expect(digitPick("0", 3)).toBe(0);
    expect(digitPick("a", 3)).toBeNull();
    expect(digitPick("Enter", 3)).toBeNull();
  });
});

describe("a level, picked on the cell (issue 214)", () => {
  it("drawn on the cell clicked: the column's levels, the cell's own chosen, and it has the keyboard", () => {
    const store = createStore<EditorState | null>(state());
    render(<CellEditor store={store} act={actions(store)} />);
    const list = screen.getByRole("listbox", { name: "Ada Test: N-RN.1" });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "–",
      "NYE1",
      "ME2",
    ]);
    expect(screen.getByRole("option", { selected: true }).textContent).toBe(
      "ME2",
    );
    expect(document.activeElement).toBe(list);
    const at = list.parentElement!;
    expect(at.style.left).toBe("200px");
    expect(at.style.top).toBe("120px");
  });

  it("a click on a level sets it and closes the cell; nothing is saved", () => {
    const store = createStore<EditorState | null>(state());
    const act = actions(store);
    render(<CellEditor store={store} act={act} />);
    fireEvent.click(screen.getByRole("option", { name: /NYE/ }));
    expect(act.set).toHaveBeenCalledWith("ada@x.org", "nye");
    expect(act.cellDone).toHaveBeenCalledOnce();
    expect(act.confirm).not.toHaveBeenCalled();
  });

  it("the keyboard: arrows choose, Enter keeps it and goes down, Shift+Enter up, a digit picks and goes down, Escape puts it back", () => {
    const store = createStore<EditorState | null>(state());
    const act = actions(store);
    render(<CellEditor store={store} act={act} />);
    const list = screen.getByRole("listbox");
    fireEvent.keyDown(list, { key: "ArrowUp" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(act.set).toHaveBeenLastCalledWith("ada@x.org", "nye");
    expect(act.cellMove).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(list, { key: "Enter", shiftKey: true });
    expect(act.cellMove).toHaveBeenLastCalledWith(-1);
    fireEvent.keyDown(list, { key: "2" });
    expect(act.set).toHaveBeenLastCalledWith("ada@x.org", "me");
    fireEvent.keyDown(list, { key: "0" });
    expect(act.set).toHaveBeenLastCalledWith("ada@x.org", "");
    fireEvent.keyDown(list, { key: "Escape" });
    expect(act.cellCancel).toHaveBeenCalledOnce();
  });

  it("nothing on a locked column, after Save is pressed, or with no cell", () => {
    for (const p of [
      { blocked: "This term's grades are locked in Toddle." },
      { phase: "confirm" as const },
      { cell: null },
    ]) {
      const store = createStore<EditorState | null>(state(p));
      const { container } = render(
        <CellEditor store={store} act={actions(store)} />,
      );
      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });
});

describe("a score, typed in the cell (issue 214)", () => {
  const score: Column = {
    ...rubric,
    raw: {},
    edit: { kind: "score", max: "10" },
  };

  it("a number box in the cell, out of the maximum; Enter keeps it and goes down", () => {
    const store = createStore<EditorState | null>(state({ col: score }));
    const act = actions(store);
    render(<CellEditor store={store} act={act} />);
    const box = screen.getByRole("textbox", { name: "Ada Test: N-RN.1" });
    expect(screen.getByText("/10")).toBeTruthy();
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: " 7.5 " } });
    expect(act.set).toHaveBeenLastCalledWith("ada@x.org", "7.5");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(act.cellMove).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect(act.cellMove).toHaveBeenLastCalledWith(-1);
  });

  it("a score the column cannot take keeps the cell until it is fixed or Escape", () => {
    const store = createStore<EditorState | null>(
      state({ col: score, pending: { "ada@x.org": "11" } }),
    );
    const act = actions(store);
    render(<CellEditor store={store} act={act} />);
    const box = screen.getByRole("textbox");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(act.cellMove).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(act.cellCancel).toHaveBeenCalledOnce();
  });
});
