/**
 * The dashboard's details on a stand-in of the Students tab: the page-world
 * half's answers and Toddle's teachers are stubbed, everything else is the
 * real feature (its decision, the hosts, React in the shadow roots, the
 * border, Toddle's own line hidden and shown again).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Rows } from "@/toddle/attendance/page-channel";

const channel = vi.hoisted(() => ({
  answer: null as Rows | null,
  changed: null as (() => void) | null,
}));
vi.mock("@/toddle/attendance/page-channel", async (orig) => ({
  ...(await orig<typeof import("@/toddle/attendance/page-channel")>()),
  pageChannel: vi.fn(() => ({
    askRows: vi.fn(() => Promise.resolve(channel.answer)),
    onRowsChanged: vi.fn((fn: () => void) => {
      channel.changed = fn;
      return () => {};
    }),
  })),
}));
const teachers = vi.hoisted(() => ({
  classTeachers: vi.fn((ids: readonly string[]) =>
    Promise.resolve(
      Object.fromEntries(
        ids.map((id) => [
          id,
          id === "7004"
            ? { names: "Ian Page", titles: "Ian Page — Head of Science" }
            : { names: "", titles: "" },
        ]),
      ),
    ),
  ),
}));
vi.mock("@/toddle/attendance/teachers", async (orig) => ({
  ...(await orig<typeof import("@/toddle/attendance/teachers")>()),
  classTeachers: teachers.classTeachers,
}));

import { startAttendanceNow } from ".";

const ALEX = "Show profile details for Moyo, Alex";
const BO = "Show profile details for Chen, Bo";
const now = {
  classId: "7004",
  title: "Chemistry 1",
  label: "Block 2",
  time: "10:00 - 11:20 am",
  start: 600,
  end: 680,
};
const answer = (over: Partial<Rows> = {}): Rows => ({
  today: true,
  noSchool: false,
  minutes: 620,
  rows: [
    {
      name: ALEX,
      known: true,
      grade: "Grade 11",
      yearGroup: "Class of 2028",
      now,
      plan: null,
    },
    { name: BO, known: true, grade: "", yearGroup: "", now: null, plan: null },
  ],
  ...over,
});

function dashboard() {
  document.body.innerHTML = `<table id="dash"><thead><tr>
<th></th><th>Student</th>
<th><div>Block 1</div><div>8:30 - 9:50 am</div></th>
<th><div>Block 2</div><div>10:00 - 11:20 am</div></th>
</tr></thead><tbody>${[
    ["Moyo, Alex", "Biology 1+1 more"],
    ["Chen, Bo", "Biology 2+1 more"],
  ]
    .map(
      ([n, sub]) => `<tr><td></td><td>
<div class="StudentsAttendanceDetailsTable__avatarWithSubtextContainer___t">
<div aria-label="Show profile details for ${n}">AM</div>
<div class="nameSubtext"><div class="dash-name">${n}</div><div class="dash-sub">${sub}</div></div>
</div></td><td>P</td><td>P</td></tr>`,
    )
    .join("")}</tbody></table>`;
}

/* chrome.storage, the switches (src/settings.js itself) and the licence */
let stored: Record<string, unknown> = {};
const storageListeners: ((
  c: Record<string, chrome.storage.StorageChange>,
  area: string,
) => void)[] = [];
const licence = {
  state: {
    ready: true,
    valid: true,
    features: { attendance: true, sidebar: true } as Record<string, boolean>,
  },
  listeners: [] as (() => void)[],
};
function setSettings(next: Record<string, unknown>) {
  stored = next;
  storageListeners.forEach((fn) =>
    fn({ teeSettings: { newValue: next } }, "local"),
  );
}
function setLicence(features: Record<string, boolean>) {
  licence.state = { ...licence.state, features };
  licence.listeners.forEach((fn) => fn());
}

const hosts = () => [
  ...document.querySelectorAll<HTMLElement>(
    '[data-tee-feature="attendance-now"]',
  ),
];
const rowHosts = (label: string) =>
  hosts().filter((h) =>
    h.parentElement?.parentElement
      ?.querySelector("[aria-label]")
      ?.getAttribute("aria-label")
      ?.endsWith(label.replace("Show profile details for ", "")),
  );
const inside = (h: Element) =>
  h.shadowRoot?.querySelector("[data-slot^=attendance]")?.textContent ?? "";
const theirs = () =>
  [...document.querySelectorAll(".dash-sub")].map((e) =>
    e.getAttribute("data-tee-sub"),
  );
const marked = () =>
  [...document.querySelectorAll<HTMLTableCellElement>(".tee-now-col")].map(
    (c) => c.cellIndex,
  );

/* the original, taken off the prototype on purpose and only ever called
   with .call(this, …) */
// oxlint-disable-next-line typescript/unbound-method
const attach = Element.prototype.attachShadow;
beforeAll(() => {
  /* the shadow roots are closed in what ships (mount.test.tsx holds that);
     opened here, as in the end-to-end build, so the checks can look in */
  vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (
    this: Element,
    init: ShadowRootInit,
  ) {
    return attach.call(this, { ...init, mode: "open" });
  });
  vi.spyOn(console, "debug").mockImplementation(() => {});
  runInNewContext(
    readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../../src/settings.js"),
      "utf8",
    ),
    { window },
  );
  window.TEELicence = {
    get state() {
      return licence.state;
    },
    onChange: (fn: () => void) => licence.listeners.push(fn),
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
  history.replaceState(null, "", "/platform/1/attendance-dashboard");
  dashboard();
  channel.answer = answer();
  startAttendanceNow(":host{}");
});
afterAll(() => vi.restoreAllMocks());

describe("the Attendance dashboard's details", () => {
  it("under each name: the year group, then the class now with its primary teacher", async () => {
    await vi.waitFor(() =>
      expect(rowHosts(ALEX).map(inside)).toEqual([
        "Grade 11 · Class of 2028",
        "Now: Chemistry 1 · Ian Page",
      ]),
    );
    expect(teachers.classTeachers).toHaveBeenCalledWith(["7004"]);
    /* Bo has neither a year group nor a class now: Toddle's line stands */
    expect(rowHosts(BO)).toEqual([]);
    expect(theirs()).toEqual(["hidden", null]);
  });

  it("each line in its own shadow root: none of its words in Toddle's page", () => {
    for (const h of hosts()) {
      expect(h.childNodes).toHaveLength(0);
      expect(h.textContent).toBe("");
    }
    expect(document.body.textContent).not.toMatch(/Grade 11|Now:|Ian Page/);
  });

  it("Toddle's line is still there on hover; the teacher's Display Title on the class", () => {
    const [grade, line] = rowHosts(ALEX);
    expect(grade?.title).toBe("Biology 1+1 more");
    expect(line?.title).toBe("Biology 1+1 more");
    const button = line?.shadowRoot?.querySelector("button");
    expect(button?.className).toContain("tee-dash-now-btn");
    expect(button?.type).toBe("button");
    expect(button?.title).toBe("Ian Page — Head of Science");
  });

  it("the Now line's host tells the sidebar which class, and its block (0.8's contract)", () => {
    const line = rowHosts(ALEX)[1]!;
    expect(line.matches(".tee-dash-now[data-tee-class]")).toBe(true);
    expect(Object.fromEntries(Object.entries(line.dataset))).toMatchObject({
      teeClass: "7004",
      teeTitle: "Chemistry 1",
      teeBlock: "Block 2",
      teeTime: "10:00 - 11:20 am",
      teeStart: "600",
      teeEnd: "680",
    });
    /* the year group's host is not the Now line: a click there is the
       student's */
    expect(rowHosts(ALEX)[0]!.matches(".tee-dash-now")).toBe(false);
  });

  it("the current block's column has the border, and only it", () => {
    expect(marked()).toEqual([3, 3, 3]);
    /* its rules, once (their text is checked as built: test/bundle.test.mjs) */
    expect(document.querySelectorAll("#tee-attendance-style")).toHaveLength(1);
  });

  it("moves on with the clock the page-world half reads; another day has no border", async () => {
    channel.answer = answer({ minutes: 9 * 60 });
    channel.changed?.();
    await vi.waitFor(() => expect(marked()).toEqual([2, 2, 2]));
    channel.answer = answer({ today: false });
    channel.changed?.();
    await vi.waitFor(() => expect(marked()).toEqual([]));
  });

  it("a row that moved since the page-world half read it is left alone", async () => {
    channel.answer = answer({
      rows: [
        {
          name: BO,
          known: true,
          grade: "Grade 9",
          yearGroup: "",
          now: null,
          plan: null,
        },
        {
          name: ALEX,
          known: true,
          grade: "Grade 9",
          yearGroup: "",
          now: null,
          plan: null,
        },
      ],
    });
    channel.changed?.();
    await new Promise((r) => setTimeout(r, 200));
    expect(rowHosts(ALEX).map(inside)).toEqual([
      "Grade 11 · Class of 2028",
      "Now: Chemistry 1 · Ian Page",
    ]);
    expect(rowHosts(BO)).toEqual([]);
  });

  it("with the sidebar off, the class is text, not a button", async () => {
    channel.answer = answer();
    setSettings({ sidebar: false });
    await vi.waitFor(() =>
      expect(rowHosts(ALEX)[1]?.shadowRoot?.querySelector("button")).toBe(null),
    );
    expect(rowHosts(ALEX)[1]?.shadowRoot?.querySelector("span")?.title).toBe(
      "Ian Page — Head of Science",
    );
    setSettings({});
    await vi.waitFor(() =>
      expect(rowHosts(ALEX)[1]?.shadowRoot?.querySelector("button")).not.toBe(
        null,
      ),
    );
  });

  it("its switch off: Toddle's own line under each name, no border, nothing of ours", async () => {
    setSettings({ attendance: false });
    await vi.waitFor(() => expect(hosts()).toEqual([]));
    expect(theirs()).toEqual([null, null]);
    expect(marked()).toEqual([]);
    setSettings({});
    await vi.waitFor(() => expect(hosts()).toHaveLength(2));
  });

  it("the master switch off, or teacher names off from before 0.8.4: off", async () => {
    setSettings({ enabled: false });
    await vi.waitFor(() => expect(hosts()).toEqual([]));
    setSettings({ teacherNames: false });
    await new Promise((r) => setTimeout(r, 200));
    expect(hosts()).toEqual([]);
    setSettings({ teacherNames: false, attendance: true });
    await vi.waitFor(() => expect(hosts()).toHaveLength(2));
  });

  it("no licence for it: off, whatever the switches say", async () => {
    setLicence({ attendance: false, sidebar: true });
    await vi.waitFor(() => expect(hosts()).toEqual([]));
    expect(theirs()).toEqual([null, null]);
    setLicence({ attendance: true, sidebar: true });
    await vi.waitFor(() => expect(hosts()).toHaveLength(2));
  });

  it("Toddle redraws a row: the line is put back, and the old one let go", async () => {
    const box = document.querySelector(".nameSubtext")!;
    const before = hosts().length;
    box.replaceWith(box.cloneNode(true));
    /* the clone carries copies of our hosts with no shadow root: Toddle's
       React would draw its own; take them out as it would */
    document
      .querySelectorAll('.nameSubtext [data-tee-feature="attendance-now"]')
      .forEach((h) => {
        if (!h.shadowRoot) h.remove();
      });
    document
      .querySelectorAll(".nameSubtext .dash-sub")
      .forEach((e) => e.removeAttribute("data-tee-sub"));
    await vi.waitFor(() =>
      expect(rowHosts(ALEX).map(inside)).toEqual([
        "Grade 11 · Class of 2028",
        "Now: Chemistry 1 · Ian Page",
      ]),
    );
    expect(hosts()).toHaveLength(before);
    expect(theirs()).toEqual(["hidden", null]);
  });
});
