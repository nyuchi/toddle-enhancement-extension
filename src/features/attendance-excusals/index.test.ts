/**
 * The Excusals tab's details on a stand-in of Toddle's markup (class names
 * and structure as captured; every name and value made up): the page-world
 * half's answer is stubbed, everything else is the real feature (its
 * decision, the observer, the hosts, Toddle's own lines hidden and shown
 * again, the Time out column).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { settings } from "@/lib/settings";

import type { ExcusalData } from "@/toddle/attendance/excusals-data";
import type { PageChannel } from "@/toddle/attendance/page-channel";

import { startAttendanceExcusals } from ".";
import { BELL, data, excusal, p } from "./fixtures";

/* ---------- Toddle's markup ---------- */

interface Shown {
  name: string;
  date: string;
  periods?: string;
  reason: string;
}

function row(r: Shown, rejected = false): string {
  return `<tr class="Table__row___x1">
<td class="Table__cell___x2 Table__sticky___x3"><div class="flex">
  <div class="StudentDetails__studentDetailsContainer___a1">
    <div><div><div class="BasicAccessPoint__popupChildren___b1"><span aria-label="Show profile details for ${r.name}">SO</span></div></div></div>
    <div class="StudentDetails__studentTextContainer___a2">
      <div class="StudentDetails__studentNameContainer___a3">
        <div class="StudentDetails__studentNametext___a4">${r.name}</div>
        <div class="StudentAlerts__container___c1">⚑</div>
      </div>
      <div class="StudentDetails__studentCourseNameText___a5"><div>Course A1</div><span class="MoreItemWithToolTip__container___d1"><a class="LinkWithTooltip__mainContainer___d2">+3 more</a></span></div>
    </div>
  </div>
</div></td>
<td class="Table__cell___x2 Table__duration___x4"><div class="flex"><div class="DurationText__durationDateText___e1"><div>${r.date}</div>${
    r.periods && !rejected
      ? `<div class="DurationText__periodText___e2">${r.periods}</div>`
      : ""
  }</div></div></td>
<td class="Table__cell___x2">${r.reason}</td>
<td class="Table__cell___x2">${rejected ? "<button>Restore</button>" : "<span>EX</span>"}</td>
</tr>`;
}

function table(rows: Shown[], rejected = false): string {
  return `<table class="Table__table___x0"><thead><tr>
<th class="Table__head___h1"><div class="Table__headInner___i1">Student name<svg class="Table__sort___s1"></svg></div></th><th class="Table__head___h1 Table__durationHead___h2"><div class="Table__headInner___i1"> Duration </div></th><th class="Table__head___h1"><div class="Table__headInner___i1">Excusal</div></th><th class="Table__head___h1"><div class="Table__headInner___i1">${rejected ? "" : "Attendance"}</div></th>
</tr></thead><tbody>${rows.map((r) => row(r, rejected)).join("")}</tbody></table>`;
}

const ONE: Shown = {
  name: "Student One",
  date: "6 Oct 26",
  periods: "P2, P1",
  reason: "Appointment",
};
const TWO: Shown = {
  name: "Student Two",
  date: "9 Oct 26 – 12 Oct 26",
  reason: "Family event",
};
const THREE: Shown = {
  name: "Student Three",
  date: "7 Oct 26",
  reason: "Illness",
};

const student = (n: string, id: string) => ({
  ...excusal().student,
  id,
  lastName: n,
  grade: "Grade 10",
  yearGroup: "Class of 2029",
});
const EX_ONE = excusal({
  id: "9001",
  durationType: "PARTIAL_DAY",
  periods: [p("102", "P2", "Block 2"), p("101", "P1", "Block 1")],
});
const EX_TWO = excusal({
  id: "9002",
  durationType: "MULTIPLE_DAYS",
  startDate: "2026-10-09",
  endDate: "2026-10-12",
  reason: "Family event",
  student: student("Two", "8102"),
});
const EX_THREE = excusal({
  id: "9003",
  startDate: "2026-10-07",
  endDate: "2026-10-07",
  reason: "Illness",
  student: student("Three", "8103"),
});

/* ---------- the extension around it ---------- */

let answer: ExcusalData = data({
  version: 1,
  all: [EX_TWO, EX_THREE],
  active: [EX_ONE],
  bell: BELL,
});
let changed: (() => void) | null = null;
const page: PageChannel = {
  tell: () => {},
  nowFor: () => Promise.resolve(undefined),
  askRows: () => Promise.resolve(null),
  askExcusals: (have) =>
    Promise.resolve(have === answer.version ? "same" : answer),
  onRowsChanged: (fn) => {
    changed = fn;
    return () => {};
  },
};

let stored: Record<string, unknown> = {};
const storageListeners: ((
  c: Record<string, chrome.storage.StorageChange>,
  area: string,
) => void)[] = [];
function setSettings(next: Record<string, unknown>) {
  stored = next;
  storageListeners.forEach((fn) =>
    fn({ teeSettings: { newValue: next } }, "local"),
  );
}

const hosts = (el: ParentNode = document) => [
  ...el.querySelectorAll<HTMLElement>(
    '[data-tee-feature="attendance-excusals"]',
  ),
];
const inside = (h: Element) =>
  h.shadowRoot?.lastElementChild?.textContent ?? "";
const tables = () => [...document.querySelectorAll("table")];
const view = (t: HTMLTableElement) => ({
  head: [...t.tHead!.rows[0]!.cells].map((c) => c.textContent?.trim()),
  rows: [...t.tBodies[0]!.rows].map((tr) => ({
    name: hosts(tr.cells[0]!).map(inside),
    duration: hosts(tr.cells[1]!).map(inside),
    timeOut: tr.cells[2]!.classList.contains("tee-ex-timeout-td")
      ? hosts(tr.cells[2]!).map(inside).join("")
      : "(no cell)",
    cells: tr.cells.length,
  })),
});

// oxlint-disable-next-line typescript/unbound-method
const attach = Element.prototype.attachShadow;
beforeAll(() => {
  vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (
    this: Element,
    init: ShadowRootInit,
  ) {
    return attach.call(this, { ...init, mode: "open" });
  });
  /* the switches, as the extension installs them */
  window.TEESettings = settings;
  window.TEELicence = {
    get state() {
      return { ready: true, valid: true, features: { attendance: true } };
    },
    onChange: () => {},
  } as unknown as typeof window.TEELicence;
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local: { get: () => Promise.resolve({ teeSettings: stored }) },
      onChanged: {
        addListener: (fn: (typeof storageListeners)[number]) =>
          storageListeners.push(fn),
      },
    },
  };
  history.replaceState(
    null,
    "",
    "/platform/1/attendance-dashboard?tab=excusals",
  );
  /* Upcoming & Ongoing: Ongoing, then Upcoming */
  document.body.innerHTML = `<div id="root">${table([ONE])}${table([TWO, THREE])}</div>`;
  startAttendanceExcusals(":host{}", page);
});
afterAll(() => vi.restoreAllMocks());

describe("the Excusals tab", () => {
  it("the Time out header is laid out like Duration's (inside Toddle's inner box, not bare text)", async () => {
    await vi.waitFor(() =>
      expect(document.querySelector(".tee-ex-timeout-th")).not.toBeNull(),
    );
    for (const th of document.querySelectorAll<HTMLTableCellElement>(
      ".tee-ex-timeout-th",
    )) {
      const box = th.firstElementChild;
      expect(box?.className).toBe("Table__headInner___i1");
      expect(box?.textContent?.trim()).toBe("Time out");
      expect(th.querySelector("svg, button")).toBeNull();
      expect(
        [...th.childNodes].filter(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
        ),
      ).toHaveLength(0);
    }
  });

  it("Upcoming & Ongoing: both tables, a Time out column after Duration in each", async () => {
    await vi.waitFor(() =>
      expect(tables().map(view)).toEqual([
        {
          head: [
            "Student name",
            "Duration",
            "Time out",
            "Excusal",
            "Attendance",
          ],
          rows: [
            {
              name: ["Grade 11 · Class of 2028"],
              duration: ["Periods · P1, P2"],
              timeOut: "8:00 – 10:50 am (2h 50m)",
              cells: 5,
            },
          ],
        },
        {
          head: [
            "Student name",
            "Duration",
            "Time out",
            "Excusal",
            "Attendance",
          ],
          rows: [
            {
              name: ["Grade 10 · Class of 2029"],
              duration: ["Multi-day"],
              timeOut: "2 days",
              cells: 5,
            },
            {
              name: ["Grade 10 · Class of 2029"],
              duration: ["Whole day"],
              timeOut: "1 day",
              cells: 5,
            },
          ],
        },
      ]),
    );
  });

  it("the type line sits right under the date, with or without Toddle's period line", () => {
    for (const box of document.querySelectorAll(
      '[class*="DurationText__durationDateText"]',
    )) {
      const kids = [...box.children];
      expect(kids[0]?.textContent).toMatch(/\d+ Oct 26/);
      expect(kids[1]?.getAttribute("data-tee-feature")).toBe(
        "attendance-excusals",
      );
    }
  });

  it("Toddle's course line and period line are hidden, never removed; flags left alone", () => {
    const course = document.querySelectorAll(
      '[class*="StudentDetails__studentCourseNameText"]',
    );
    expect([...course].every((c) => c.hasAttribute("data-tee-ex-hide"))).toBe(
      true,
    );
    const period = document.querySelector(
      '[class*="DurationText__periodText"]',
    );
    expect(period?.hasAttribute("data-tee-ex-hide")).toBe(true);
    expect(period?.textContent).toBe("P2, P1");
    for (const f of document.querySelectorAll('[class*="StudentAlerts"]'))
      expect(f.hasAttribute("data-tee-ex-hide")).toBe(false);
    /* the course list still there, on hover over ours */
    expect(document.querySelector<HTMLElement>(".tee-dash-grade")?.title).toBe(
      "Course A1+3 more",
    );
    /* the header cell carries Duration's classes */
    const th = document.querySelector(".tee-ex-timeout-th")!;
    expect(th.className).toContain("Table__durationHead___h2");
    const td = document.querySelector(".tee-ex-timeout-td")!;
    expect(td.className).toContain("Table__duration___x4");
  });

  it("every row read is marked; drawing again adds nothing twice", async () => {
    changed?.();
    await new Promise((r) => setTimeout(r, 150));
    expect(document.querySelectorAll("tbody tr[data-tee-ex='1']")).toHaveLength(
      3,
    );
    expect(document.querySelectorAll(".tee-ex-timeout-th")).toHaveLength(2);
    expect(document.querySelectorAll(".tee-ex-timeout-td")).toHaveLength(3);
    expect(document.querySelectorAll(".tee-dash-grade")).toHaveLength(3);
  });

  it("rows Toddle adds (scrolling a long list) are read as they come", async () => {
    const more = excusal({
      id: "9004",
      startDate: "2026-10-08",
      endDate: "2026-10-08",
      reason: "Trip",
      student: student("Four", "8104"),
    });
    answer = { ...answer, version: 2, all: [...answer.all, more] };
    const body = tables()[1]!.tBodies[0]!;
    body.insertAdjacentHTML(
      "beforeend",
      row({ name: "Student Four", date: "8 Oct 26", reason: "Trip" }),
    );
    changed?.();
    await vi.waitFor(() =>
      expect(view(tables()[1]!).rows[2]).toEqual({
        name: ["Grade 10 · Class of 2029"],
        duration: ["Whole day"],
        timeOut: "1 day",
        cells: 5,
      }),
    );
  });

  it("another list (Rejected): drawn from the data alone, no period line of Toddle's", async () => {
    const rejected = excusal({
      id: "9005",
      durationType: "PARTIAL_DAY",
      startDate: "2026-10-06",
      endDate: "2026-10-06",
      reason: "Late request",
      status: "REJECTED",
      periods: [p("104", "P4", "Block 4"), p("101", "P1", "Block 1")],
    });
    answer = { ...answer, version: 3, all: [rejected], active: [] };
    document.getElementById("root")!.innerHTML = table(
      [{ name: "Student One", date: "6 Oct 26", reason: "Late request" }],
      true,
    );
    changed?.();
    await vi.waitFor(() =>
      expect(tables().map(view)).toEqual([
        {
          head: ["Student name", "Duration", "Time out", "Excusal", ""],
          rows: [
            {
              name: ["Grade 11 · Class of 2028"],
              duration: ["Periods · P1, P4"],
              timeOut: "8:00 – 9:20 am, 1:40 – 3:00 pm (2h 40m)",
              cells: 5,
            },
          ],
        },
      ]),
    );
    /* the actions still where they were */
    expect(tables()[0]!.tBodies[0]!.rows[0]!.cells[4]!.textContent).toBe(
      "Restore",
    );
  });

  it("a row nothing matches: an empty Time out cell, Toddle's lines as they are", async () => {
    document.getElementById("root")!.innerHTML = table([
      { name: "Student Nine", date: "1 Jan 26", periods: "P1", reason: "?" },
    ]);
    changed?.();
    await vi.waitFor(() =>
      expect(view(tables()[0]!).rows[0]).toEqual({
        name: [],
        duration: [],
        timeOut: "",
        cells: 5,
      }),
    );
    expect(document.querySelectorAll("[data-tee-ex-hide]")).toHaveLength(0);
  });

  it("the Students tab's table is not one of its tables", async () => {
    document.getElementById("root")!.innerHTML =
      `<table><thead><tr><th>Student</th></tr></thead><tbody><tr><td><div class="StudentsAttendanceDetailsTable__avatarWithSubtextContainer___t">x</div></td></tr></tbody></table>`;
    changed?.();
    await new Promise((r) => setTimeout(r, 150));
    expect(hosts()).toEqual([]);
    expect(document.querySelector(".tee-ex-timeout-th")).toBe(null);
  });

  it("the Attendance dashboard switched off: nothing of ours, Toddle's as it was", async () => {
    document.getElementById("root")!.innerHTML =
      `${table([ONE])}${table([TWO, THREE])}`;
    answer = data({ version: 4, all: [EX_TWO, EX_THREE], active: [EX_ONE] });
    changed?.();
    await vi.waitFor(() => expect(hosts().length).toBeGreaterThan(0));
    setSettings({ attendance: false });
    await vi.waitFor(() => expect(hosts()).toEqual([]));
    expect(document.querySelector("[data-tee-ex-cell]")).toBe(null);
    expect(document.querySelector("[data-tee-ex-hide]")).toBe(null);
    expect(document.querySelector("[data-tee-ex]")).toBe(null);
    expect(tables().map((t) => t.tHead!.rows[0]!.cells.length)).toEqual([4, 4]);
  });
});
