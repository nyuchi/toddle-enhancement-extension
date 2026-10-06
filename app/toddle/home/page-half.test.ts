import { afterEach, describe, expect, it, vi } from "vitest";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { MAX_ASK, connectPageHalf, homePort, readState } from "./page-half";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("what the page half says, checked for shape", () => {
  it("a state: teachers by class id, whether the school has a class of yours, when the list came", () => {
    const s = readState({
      type: "state",
      teachers: {
        "7001": { primary: "Sam Price", mine: false },
        "7002": { primary: "", mine: true },
      },
      haveMine: true,
      feedAt: 12,
    });
    expect(s?.haveMine).toBe(true);
    expect(s?.feedAt).toBe(12);
    expect([...(s?.teachers ?? [])]).toEqual([
      ["7001", { primary: "Sam Price", mine: false }],
      ["7002", { primary: "", mine: true }],
    ]);
  });

  it("anything else is not a state", () => {
    for (const bad of [
      null,
      "state",
      [],
      { type: "other", teachers: {}, haveMine: true, feedAt: 0 },
      { type: "state", teachers: {}, haveMine: "yes", feedAt: 0 },
      { type: "state", teachers: {}, haveMine: true, feedAt: -1 },
      { type: "state", teachers: {}, haveMine: true, feedAt: Infinity },
      { type: "state", teachers: [], haveMine: true, feedAt: 0 },
      { type: "state", teachers: null, haveMine: true, feedAt: 0 },
    ])
      expect(readState(bad)).toBeNull();
  });

  it("a class that is not a plain id, or a teacher that is not text, is dropped; long names are cut", () => {
    const teachers = JSON.parse(
      '{"__proto__":{"primary":"x","mine":true},"7001":{"primary":"<b>A</b>","mine":false}}',
    ) as Record<string, unknown>;
    Object.assign(teachers, {
      abc: { primary: "Ada", mine: false },
      "7002": { primary: 3, mine: false },
      "7003": { primary: "Ada", mine: "yes" },
      "7004": { primary: "x".repeat(900), mine: false },
    });
    const s = readState({
      type: "state",
      teachers,
      haveMine: false,
      feedAt: 0,
    });
    expect([...(s?.teachers.keys() ?? [])]).toEqual(["7001", "7004"]);
    /* text, as text: React never reads it as markup */
    expect(s?.teachers.get("7001")?.primary).toBe("<b>A</b>");
    expect(s?.teachers.get("7004")?.primary.length).toBe(500);
  });
});

describe("this world's end of the channel", () => {
  it("is app/content/settings-bridge.ts's own property holding a real port, or nothing", () => {
    const win = {} as Window;
    expect(homePort(win)).toBeNull();
    const { port1, port2 } = new MessageChannel();
    Object.defineProperty(win, "__TEE_HOME_PORT__", { value: port1 });
    expect(homePort(win)).toBe(port1);
    /* something that only looks like a port is not one */
    const fake = {} as Window;
    Object.defineProperty(fake, "__TEE_HOME_PORT__", {
      value: { postMessage() {}, onmessage: null },
    });
    expect(homePort(fake)).toBeNull();
    port1.close();
    port2.close();
  });

  it("an element of Toddle's page with that id is not a port (DOM clobbering)", () => {
    document.body.innerHTML = '<a id="__TEE_HOME_PORT__" href="x"></a>';
    expect(homePort(window)).toBeNull();
    expect(connectPageHalf(() => {})).toBeNull();
  });
});

describe("talking to the page half", () => {
  it("without a port there is nothing to ask, and nothing is posted on the window", () => {
    const post = vi.spyOn(window, "postMessage");
    expect(connectPageHalf(() => {})).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it("on the port: what the page half says arrives, checked; what this world asks goes there, in batches it takes", async () => {
    const { port1, port2 } = new MessageChannel();
    const win = {} as Window;
    Object.defineProperty(win, "__TEE_HOME_PORT__", { value: port1 });
    const post = vi.spyOn(window, "postMessage");
    const states: unknown[] = [];
    const half = connectPageHalf((s) => states.push(s), win);
    expect(half).not.toBeNull();
    expect(post).not.toHaveBeenCalled();

    /* the page half's end */
    const asked: { type: string; ids?: string[]; since?: number }[] = [];
    port2.onmessage = (e: MessageEvent) =>
      asked.push(e.data as (typeof asked)[number]);
    port2.postMessage({
      type: "state",
      teachers: {},
      haveMine: false,
      feedAt: 5,
    });
    port2.postMessage({ type: "nonsense" });
    half!.refetch(7);
    half!.classTeachers(["7001", "x", "7002"]);
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    await vi.waitFor(() => expect(states).toHaveLength(1));
    expect(asked).toEqual([
      { type: "refetch", since: 7 },
      { type: "classTeachers", ids: ["7001", "7002"] },
    ]);

    /* more classes than the page half takes at once: every one is sent,
       none over its cap in one message */
    asked.length = 0;
    const many = Array.from({ length: 450 }, (_, i) => String(9000 + i));
    half!.classTeachers(many);
    await vi.waitFor(() => expect(asked).toHaveLength(3));
    expect(asked.map((m) => m.ids?.length)).toEqual([200, 200, 50]);
    expect(asked.flatMap((m) => m.ids)).toEqual(many);
    port1.close();
    port2.close();
  });

  it("its batch is the page half's own cap (src/courses-page.js classIds)", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/courses-page.js"),
      "utf8",
    );
    expect(src).toContain(
      `for (var i = 0; i < list.length && out.length < ${MAX_ASK}; i++) {`,
    );
  });
});
