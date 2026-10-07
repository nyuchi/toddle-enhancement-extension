import { afterEach, describe, expect, it, vi } from "vitest";

import { pageChannel, parseRows } from "./page-channel";

const now = {
  classId: "7004",
  title: "Chemistry 1",
  label: "Block 3",
  time: "11:30 - 12:50 pm",
  start: 690,
  end: 770,
};
const answer = (over: Record<string, unknown> = {}) => ({
  t: "rows",
  id: "q1",
  today: true,
  minutes: 720,
  rows: [
    {
      name: "Show profile details for Moyo, Alex",
      known: true,
      grade: "Grade 11",
      yearGroup: "Class of 2028",
      now,
    },
    { name: "Show profile details for Chen, Bo", known: false },
  ],
  ...over,
});

afterEach(() => vi.restoreAllMocks());

/* The page-world half's answers, as it sends them: what it captured of
   Toddle's answers, and the avatars with the page's clock. */
const capture = (data: Record<string, unknown> = {}, version = 1) => ({
  t: "data",
  id: "",
  version,
  same: false,
  data: {
    students: [],
    yearGroups: [],
    last: { asked: [], dates: [] },
    excusals: { all: [], active: [] },
    bell: [],
    rotation: [],
    ...data,
  },
});
const avatarsAnswer = (
  id: string,
  avatars: unknown[] = [],
  clock = { year: 2026, month: 10, day: 1, minutes: 720 },
) => ({ t: "rows", id, clock, avatars });

describe("the page-world half's answer, checked before anything is drawn", () => {
  it("takes an answer of the right shape, for this question", () => {
    expect(parseRows(answer(), "q1")).toEqual({
      today: true,
      noSchool: false,
      minutes: 720,
      rows: [
        {
          name: "Show profile details for Moyo, Alex",
          known: true,
          grade: "Grade 11",
          yearGroup: "Class of 2028",
          now,
          plan: null,
        },
        {
          name: "Show profile details for Chen, Bo",
          known: false,
          grade: "",
          yearGroup: "",
          now: null,
          plan: null,
        },
      ],
    });
  });

  it("the day's plan: real blocks only, in time order; ids digits only; no school only when said", () => {
    const got = parseRows(
      answer({
        /* a Saturday */
        date: "2026-10-10",
        rows: [
          {
            name: "x",
            known: true,
            grade: "",
            yearGroup: "",
            now: null,
            plan: [
              {
                label: "Block 2",
                start: 600,
                end: 680,
                classId: "7002",
                title: "Biology 2",
              },
              {
                label: "Block 1",
                start: 510,
                end: 590,
                classId: "<b>",
                title: "",
              },
              { label: "Bad", start: 700, end: 650 },
              "not a block",
            ],
          },
        ],
      }),
      "q1",
    );
    expect(got?.noSchool).toBe(true);
    expect(got?.rows[0]?.plan).toEqual([
      {
        label: "Block 1",
        time: "",
        start: 510,
        end: 590,
        classId: "",
        title: "",
      },
      {
        label: "Block 2",
        time: "",
        start: 600,
        end: 680,
        classId: "7002",
        title: "Biology 2",
      },
    ]);
    /* a weekday: school, unless the rotation days read say otherwise */
    expect(parseRows(answer({ date: "2026-10-07" }), "q1")?.noSchool).toBe(
      false,
    );
    expect(
      parseRows(
        answer({
          date: "2026-10-07",
          rotation: [
            {
              asked: ["2026-10-05", "2026-10-09"],
              days: [
                { date: "2026-10-06", off: false },
                { date: "2026-10-07", off: true },
              ],
            },
          ],
        }),
        "q1",
      )?.noSchool,
    ).toBe(true);
    /* no date: never "no school" */
    expect(parseRows(answer({ noSchool: true }), "q1")?.noSchool).toBe(false);
  });

  it("refuses an answer to another question, or not an answer at all", () => {
    expect(parseRows(answer(), "q2")).toBe(null);
    for (const bad of [
      null,
      "rows",
      answer({ today: "yes" }),
      answer({ minutes: -1 }),
      answer({ minutes: 1441 }),
      answer({ minutes: 1.5 }),
      answer({ rows: "x" }),
      answer({ t: "changed" }),
      { ...answer(), t: undefined },
    ])
      expect(parseRows(bad, "q1")).toBe(null);
  });

  it("a class that is not one is no class: ids are digits, times a real block", () => {
    const rowWith = (n: unknown) =>
      parseRows(
        answer({
          rows: [{ name: "x", known: true, grade: "", yearGroup: "", now: n }],
        }),
        "q1",
      )?.rows[0]?.now;
    expect(rowWith(now)).toEqual(now);
    for (const bad of [
      { ...now, classId: "7004 OR 1=1" },
      { ...now, classId: 7004 },
      { ...now, classId: '"><img src=x onerror=alert(1)>' },
      { ...now, start: 800 },
      { ...now, end: "770" },
      { ...now, start: -5 },
      "Chemistry",
    ])
      expect(rowWith(bad)).toBe(null);
  });

  it("text is kept as text, and cut to a sane length", () => {
    const r = parseRows(
      answer({
        rows: [
          {
            name: "n".repeat(5000),
            known: true,
            grade: { toString: () => "Grade 9" },
            yearGroup: "y".repeat(5000),
            now: { ...now, title: "<b>Chem</b>".repeat(100) },
          },
        ],
      }),
      "q1",
    )?.rows[0];
    expect(r?.name.length).toBe(300);
    expect(r?.grade).toBe("");
    expect(r?.yearGroup.length).toBe(200);
    expect(r?.now?.title.length).toBe(300);
    expect(r?.now?.title.startsWith("<b>Chem</b>")).toBe(true);
  });

  it("at most 2000 rows", () => {
    const rows = Array.from({ length: 3000 }, () => ({ name: "x" }));
    expect(parseRows(answer({ rows }), "q1")?.rows.length).toBe(2000);
  });
});

describe("the private channel to the page-world half", () => {
  /* a real MessageChannel: `page` is the page-world half's end */
  function pair() {
    const ch = new MessageChannel();
    const asked: unknown[] = [];
    ch.port2.onmessage = (ev: MessageEvent) => asked.push(ev.data);
    return { channel: pageChannel(ch.port1), page: ch.port2, asked };
  }
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it("asks on its port, and takes the answer to that question only", async () => {
    const { channel, page, asked } = pair();
    const rows = channel.askRows(2000);
    /* a port's message is not promised within one timer tick: wait for it */
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    const q = asked[0] as { t: string; id: string; have: number };
    expect(Object.keys(q).sort()).toEqual(["have", "id", "t"]);
    expect(q.t).toBe("data?");
    expect(q.have).toBe(-1);
    /* an answer to another question, or not an answer, is not taken */
    page.postMessage({ ...capture(), id: "tee-att-999" });
    page.postMessage({ ...capture(), id: q.id, t: "data!" });
    page.postMessage({ ...capture(), id: q.id });
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    const r = asked[1] as { t: string; id: string };
    expect(r.t).toBe("rows?");
    page.postMessage(avatarsAnswer(r.id));
    expect((await rows)?.rows).toEqual([]);
  });

  it("tells the page-world half what is on, and nothing else", async () => {
    const { channel, asked } = pair();
    channel.tell({ extend: null, answers: true, now: true });
    channel.tell({
      extend: false,
      answers: "yes" as unknown as boolean,
      now: 1 as unknown as boolean,
    });
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    expect(asked).toEqual([
      { t: "switches", extend: null, answers: true, now: true },
      { t: "switches", extend: false, answers: false, now: false },
    ]);
  });

  it("asks nothing on the window, and hears nothing from it", async () => {
    const posted = vi.spyOn(window, "postMessage");
    const { channel, page } = pair();
    const rows = channel.askRows(50);
    const fn = vi.fn();
    channel.onRowsChanged(fn);
    /* a page script's message on the window is no answer and no change */
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { ...answer({ id: "tee-att-1" }) },
        source: window,
      }),
    );
    window.dispatchEvent(
      new MessageEvent("message", { data: { t: "changed" }, source: window }),
    );
    expect(posted).not.toHaveBeenCalled();
    expect(await rows).toBe(null);
    expect(fn).not.toHaveBeenCalled();
    page.close();
  });

  it("no answer in time, or no port at all: nothing", async () => {
    const { channel } = pair();
    expect(await channel.askRows(10)).toBe(null);
    expect(await pageChannel(null).askRows(10)).toBe(null);
  });

  it("hears the page-world half say the rows changed, on its port", async () => {
    const { channel, page } = pair();
    const fn = vi.fn();
    const stop = channel.onRowsChanged(fn);
    page.postMessage({ t: "changed" });
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    stop();
    page.postMessage({ t: "changed" });
    await tick();
    await tick();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("takes this world's end from channels.ts, and never an element of Toddle's page", () => {
    const clobber = document.createElement("div");
    clobber.id = "__TEE_ATTENDANCE_PORT__";
    document.body.appendChild(clobber);
    /* jsdom gives named access on window too, as Chrome does */
    expect(window.__TEE_ATTENDANCE_PORT__ instanceof MessagePort).toBe(false);
    const channel = pageChannel();
    return channel.askRows(10).then((r) => {
      expect(r).toBe(null);
      clobber.remove();
    });
  });
});
