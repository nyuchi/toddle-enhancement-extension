import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as sidebarEntry from "./index";
import { createModel } from "./model";
import type { FromPage, PageHalf, ToPage } from "./page";
import { BAR_TITLES, Sidebar } from "./Sidebar";
import { readFileSync } from "node:fs";
import { placeTip } from "./tooltip";
import type { ClassEntry, LmsData, Person, Roster } from "@/lms/data";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/* The timetable fixtures run from midnight to 23:59, so which block is now
   (and so the order of Today's teachers) depends on the clock: the tests
   read the day at noon, whatever time they run. Only Date is faked. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 12, 12, 0) });
});
afterEach(() => {
  vi.useRealTimers();
});
afterEach(cleanup);

const person = (id: string, name: string, email = "", title = ""): Person => ({
  id,
  name,
  email,
  title,
});
const IAN = person(
  "5004",
  "Ian Page",
  "ian.page@school.example",
  "Head of Science",
);
const TARI = person("5005", "Tari Teacher", "tari.teacher@school.example");
const CHEM: ClassEntry = {
  id: "7004",
  title: "Chemistry 1",
  course: "Chemistry",
  primaryTeachers: [IAN],
  teachers: [IAN, TARI],
};
const ROSTER: Roster = {
  student: {
    id: "8001",
    name: "Alex Moyo",
    email: "alex.moyo@school.example",
    studentId: "S-1001",
    photo: "",
    enrolled: "",
    grade: "Grade 11",
    yearGroup: "Class of 2028",
    contacts: [
      {
        id: "c1",
        accountId: "9101",
        name: "Tendai Moyo",
        relationship: "Mother",
        email: "tendai.moyo@home.example",
        phones: ["+263 77 123 4567"],
      },
    ],
    familyAccounts: [],
    dob: "",
    additional: ["", "", "", "", "", "", "", ""],
  },
  classes: [CHEM],
};

function setup({
  chat = true,
  roster: over = {},
  path = "/platform/1/attendance",
  popover = false,
}: {
  chat?: boolean;
  roster?: Partial<LmsData>;
  path?: string;
  popover?: boolean;
} = {}) {
  const said: ToPage[] = [];
  let hear: (m: FromPage) => void = () => {};
  const chats: [string, boolean][] = [];
  const popovers: string[] = [];
  const page: PageHalf = {
    say: (m) => void said.push(m),
    listen: (fn) => void (hear = fn),
    chat: (id, family) => {
      chats.push([id, family]);
      return Promise.resolve(true);
    },
    popover: (id) => {
      popovers.push(id);
      return Promise.resolve(popover);
    },
  };
  const roster = {
    studentRoster: () => Promise.resolve(ROSTER),
    classTeachers: (ids: string[]) =>
      Promise.resolve(Object.fromEntries(ids.map((id) => [id, CHEM]))),
    studentDay: () => Promise.reject(new Error("no timetable here")),
    studentHomeroom: () => Promise.resolve([]),
    studentAlerts: () => Promise.resolve([]),
    ...over,
  } satisfies LmsData;
  const model = createModel(page, roster, () => path);
  model.setOn(true);
  const tell = async (m: FromPage) => {
    await act(async () => {
      hear(m);
      await Promise.resolve();
    });
  };
  const view = render(<Sidebar model={model} />);
  const ready = async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  };
  return { model, page, said, chats, popovers, tell, view, ready, chat };
}

async function openAlex(s: ReturnType<typeof setup>, chat = true) {
  await s.tell({
    t: "context",
    context: {
      year: null,
      v3: false,
      labels: null,
      chat,
      id: null,
      dashNow: null,
      dash: null,
    },
  });
  await s.tell({
    t: "open",
    open: {
      kind: "student",
      id: "8001",
      name: "Moyo, Alex",
      href: "",
      now: null,
    },
  });
  await s.ready();
}

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];

describe("the panel", () => {
  it("nothing until someone is opened; then a labelled dialog, focus on ×", async () => {
    const s = setup();
    expect($(".tee-sb-panel")).toBeNull();
    await openAlex(s);
    const panel = $(".tee-sb-panel")!;
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-label")).toBe("Student details");
    expect(document.activeElement).toBe($(".tee-sb-close"));
  });

  it("the top bar names the view: Student details, Class, Teacher", async () => {
    expect(BAR_TITLES).toEqual({ class: "Class", staff: "Teacher" });
    const s = setup();
    await openAlex(s);
    expect($(".tee-sb-bartitle")?.textContent).toBe("Student details");
    expect(
      $$(".tee-sb-bar .tee-sb-actions > *").map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual([
      "Open full profile",
      "Message Moyo, Alex",
      "Close student sidebar",
    ]);
    expect($(".tee-sb-profile")?.getAttribute("href")).toBe(
      "/platform/1/student-profile/8001/overview?studentId=8001",
    );
    await s.tell({
      t: "open",
      open: { kind: "staff", id: "5005", name: "Tari Teacher", cls: null },
    });
    expect($(".tee-sb-bartitle")?.textContent).toBe("Teacher");
    expect($(".tee-sb-panel")?.getAttribute("aria-label")).toBe(
      "Class details",
    );
  });

  it("the student: name, grade line, email link, contacts with tel: and mailto: links", async () => {
    const s = setup();
    await openAlex(s);
    expect($(".tee-sb-name")?.textContent).toBe("Moyo, Alex");
    expect($(".tee-sb-sub")?.textContent).toBe(
      "Student · Grade 11 · Class of 2028",
    );
    expect($(".tee-sb-head .tee-sb-hmailto")?.getAttribute("href")).toBe(
      "mailto:alex.moyo@school.example",
    );
    expect($(".tee-sb-contact .tee-sb-phone")?.getAttribute("href")).toBe(
      "tel:+263771234567",
    );
  });

  it("'Message the family' in words beside Contacts; chat opens only on a person's click", async () => {
    const s = setup();
    await openAlex(s);
    const family = $(".tee-sb-heading .tee-sb-msg")!;
    expect(family.textContent).toBe("Message the family");
    expect(family.getAttribute("aria-label")).toBe(
      "Message the family of Moyo, Alex",
    );
    expect(family.classList.contains("tee-sb-textbtn")).toBe(true);
    /* a script's click (not trusted) opens nothing */
    fireEvent.click(family);
    expect(s.chats).toEqual([]);
  });

  it("without Toddle's chat: an email link for a person, nothing for the family", async () => {
    const s = setup();
    await openAlex(s, false);
    expect($(".tee-sb-heading .tee-sb-msg")).toBeNull();
    const own = $(".tee-sb-bar .tee-sb-msg")!;
    expect(own.tagName).toBe("A");
    expect(own.getAttribute("href")).toBe("mailto:alex.moyo@school.example");
    expect(own.getAttribute("aria-label")).toBe("Email Moyo, Alex");
  });

  it("a class from All: the class view, Back to the student, teachers primary first", async () => {
    const s = setup();
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    expect($(".tee-sb-panel")?.getAttribute("data-tee-view")).toBe("class");
    expect($(".tee-sb-back")?.textContent).toBe("← Back to Moyo, Alex");
    expect(document.activeElement).toBe($(".tee-sb-back"));
    expect($(".tee-sb-view-title")?.textContent).toBe("Chemistry 1");
    expect(
      $$(".tee-sb-teacher").map((t) => [
        t.querySelector(".tee-sb-person-name")?.firstChild?.textContent,
        !!t.querySelector(".tee-sb-badge"),
      ]),
    ).toEqual([
      ["Ian Page", true],
      ["Tari Teacher", false],
    ]);
    fireEvent.click($(".tee-sb-back")!);
    await s.ready();
    expect($(".tee-sb-view")).toBeNull();
  });

  it("× closes it; switched off, nothing of it stays", async () => {
    const s = setup();
    await openAlex(s);
    fireEvent.click($(".tee-sb-close")!);
    expect($(".tee-sb-panel")).toBeNull();
    await openAlex(s);
    act(() => s.model.setOn(false));
    expect($(".tee-sb-panel")).toBeNull();
  });
});

describe("the Now card and Today", () => {
  it("not marked: the words beside Toddle's empty circle, the name for screen readers once", async () => {
    const s = setup();
    await openAlex(s);
    await s.tell({
      t: "context",
      context: {
        year: null,
        v3: false,
        labels: null,
        chat: true,
        id: "8001",
        dashNow: {
          label: "Block 3",
          time: "11:30 - 12:50 pm",
          start: 690,
          end: 770,
          course: { id: "7004", title: "Chemistry 1" },
          mark: null,
        },
        dash: null,
      },
    });
    const chip = $(".tee-sb-nowchip .tee-sb-unmarked")!;
    expect(chip.querySelector(".tee-sb-unmarked-text")?.textContent).toBe(
      "Not marked yet",
    );
    expect(
      chip.querySelector(".tee-sb-unmarked-text")?.getAttribute("aria-hidden"),
    ).toBe("true");
    expect(
      chip.querySelector(".tee-sb-code-none")?.getAttribute("aria-label"),
    ).toBe("Attendance: not marked yet");
    expect($(".tee-sb-nowhead")?.textContent).toBe("Now");
  });
});

describe("a class's teachers, as a group", () => {
  async function openGroup(s: ReturnType<typeof setup>) {
    await openAlex(s);
    fireEvent.click($(".tee-sb-tab[data-tab=teachers]")!);
    const btn = $(
      '.tee-sb-allclasses .tee-sb-grpbtn[aria-label="Teachers of Chemistry 1"]',
    )!;
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(btn);
    await s.ready();
    return btn;
  }

  it("opens in place: primary first and marked, everyone ticked, one email to all", async () => {
    const s = setup();
    const btn = await openGroup(s);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const box = $(".tee-sb-allclasses .tee-sb-grp:not([hidden])")!;
    expect(
      [...box.querySelectorAll(".tee-sb-grpname")].map((n) => n.textContent),
    ).toEqual(["Ian Page", "Tari Teacher"]);
    expect(
      [...box.querySelectorAll<HTMLElement>(".tee-sb-grpcheck")].map(
        (c) => c.getAttribute("aria-checked") === "true",
      ),
    ).toEqual([true, true]);
    expect(box.querySelector(".tee-sb-grp-mail")?.getAttribute("href")).toBe(
      "mailto:ian.page@school.example,tari.teacher@school.example",
    );
    expect(box.querySelector(".tee-sb-grpstatus")?.textContent).toBe(
      "2 teachers ticked",
    );
  });

  it("email only: Email and Copy emails, no Message, nothing sent to Toddle's chat", async () => {
    const s = setup();
    await openGroup(s);
    const box = $(".tee-sb-allclasses .tee-sb-grp:not([hidden])")!;
    expect(
      [...box.querySelectorAll(".tee-sb-grpact")].map((a) => a.textContent),
    ).toEqual(["Email", "Copy emails"]);
    expect(box.querySelector(".tee-sb-msg")).toBeNull();
    expect(s.chats).toEqual([]);
  });

  it("unticking takes a teacher off the email; nobody ticked, no link, and it says why", async () => {
    const s = setup();
    await openGroup(s);
    const box = () => $(".tee-sb-allclasses .tee-sb-grp:not([hidden])")!;
    const checks = () => [
      ...box().querySelectorAll<HTMLElement>(".tee-sb-grpcheck"),
    ];
    fireEvent.click(checks()[1]!);
    expect(box().querySelector(".tee-sb-grp-mail")?.getAttribute("href")).toBe(
      "mailto:ian.page@school.example",
    );
    expect(box().querySelector(".tee-sb-grpstatus")?.textContent).toBe(
      "1 teacher ticked",
    );
    fireEvent.click(checks()[0]!);
    const mail = box().querySelector(".tee-sb-grp-mail")!;
    expect(mail.hasAttribute("href")).toBe(false);
    expect(mail.getAttribute("aria-disabled")).toBe("true");
    expect(mail.getAttribute("data-tee-tip")).toBe("Tick at least one teacher");
    /* the ticks are the same in the Today tab, and survive a redraw */
    act(() => s.model.changed());
    expect(
      checks().map((c) => c.getAttribute("aria-checked") === "true"),
    ).toEqual([false, false]);
  });

  it("Copy copies only on a person's click", async () => {
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: write },
      configurable: true,
    });
    const s = setup();
    await openGroup(s);
    fireEvent.click($(".tee-sb-grp-copy")!);
    expect(write).not.toHaveBeenCalled();
  });
});

describe("the sidebar's icons", () => {
  it("its own glyphs, at the button's size, never Toddle's", async () => {
    const s = setup();
    await openAlex(s);
    const svg = $(".tee-sb-close svg")!;
    expect(svg.getAttribute("data-tee-icon")).toBe("own:close");
    expect([svg.getAttribute("width"), svg.getAttribute("height")]).toEqual([
      "20",
      "20",
    ]);
    expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("small rules", () => {
  it("a tooltip above its control, else below, kept inside the window", () => {
    const r = { top: 100, bottom: 128, left: 380, width: 28 };
    expect(placeTip(r, { width: 80, height: 24 }, 400)).toEqual({
      left: 312,
      top: 68,
      side: "above",
    });
    expect(
      placeTip({ ...r, top: 10, bottom: 38 }, { width: 80, height: 24 }, 1000),
    ).toMatchObject({ top: 46, side: "below" });
    expect(
      placeTip({ ...r, left: 0 }, { width: 80, height: 24 }, 1000).left,
    ).toBe(8);
  });

  it("free: the sidebar asks no licence", () => {
    expect(sidebarEntry).not.toHaveProperty("licenceFor");
  });
});

/* ---------- the shell and its component slots ---------- */

const DAY0 = { slots: [], marks: {}, byCourse: {}, daily: null };

async function openWithYear(s: ReturnType<typeof setup>, id = "8001") {
  await s.tell({
    t: "context",
    context: {
      year: "9001",
      v3: false,
      labels: null,
      chat: true,
      id: null,
      dashNow: null,
      dash: null,
    },
  });
  await s.tell({
    t: "open",
    open: { kind: "student", id, name: "Moyo, Alex", href: "", now: null },
  });
  await s.ready();
}

const barLabels = () =>
  $$(".tee-sb-bar .tee-sb-actions > *").map((b) =>
    b.getAttribute("aria-label"),
  );

describe("today's timetable: its own component, never the shell's", () => {
  it("loading: grey bars in the Now card and the Today tab, the shell drawn", async () => {
    const s = setup({ roster: { studentDay: () => new Promise(() => {}) } });
    await openWithYear(s);
    expect($$(".tee-sb-nowcard .tee-sb-skel").length).toBeGreaterThan(0);
    expect($$(".tee-sb-todayslot .tee-sb-skel").length).toBeGreaterThan(0);
    expect($(".tee-sb-name")?.textContent).toBe("Moyo, Alex");
    expect(barLabels()).toEqual([
      "Open full profile",
      "Message Moyo, Alex",
      "Close student sidebar",
    ]);
  });

  it("couldn't load: its own message and Retry, in both places; the icons and the details stay", async () => {
    let asked = 0;
    const s = setup({
      roster: {
        studentDay: () => {
          asked++;
          return asked === 1
            ? Promise.reject(new Error("blocked"))
            : Promise.resolve(DAY0);
        },
      },
    });
    await openWithYear(s);
    /* Toddle refusing the request, as hook.js reports it: what is
       missing, and why */
    expect($(".tee-sb-nowcard .tee-sb-tt-error")?.textContent).toBe(
      "Today's timetable not found: Toddle refused the extension's request. Toddle itself is working; the extension's settings show which features are affected.Retry",
    );
    expect($(".tee-sb-todayslot .tee-sb-tt-error")).not.toBeNull();
    expect($(".tee-sb-panel")?.hasAttribute("data-tee-view")).toBe(false);
    expect(barLabels()).toEqual([
      "Open full profile",
      "Message Moyo, Alex",
      "Close student sidebar",
    ]);
    expect($(".tee-sb-contact")).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/not available/i);
    fireEvent.click($(".tee-sb-nowcard .tee-sb-retry")!);
    await s.ready();
    expect(asked).toBe(2);
    expect($(".tee-sb-nowcard .tee-sb-nowline")?.textContent).toBe(
      "No classes today",
    );
    expect($(".tee-sb-todayslot")?.textContent).toBe("No classes today");
  });

  it("an exception inside it becomes its error state; the rest of the panel goes on", async () => {
    const s = setup({
      roster: {
        /* a day Toddle could never send: drawing it throws */
        studentDay: () => Promise.resolve({ ...DAY0, slots: [null] } as never),
      },
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await openWithYear(s);
    quiet.mockRestore();
    expect($(".tee-sb-nowcard .tee-sb-tt-error")).not.toBeNull();
    expect($(".tee-sb-todayslot .tee-sb-tt-error")).not.toBeNull();
    expect($(".tee-sb-contact")).not.toBeNull();
    expect(barLabels()).toHaveLength(3);
  });

  it("no programme in the address: it says so itself", async () => {
    const s = setup({ path: "/student-profile/8001" });
    await openWithYear(s);
    expect($(".tee-sb-nowcard .tee-sb-nowline")?.textContent).toBe(
      "Today's timetable isn't shown on this page",
    );
  });

  it("no timetable for the student, when Toddle can say so: its own words", async () => {
    const s = setup();
    s.model.timetable.read = () => ({ kind: "none-set" });
    await openWithYear(s);
    expect($(".tee-sb-nowcard .tee-sb-nowline")?.textContent).toBe(
      "No timetable for this student",
    );
    expect($(".tee-sb-todayslot")?.textContent).toBe(
      "No timetable for this student",
    );
    expect(barLabels()).toHaveLength(3);
  });

  it("switching students fast: a slow answer for the first is never drawn for the second", async () => {
    const answers: Record<string, (d: unknown) => void> = {};
    const s = setup({
      roster: {
        studentDay: (id: string) =>
          new Promise((r) => (answers[id] = r as (d: unknown) => void)),
      },
    });
    await openWithYear(s, "8001");
    await s.tell({
      t: "open",
      open: {
        kind: "student",
        id: "8002",
        name: "Chen, Bo",
        href: "",
        now: null,
      },
    });
    await s.ready();
    await act(async () => {
      answers["8001"]!({
        ...DAY0,
        slots: [
          {
            id: "a",
            periodId: "p1",
            label: "Block 1",
            start: 0,
            end: 1439,
            course: { id: "7001", title: "Alex's class" },
            room: "",
            teachers: [],
          },
        ],
      });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(document.body.textContent).not.toMatch(/Alex's class/);
    expect($$(".tee-sb-nowcard .tee-sb-skel").length).toBeGreaterThan(0);
    await act(async () => {
      answers["8002"]!(DAY0);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect($(".tee-sb-nowcard .tee-sb-nowline")?.textContent).toBe(
      "No classes today",
    );
  });

  it("the view attribute comes from a view only, and only hides the student's buttons in one", async () => {
    const sidebarCss = readFileSync(
      "src/features/student-sidebar/sidebar.css",
      "utf8",
    );
    expect(sidebarCss).toMatch(
      /\.tee-sb-panel\[data-tee-view="class"\] \.tee-sb-actions > :not\(\.tee-sb-close\)/,
    );
    expect(sidebarCss).not.toMatch(/\[data-tee-view\]\s*\.tee-sb-actions/);
  });
});

describe("the email under the name", () => {
  it("one line under the name, the whole address on hover, an envelope that writes to them", async () => {
    const s = setup();
    await openAlex(s);
    const who = $(".tee-sb-who")!;
    expect([...who.children].map((c) => c.className.split(" ")[0])).toEqual([
      "tee-sb-name",
      "tee-sb-hemail",
      "tee-sb-sub",
      "tee-sb-dailyslot",
    ]);
    const mail = $(".tee-sb-hmail")!;
    expect(mail.textContent).toBe("alex.moyo@school.example");
    expect(mail.getAttribute("title")).toBe("alex.moyo@school.example");
    expect($(".tee-sb-hmailto")?.getAttribute("href")).toBe(
      "mailto:alex.moyo@school.example",
    );
  });

  it("a script's click copies nothing", async () => {
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: write },
      configurable: true,
    });
    const s = setup();
    await openAlex(s);
    fireEvent.click($(".tee-sb-hmail")!);
    await s.ready();
    expect(write).not.toHaveBeenCalled();
    expect($(".tee-sb-copied")).toBeNull();
  });
});

describe("the flags, their own component", () => {
  const FLAG = {
    id: "al1",
    title: "Medical: test allergy",
    description: "Carries an inhaler",
    type: "Medical",
    createdAt: "",
    attachments: [
      { name: "Care plan", url: "https://docs.example/plan" },
      { name: "Bad", url: "javascript:alert(1)" },
      { name: "Plain", url: "http://docs.example/x" },
    ],
  };

  it("title, text, and only https links, each opening in a new tab with no opener", async () => {
    const s = setup({
      roster: { studentAlerts: () => Promise.resolve([FLAG]) },
    });
    await openAlex(s);
    expect($(".tee-sb-flag-title")?.textContent).toBe(
      "MedicalMedical: test allergy",
    );
    expect($(".tee-sb-flag-text")?.textContent).toBe("Carries an inhaler");
    const links = $$(".tee-sb-flag-link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://docs.example/plan",
    ]);
    expect(links[0]?.getAttribute("target")).toBe("_blank");
    expect(links[0]?.getAttribute("rel")).toBe("noopener noreferrer");
    /* shown, as Toddle shows them, unless the teacher conceals them; and
       no Show flags button while they are shown */
    expect($(".tee-sb-flaglist")?.classList.contains("tee-sb-concealed")).toBe(
      false,
    );
    expect($(".tee-sb-flagsection .tee-sb-flags")).toBeNull();
  });

  it("flags concealed: concealed here too, never left out; Show flags shows this student's, and a script's click shows nothing", async () => {
    const s = setup({
      roster: { studentAlerts: () => Promise.resolve([FLAG]) },
    });
    act(() => s.model.setFlagsConcealed(true));
    await openAlex(s);
    const list = $(".tee-sb-flaglist")!;
    expect(list.classList.contains("tee-sb-concealed")).toBe(true);
    expect(list.hasAttribute("inert")).toBe(true);
    expect(list.textContent).toMatch(/test allergy/);
    const show = $(".tee-sb-flagsection .tee-sb-flags")!;
    expect(show.textContent).toBe("Show flags");
    /* a script's click (not a person's): nothing shown, nothing revealed */
    fireEvent.click(show);
    expect($(".tee-sb-flaglist")?.classList.contains("tee-sb-concealed")).toBe(
      true,
    );
    expect(s.model.flagsRevealed()).toBeNull();
    /* a person's click is what model.showFlags stands for */
    act(() => s.model.showFlags("8001", true));
    expect($(".tee-sb-flaglist")?.classList.contains("tee-sb-concealed")).toBe(
      false,
    );
    expect(s.model.flagsRevealed()).toBe("8001");
    expect($(".tee-sb-flagsection .tee-sb-flags")?.textContent).toBe(
      "Conceal flags",
    );
  });

  it("the reveal is for the open student only, and ends when the panel closes, another student opens, or flags are concealed again", async () => {
    const s = setup({
      roster: { studentAlerts: () => Promise.resolve([FLAG]) },
    });
    act(() => s.model.setFlagsConcealed(true));
    await openAlex(s);
    /* anyone else: nothing */
    act(() => s.model.showFlags("8002", true));
    expect(s.model.flagsRevealed()).toBeNull();
    act(() => s.model.showFlags("8001", true));
    expect(s.model.flagsRevealed()).toBe("8001");
    act(() => s.model.close());
    expect(s.model.flagsRevealed()).toBeNull();
    expect(s.model.state.get().flagsShownFor).toBeNull();

    await openAlex(s);
    expect(s.model.flagsRevealed()).toBeNull();
    act(() => s.model.showFlags("8001", true));
    act(() =>
      s.model.openFromPage({
        kind: "student",
        id: "8002",
        name: "Chen, Bo",
        href: "",
        now: null,
      }),
    );
    expect(s.model.flagsRevealed()).toBeNull();

    await openAlex(s);
    act(() => s.model.showFlags("8001", true));
    act(() => s.model.setFlagsConcealed(false));
    expect(s.model.flagsRevealed()).toBeNull();
    act(() => s.model.setFlagsConcealed(true));
    expect(s.model.flagsRevealed()).toBeNull();
    /* flags shown: there is nothing to reveal */
    act(() => s.model.setFlagsConcealed(false));
    act(() => s.model.showFlags("8001", true));
    expect(s.model.flagsRevealed()).toBeNull();
  });

  it("couldn't load: its own message and Retry; the rest of the panel stays", async () => {
    let asked = 0;
    const s = setup({
      roster: {
        studentAlerts: () =>
          ++asked === 1 ? Promise.reject(new Error("no")) : Promise.resolve([]),
      },
    });
    await openAlex(s);
    expect($(".tee-sb-flagsection .tee-sb-tt-error")?.textContent).toBe(
      "Flags not found: Toddle did not answer the question. It may have changed how it keeps this.Retry",
    );
    expect($(".tee-sb-contact")).not.toBeNull();
    fireEvent.click($(".tee-sb-flagsection .tee-sb-retry")!);
    await s.ready();
    expect($(".tee-sb-flaglist")?.textContent).toBe("No flags");
  });

  it("Open in Toddle: asks the page half only on a person's click", async () => {
    const s = setup();
    await openAlex(s);
    const btn = $(".tee-sb-flags-toddle")!;
    expect(btn.textContent).toBe("Open in Toddle");
    fireEvent.click(btn);
    expect(s.popovers).toEqual([]);
  });
});

/* ---------- a staff member, from their name ---------- */

const SAM = person(
  "5003",
  "Sam Price",
  "sam.price@school.example",
  "Biology Teacher",
);
const BIO: ClassEntry = {
  id: "7001",
  title: "Biology 1",
  course: "Biology",
  primaryTeachers: [SAM],
  teachers: [SAM, IAN],
};
const TWO: Roster = { ...ROSTER, classes: [BIO, CHEM] };
const DAY_IAN = {
  slots: [
    {
      id: "a",
      periodId: "p1",
      label: "Block 1",
      start: 0,
      end: 1,
      course: { id: "7001", title: "Biology 1" },
      room: "Room 4",
      teachers: [SAM],
    },
    {
      id: "b",
      periodId: "p3",
      label: "Block 3",
      start: 1,
      end: 1439,
      course: { id: "7004", title: "Chemistry 1" },
      room: "Lab 2",
      teachers: [
        { ...IAN, role: "Teacher", photo: "https://photos.example/ian.png" },
      ],
    },
  ],
  marks: {},
  byCourse: {},
  daily: null,
};
const bar = () =>
  $(".tee-sb-back")?.textContent ?? $(".tee-sb-bartitle")?.textContent;

describe("a staff member's view, from their name", () => {
  it("from a class's teachers: name, title, email to copy or write, Message; Back the way it came", async () => {
    const s = setup({ roster: { studentRoster: () => Promise.resolve(TWO) } });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    /* the class's teachers are on its Teachers tab */
    fireEvent.click($('[data-tee-tabs="class"] [data-tab="teachers"]')!);
    fireEvent.click($('.tee-sb-teacher [data-staff-id="5004"]')!);
    await s.ready();
    expect($(".tee-sb-panel")?.getAttribute("data-tee-view")).toBe("staff");
    expect(bar()).toBe("← Back to Chemistry 1");
    expect(document.activeElement).toBe($(".tee-sb-back"));
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe("Ian Page");
    expect($(".tee-sb-staffhead .tee-sb-hmail")?.textContent).toBe(
      "ian.page@school.example",
    );
    expect($(".tee-sb-staffhead .tee-sb-hmailto")?.getAttribute("href")).toBe(
      "mailto:ian.page@school.example",
    );
    expect($(".tee-sb-staffhead .tee-sb-msg")?.getAttribute("aria-label")).toBe(
      "Message Ian Page",
    );
    /* no photo in what the class gave: initials */
    expect($(".tee-sb-staffhead .tee-sb-avatar")?.textContent).toBe("IP");
    /* "Staff · <their title>" under their name, as a student's "Student ·
       Grade 12"; who they are in the Educator tab's card, first */
    expect($(".tee-sb-staffhead .tee-sb-sub")?.textContent).toBe(
      "Staff · Head of Science",
    );
    expect(
      $$('[data-tee-tabs="staff"] [role=tab]').map((t) =>
        t.getAttribute("data-tab"),
      ),
    ).toEqual(["educator", "teaches", "lists"]);
    expect(
      $$(".tee-sb-staffcard .tee-sb-row").map((r) => r.textContent),
    ).toEqual(["TitleHead of Science"]);
    /* what they teach this student: both classes, Primary on the one */
    expect($(".tee-sb-teaches .tee-sb-heading")?.textContent).toBe(
      "Teaches Alex Moyo",
    );
    expect(
      $$(".tee-sb-taughtlist .tee-sb-taught-title").map((t) => t.textContent),
    ).toEqual(["Biology 1", "Chemistry 1Primary"]);
    /* the message button opens Toddle's chat only on a person's click */
    fireEvent.click($(".tee-sb-staffhead .tee-sb-msg")!);
    expect(s.chats).toEqual([]);
    /* Back: the class, focus on their name there; then the student */
    fireEvent.click($(".tee-sb-back")!);
    await s.ready();
    expect($(".tee-sb-panel")?.getAttribute("data-tee-view")).toBe("class");
    expect(bar()).toBe("← Back to Moyo, Alex");
    expect(document.activeElement).toBe(
      $('.tee-sb-teacher [data-staff-id="5004"]'),
    );
    fireEvent.click($(".tee-sb-back")!);
    await s.ready();
    expect($(".tee-sb-view")).toBeNull();
    expect(bar()).toBe("Student details");
  });

  it("one of their classes opens the class; Back returns to them; Esc steps back, then closes", async () => {
    const s = setup({ roster: { studentRoster: () => Promise.resolve(TWO) } });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    fireEvent.click($('.tee-sb-teacher [data-staff-id="5004"]')!);
    await s.ready();
    fireEvent.click($('[data-tee-tabs="staff"] [data-tab="teaches"]')!);
    fireEvent.click($('.tee-sb-taughtlist [data-class-id="7001"]')!);
    await s.ready();
    expect(bar()).toBe("← Back to Ian Page");
    fireEvent.click($(".tee-sb-back")!);
    await s.ready();
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe("Ian Page");
    expect(document.activeElement).toBe(
      $('.tee-sb-taughtlist [data-class-id="7001"]'),
    );
    expect(bar()).toBe("← Back to Chemistry 1");
    act(() => s.model.escape());
    act(() => s.model.escape());
    expect($(".tee-sb-view")).toBeNull();
    act(() => s.model.escape());
    expect($(".tee-sb-panel")).toBeNull();
  });

  it("from today's block: the photo the timetable gave (https only), and the blocks they teach today", async () => {
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        studentDay: () => Promise.resolve(DAY_IAN),
      },
    });
    await openWithYear(s);
    const name = $('.tee-sb-today [data-staff-id="5004"]')!;
    expect(name.textContent).toBe("Ian Page");
    /* the row's class and the teacher's name: side by side, never nested */
    expect($$("button button")).toEqual([]);
    fireEvent.click(name);
    await s.ready();
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe("Ian Page");
    expect(bar()).toBe("← Back to Moyo, Alex");
    const img = $(".tee-sb-staffhead img.tee-sb-avatar")!;
    expect(img.getAttribute("src")).toBe("https://photos.example/ian.png");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect($(".tee-sb-staffhead .tee-sb-sub")?.textContent).toBe(
      "Staff · Head of Science",
    );
    expect(
      $$(".tee-sb-staffcard .tee-sb-row").map((r) => r.textContent),
    ).toEqual(["TitleHead of Science", "RoleTeacher"]);
    expect(
      $$(".tee-sb-staffblocks .tee-sb-taught").map((b) => b.textContent),
    ).toEqual(["Chemistry 1Now · Block 3 · 12:01 am – 11:59 pm · Lab 2"]);
    fireEvent.click($('.tee-sb-staffblocks [data-class-id="7004"]')!);
    await s.ready();
    expect($(".tee-sb-view-title")?.textContent).toBe("Chemistry 1");
    expect(bar()).toBe("← Back to Ian Page");
  });

  it("a photo that is not https is never loaded: initials instead", async () => {
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        studentHomeroom: () =>
          Promise.resolve([{ ...SAM, photo: "http://photos.example/sam.png" }]),
      },
    });
    await openWithYear(s);
    fireEvent.click($('.tee-sb-advisor [data-staff-id="5003"]')!);
    await s.ready();
    expect($(".tee-sb-staffhead img")).toBeNull();
    expect($(".tee-sb-staffhead .tee-sb-avatar")?.textContent).toBe("SP");
    expect(document.body.innerHTML).not.toMatch(/photos\.example/);
  });

  it("its timetable part failing leaves the rest of the view: its own error and Retry", async () => {
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        studentDay: () => Promise.reject(new Error("no")),
      },
    });
    await openWithYear(s);
    fireEvent.click($(".tee-sb-tab[data-tab=teachers]")!);
    fireEvent.click($('.tee-sb-class-meta [data-staff-id="5003"]')!);
    await s.ready();
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe("Sam Price");
    expect($(".tee-sb-staffdayslot .tee-sb-tt-error")).not.toBeNull();
    expect(
      $$(".tee-sb-taughtlist .tee-sb-taught-title").map((t) => t.textContent),
    ).toEqual(["Biology 1Primary"]);
  });

  it("opened by the page for someone the sidebar does not know: the name given, but no Message beside it", async () => {
    const s = setup();
    const chatOn = {
      t: "context",
      context: {
        year: null,
        v3: false,
        labels: null,
        chat: true,
        id: null,
        dashNow: null,
        dash: null,
      },
    } as const;
    await s.tell(chatOn);
    await s.tell({
      t: "open",
      open: { kind: "staff", id: "9999", name: "Principal", cls: null },
    });
    await s.ready();
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe("Principal");
    expect($(".tee-sb-staffhead .tee-sb-msg")).toBeNull();
    /* the same, for someone the sidebar knows: Message is there */
    await s.tell({
      t: "open",
      open: { kind: "staff", id: "5004", name: "Ian Page", cls: null },
    });
    await s.ready();
    expect($(".tee-sb-staffhead .tee-sb-msg")).not.toBeNull();
  });

  it("opened with only a name and an id (a course's Staff members tab): their own record fills the header", async () => {
    const staffProfile = vi.fn(() =>
      Promise.resolve({
        id: "3101",
        name: "Anthony Poullard",
        email: "apoullard@school.example",
        title: "Teacher",
        role: "Teacher",
        photo: "",
        subjects: ["Advisory"],
      }),
    );
    const s = setup({ roster: { staffProfile } });
    await s.tell({
      t: "open",
      open: { kind: "staff", id: "3101", name: "Anthony Poullard", cls: null },
    });
    await s.ready();
    expect(staffProfile).toHaveBeenCalledWith("3101");
    expect($(".tee-sb-staffhead .tee-sb-hmail")?.textContent).toBe(
      "apoullard@school.example",
    );
    expect($(".tee-sb-staffhead .tee-sb-sub")?.textContent).toBe(
      "Staff · Teacher",
    );
    expect(
      $$(".tee-sb-staffcard .tee-sb-row").map((r) => r.textContent),
    ).toEqual(["TitleTeacher", "SubjectsAdvisory"]);
    expect($(".tee-sb-staffhead")?.textContent).not.toContain("No email");
  });

  it("from the dashboard, with no student: their card, no Back, nothing about a student", async () => {
    const s = setup();
    await s.tell({
      t: "open",
      open: { kind: "staff", id: "5004", name: "Ian Page", cls: null },
    });
    await s.ready();
    expect(bar()).toBe("Teacher");
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe("Ian Page");
    expect($(".tee-sb-teaches")).toBeNull();
  });
});

/* ---------- more about a class ---------- */

describe("a class's subjects and grades, a request of their own", () => {
  const rows = () =>
    Object.fromEntries(
      $$(".tee-sb-classinfo .tee-sb-row").map((r) => [
        r.querySelector(".tee-sb-label")?.textContent,
        r.querySelector(".tee-sb-value")?.textContent,
      ]),
    );

  it("Course always, then Subject and Grades as Toddle names them", async () => {
    const asked: string[][] = [];
    const s = setup({
      roster: {
        classDetails: (ids: string[]) => {
          asked.push(ids);
          return Promise.resolve({
            "7004": {
              subjects: ["Chemistry"],
              grades: ["Grade 11", "Grade 12"],
            },
          });
        },
      },
    });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    expect(rows()).toEqual({
      Course: "Chemistry",
      "Primary teacher": "Ian Page",
      Subject: "Chemistry",
      Grades: "Grade 11, Grade 12",
    });
    expect(asked).toEqual([["7004"]]);
  });

  it("Toddle refusing them: no rows, the class and its teachers as ever, and not asked again", async () => {
    let asked = 0;
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        classTeachers: (ids: string[]) =>
          Promise.resolve(
            Object.fromEntries(
              ids.map((id) => [id, id === "7001" ? BIO : CHEM]),
            ),
          ),
        classDetails: () => {
          asked++;
          return Promise.reject(new Error('Cannot query field "subjects"'));
        },
      },
    });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    expect(rows()).toEqual({
      Course: "Chemistry",
      "Primary teacher": "Ian Page",
    });
    expect($$(".tee-sb-teacher")).toHaveLength(2);
    fireEvent.click($(".tee-sb-back")!);
    await s.ready();
    fireEvent.click($('.tee-sb-classlink[data-class-id="7001"]')!);
    await s.ready();
    expect(rows()).toEqual({
      Course: "Biology",
      "Primary teacher": "Sam Price",
    });
    expect(asked).toBe(1);
  });

  it("the course is said even when it is named like the class; the list's line does not repeat it", async () => {
    const same: ClassEntry = {
      ...CHEM,
      title: "Chemistry",
      course: "",
      parentCourse: "Chemistry",
    };
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve({ ...ROSTER, classes: [same] }),
        classTeachers: (ids: string[]) =>
          Promise.resolve(Object.fromEntries(ids.map((id) => [id, same]))),
      },
    });
    await openAlex(s);
    expect($(".tee-sb-class-meta")?.textContent).toBe("Ian Page");
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    expect(rows()).toEqual({
      Course: "Chemistry",
      "Primary teacher": "Ian Page",
    });
  });
});

describe("a class's view: tabs, not one long scroll", () => {
  it("Class (with its primary teacher), Timetable, Teachers and Students; the class list asked only once Students is open", async () => {
    let asked = 0;
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        classStudents: () => {
          asked++;
          return Promise.resolve([
            { id: "9001", name: "Moyo, Alex", email: "alex@school.example" },
          ]);
        },
      },
    });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    const tabs = $$('[data-tee-tabs="class"] [role=tab]').map((t) =>
      t.getAttribute("data-tab"),
    );
    expect(tabs).toEqual(["class", "timetable", "teachers", "students"]);
    /* the Class tab first: the room, course and primary teacher */
    expect(
      $('[role=tabpanel][data-tee-tabs="class"][data-tab="class"]')?.hidden,
    ).toBe(false);
    expect(asked).toBe(0);
    fireEvent.click($('[data-tee-tabs="class"] [data-tab="students"]')!);
    await s.ready();
    expect(asked).toBe(1);
    expect(
      $('[role=tabpanel][data-tee-tabs="class"][data-tab="students"]')
        ?.textContent,
    ).toContain("Moyo, Alex");
  });
});

/* ---------- the primary teachers of a tab's classes ---------- */

describe("the primary teachers of Today's and All's classes, as one group", () => {
  const box = (scope: string) =>
    $(`.tee-sb-primarygrp[data-tee-primary="${scope}"]`)!;
  const members = (el: HTMLElement) =>
    [...el.querySelectorAll(".tee-sb-grpitem")].map((i) => [
      i.querySelector(".tee-sb-grpname")?.textContent,
      i.querySelector(".tee-sb-grpclasses")?.textContent,
    ]);

  it("All: at the top, closed; opened, each primary teacher once, all ticked, one email to all", async () => {
    const both: ClassEntry = { ...CHEM, primaryTeachers: [IAN, SAM] };
    const s = setup({
      roster: {
        studentRoster: () =>
          Promise.resolve({ ...ROSTER, classes: [BIO, both] }),
      },
    });
    await openAlex(s);
    fireEvent.click($(".tee-sb-tab[data-tab=teachers]")!);
    const all = box("all");
    expect(all.nextElementSibling?.classList.contains("tee-sb-classlist")).toBe(
      true,
    );
    const btn = all.querySelector(".tee-sb-primarybtn")!;
    expect(btn.textContent).toBe("Primary teachers of all classes2 teachers");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(members(all)).toEqual([
      ["Sam Price", "Biology 1, Chemistry 1"],
      ["Ian Page", "Chemistry 1"],
    ]);
    /* Tari teaches Chemistry but is not its primary teacher: not here */
    expect(all.textContent).not.toMatch(/Tari/);
    expect(
      [...all.querySelectorAll<HTMLElement>(".tee-sb-grpcheck")].map(
        (c) => c.getAttribute("aria-checked") === "true",
      ),
    ).toEqual([true, true]);
    expect(all.querySelector(".tee-sb-grp-mail")?.getAttribute("href")).toBe(
      "mailto:sam.price@school.example,ian.page@school.example",
    );
    expect(all.querySelector(".tee-sb-grpstatus")?.textContent).toBe(
      "2 teachers ticked",
    );
    fireEvent.click(all.querySelectorAll(".tee-sb-grpcheck")[0]!);
    expect(all.querySelector(".tee-sb-grp-mail")?.getAttribute("href")).toBe(
      "mailto:ian.page@school.example",
    );
    /* a class's own group keeps its own ticks */
    fireEvent.click(
      $(
        '.tee-sb-allclasses .tee-sb-grpbtn[aria-label="Teachers of Biology 1"]',
      )!,
    );
    await s.ready();
    expect(
      [
        ...$(
          '.tee-sb-grp[data-tee-group="7001"]',
        )!.querySelectorAll<HTMLElement>(".tee-sb-grpcheck"),
      ].map((c) => c.getAttribute("aria-checked") === "true"),
    ).toEqual([true, true]);
  });

  it("email only, and Copy copies only on a person's click", async () => {
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: write },
      configurable: true,
    });
    const s = setup();
    await openAlex(s);
    fireEvent.click($(".tee-sb-tab[data-tab=teachers]")!);
    fireEvent.click(box("all").querySelector(".tee-sb-primarybtn")!);
    expect(
      [...box("all").querySelectorAll(".tee-sb-grpact")].map(
        (a) => a.textContent,
      ),
    ).toEqual(["Email", "Copy emails"]);
    expect(box("all").querySelector(".tee-sb-msg")).toBeNull();
    fireEvent.click(box("all").querySelector(".tee-sb-grp-copy")!);
    expect(write).not.toHaveBeenCalled();
    expect(s.chats).toEqual([]);
  });

  it("Today: the primary teachers of today's classes, from the timetable, in its own part", async () => {
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        studentDay: () => Promise.resolve(DAY_IAN),
      },
    });
    await openWithYear(s);
    const today = box("today");
    expect(today.closest(".tee-sb-todayslot")).not.toBeNull();
    fireEvent.click(today.querySelector(".tee-sb-primarybtn")!);
    /* in the tab's order: the class now first, the one over last */
    expect(members(today)).toEqual([
      ["Ian Page", "Chemistry 1"],
      ["Sam Price", "Biology 1"],
    ]);
    expect(today.querySelector(".tee-sb-grpstatus")?.textContent).toBe(
      "2 teachers ticked",
    );
  });

  it("no timetable today: no Today group, its own error; All's is still there", async () => {
    const s = setup({
      roster: { studentDay: () => Promise.reject(new Error("no")) },
    });
    await openWithYear(s);
    expect($('.tee-sb-primarygrp[data-tee-primary="today"]')).toBeNull();
    expect($(".tee-sb-todayslot .tee-sb-tt-error")).not.toBeNull();
    expect($('.tee-sb-primarygrp[data-tee-primary="all"]')).not.toBeNull();
  });
});

describe("Email all and Copy emails for a list of people", () => {
  const FAMILY: Roster = {
    ...ROSTER,
    student: {
      ...ROSTER.student,
      contacts: [
        ...ROSTER.student.contacts,
        {
          id: "c2",
          accountId: "",
          name: "Farai Moyo",
          relationship: "Father",
          email: "farai.moyo@home.example",
          phones: [],
        },
        {
          id: "c3",
          accountId: "",
          name: "Tendai Moyo (work)",
          relationship: "Mother",
          /* the same address in other letters: one address */
          email: "Tendai.Moyo@home.example",
          phones: [],
        },
      ],
    },
  };
  const ADVISORS = [
    person("5101", "Rudo Advisor", "rudo.advisor@school.example"),
    person("5102", "Sam Advisor", "sam.advisor@school.example"),
  ];

  async function openWithYear(s: ReturnType<typeof setup>) {
    await s.tell({
      t: "context",
      context: {
        year: "ay1",
        v3: false,
        labels: null,
        chat: true,
        id: null,
        dashNow: null,
        dash: null,
      },
    });
    await s.tell({
      t: "open",
      open: {
        kind: "student",
        id: "8001",
        name: "Moyo, Alex",
        href: "",
        now: null,
      },
    });
    await s.ready();
  }

  it("contacts: one email to every address, each once, and the count says so", async () => {
    const s = setup({
      roster: { studentRoster: () => Promise.resolve(FAMILY) },
    });
    await openWithYear(s);
    const bar = $(".tee-sb-contacts-all")!;
    expect(bar.querySelector(".tee-sb-grp-mail")?.getAttribute("href")).toBe(
      "mailto:tendai.moyo@home.example,farai.moyo@home.example",
    );
    expect(bar.querySelector(".tee-sb-grpstatus")?.textContent).toBe(
      "2 email addresses",
    );
    expect(
      bar.querySelector(".tee-sb-grp-copy")?.getAttribute("data-tee-tip"),
    ).toBe("Copy 2 email addresses");
  });

  it("homeroom advisors: Email and Copy emails for all of them", async () => {
    const s = setup({
      roster: { studentHomeroom: () => Promise.resolve(ADVISORS) },
    });
    await openWithYear(s);
    const bar = $(".tee-sb-advisors-all")!;
    expect(bar.querySelector(".tee-sb-grp-mail")?.getAttribute("href")).toBe(
      "mailto:rudo.advisor@school.example,sam.advisor@school.example",
    );
    expect(
      bar.querySelector(".tee-sb-grp-mail")?.getAttribute("data-tee-tip"),
    ).toBe("Email 2 homeroom advisors");
  });

  it("one address only: no bar, its own buttons are enough", async () => {
    const s = setup({
      roster: { studentHomeroom: () => Promise.resolve(ADVISORS.slice(0, 1)) },
    });
    await openWithYear(s);
    expect($(".tee-sb-advisors-all")).toBeNull();
    expect($(".tee-sb-contacts-all")).toBeNull();
  });

  it("Copy emails copies every address, only on a person's click", async () => {
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: write },
      configurable: true,
    });
    const s = setup({
      roster: { studentRoster: () => Promise.resolve(FAMILY) },
    });
    await openWithYear(s);
    fireEvent.click($(".tee-sb-contacts-all .tee-sb-grp-copy")!);
    expect(write).not.toHaveBeenCalled();
  });
});

describe("a teacher's class lists", () => {
  const CLASSES = [
    { id: "7004", title: "Chemistry 1", course: "Chemistry" },
    { id: "7006", title: "Chemistry 2", course: "Chemistry 2" },
  ];
  const STUDENTS = [
    { id: "s3", name: "Ana Banda", email: "ana.banda@school.example" },
    { id: "s2", name: "Zoe Banda", email: "zoe.banda@school.example" },
    { id: "s1", name: "Alex Moyo", email: "" },
  ];

  /* Ian, opened from a class of Alex's: the staff view, its tabs */
  async function openIan(over: Partial<LmsData>) {
    const s = setup({ roster: over });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    fireEvent.click($('.tee-sb-teacher [data-staff-id="5004"]')!);
    await s.ready();
    return s;
  }
  async function openLists(s: Awaited<ReturnType<typeof openIan>>) {
    fireEvent.click($('[data-tee-tabs="staff"] [data-tab="lists"]')!);
    await s.ready();
    await s.ready();
  }

  it("asks Toddle for nothing until the Class lists tab; then every class, folded, its students asked for once it opens", async () => {
    const staffClasses = vi.fn(() => Promise.resolve(CLASSES));
    const classStudents = vi.fn(() => Promise.resolve(STUDENTS));
    const s = await openIan({ staffClasses, classStudents });
    expect(staffClasses).not.toHaveBeenCalled();
    await openLists(s);
    expect($(".tee-sb-classlists .tee-sb-heading")?.textContent).toBe(
      "Class lists",
    );
    expect(staffClasses).toHaveBeenCalledWith("5004");
    expect($(".tee-sb-lists-count")?.textContent).toBe("2 classes");
    expect(
      $$(".tee-sb-listclass .tee-sb-taught-title").map((t) => t.textContent),
    ).toEqual(["Chemistry 1", "Chemistry 2"]);
    /* the course is said only where it adds something */
    expect(
      $$(".tee-sb-listclass .tee-sb-taught-meta").map((t) => t.textContent),
    ).toEqual(["Chemistry"]);
    /* each class folded: no student asked for until it is opened */
    expect(classStudents).not.toHaveBeenCalled();
    const link = $('.tee-sb-listclass[data-class-id="7004"] .tee-sb-listlink')!;
    expect(link.getAttribute("aria-expanded")).toBe("false");
    const box = $('.tee-sb-listclass[data-class-id="7004"] .tee-sb-listbox')!;
    expect(box.hidden).toBe(true);
    fireEvent.click(link);
    await s.ready();
    expect(classStudents).toHaveBeenCalledWith("7004");
    expect(classStudents).not.toHaveBeenCalledWith("7006");
    expect(link.getAttribute("aria-expanded")).toBe("true");
    expect(box.hidden).toBe(false);
    expect(box.querySelector(".tee-sb-list-count")?.textContent).toBe(
      "3 students",
    );
    expect(
      [...box.querySelectorAll(".tee-sb-liststudent .tee-sb-grpname")].map(
        (n) => n.textContent,
      ),
    ).toEqual(["Ana Banda", "Zoe Banda", "Alex Moyo"]);
    const mail = box.querySelector(".tee-sb-list-all .tee-sb-grp-mail")!;
    expect(mail.getAttribute("href")).toBe(
      "mailto:ana.banda@school.example,zoe.banda@school.example",
    );
    expect(mail.getAttribute("data-tee-tip")).toBe("Email 2 students");
    /* and folds away again */
    fireEvent.click(link);
    expect(link.getAttribute("aria-expanded")).toBe("false");
    expect(box.hidden).toBe(true);
  });

  it("Open goes to the class view", async () => {
    const s = await openIan({
      staffClasses: () => Promise.resolve(CLASSES),
      classStudents: () => Promise.resolve(STUDENTS),
    });
    await openLists(s);
    fireEvent.click(
      $('.tee-sb-listclass[data-class-id="7004"] .tee-sb-listopen')!,
    );
    await s.ready();
    expect($(".tee-sb-panel")?.getAttribute("data-tee-view")).toBe("class");
  });

  it("Toddle refusing them: the section says so, the rest of the view stays", async () => {
    const s = await openIan({
      staffClasses: () => Promise.reject(new Error("Cannot query field")),
    });
    await openLists(s);
    expect($(".tee-sb-lists-error")?.textContent).toBe(
      "Their classes not found: Toddle did not answer the question. It may have changed how it keeps this.",
    );
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe("Ian Page");
  });

  it("a class whose students Toddle refuses says so in its own list", async () => {
    const s = await openIan({
      staffClasses: () => Promise.resolve(CLASSES),
      classStudents: () => Promise.reject(new Error("Cannot query field")),
    });
    await openLists(s);
    fireEvent.click(
      $('.tee-sb-listclass[data-class-id="7006"] .tee-sb-listlink')!,
    );
    await s.ready();
    expect(
      $('.tee-sb-listclass[data-class-id="7006"] .tee-sb-list-error')
        ?.textContent,
    ).toBe(
      "This class's students not found: Toddle did not answer the question. It may have changed how it keeps this.",
    );
  });

  it("without the roster's class-list reads, the section says Toddle did not give them", async () => {
    const s = await openIan({});
    await openLists(s);
    expect($(".tee-sb-lists-error")).not.toBeNull();
  });
});

describe("the sidebar's tabs", () => {
  /* the tab rows by view: their labels name the person (#171) */
  const KIND: Record<string, string> = {
    Student: "student",
    "Staff member": "staff",
  };
  const tabs = (set: string) =>
    [
      ...document.querySelectorAll(`[data-tee-tabs="${KIND[set]}"] [role=tab]`),
    ].map(
      (t) => `${t.getAttribute("data-tab")}:${t.getAttribute("aria-selected")}`,
    );
  const panel = (id: string) =>
    document.querySelector<HTMLElement>(
      `.tee-sb-viewtabs [role=tabpanel][data-tab="${id}"]`,
    )!;

  it("a student: Student, Family, Timetable and Teachers, Student first; the header and Now card above them", async () => {
    const s = setup();
    await openAlex(s);
    expect(tabs("Student")).toEqual([
      "student:true",
      "family:false",
      "timetable:false",
      "teachers:false",
    ]);
    expect(
      [
        ...document.querySelectorAll('[data-tee-tabs="student"] [role=tab]'),
      ].map((t) => t.textContent),
    ).toEqual(["Student", "Family", "Timetable", "Teachers"]);
    /* #171: the row names whose sections they are; each tab an icon
       beside its word, hidden from screen readers (the word names it);
       the shown panel in the Tab order after its tab, the others not */
    const list = $('[data-tee-tabs="student"]')!;
    expect(list.getAttribute("role")).toBe("tablist");
    expect(list.getAttribute("aria-label")).toMatch(/^.+: sections$/);
    expect(list.getAttribute("aria-label")).not.toBe("Student: sections");
    for (const t of list.querySelectorAll("[role=tab]")) {
      const icon = t.querySelector("svg");
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
      expect(icon?.getAttribute("data-tee-icon")).toBe(
        `own:${t.getAttribute("data-tab")}`,
      );
      const p = document.getElementById(t.getAttribute("aria-controls")!)!;
      expect(p.getAttribute("role")).toBe("tabpanel");
      expect(p.getAttribute("aria-labelledby")).toBe(t.id);
      expect(p.tabIndex).toBe(
        t.getAttribute("aria-selected") === "true" ? 0 : -1,
      );
    }
    expect(panel("student").hidden).toBe(false);
    expect(panel("family").hidden).toBe(true);
    expect(panel("family").querySelector(".tee-sb-contact")).not.toBeNull();
    expect(panel("teachers").querySelector(".tee-sb-class")).not.toBeNull();
    /* above the tabs, not in any of them */
    expect($(".tee-sb-head")!.closest("[role=tabpanel]")).toBeNull();
  });

  it("the chosen tab is remembered for the next student while the page is open", async () => {
    const s = setup();
    await openAlex(s);
    fireEvent.click($('[data-tee-tabs="student"] [data-tab="family"]')!);
    expect(tabs("Student")[1]).toBe("family:true");
    expect(panel("family").hidden).toBe(false);
    await s.tell({
      t: "open",
      open: {
        kind: "student",
        id: "8002",
        name: "Chen, Bo",
        href: "",
        now: null,
      },
    });
    await s.ready();
    expect(tabs("Student")[1]).toBe("family:true");
  });

  it("arrows, Home and End move between the tabs; only the chosen one is in the Tab order", async () => {
    const s = setup();
    await openAlex(s);
    const tab = (id: string) =>
      $(`[data-tee-tabs="student"] [data-tab="${id}"]`)!;
    const chosen = () =>
      tabs("Student")
        .find((t) => t.endsWith(":true"))
        ?.split(":")[0];
    expect(tab("student").tabIndex).toBe(0);
    expect(tab("family").tabIndex).toBe(-1);
    fireEvent.keyDown(tab("student"), { key: "ArrowRight" });
    expect(chosen()).toBe("family");
    expect(document.activeElement).toBe(tab("family"));
    fireEvent.keyDown(tab("family"), { key: "End" });
    expect(chosen()).toBe("teachers");
    fireEvent.keyDown(tab("teachers"), { key: "ArrowRight" });
    expect(chosen()).toBe("student");
    fireEvent.keyDown(tab("student"), { key: "ArrowLeft" });
    expect(chosen()).toBe("teachers");
    fireEvent.keyDown(tab("teachers"), { key: "Home" });
    expect(chosen()).toBe("student");
  });

  it("Timetable is today's blocks, Teachers every class with its teachers", async () => {
    const s = setup();
    await openAlex(s);
    expect(panel("timetable").classList.contains("tee-sb-todayslot")).toBe(
      true,
    );
    expect(
      panel("teachers").querySelector(
        '.tee-sb-classlink[data-class-id="7004"]',
      ),
    ).not.toBeNull();
    expect(
      panel("teachers").querySelector(".tee-sb-primarygrp"),
    ).not.toBeNull();
  });

  it("a teacher opened from a student: Educator, Teaches and Class lists", async () => {
    const s = setup({
      roster: {
        staffClasses: () => Promise.resolve([]),
        classStudents: () => Promise.resolve([]),
      },
    });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    fireEvent.click($('.tee-sb-teacher [data-staff-id="5004"]')!);
    await s.ready();
    expect(tabs("Staff member")).toEqual([
      "educator:true",
      "teaches:false",
      "lists:false",
    ]);
    fireEvent.click($('[data-tee-tabs="staff"] [data-tab="lists"]')!);
    expect(tabs("Staff member")).toEqual([
      "educator:false",
      "teaches:false",
      "lists:true",
    ]);
    expect(
      $('[role=tabpanel][data-tab="lists"] .tee-sb-classlists'),
    ).not.toBeNull();
  });
});

describe("Back to a student, into the right tab", () => {
  it("back from a class opened in Teachers: Teachers is open again and focus is on that class", async () => {
    const s = setup();
    await openAlex(s);
    fireEvent.click($('[data-tee-tabs="student"] [data-tab="teachers"]')!);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    /* meanwhile the remembered tab moved on, as it would on another student */
    act(() => s.model.setSection({ student: "family" }));
    fireEvent.click($(".tee-sb-back")!);
    await s.ready();
    const tab = $('[data-tee-tabs="student"] [data-tab="teachers"]')!;
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(
      $('.tee-sb-classlink[data-class-id="7004"]'),
    );
  });
});

describe("the week: the Timetable tab, and a class's room and times", () => {
  const SLOT = (
    id: string,
    cid: string,
    title: string,
    room: string,
    start: number,
  ) => ({
    id,
    periodId: "p" + id,
    label: "Block " + id,
    start,
    end: start + 80,
    course: { id: cid, title },
    room,
    teachers: [],
  });
  const WEEK = {
    "2026-11-30": [SLOT("1", "7004", "Chemistry 1", "Lab 2", 510)],
    "2026-12-01": [
      SLOT("1", "7001", "Biology 1", "Room 4", 510),
      SLOT("3", "7004", "Chemistry 1", "Lab 2", 690),
    ],
  };
  async function openWithYear(s: ReturnType<typeof setup>) {
    await s.tell({
      t: "context",
      context: {
        year: "9001",
        v3: false,
        labels: null,
        chat: true,
        id: null,
        dashNow: null,
        dash: null,
      },
    });
    await s.tell({
      t: "open",
      open: {
        kind: "student",
        id: "8001",
        name: "Moyo, Alex",
        href: "",
        now: null,
      },
    });
    await s.ready();
  }

  it("asked only once the Timetable tab is open; each day with its blocks, a class opening from its name", async () => {
    const studentWeek = vi.fn(() => Promise.resolve(WEEK));
    const s = setup({
      roster: { studentRoster: () => Promise.resolve(TWO), studentWeek },
    });
    await openWithYear(s);
    expect(studentWeek).not.toHaveBeenCalled();
    fireEvent.click($('[data-tee-tabs="student"] [data-tab="timetable"]')!);
    await s.ready();
    await s.ready();
    expect(studentWeek).toHaveBeenCalledTimes(1);
    const [id, from, to, year, v3] = studentWeek.mock.calls[0] as unknown as [
      string,
      string,
      string,
      string,
      boolean,
    ];
    expect([id, year, v3]).toEqual(["8001", "9001", false]);
    /* Monday to Sunday */
    expect(new Date(from + "T12:00").getDay()).toBe(1);
    expect(new Date(to + "T12:00").getDay()).toBe(0);
    expect($(".tee-sb-week .tee-sb-heading")?.textContent).toBe("This week");
    expect($$(".tee-sb-weekday-name").map((d) => d.textContent)).toEqual([
      expect.stringMatching(/^Mon 30 Nov/),
      expect.stringMatching(/^Tue 1 Dec/),
    ]);
    expect(
      $$('.tee-sb-weekday[data-day="2026-12-01"] .tee-sb-weekslot').map(
        (r) => r.textContent,
      ),
    ).toEqual([
      "Block 1 · 8:30 am – 9:50 amBiology 1 · Room 4",
      "Block 3 · 11:30 am – 12:50 pmChemistry 1 · Lab 2",
    ]);
    fireEvent.click(
      $(
        '.tee-sb-weekday[data-day="2026-12-01"] .tee-sb-weekslot-class[data-class-id="7001"]',
      )!,
    );
    await s.ready();
    expect($(".tee-sb-panel")?.getAttribute("data-tee-view")).toBe("class");
  });

  it("a class not on today: its room from the week, and each time it meets this week", async () => {
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        studentWeek: () => Promise.resolve(WEEK),
      },
    });
    await openWithYear(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    await s.ready();
    const room = $$(".tee-sb-classinfo .tee-sb-row").find(
      (r) => r.querySelector(".tee-sb-label")?.textContent === "Room",
    );
    expect(room?.querySelector(".tee-sb-value")?.textContent).toBe("Lab 2");
    expect($(".tee-sb-classweek .tee-sb-heading")?.textContent).toBe(
      "Timetable this week",
    );
    expect(
      $$(".tee-sb-classweek .tee-sb-weekslot").map((r) => [
        r.querySelector(".tee-sb-weekslot-day")?.textContent,
        r.querySelector(".tee-sb-weekslot-when")?.textContent,
      ]),
    ).toEqual([
      [
        expect.stringMatching(/^(Mon 30 Nov|Today)$/),
        "Block 1 · 8:30 am – 9:50 am · Lab 2",
      ],
      [
        expect.stringMatching(/^(Tue 1 Dec|Today)$/),
        "Block 3 · 11:30 am – 12:50 pm · Lab 2",
      ],
    ]);
  });

  it("a week Toddle refuses: only the week says so", async () => {
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        studentWeek: () => Promise.reject(new Error("Cannot query field")),
      },
    });
    await openWithYear(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    await s.ready();
    expect($(".tee-sb-classweek .tee-sb-week-error")?.textContent).toBe(
      "This week's timetable not found: Toddle did not answer the question. It may have changed how it keeps this.",
    );
    expect($(".tee-sb-view .tee-sb-view-title")?.textContent).toBe(
      "Chemistry 1",
    );
  });
});

describe("a staff member's view: details under the tabs, wider for class lists", () => {
  it("the tabs come straight after the header; title and role in the header, no card repeating them; wide only on Class lists", async () => {
    const s = setup({
      roster: {
        studentRoster: () => Promise.resolve(TWO),
        staffClasses: () => Promise.resolve([]),
        classStudents: () => Promise.resolve([]),
      },
    });
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    fireEvent.click($('.tee-sb-teacher [data-staff-id="5004"]')!);
    await s.ready();
    const view = $(".tee-sb-staffview")!;
    const kids = [...view.children].map((c) => c.className);
    expect(kids[1]).toContain("tee-sb-viewtabs");
    /* who they are is in the header, not a card repeating it */
    expect($(".tee-sb-staffdetails")).toBeNull();
    const panel = $(".tee-sb-panel")!;
    expect(panel.hasAttribute("data-tee-wide")).toBe(false);
    fireEvent.click($('[data-tee-tabs="staff"] [data-tab="lists"]')!);
    await s.ready();
    expect(panel.hasAttribute("data-tee-wide")).toBe(true);
    fireEvent.click($(".tee-sb-back")!);
    await s.ready();
    expect(panel.hasAttribute("data-tee-wide")).toBe(false);
  });
});

describe("the sidebar's parts, each with its own switch", () => {
  const PARTS = {
    family: true,
    timetable: true,
    classLists: true,
    flags: true,
  };

  it("Family and Timetable off: their tabs are gone, the Now card too; a remembered tab falls back to Student", async () => {
    const s = setup();
    act(() => s.model.setSection({ student: "family" }));
    act(() => s.model.setParts({ ...PARTS, family: false, timetable: false }));
    await openAlex(s);
    expect(
      $$('[data-tee-tabs="student"] [role=tab]').map((t) =>
        t.getAttribute("data-tab"),
      ),
    ).toEqual(["student", "teachers"]);
    expect(
      $('[data-tee-tabs="student"] [data-tab="student"]')?.getAttribute(
        "aria-selected",
      ),
    ).toBe("true");
    expect($(".tee-sb-nowslot")).toBeNull();
    expect($(".tee-sb-dailyslot")).toBeNull();
  });

  it("Flags off: no flags section, and Toddle is not asked for them", async () => {
    const studentAlerts = vi.fn(() => Promise.resolve([]));
    const s = setup({ roster: { studentAlerts } });
    act(() => s.model.setParts({ ...PARTS, flags: false }));
    await openAlex(s);
    await s.ready();
    expect(studentAlerts).not.toHaveBeenCalled();
    expect($(".tee-sb-flags")).toBeNull();
  });

  it("Class lists off: a teacher's view has Educator and Teaches, no Class lists tab, and nothing is asked", async () => {
    const staffClasses = vi.fn(() => Promise.resolve([]));
    const s = setup({
      roster: { studentRoster: () => Promise.resolve(TWO), staffClasses },
    });
    act(() => s.model.setParts({ ...PARTS, classLists: false }));
    await openAlex(s);
    fireEvent.click($('.tee-sb-classlink[data-class-id="7004"]')!);
    await s.ready();
    fireEvent.click($('.tee-sb-teacher [data-staff-id="5004"]')!);
    await s.ready();
    expect(
      $$('[data-tee-tabs="staff"] [role=tab]').map((t) =>
        t.getAttribute("data-tab"),
      ),
    ).toEqual(["educator", "teaches"]);
    expect($(".tee-sb-classlists")).toBeNull();
    expect($(".tee-sb-teaches")).not.toBeNull();
    expect(staffClasses).not.toHaveBeenCalled();
  });
});

describe("asking ahead, on intent, and no more", () => {
  it("a pointer resting on a student on Toddle's page: their roster only, while the sidebar is on", async () => {
    const studentRoster = vi.fn(() => Promise.resolve(ROSTER));
    const studentAlerts = vi.fn(() => Promise.resolve([]));
    const studentDay = vi.fn(() => Promise.reject(new Error("none")));
    const s = setup({ roster: { studentRoster, studentAlerts, studentDay } });
    await s.tell({ t: "intent", id: "8001" });
    await s.ready();
    expect(studentRoster).toHaveBeenCalledWith("8001");
    expect(studentAlerts).not.toHaveBeenCalled();
    expect(studentDay).not.toHaveBeenCalled();
    /* opened now: the roster is not asked again */
    await openAlex(s);
    expect(studentRoster).toHaveBeenCalledTimes(1);
  });

  it("the sidebar off: an intent asks for nothing", async () => {
    const studentRoster = vi.fn(() => Promise.resolve(ROSTER));
    const s = setup({ roster: { studentRoster } });
    act(() => s.model.setOn(false));
    await s.tell({ t: "intent", id: "8001" });
    await s.ready();
    expect(studentRoster).not.toHaveBeenCalled();
  });

  it("a pointer resting on the Timetable tab asks for the week, before the click; passing over asks nothing", async () => {
    const studentWeek = vi.fn(() => Promise.resolve({}));
    const s = setup({ roster: { studentWeek } });
    await openAlex(s);
    await s.tell({
      t: "context",
      context: {
        year: "9001",
        v3: false,
        labels: null,
        chat: true,
        id: null,
        dashNow: null,
        dash: null,
      },
    });
    const tab = $('[data-tee-tabs="student"] [data-tab="timetable"]')!;
    /* React makes enter and leave from over and out */
    fireEvent.pointerOver(tab);
    fireEvent.pointerOut(tab, { relatedTarget: document.body });
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(studentWeek).not.toHaveBeenCalled();
    fireEvent.pointerOver(tab);
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(studentWeek).toHaveBeenCalledTimes(1);
    /* the click: the same week, not asked again */
    fireEvent.click(tab);
    await s.ready();
    expect(studentWeek).toHaveBeenCalledTimes(1);
  });
});
