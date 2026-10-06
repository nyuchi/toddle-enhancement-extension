import { afterEach, describe, expect, it } from "vitest";

import {
  blocksOf,
  dashRows,
  ensurePageStyle,
  hideTheirs,
  markNow,
  nameBox,
  restoreToddle,
  rowLabel,
  textOf,
} from "./dashboard";

/* The Students tab as Toddle draws it (field names and structure only; the
   stand-in in e2e/toddle.mjs is the same). */
function dashboard() {
  document.body.innerHTML = `<table id="dash"><thead><tr id="head">
<th></th><th>Student</th>
<th><div>Block 1</div><div>8:30 - 9:50 am</div></th>
<th><div>Block 2</div><div>10:00 - 11:20 am</div></th>
<th><div>Advisory</div></th>
</tr></thead><tbody>${["Moyo, Alex", "Chen, Bo"]
    .map(
      (n) => `<tr><td><input type="checkbox"></td><td>
<div class="StudentsAttendanceDetailsTable__avatarWithSubtextContainer___t">
<div aria-label="Show profile details for ${n}">AM</div>
<div class="StudentsAttendanceDetailsTable__nameSubtext___t"><div class="dash-name">${n}</div><div class="dash-sub">Biology 1+1 more</div></div>
</div></td><td>P</td><td>P</td><td>P</td></tr>`,
    )
    .join("")}</tbody></table>`;
  return document.getElementById("dash") as HTMLTableElement;
}

afterEach(() => {
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

describe("the Students tab's markup", () => {
  it("finds each row, its avatar's label, and Toddle's line under the name", () => {
    dashboard();
    const rows = dashRows();
    expect(rows.map(rowLabel)).toEqual([
      "Show profile details for Moyo, Alex",
      "Show profile details for Chen, Bo",
    ]);
    const at = nameBox(rows[0]!);
    expect(at?.theirs.className).toBe("dash-sub");
    /* our own hosts in the box are never taken for Toddle's line */
    const ours = document.createElement("div");
    ours.setAttribute("data-tee-feature", "attendance-now");
    at!.box.appendChild(ours);
    expect(nameBox(rows[0]!)?.theirs.className).toBe("dash-sub");
    /* a name with no line under it: nothing to stand in for */
    at!.theirs.remove();
    expect(nameBox(rows[0]!)).toBe(null);
  });

  it("reads each header's words spaced, and finds the blocks with their columns", () => {
    const table = dashboard();
    expect(textOf(table.tHead!.rows[0]!.cells[2]!)).toBe(
      "Block 1 8:30 - 9:50 am",
    );
    expect(
      blocksOf(table).map(({ key, start, end }) => ({ key, start, end })),
    ).toEqual([
      { key: 2, start: 510, end: 590 },
      { key: 3, start: 600, end: 680 },
    ]);
  });

  it("hides Toddle's line and shows it again, never removing it", () => {
    dashboard();
    const theirs = nameBox(dashRows()[0]!)!.theirs;
    hideTheirs(theirs, true);
    expect(theirs.getAttribute("data-tee-sub")).toBe("hidden");
    expect(theirs.isConnected).toBe(true);
    hideTheirs(theirs, false);
    expect(theirs.hasAttribute("data-tee-sub")).toBe(false);
  });

  it("borders the current block's column, header to last row, and only that one", () => {
    const table = dashboard();
    const [b1, b2] = blocksOf(table);
    markNow([{ table, block: b2! }]);
    const marked = [...document.querySelectorAll(".tee-now-col")];
    expect(marked).toHaveLength(3);
    expect(
      marked.every((c) => (c as HTMLTableCellElement).cellIndex === 3),
    ).toBe(true);
    expect(marked[0]!.classList.contains("tee-now-top")).toBe(true);
    expect(marked[2]!.classList.contains("tee-now-bottom")).toBe(true);
    expect(marked[1]!.classList.contains("tee-now-bottom")).toBe(false);
    /* the clock moves on: the old column is unmarked */
    markNow([{ table, block: b1! }]);
    expect(
      [...document.querySelectorAll(".tee-now-col")].map(
        (c) => (c as HTMLTableCellElement).cellIndex,
      ),
    ).toEqual([2, 2, 2]);
    markNow([{ table, block: null }]);
    expect(document.querySelectorAll(".tee-now-col")).toHaveLength(0);
  });

  it("restores everything it changed on Toddle's elements", () => {
    const table = dashboard();
    hideTheirs(nameBox(dashRows()[0]!)!.theirs, true);
    markNow([{ table, block: blocksOf(table)[0]! }]);
    restoreToddle();
    expect(
      document.querySelectorAll("[data-tee-sub], .tee-now-col"),
    ).toHaveLength(0);
  });

  it("puts its rules on the page once", () => {
    ensurePageStyle("a{}");
    ensurePageStyle("b{}");
    const styles = document.querySelectorAll("#tee-attendance-style");
    expect(styles).toHaveLength(1);
    expect(styles[0]!.textContent).toBe("a{}");
  });
});
