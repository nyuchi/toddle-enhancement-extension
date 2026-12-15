import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createStore } from "@/lib/store";

import {
  ColumnEditor,
  type EditorActions,
  type EditorState,
  changesOf,
} from "./ColumnEditor";
import type { Column, Student } from "./parse";

afterEach(cleanup);

const students: Student[] = ["Ada", "Ben", "Cy"].map((n, i) => ({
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
const state = (p: Partial<EditorState> = {}): EditorState => ({
  aid: "4001",
  title: "Math 2",
  group: "Standards-based rubric",
  col: rubric,
  students,
  pending: {},
  focus: "ben@x.org",
  blocked: null,
  phase: "edit",
  saved: 0,
  failed: 0,
  canUndo: false,
  cell: null,
  ...p,
});
const actions = (store: ReturnType<typeof createStore<EditorState | null>>) => {
  const act: EditorActions = {
    set: vi.fn((email: string, value: string) => {
      const st = store.get()!;
      store.set({ ...st, pending: { ...st.pending, [email]: value } });
    }),
    review: vi.fn(() => store.set({ ...store.get()!, phase: "confirm" })),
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
};

describe("the column editor (issue 208)", () => {
  it("every student, each with the column's own levels, the current one chosen", () => {
    const store = createStore<EditorState | null>(state());
    render(<ColumnEditor store={store} act={actions(store)} />);
    const selects = screen.getAllByRole("combobox");
    expect(selects).toHaveLength(3);
    expect((selects[0] as HTMLSelectElement).value).toBe("me");
    expect((selects[1] as HTMLSelectElement).value).toBe("");
    expect(
      [...(selects[0] as HTMLSelectElement).options].map((o) => o.textContent),
    ).toEqual(["–", "NYE · Not yet evident", "ME · Meeting expectations"]);
    /* it starts where the teacher clicked */
    expect(document.activeElement).toBe(selects[1]);
  });

  it("a column filled in: counted, then a summary to confirm before anything is saved", () => {
    const store = createStore<EditorState | null>(state());
    const act = actions(store);
    render(<ColumnEditor store={store} act={act} />);
    const save = () => screen.getByRole("button", { name: /^Save/ });
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects[1]!, { target: { value: "me" } });
    fireEvent.change(selects[2]!, { target: { value: "nye" } });
    /* the same as before is no change */
    fireEvent.change(selects[0]!, { target: { value: "me" } });
    expect(screen.getByText("2 changes")).toBeTruthy();
    fireEvent.click(save());
    expect(act.confirm).not.toHaveBeenCalled();
    expect(screen.getByText(/Save 2 grades to Toddle for/)).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      ["Test, Ben– → ME", "Test, Cy– → NYE"],
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    expect(act.confirm).toHaveBeenCalledOnce();
  });

  it("a score: a number up to the maximum, never more", () => {
    const score: Column = {
      ...rubric,
      raw: {},
      edit: { kind: "score", max: "10" },
    };
    const store = createStore<EditorState | null>(state({ col: score }));
    render(<ColumnEditor store={store} act={actions(store)} />);
    const inputs = screen.getAllByRole("textbox");
    fireEvent.change(inputs[0]!, { target: { value: "12" } });
    expect(
      (screen.getByRole("button", { name: /^Save/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.change(inputs[0]!, { target: { value: "9.5" } });
    expect(
      (screen.getByRole("button", { name: /^Save/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("a locked term says why, and nothing can be changed", () => {
    const store = createStore<EditorState | null>(
      state({ blocked: "This term's grades are locked in Toddle." }),
    );
    render(<ColumnEditor store={store} act={actions(store)} />);
    expect(screen.getByText(/locked in Toddle/)).toBeTruthy();
    for (const s of screen.getAllByRole("combobox"))
      expect((s as HTMLSelectElement).disabled).toBe(true);
  });

  it("after a save: what was saved, and Undo", () => {
    const store = createStore<EditorState | null>(
      state({ phase: "saved", saved: 2, canUndo: true }),
    );
    const act = actions(store);
    render(<ColumnEditor store={store} act={act} />);
    expect(screen.getByText(/Saved 2 grades to Toddle/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(act.undo).toHaveBeenCalledOnce();
  });

  it("changesOf: only real ones, in class order", () => {
    expect(
      changesOf({
        col: rubric,
        students,
        pending: { "cy@x.org": "nye", "ada@x.org": "me", "ben@x.org": "x" },
      }).map((c) => [c.student.first, c.from, c.to]),
    ).toEqual([["Cy", "", "NYE"]]);
  });
});

describe("in the sidebar (issue 214)", () => {
  it("a region, not a dialog, with no Close of its own: the sidebar's × closes it", () => {
    const store = createStore<EditorState | null>(state());
    render(<ColumnEditor store={store} act={actions(store)} embedded />);
    expect(
      screen.getByRole("region", { name: "Edit grades: N-RN.1" }),
    ).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("while a cell is being edited in the grid, the sidebar does not take the keyboard", () => {
    const store = createStore<EditorState | null>(
      state({
        cell: {
          email: "ben@x.org",
          box: { x: 0, y: 0, w: 90, h: 34 },
          before: undefined,
        },
      }),
    );
    render(<ColumnEditor store={store} act={actions(store)} embedded />);
    expect(document.activeElement).toBe(document.body);
  });
});
