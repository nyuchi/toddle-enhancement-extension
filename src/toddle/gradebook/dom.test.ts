import { afterEach, describe, expect, it } from "vitest";

import { HEADER_STYLE } from "@/tokens/gradebook";

import { cellBox, pageWorld, readAnswer, readPageMessage } from "./bridge";
import {
  type HeaderGroup,
  clearHeader,
  headerEl,
  headerIntact,
  headerRules,
  headerTip,
  paintHeader,
  toggleCells,
  ensureHeaderStyle,
} from "./dom";

/* Toddle's header, as the stand-in draws it: the Students cell spans both
   rows, so the tool row's cells start one column in. */
function page() {
  document.body.innerHTML = `
    <table class="gradebook-table-header" style="width: 400px;"><thead>
      <tr><th rowspan="2">Students</th>
          <th data-gbx-aid="4001" colspan="2"><div>Essay</div></th>
          <th data-gbx-aid="9100"><div>Total</div></th></tr>
      <tr><th data-gbx-col="4001__evaluationStatus__71_RUBRIC"><div>Rubric</div></th>
          <th data-gbx-col="4001__evaluationStatus__72_CHECKLIST"><div>Checklist</div></th>
          <th>Letter</th></tr>
    </thead></table>`;
  return headerEl()!;
}
const IDS = [
  "student",
  "4001__evaluationStatus__71_RUBRIC",
  "4001__evaluationStatus__72_CHECKLIST",
  "9100__x",
];
const indexOf = (id: string) => IDS.indexOf(id);
const GROUPS: HeaderGroup[] = [
  {
    afterColumnId: "4001__evaluationStatus__71_RUBRIC",
    assignmentId: "4001",
    toolType: "STANDARD_BASED_RUBRIC",
    columns: [
      { key: "k1", title: "ARG.1", width: 92 },
      { key: "k2", title: "ARG.2", width: 92 },
    ],
  },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("our columns in Toddle's header", () => {
  it("go right after their tool's cell, under a widened assignment cell, and come out exactly", () => {
    const head = page();
    const before = head.outerHTML;
    const sig = paintHeader(GROUPS, {
      sig: "v1",
      last: "",
      indexOf,
      tipOf: (key) => (key === "k1" ? "Rubric\nArgument 1" : null),
    });
    expect(sig).toBe("v1");
    const row = [...head.tHead!.rows[1]!.cells].map((c) => c.textContent);
    expect(row).toEqual(["Rubric", "ARG.1", "ARG.2", "Checklist", "Letter"]);
    const essay = head.querySelector<HTMLTableCellElement>(
      '[data-gbx-aid="4001"]',
    )!;
    expect(essay.colSpan).toBe(4);
    expect(head.style.width).toBe("584px");
    expect(headerIntact(head, GROUPS, indexOf)).toBe(true);

    /* the tooltip is ours to give: not an attribute on Toddle's page */
    const inner = head.querySelector(".gbx-th-inner")!;
    expect(inner.hasAttribute("data-gbx-tip")).toBe(false);
    expect(headerTip(inner)).toBe("Rubric\nArgument 1");
    const forged = document.createElement("div");
    forged.className = "gbx-th-inner";
    forged.setAttribute("data-gbx-tip", "forged");
    document.body.appendChild(forged);
    expect(headerTip(forged)).toBeNull();
    forged.remove();

    clearHeader();
    expect(head.querySelectorAll(".gbx-th")).toHaveLength(0);
    expect(essay.colSpan).toBe(2);
    expect(essay.hasAttribute("data-gbx-span")).toBe(false);
    expect(head.style.width).toBe("400px");
    expect(head.outerHTML.replace(/ data-gbx-[a-z]+="[^"]*"/g, "")).toBe(
      before.replace(/ data-gbx-[a-z]+="[^"]*"/g, ""),
    );
  });

  it("an intact header is left alone; a disturbed one is drawn again", () => {
    const head = page();
    const opts = { sig: "v1", last: "", indexOf, tipOf: () => null };
    paintHeader(GROUPS, opts);
    const first = head.querySelector(".gbx-th");
    paintHeader(GROUPS, { ...opts, last: "v1" });
    expect(head.querySelector(".gbx-th")).toBe(first);
    first!.remove(); // Toddle re-rendered
    expect(headerIntact(head, GROUPS, indexOf)).toBe(false);
    paintHeader(GROUPS, { ...opts, last: "v1" });
    expect(head.querySelectorAll(".gbx-th")).toHaveLength(2);
  });

  it("text from Toddle is text, and a tool type cannot add classes", () => {
    const head = page();
    paintHeader(
      [
        {
          ...GROUPS[0]!,
          toolType: "X evil-class",
          columns: [
            { key: "k", title: "<img src=x onerror=alert(1)>", width: 80 },
          ],
        },
      ],
      { sig: "v", last: "", indexOf, tipOf: () => null },
    );
    const th = head.querySelector(".gbx-th")!;
    expect(th.querySelector("img")).toBeNull();
    expect(th.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(th.classList.contains("evil-class")).toBe(false);
  });
});

describe("where the toggles go", () => {
  it("every labelled cell, tools first; an unlabelled cell gets none", () => {
    const cells = toggleCells(page());
    expect(cells.map((c) => [c.kind, c.target])).toEqual([
      ["tool", "4001__evaluationStatus__71_RUBRIC"],
      ["tool", "4001__evaluationStatus__72_CHECKLIST"],
      ["all", "4001"],
      ["all", "9100"],
    ]);
    expect(cells[0]!.host.tagName).toBe("DIV");
  });

  it("the page rules name no colour of their own: each is src/tokens/gradebook.ts's", () => {
    const known = Object.values(HEADER_STYLE);
    for (const m of headerRules().matchAll(
      /(background|color|box-shadow):([^;}]+)/g,
    ))
      expect(
        known.some((c) => m[2]!.includes(c)),
        m[2],
      ).toBe(true);
  });

  it("a toggle in a header cell with no wrapper of its own leaves the cell a table cell (a live gradebook, 9 December 2026: a flexed <th> left the table and its tool row doubled in height)", () => {
    document.body.innerHTML = `
      <table><thead><tr><th>A</th><th>B</th></tr>
      <tr><th data-gbx-col="1__evaluationStatus__2_SCORE">/10</th>
          <th data-gbx-col="3__evaluationStatus__4_RUBRIC"><div>Rubric</div></th></tr></thead></table>`;
    ensureHeaderStyle();
    const head = document.querySelector("table") as HTMLTableElement;
    const [bare, wrapped] = toggleCells(head);
    /* a cell whose label is bare text hosts the toggle itself */
    expect(bare!.host.tagName).toBe("TH");
    expect(wrapped!.host.tagName).toBe("DIV");
    for (const c of [bare!, wrapped!]) c.host.classList.add("gbx-host");
    const th = bare!.host;
    expect(getComputedStyle(th).display).not.toBe("flex");
    expect(getComputedStyle(wrapped!.host).display).toBe("flex");
  });
});

describe("messages from the page world", () => {
  it("the grid's score columns (issue 225): text only, bounded, a cell per column", () => {
    const m = readPageMessage({
      source: "GBX_PAGE",
      type: "GBX_SCORES",
      payload: {
        seq: 3,
        columns: [{ id: "5100__5100-TOTAL_SCORE", title: "Unit test", x: 1 }],
        rows: [
          { key: "a@x.test", name: "Al Ant", cells: [7, "extra"], more: {} },
          { key: { nope: 1 }, name: null, cells: "no" },
        ],
      },
    });
    expect(m).toEqual({
      type: "GBX_SCORES",
      seq: 3,
      scores: {
        columns: [{ id: "5100__5100-TOTAL_SCORE", title: "Unit test" }],
        rows: [
          { key: "a@x.test", name: "Al Ant", cells: ["7"] },
          { key: "", name: "", cells: [""] },
        ],
      },
    });
    const many = readPageMessage({
      source: "GBX_PAGE",
      type: "GBX_SCORES",
      payload: {
        columns: [{ id: "c", title: "t".repeat(500) }],
        rows: Array.from({ length: 1500 }, () => ({ cells: ["1"] })),
      },
    });
    expect(many?.type === "GBX_SCORES" && many.scores.rows.length).toBe(1000);
    expect(
      many?.type === "GBX_SCORES" && many.scores.columns[0]!.title.length,
    ).toBe(200);
  });

  it("only the page world's, and only the fields used, as text", () => {
    expect(
      readPageMessage({ source: "OTHER", type: "GBX_COLUMNS" }),
    ).toBeNull();
    expect(
      readPageMessage({ source: "GBX_PAGE", type: "GBX_NOPE" }),
    ).toBeNull();
    /* Toddle's own answers, as they came: read into the fields used, as
       text; the first page's, then the later pages' not seen yet */
    const page = (edges: unknown[]) => ({
      data: { node: { assignments: { edges } } },
    });
    expect(
      readPageMessage({
        source: "GBX_PAGE",
        type: "GBX_ASSIGNMENT_PAGES",
        payload: {
          pages: [
            page([
              {
                node: {
                  id: 4001,
                  extra: 1,
                  content: {
                    title: { value: { x: 1 } },
                    assessmentTools: {
                      edges: [
                        { node: { id: 7, assessmentToolType: "SCORE" } },
                        { node: {} },
                      ],
                    },
                  },
                },
              },
              { node: { content: { title: { value: "no id" } } } },
              "junk",
            ]),
            page([{ node: { id: "4001" } }, { node: { id: "4002" } }]),
            "not a page",
          ],
        },
      }),
    ).toEqual({
      type: "GBX_ASSIGNMENTS",
      assignments: [
        {
          assignmentId: "4001",
          title: "",
          assessmentType: "",
          tools: ["SCORE", ""],
          toolIds: ["7", ""],
          learningGoals: false,
        },
        {
          assignmentId: "4002",
          title: "",
          assessmentType: "",
          tools: [],
          toolIds: [],
          learningGoals: false,
        },
      ],
    });
    /* an answer with no list (an error): nothing heard, the list stays */
    expect(
      readPageMessage({
        source: "GBX_PAGE",
        type: "GBX_ASSIGNMENT_PAGES",
        payload: { pages: [{ errors: [{ message: "x" }] }] },
      }),
    ).toBeNull();
    /* the old, already-read message is no longer the page world's */
    expect(
      readPageMessage({
        source: "GBX_PAGE",
        type: "GBX_ASSIGNMENTS",
        payload: { assignments: [{ assignmentId: "1" }] },
      }),
    ).toBeNull();
    expect(
      readPageMessage({
        source: "GBX_PAGE",
        type: "GBX_COLUMNS",
        payload: { columnIds: "x" },
      }),
    ).toEqual({ type: "GBX_COLUMNS", columnIds: null });
  });
});

describe("the private channel to the page world", () => {
  it("answers are read by id, as data, and only GBX_ANSWER is one", () => {
    expect(
      readAnswer({
        source: "GBX_PAGE",
        type: "GBX_ANSWER",
        payload: { id: "q1", result: { data: null }, extra: 1 },
      }),
    ).toEqual({ id: "q1", result: { data: null } });
    expect(
      readAnswer({
        source: "GBX_PAGE",
        type: "GBX_ANSWER",
        payload: { id: "q2", error: {} },
      }),
    ).toEqual({ id: "q2", error: "error" });
    expect(readAnswer({ source: "GBX_PAGE", type: "GBX_ANSWER" })).toBeNull();
    expect(
      readAnswer({
        source: "GBX_PAGE",
        type: "GBX_HOVER",
        payload: { id: "q1" },
      }),
    ).toBeNull();
  });

  it("an element named like the port (DOM clobbering) is no channel: nothing is sent, every query is refused at once", async () => {
    const el = document.createElement("div");
    el.id = "__TEE_GRADEBOOK_PORT__";
    document.body.appendChild(el);
    const posted: unknown[] = [];
    const spy = (m: MessageEvent) => {
      if (m.origin !== window.location.origin) return;
      posted.push(m);
    };
    window.addEventListener("message", spy);
    try {
      const page = pageWorld();
      page.send("GBX_PING");
      await expect(
        page.ask("getAssignmentBasicDetails", "q", {}),
      ).resolves.toEqual({
        error: "no channel",
      });
      await new Promise((r) => setTimeout(r, 10));
      expect(posted).toEqual([]);
    } finally {
      window.removeEventListener("message", spy);
      el.remove();
    }
  });
});

describe("Toddle's header table, under either name", () => {
  it("finds the header Toddle draws since October 2026 (NewDataGridAdapters__headerTable___<hash>)", () => {
    document.body.innerHTML = `
      <table class="NewDataGridAdapters__headerTable___Hq3x9"><thead>
        <tr><th data-gbx-aid="4001" colspan="2"><div>Essay</div></th></tr>
        <tr><th class="leafSubHeaderRowCell" data-gbx-col="4001__evaluationStatus__71_RUBRIC"><div>Rubric</div></th>
            <th class="leafSubHeaderRowCell" data-gbx-col="4001__evaluationStatus__72_CHECKLIST"><div>Checklist</div></th></tr>
      </thead></table>`;
    const head = headerEl();
    expect(head).not.toBeNull();
    expect(toggleCells(head!).map((c) => c.kind + ":" + c.target)).toEqual([
      "tool:4001__evaluationStatus__71_RUBRIC",
      "tool:4001__evaluationStatus__72_CHECKLIST",
      "all:4001",
    ]);
  });

  it("still finds the old one, and nothing else", () => {
    document.body.innerHTML = `<table class="gradebook-table-header"><thead><tr><th></th></tr><tr><th></th></tr></thead></table>`;
    expect(headerEl()).not.toBeNull();
    document.body.innerHTML = `<table class="SomethingElse"><thead><tr><th></th></tr><tr><th></th></tr></thead></table>`;
    expect(headerEl()).toBeNull();
  });
});

describe("Toddle's renamed header: widths, borders and column list", () => {
  /* As Toddle draws it since October 2026: a CSS-module class, a
     <colgroup> with one <col> per column, the cells' own classes giving
     their borders, and the assessment cell pinned to its width. */
  function newPage() {
    document.body.innerHTML = `
      <table class="NewDataGridAdapters__headerTable___Hq3x9" style="width: 400px;">
        <colgroup><col style="width: 120px;"><col style="width: 100px;"><col style="width: 100px;"><col style="width: 80px;"></colgroup>
        <thead>
        <tr><th rowspan="2">Students</th>
            <th data-gbx-aid="4001" colspan="2" style="width: 200px; min-width: 200px; max-width: 200px;"><div>Essay</div></th>
            <th data-gbx-aid="9100"><div>Total</div></th></tr>
        <tr><th class="GradebookTable__leafSubHeaderRowCell___a1 cell-border" data-gbx-col="4001__evaluationStatus__71_RUBRIC"><div>Rubric</div></th>
            <th class="GradebookTable__leafSubHeaderRowCell___a1 cell-border" data-gbx-col="4001__evaluationStatus__72_CHECKLIST"><div>Checklist</div></th>
            <th>Letter</th></tr>
      </thead></table>`;
    return headerEl()!;
  }

  it("our cells take Toddle's own cell classes (its borders), the assessment cell and a <col> per column widen by what was added, and all of it comes out exactly", () => {
    const head = newPage();
    const before = head.outerHTML;
    paintHeader(GROUPS, { sig: "v1", last: "", indexOf, tipOf: () => null });
    const ours = [...head.querySelectorAll<HTMLElement>("th.gbx-th")];
    expect(ours).toHaveLength(2);
    for (const th of ours) {
      expect(
        th.classList.contains("GradebookTable__leafSubHeaderRowCell___a1"),
      ).toBe(true);
      expect(th.classList.contains("cell-border")).toBe(true);
      expect(th.style.width).toBe("92px");
    }
    const essay = head.querySelector<HTMLElement>('[data-gbx-aid="4001"]')!;
    expect(essay.style.width).toBe("384px");
    expect(essay.style.maxWidth).toBe("384px");
    const cols = [
      ...head.querySelectorAll<HTMLTableColElement>("colgroup > col"),
    ];
    expect(cols.map((c) => c.style.width)).toEqual([
      "120px",
      "100px",
      "92px",
      "92px",
      "100px",
      "80px",
    ]);
    expect(head.style.width).toBe("584px");
    expect(headerIntact(head, GROUPS, indexOf)).toBe(true);

    clearHeader();
    expect(head.querySelectorAll(".gbx-th, col.gbx-col")).toHaveLength(0);
    expect(essay.style.width).toBe("200px");
    expect(head.style.width).toBe("400px");
    expect(head.outerHTML).toBe(before);
  });

  it("a table whose width is not set inline gets none of ours either, once cleared", () => {
    const head = newPage();
    head.removeAttribute("style");
    const before = head.outerHTML;
    paintHeader(GROUPS, { sig: "v1", last: "", indexOf, tipOf: () => null });
    clearHeader();
    expect(head.hasAttribute("style")).toBe(false);
    expect(head.outerHTML).toBe(before);
  });

  it("the table widens from the width it is laid out at, not its inline width (Toddle: 1668px inline, 2180px laid out by its <col> list)", () => {
    const head = newPage();
    head.style.width = "1668px";
    /* its <col> list as it lays it out: 1900 + 100 + 100 + 80 */
    head.querySelector<HTMLTableColElement>("col")!.style.width = "1900px";
    const laid = { width: 2180 } as DOMRect;
    head.getBoundingClientRect = () => laid;
    paintHeader(GROUPS, { sig: "v1", last: "", indexOf, tipOf: () => null });
    /* 2180 + two 92px columns: the grid's own total, not 1668 + 184 */
    expect(head.style.width).toBe("2364px");
    clearHeader();
    expect(head.style.width).toBe("1668px");
  });

  it("a header laid out wider than its columns: the table and the assessment cell follow the columns, so every header cell stays over its own column (a live gradebook, 9 December 2026)", () => {
    const head = newPage();
    /* laid out 520px wider than its 400px of columns */
    head.getBoundingClientRect = () => ({ width: 920 }) as DOMRect;
    const essay = head.querySelector<HTMLElement>('[data-gbx-aid="4001"]')!;
    essay.getBoundingClientRect = () => ({ width: 280 }) as DOMRect;
    paintHeader(GROUPS, { sig: "v1", last: "", indexOf, tipOf: () => null });
    /* 400 of Toddle's columns + two of ours at 92: the grid's own total */
    expect(head.style.width).toBe("584px");
    /* its two columns (100 + 100) + ours */
    expect(essay.style.width).toBe("384px");
  });
});

describe("a clicked cell's box (issue 214)", () => {
  it("four finite numbers of a cell's size, or null", () => {
    expect(cellBox({ x: 10, y: 20.5, w: 90, h: 34 })).toEqual({
      x: 10,
      y: 20.5,
      w: 90,
      h: 34,
    });
    expect(cellBox(null)).toBeNull();
    expect(cellBox({ x: "10", y: 20, w: 90, h: 34 })).toBeNull();
    expect(cellBox({ x: 10, y: Number.NaN, w: 90, h: 34 })).toBeNull();
    expect(cellBox({ x: 10, y: 20, w: 0, h: 34 })).toBeNull();
    expect(cellBox({ x: 10, y: 20, w: 90, h: 9999 })).toBeNull();
    expect(cellBox({ x: 1e9, y: 20, w: 90, h: 34 })).toBeNull();
  });

  it("a cell click carries its box, or none; a click with no key or email is none", () => {
    expect(
      readPageMessage({
        source: "GBX_PAGE",
        type: "GBX_CELL_CLICK",
        payload: {
          key: "4001_7_1",
          email: "a@x.org",
          box: { x: 1, y: 2, w: 3, h: 4 },
        },
      }),
    ).toEqual({
      type: "GBX_CELL_CLICK",
      key: "4001_7_1",
      email: "a@x.org",
      box: { x: 1, y: 2, w: 3, h: 4 },
    });
    expect(
      readPageMessage({
        source: "GBX_PAGE",
        type: "GBX_CELL_CLICK",
        payload: { key: "4001_7_1", email: "a@x.org", box: "near the top" },
      }),
    ).toMatchObject({ box: null });
    expect(
      readPageMessage({
        source: "GBX_PAGE",
        type: "GBX_CELL_CLICK",
        payload: { key: "", email: "a@x.org" },
      }),
    ).toBeNull();
  });
});
