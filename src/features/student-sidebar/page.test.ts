import { describe, expect, it, vi } from "vitest";

import { now } from "@/toddle/clock";

import { TODDLE_ICONS } from "@/toddle/shape";

import {
  keptYear,
  lineAt,
  onFor,
  pageHalf,
  readFromPage,
  blockOfCells,
  dashNowFrom,
} from "./page";

describe("what the page half says, checked", () => {
  it("a student to open: a numeric id, a name as text, the link it came from", () => {
    expect(
      readFromPage({
        t: "open",
        who: { type: "student", id: "8001" },
        name: "Moyo, Alex",
        href: "/admin/student-profile/8001",
        now: null,
      }),
    ).toEqual({
      t: "open",
      open: {
        kind: "student",
        id: "8001",
        name: "Moyo, Alex",
        href: "/admin/student-profile/8001",
        now: null,
      },
    });
  });

  it("nothing opens for an id that is not one, or anyone but a student or staff", () => {
    for (const who of [
      { type: "student", id: "1 OR 1" },
      { type: "student", id: 8001 },
      { type: "parent", id: "9101" },
      null,
    ])
      expect(readFromPage({ t: "open", who, name: "x" })).toBeNull();
    for (const raw of [null, "open", [], { t: "eval" }, { t: "chatted" }])
      expect(readFromPage(raw)).toBeNull();
  });

  it("a teacher's row: their class and its block, never 'today' (the row's date is not known)", () => {
    const msg = readFromPage({
      t: "open",
      who: { type: "staff", id: "5004" },
      name: "Ian Page",
      cls: { id: "7004", title: "Chemistry 1" },
      /* the row's cells' words, as the page half read them: the block is
         found here (a block it worked out itself is not taken) */
      cells: ["Page, Ian", "Block 3 11:30 - 12:50 pm"],
      block: { label: "Planted", start: 0, end: 1, today: true },
    });
    expect(msg).toEqual({
      t: "open",
      open: {
        kind: "staff",
        id: "5004",
        name: "Ian Page",
        cls: {
          classId: "7004",
          title: "Chemistry 1",
          block: {
            label: "Block 3",
            time: "11:30 - 12:50 pm",
            start: 690,
            end: 770,
            today: false,
          },
        },
      },
    });
  });

  it("text is cut to length; times outside a day are dropped", () => {
    const msg = readFromPage({
      t: "open",
      who: { type: "student", id: "8001" },
      name: "x".repeat(1000),
      href: 7,
      /* the "Now:" line's attributes, as the page half read them */
      now: {
        class: "7004",
        title: { not: "text" },
        block: "B",
        time: "t",
        start: "-5",
        end: "99999",
      },
    });
    expect(msg?.t === "open" && msg.open.name.length).toBe(200);
    expect(msg).toMatchObject({
      open: {
        href: "",
        now: { title: "", block: { start: null, end: null, today: true } },
      },
    });
  });

  it("the school's settings arrive raw and are read here", () => {
    const msg = readFromPage({
      t: "context",
      id: null,
      school: {
        "Toddle2.0Timetable": '"true"',
        StudentProfileThirdAdditionalFieldLabel: '"studentProfileFields:x"',
      },
    });
    expect(msg).toMatchObject({
      context: {
        v3: true,
        labels: ["", "", "studentProfileFields:x", "", "", "", "", ""],
      },
    });
  });

  it("a dashboard 'Now:' line's class and block, from its attributes", () => {
    expect(
      lineAt({
        class: "7004",
        title: "Chemistry 1",
        block: "Block 3",
        time: "11:30 - 12:50 pm",
        start: "690",
        end: "770",
      }),
    ).toEqual({
      classId: "7004",
      title: "Chemistry 1",
      block: {
        label: "Block 3",
        time: "11:30 - 12:50 pm",
        start: 690,
        end: 770,
        today: true,
      },
    });
    expect(lineAt({ class: "7004", start: "soon" })?.block?.start).toBe(null);
    expect(lineAt({ class: "x" })).toBe(null);
    expect(lineAt(null)).toBe(null);
  });

  it("the page half is told one address, and whether a profile can be built there", () => {
    expect(onFor(true, "/platform/797/courses")).toEqual({
      t: "on",
      on: true,
      path: "/platform/797/courses",
      programme: true,
    });
    expect(onFor(true, "/admin/students")).toMatchObject({ programme: false });
  });

  it("the year the page half saw is kept at once, panel open or not", async () => {
    window.localStorage.clear();
    const ch = new MessageChannel();
    const heard: unknown[] = [];
    const half = pageHalf(ch.port1);
    half.listen((m) => heard.push(m));
    ch.port2.postMessage({ t: "year", year: "9001" });
    ch.port2.postMessage({ t: "year", year: "x; drop" });
    await new Promise((r) => setTimeout(r, 20));
    expect(window.localStorage.getItem("tee-academic-year")).toBe("9001");
    /* nothing for the sidebar itself to act on */
    expect(heard).toEqual([]);
    expect(readFromPage({ t: "year", year: "nope" })).toBe(null);
    ch.port1.close();
  });

  it("the academic year is kept between pages, and only an id is read back", () => {
    window.localStorage.clear();
    expect(keptYear(null)).toBe(null);
    expect(keptYear("9001")).toBe("9001");
    expect(keptYear(null)).toBe("9001");
    window.localStorage.setItem("tee-academic-year", "x; drop");
    expect(keptYear(null)).toBe(null);
  });

  it("what the page knows: the year as an id, eight labels or none, yes/no as true only", () => {
    const msg = readFromPage({
      t: "context",
      id: "8001",
      year: "2026; drop",
      v3: "true",
      chat: 1,
      labels: ["a", "b"],
      dashNow: {
        label: "Block 1",
        course: { id: "x", title: "Biology 1" },
        mark: { label: "Present", abbreviation: "P", color: "#22c55e" },
      },
      dash: null,
    });
    expect(msg).toEqual({
      t: "context",
      context: {
        year: null,
        v3: false,
        labels: null,
        chat: false,
        id: "8001",
        /* never the page half's word: the Attendance dashboard's (pageHalf
           asks it, and checks its answer: dashNowFrom) */
        dashNow: null,
        dash: null,
      },
    });
    expect(
      dashNowFrom({
        label: "Block 1",
        course: { id: "x", title: "Biology 1" },
        mark: { label: "Present", abbreviation: "P", color: "#22c55e" },
      }),
    ).toEqual({
      label: "Block 1",
      time: "",
      start: null,
      end: null,
      course: null,
      mark: { label: "Present", abbreviation: "P", color: "#22c55e" },
    });
    expect(dashNowFrom(undefined)).toBe(null);
  });

  it("a Periods-tab row's block, from its cells' words: the first with a time range, never today", () => {
    expect(
      blockOfCells([
        "Moyo, Alex",
        "Block 3 11:30 - 12:50 pm",
        "8:30 - 9:50 am",
      ]),
    ).toEqual({
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
      today: false,
    });
    expect(blockOfCells(["Advisory", 5])).toBe(null);
    expect(blockOfCells("Block 1 8:30 - 9:50 am")).toBe(null);
  });

  it("icons: only checked shapes, for known roles", () => {
    const svg = {
      tag: "svg",
      attrs: { viewBox: "0 0 24 24", onclick: "x" },
      children: [{ tag: "path", attrs: { d: "M0 0" }, children: [] }],
    };
    const msg = readFromPage({
      t: "icons",
      shapes: {
        close: { name: "CloseOutlined", shape: svg },
        evil: { name: "CloseOutlined", shape: svg },
        copy: { name: "CloseOutlined", shape: svg },
      },
      final: true,
    });
    expect(msg?.t === "icons" && Object.keys(msg.icons ?? {})).toEqual([
      "close",
    ]);
    expect(msg?.t === "icons" && msg.icons?.close?.shape.attrs).toEqual({
      viewBox: "0 0 24 24",
    });
  });
});

describe("the channel", () => {
  function pair() {
    const ch = new MessageChannel();
    const sent: unknown[] = [];
    ch.port2.onmessage = (e: MessageEvent) => sent.push(e.data);
    return { ch, sent, half: pageHalf(ch.port1) };
  }
  const tick = () => new Promise((r) => setTimeout(r, 20));

  it("hears the page half, keeps its time, and ignores what does not check out", async () => {
    const { ch, half } = pair();
    const heard: string[] = [];
    half.listen((m) => heard.push(m.t));
    const later = Date.now() + 3 * 60 * 60 * 1000;
    ch.port2.postMessage({ t: "tick", at: later });
    ch.port2.postMessage({ t: "nonsense", at: 0 });
    await tick();
    expect(heard).toEqual(["tick"]);
    expect(Math.abs(now().getTime() - later)).toBeLessThan(1000);
    ch.port2.postMessage({ t: "tick", at: Date.now() });
    await tick();
  });

  it("a chat: asked once, answered on the port; no answer in a second is no", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { ch, sent, half } = pair();
      const asked = half.chat("5004", false);
      await vi.advanceTimersByTimeAsync(10);
      expect(sent).toEqual([{ t: "chat", seq: 1, id: "5004", family: false }]);
      ch.port2.postMessage({ t: "chatted", seq: 1, ok: true });
      await vi.advanceTimersByTimeAsync(10);
      await expect(asked).resolves.toBe(true);
      const unanswered = half.chat("5004", true);
      await vi.advanceTimersByTimeAsync(1100);
      await expect(unanswered).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Toddle's icons: asked for once a second at most, kept once found", async () => {
    const { ch, sent, half } = pair();
    half.wantIcons();
    half.wantIcons();
    await tick();
    expect(sent).toEqual([{ t: "icons?", want: TODDLE_ICONS }]);
    ch.port2.postMessage({
      t: "icons",
      shapes: {
        close: {
          name: "CloseOutlined",
          shape: {
            tag: "svg",
            attrs: {},
            children: [{ tag: "path", attrs: { d: "M0 0" }, children: [] }],
          },
        },
      },
      final: false,
    });
    await tick();
    expect(half.icons.get()?.close?.name).toBe("CloseOutlined");
  });

  it("a context goes at once; the dashboard's Now follows for the newest context only", async () => {
    const ch = new MessageChannel();
    const heard: { t: string; context?: { id: string; dashNow: unknown } }[] =
      [];
    const asks: { id: string; done: (v: unknown) => void }[] = [];
    const half = pageHalf(
      ch.port1,
      (id) => new Promise((done) => asks.push({ id, done })),
    );
    half.listen((m) => heard.push(m as never));
    const context = (id: string) => ({
      t: "context",
      id,
      year: null,
      chat: false,
      dash: null,
    });
    ch.port2.postMessage(context("8001"));
    await vi.waitFor(() => expect(heard).toHaveLength(1));
    /* told at once, without waiting for the dashboard */
    expect(heard[0]?.context).toMatchObject({ id: "8001", dashNow: null });
    ch.port2.postMessage(context("8002"));
    await vi.waitFor(() => expect(heard).toHaveLength(2));
    const now = {
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
      course: { id: "7004", title: "Chemistry 1" },
      mark: null,
    };
    /* the older context's answer comes last of all: never told */
    asks[1]!.done({ ...now, label: "Block 1" });
    asks[0]!.done(now);
    await vi.waitFor(() => expect(heard).toHaveLength(3));
    await new Promise((r) => setTimeout(r, 20));
    expect(heard).toHaveLength(3);
    expect(heard[2]?.context).toMatchObject({
      id: "8002",
      dashNow: { label: "Block 1" },
    });
    expect(asks.map((a) => a.id)).toEqual(["8001", "8002"]);
    ch.port1.close();
  });

  it("a refresh for the same student keeps the dashboard's Now until a new answer replaces it; another student starts afresh", async () => {
    const ch = new MessageChannel();
    const heard: { context?: { id: string; dashNow: unknown } }[] = [];
    const asks: ((v: unknown) => void)[] = [];
    const half = pageHalf(
      ch.port1,
      () => new Promise((done) => asks.push(done)),
    );
    half.listen((m) => heard.push(m as never));
    const context = (id: string) => ({
      t: "context",
      id,
      year: null,
      chat: false,
      dash: null,
    });
    const now = {
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
      course: { id: "7004", title: "Chemistry 1" },
      mark: null,
    };
    ch.port2.postMessage(context("8001"));
    await vi.waitFor(() => expect(asks).toHaveLength(1));
    asks[0]!(now);
    await vi.waitFor(() => expect(heard).toHaveLength(2));
    expect(heard[1]?.context?.dashNow).toMatchObject({ label: "Block 3" });
    /* a refresh: told at once with the Now it had, never blank */
    ch.port2.postMessage(context("8001"));
    await vi.waitFor(() => expect(heard).toHaveLength(3));
    expect(heard[2]?.context?.dashNow).toMatchObject({ label: "Block 3" });
    /* the same answer again: nothing more to tell */
    asks[1]!(now);
    await new Promise((r) => setTimeout(r, 20));
    expect(heard).toHaveLength(3);
    /* a new answer replaces it: out of the block, no Now */
    ch.port2.postMessage(context("8001"));
    await vi.waitFor(() => expect(asks).toHaveLength(3));
    asks[2]!(null);
    await vi.waitFor(() => expect(heard).toHaveLength(5));
    expect(heard[4]?.context?.dashNow).toBe(null);
    /* another student: never the first one's Now */
    asks.length = 0;
    ch.port2.postMessage(context("8001"));
    await vi.waitFor(() => expect(asks).toHaveLength(1));
    asks[0]!(now);
    await vi.waitFor(() => expect(heard).toHaveLength(7));
    ch.port2.postMessage(context("8002"));
    await vi.waitFor(() => expect(heard).toHaveLength(8));
    expect(heard[7]?.context).toMatchObject({ id: "8002", dashNow: null });
    ch.port1.close();
  });

  it("without a page half: nothing to say, and no chat", async () => {
    const half = pageHalf(null);
    expect(() =>
      half.say({ t: "on", on: true, path: "/", programme: false }),
    ).not.toThrow();
    await expect(half.chat("1", false)).resolves.toBe(false);
  });
});
