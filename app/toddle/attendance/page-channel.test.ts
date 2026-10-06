import { afterEach, describe, expect, it, vi } from "vitest";

import { askRows, onRowsChanged, parseRows } from "./page-channel";

const now = {
  classId: "7004",
  title: "Chemistry 1",
  label: "Block 3",
  time: "11:30 - 12:50 pm",
  start: 690,
  end: 770,
};
const answer = (over: Record<string, unknown> = {}) => ({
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

describe("the page-world half's answer, checked before anything is drawn", () => {
  it("takes an answer of the right shape, for this question", () => {
    expect(parseRows(answer(), "q1")).toEqual({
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
        {
          name: "Show profile details for Chen, Bo",
          known: false,
          grade: "",
          yearGroup: "",
          now: null,
        },
      ],
    });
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

describe("asking the page-world half", () => {
  it("asks on a port of its own, and hears the answer on it only", async () => {
    const sent: { data: unknown; origin: string; ports: MessagePort[] }[] = [];
    vi.spyOn(window, "postMessage").mockImplementation(((
      data: unknown,
      origin: string,
      transfer: MessagePort[],
    ) => {
      sent.push({ data, origin, ports: transfer });
    }) as typeof window.postMessage);
    const asked = askRows(2000);
    expect(sent).toHaveLength(1);
    const { data, origin, ports } = sent[0]!;
    expect(origin).toBe(location.origin);
    expect(data).toMatchObject({
      source: "TEE_ATTENDANCE",
      type: "TEE_ATTENDANCE_ROWS",
    });
    expect(Object.keys(data as object).sort()).toEqual([
      "id",
      "source",
      "type",
    ]);
    expect(ports).toHaveLength(1);
    const id = (data as { id: string }).id;
    ports[0]!.postMessage(answer({ id }));
    expect((await asked)?.rows[0]?.grade).toBe("Grade 11");
  });

  it("no answer in time: nothing", async () => {
    vi.spyOn(window, "postMessage").mockImplementation(() => {});
    expect(await askRows(10)).toBe(null);
  });

  it("hears the page-world half say the rows changed, from this window only", () => {
    const fn = vi.fn();
    const stop = onRowsChanged(fn);
    const send = (data: unknown, source: MessageEventSource | null) =>
      window.dispatchEvent(new MessageEvent("message", { data, source }));
    const changed = {
      source: "TEE_ATTENDANCE",
      type: "TEE_ATTENDANCE_CHANGED",
    };
    send(changed, null);
    send({ ...changed, type: "TEE_ATTENDANCE_ROWS" }, window);
    expect(fn).not.toHaveBeenCalled();
    send(changed, window);
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
    send(changed, window);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
