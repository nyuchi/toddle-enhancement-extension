/**
 * The gradebook on a stand-in of Toddle's gradebook, end to end inside
 * jsdom: where each piece mounts, that each sits in a closed shadow root,
 * and what a page script can and cannot make it do. One page, one run: the
 * steps below follow on from each other.
 */
import { act } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { XLSX_MIME } from "@/lib/xlsx";
import { pageWorld } from "@/toddle/gradebook/bridge";

import { startGradebook } from "./index";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const ESSAY = {
  assignmentId: "4001",
  title: "Essay",
  assessmentType: "SA",
  tools: ["STANDARD_BASED_RUBRIC", "CHECKLIST"],
  toolIds: ["71_RUBRIC", "72_CHECKLIST"],
  learningGoals: false,
};
/* Toddle's own getGradebookAssignments answer for these assessments, as
   the page world hands it over (GBX_ASSIGNMENT_PAGES) */
type Listed = typeof ESSAY;
const pagesOf = (...list: Listed[]) => ({
  pages: [
    {
      data: {
        node: {
          assignments: {
            edges: list.map((a) => ({
              node: {
                id: a.assignmentId,
                content: {
                  title: { value: a.title },
                  assessmentType: { value: a.assessmentType },
                  isLearningGoalsEvaluationEnabled: a.learningGoals,
                  assessmentTools: {
                    edges: a.tools.map((t, i) => ({
                      node: { id: a.toolIds[i], assessmentToolType: t },
                    })),
                  },
                },
              },
            })),
          },
        },
      },
    },
  ],
});
const RUBRIC = "4001__evaluationStatus__71_RUBRIC";
const CHECKLIST = "4001__evaluationStatus__72_CHECKLIST";

const ANSWER = {
  data: {
    node: {
      id: "4001",
      content: {
        assessmentType: { value: "SA" },
        assessmentTools: {
          edges: [
            {
              node: {
                id: "72_CHECKLIST",
                assessmentToolType: "CHECKLIST",
                assessmentToolItem: {
                  id: "72",
                  title: "Checklist",
                  checklistItems: [{ id: "i1", label: "Step 1" }],
                  checklistOptionItems: [{ id: "y", label: "Yes" }],
                },
              },
            },
          ],
        },
      },
      assignedStudents: [
        {
          status: "",
          student: {
            id: "1",
            firstName: "Al",
            lastName: "Ant",
            email: "a@x.test",
          },
          toolResponses: [
            { toolId: "72", toolResponses: [{ rowId: "i1", columnId: "y" }] },
          ],
        },
      ],
    },
  },
};

/* ---------- the stand-in page and extension ---------- */

const roots = new Map<Element, ShadowRoot>();
/* the private channel: the gradebook's end, and gradebook-grid.js's (played here) */
const channel = new MessageChannel();
const sent: Record<string, unknown>[] = [];
const onWindow: unknown[] = [];
const sendMessage = vi.fn(() => Promise.resolve());
let settingsListener:
  | ((c: Record<string, { newValue: unknown }>, area: string) => void)
  | null = null;
let licenceChanged: (() => void) | null = null;
let licence = false;

const W = window as unknown as Record<string, unknown>;
const chromeStub = {
  runtime: { getManifest: () => ({ version: "9.9.9" }), sendMessage },
  storage: {
    local: { get: () => Promise.resolve({}) },
    onChanged: {
      addListener: (fn: typeof settingsListener) => (settingsListener = fn),
    },
  },
};

beforeAll(async () => {
  document.body.innerHTML = `
    <div id="wrap">
      <div class="AssessmentGradebookDataGrid__container___t" id="grid"></div>
      <table class="gradebook-table-header"><thead>
        <tr><th data-gbx-aid="4001"><div><div class="lbl">Essay</div></div></th>
            <th data-gbx-aid="9100"><div><div class="lbl">Semester total</div></div></th></tr>
        <tr><th data-gbx-col="${RUBRIC}"><div><div class="lbl">Rubric</div></div></th>
            <th data-gbx-col="${CHECKLIST}"><div><div class="lbl">Checklist</div></div></th></tr>
      </thead></table>
    </div>`;
  /* the original, only ever called with .call(this, …) */
  // oxlint-disable-next-line typescript/unbound-method
  const attach = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (
    this: Element,
    init: ShadowRootInit,
  ) {
    const r = attach.call(this, init);
    roots.set(this, r);
    return r;
  });
  vi.spyOn(window, "postMessage").mockImplementation(((msg: unknown) => {
    onWindow.push(msg);
  }) as typeof window.postMessage);
  channel.port2.onmessage = (ev: MessageEvent) =>
    sent.push(ev.data as Record<string, unknown>);
  vi.stubGlobal("chrome", chromeStub);
  W.TEELicence = {
    can: () => licence,
    onChange: (fn: () => void) => (licenceChanged = fn),
  };
  W.TEEQueries = { GRADEBOOK: "q", GRADEBOOK_PLAIN: "qp", LG_UIDS: ["u"] };
  await act(async () => {
    startGradebook("", pageWorld(channel.port1));
    await Promise.resolve();
  });
});

afterAll(() => {
  channel.port1.close();
  channel.port2.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete W.TEELicence;
  delete W.TEEQueries;
});

const settle = () => new Promise((r) => setTimeout(r, 20));
/* gradebook-grid.js, on its end of the private channel */
async function fromPage(type: string, payload: unknown) {
  channel.port2.postMessage({ source: "GBX_PAGE", type, payload });
  await settle();
}
/* a page script, on the window, as any could before */
async function fromWindow(type: string, payload: unknown) {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { source: "GBX_PAGE", type, payload },
      source: window,
      origin: window.location.origin,
    }),
  );
  await settle();
}
const hosts = () => [
  ...document.querySelectorAll<HTMLElement>(
    '[data-tee-feature="gradebook-columns"]',
  ),
];
const toggleIn = (col: string) => {
  const host = document.querySelector(
    `th[data-gbx-col="${col}"] .gbx-arrow-host`,
  );
  return host ? roots.get(host)?.querySelector("button") : null;
};
const queries = () => sent.filter((m) => m.type === "GBX_QUERY");

describe("the gradebook on Toddle's page", () => {
  it("mounts the toolbar, the table's place and a toggle per expandable tool, each in a closed shadow root", async () => {
    await act(async () => fromPage("GBX_ASSIGNMENT_PAGES", pagesOf(ESSAY)));
    const all = hosts();
    /* toolbar, table, two tools, the essay's all-tools toggle; none on
       the Semester total */
    expect(all).toHaveLength(5);
    for (const h of all) expect(h.shadowRoot).toBeNull();
    expect(
      document.querySelector('th[data-gbx-aid="9100"] .gbx-arrow-host'),
    ).toBeNull();
    const bar = all[0]!;
    expect(bar.nextElementSibling?.id).toBe("grid");
    expect(roots.get(bar)!.querySelector(".gbx-bar")?.textContent).toContain(
      "Expand all",
    );
    expect(document.body.textContent).not.toContain("Expand all");
    expect(toggleIn(RUBRIC)?.textContent).toBe("›");
  });

  it("unlicensed: a toggle asks Toddle for nothing, opens nothing, and a script's click opens no tab", async () => {
    await act(async () => toggleIn(CHECKLIST)!.click());
    expect(queries()).toHaveLength(0);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(toggleIn(CHECKLIST)!.textContent).toBe("›");
  });

  it("unlicensed: a script picking one assessment loads nothing, and the list stays on all", async () => {
    const bar = hosts()[0]!;
    const select = roots.get(bar)!.querySelector("select")!;
    await act(async () => {
      select.value = "4001";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(queries()).toHaveLength(0);
    expect(select.value).toBe("");
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("a page script cannot reach in: a click on a host does nothing", async () => {
    licence = true;
    await act(async () => licenceChanged?.());
    for (const h of hosts())
      await act(async () =>
        h.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    expect(queries()).toHaveLength(0);
  });

  it("forged page messages of the wrong shape are read as nothing", async () => {
    await act(async () => {
      await fromPage("GBX_ASSIGNMENT_PAGES", {
        pages: [{ data: { node: { assignments: { edges: [5, null] } } } }, "x"],
      });
      await fromPage("GBX_COLUMNS", { columnIds: "nope" });
      await fromPage("GBX_HOVER", { key: {}, email: [] });
    });
    expect(hosts()).toHaveLength(2); // no assessment, no toggles
    await act(async () => fromPage("GBX_ASSIGNMENT_PAGES", pagesOf(ESSAY)));
    expect(hosts()).toHaveLength(5);
  });

  it("a page script on the window is not heard: only the private channel is", async () => {
    await act(async () =>
      fromWindow(
        "GBX_ASSIGNMENT_PAGES",
        pagesOf({ ...ESSAY, assignmentId: "6666", title: "Forged" }),
      ),
    );
    const bar = roots.get(hosts()[0]!)!;
    expect(bar.querySelector("select")?.textContent).toContain("Essay");
    expect(bar.querySelector("select")?.textContent).not.toContain("Forged");
    expect(hosts()).toHaveLength(5);
  });

  it("licensed: a tool's toggle asks for that assessment once, on the private channel, never on the window", async () => {
    await act(async () => {
      toggleIn(CHECKLIST)!.click();
      await settle();
    });
    const q = queries();
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({
      source: "GBX_CONTENT",
      opName: "gbxAssessment",
      query: "q",
      variables: { id: "4001", uids: ["u"] },
    });
    expect(onWindow).toEqual([]);
    expect(toggleIn(CHECKLIST)!.textContent).toBe("‹");
    expect(toggleIn(RUBRIC)!.textContent).toBe("›");
  });

  it("the answer draws a table in place of the grid, Toddle's words as text", async () => {
    const q = queries()[0]!;
    /* an answer under another id is not this question's */
    await act(async () =>
      fromPage("GBX_ANSWER", { id: "q999", result: ANSWER }),
    );
    expect(
      roots.get(hosts()[1]!)!.querySelector(".gbx-table")?.textContent,
    ).toContain("Loading students and results");
    await act(async () => fromPage("GBX_ANSWER", { id: q.id, result: ANSWER }));
    const panel = hosts()[1]!;
    const table = roots.get(panel)!.querySelector(".gbx-table");
    expect(table).not.toBeNull();
    expect(table!.querySelector("th.gbx-group")?.textContent).toBe(
      "Essay · Checklist",
    );
    expect(table!.querySelector(".gbx-chip")?.textContent).toBe("✓");
    expect(document.getElementById("grid")!.style.display).toBe("none");
  });

  it("the export: Excel by default and CSV beside it, each a file, both behind the licence", async () => {
    const made: Blob[] = [];
    const saved: string[] = [];
    /* jsdom has no object URLs: the file is the Blob handed to one */
    const U = URL as unknown as Record<string, unknown>;
    const had = { create: U.createObjectURL, revoke: U.revokeObjectURL };
    U.createObjectURL = (b: Blob) => {
      made.push(b);
      return "blob:test/" + made.length;
    };
    U.revokeObjectURL = () => {};
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        saved.push(this.download);
      });
    const bar = roots.get(hosts()[0]!)!;
    const button = (name: string) =>
      [...bar.querySelectorAll("button")].find(
        (b) => b.getAttribute("aria-label") === name || b.textContent === name,
      )!;
    try {
      await act(async () => button("Export Excel").click());
      expect(saved).toEqual(["gradebook-expanded.xlsx"]);
      expect(made[0]!.type).toBe(XLSX_MIME);
      const head = new Uint8Array(await made[0]!.arrayBuffer()).slice(0, 4);
      expect([...head]).toEqual([0x50, 0x4b, 0x03, 0x04]); // a ZIP
      await act(async () => button("Export CSV").click());
      expect(saved).toEqual([
        "gradebook-expanded.xlsx",
        "gradebook-expanded.csv",
      ]);
      expect(made[1]!.type).toBe("text/csv;charset=utf-8;");
      /* without a licence: neither makes a file, and a script's click
         opens no licence page either */
      licence = false;
      await act(async () => button("Export Excel").click());
      await act(async () => button("Export CSV").click());
      expect(made).toHaveLength(2);
      expect(saved).toHaveLength(2);
      expect(sendMessage).not.toHaveBeenCalled();
    } finally {
      licence = true;
      click.mockRestore();
      U.createObjectURL = had.create;
      /* the file's address is let go 3s later: keep that call harmless */
      U.revokeObjectURL = had.revoke ?? (() => {});
    }
  });

  it("a licence that lapses closes what it opened (fails closed); nothing opens again by itself", async () => {
    licence = false;
    await act(async () => licenceChanged?.());
    expect(roots.get(hosts()[1]!)!.querySelector(".gbx-table")).toBeNull();
    expect(document.getElementById("grid")!.style.display).toBe("");
    expect(toggleIn(CHECKLIST)!.textContent).toBe("›");
    licence = true;
    await act(async () => licenceChanged?.());
    expect(roots.get(hosts()[1]!)!.querySelector(".gbx-table")).toBeNull();
    expect(toggleIn(CHECKLIST)!.textContent).toBe("›");
  });

  it("switched off: nothing of ours is left, and Toddle's grid is back", async () => {
    await act(async () =>
      settingsListener?.(
        { teeSettings: { newValue: { gradebook: false } } },
        "local",
      ),
    );
    expect(hosts()).toHaveLength(0);
    expect(document.getElementById("grid")!.style.display).toBe("");
    expect(
      document.querySelector(".gbx-host, .gbx-th, #gbx-grid-style"),
    ).toBeNull();
    const before = queries().length;
    await act(async () => fromPage("GBX_ASSIGNMENT_PAGES", pagesOf(ESSAY)));
    expect(hosts()).toHaveLength(0);
    expect(queries()).toHaveLength(before);
  });
});
