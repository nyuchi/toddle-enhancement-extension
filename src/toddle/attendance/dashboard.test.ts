import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";

import {
  blocksOf,
  dashRows,
  ensurePageStyle,
  hideTheirs,
  markNow,
  nameBox,
  onDashboard,
  restoreToddle,
  rowBox,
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
    expect(at?.theirs?.className).toBe("dash-sub");
    /* our own hosts in the box are never taken for Toddle's line */
    const ours = document.createElement("div");
    ours.setAttribute("data-tee-feature", "attendance-now");
    at!.box.appendChild(ours);
    expect(nameBox(rows[0]!)?.theirs?.className).toBe("dash-sub");
    /* a name with no line under it: nothing to stand in for */
    at!.theirs!.remove();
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
    const theirs = nameBox(dashRows()[0]!)!.theirs!;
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
    hideTheirs(nameBox(dashRows()[0]!)!.theirs!, true);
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

  it("an element of Toddle's page with its style's id does not stop its rules", () => {
    const fake = document.createElement("div");
    fake.id = "tee-attendance-style";
    document.body.appendChild(fake);
    ensurePageStyle("c{}");
    expect(
      [...document.querySelectorAll("style")].map((s) => s.textContent),
    ).toEqual(["c{}"]);
    /* taken off the page: put back */
    document.querySelector("style")!.remove();
    ensurePageStyle("c{}");
    expect(document.querySelectorAll("style")).toHaveLength(1);
  });
});

/* ---------- the other tabs (the Excusals tab) ---------- */

/* The sidebar's page half's own rowBox (src/page-world/student-sidebar.js), handed
   over by its test hook before it touches anything: it takes a click on
   the rows this side draws lines for, so the two must agree on which row
   is which. */
let page: {
  rowBox: (t: Element, dashboard: boolean) => Element | null;
  onDashboard: (p: string) => boolean;
  textOf: (cell: Node) => string;
} = undefined as never;
runInNewContext(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../src/page-world/student-sidebar.js",
    ),
    "utf8",
  ),
  {
    window: { __TEE_TEST_HOOK__: (a: typeof page) => (page = a) },
    document,
    NodeFilter,
  },
);

const avatar = (name: string) =>
  `<div class="Avatar__container___t" aria-label="Show profile details for ${name}">AV</div>`;

/* What the Excusals tab may look like. Its markup is not known yet (no
   capture from Toddle): these are the shapes a row of a student's avatar
   and name can take, and the ones that are not a row. */
const EXCUSALS = `<table><thead><tr><th>Student</th><th>Reason</th><th>Requested by</th></tr></thead><tbody>
<tr id="plain"><td><div class="row">${avatar("Chen, Bo")}<span class="exc-name">Chen, Bo</span></div></td><td>Dentist</td><td></td></tr>
<tr id="flipped"><td><div class="row"><div class="av">${avatar("Moyo, Alex")}</div><div class="who"><a href="/platform/1/student-profile/8001/overview">Alex Moyo</a><div class="sub">Grade 11</div></div></div></td><td>Sick</td><td></td></tr>
<tr id="link"><td><div class="row">${avatar("Ng, Kai")}<a class="name-link" href="/platform/1/student-profile/8003/overview">Ng, Kai</a></div></td><td>Trip</td><td><div class="row">${avatar("Page, Ian")}<span>Ian Page</span></div></td></tr>
<tr id="alone"><td>${avatar("Diaz, Sam")}</td><td>Diaz, Sam</td><td></td></tr>
</tbody></table>
<div id="outside">${avatar("Lee, Jo")}<span>Lee, Jo</span></div>`;

describe("the dashboard's other tabs: a row is an avatar beside its name", () => {
  const triggers = () => [
    ...document.querySelectorAll<HTMLElement>("[aria-label]"),
  ];

  it("both halves find the same box for every avatar, on every page", () => {
    for (const html of [EXCUSALS, ""]) {
      if (html) document.body.innerHTML = html;
      else dashboard();
      for (const dash of [true, false])
        for (const t of triggers())
          expect(page.rowBox(t, dash), t.getAttribute("aria-label")!).toBe(
            rowBox(t, dash),
          );
    }
    for (const p of [
      "/platform/1/attendance-dashboard",
      "/platform/1/attendance-dashboard/excusals",
      "/platform/1/attendance-dashboard?tab=excusals",
      "/platform/1/attendance",
      "/platform/1/classes/2/attendance-dashboards",
      "/",
    ])
      expect(page.onDashboard(p), p).toBe(onDashboard(p));
    /* and read a cell's words the same way (a Periods-tab row's block) */
    document.body.innerHTML = `<table><tr><td><span>Block 1</span><span>8:30 - 9:50 am</span></td><td> Moyo,\n Alex </td><td></td></tr></table>`;
    for (const cell of document.querySelectorAll("td"))
      expect(page.textOf(cell)).toBe(textOf(cell));
  });

  it("finds a student's avatar and name, either way round, in a table cell on the dashboard", () => {
    document.body.innerHTML = EXCUSALS;
    const rows = dashRows(document, "/platform/1/attendance-dashboard");
    expect(rows.map(rowLabel)).toEqual([
      "Show profile details for Chen, Bo",
      "Show profile details for Moyo, Alex",
      "Show profile details for Ng, Kai",
      /* a member of staff is a row too: the page-world half says it is no
         student, and nothing is drawn for it */
      "Show profile details for Page, Ian",
    ]);
    /* an avatar alone in its cell, or not in a table: no row */
    expect(rows.some((r) => /Diaz|Lee/.test(rowLabel(r)))).toBe(false);
    /* anywhere but the dashboard: only the Students tab's own container */
    expect(dashRows(document, "/platform/1/attendance")).toEqual([]);
  });

  it("puts the lines with the name, after a name that is a link, and hides nothing", () => {
    document.body.innerHTML = EXCUSALS;
    const [plain, flipped, link] = dashRows(
      document,
      "/platform/1/attendance-dashboard",
    );
    expect(nameBox(plain!)).toEqual({
      box: document.querySelector("#plain .exc-name"),
      before: null,
      theirs: null,
    });
    /* the box with the name and its own line under it: ours go last */
    expect(nameBox(flipped!)).toEqual({
      box: document.querySelector("#flipped .who"),
      before: null,
      theirs: null,
    });
    /* a link: not inside it, after it (and after our own lines there) */
    const at = nameBox(link!)!;
    expect(at.box).toBe(document.querySelector("#link td .row"));
    expect(at.before).toBe(null);
    const ours = document.createElement("div");
    ours.setAttribute("data-tee-feature", "attendance-now");
    at.box.appendChild(ours);
    at.box.appendChild(document.createElement("span"));
    expect(nameBox(link!)!.before).toBe(at.box.lastChild);
  });
});
