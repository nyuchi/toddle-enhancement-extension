// @vitest-environment node
/**
 * The flags feature's channel to its canvas half (page-channel.ts), and the
 * canvas half itself (src/page-world/flags-page.js) run against it: what the grid is
 * told, when it is repainted, and that it fails closed.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  NUDGE_MS,
  PORT_EVENT,
  RETRY_MS,
  canvasFlags,
  concealedAtStart,
  handOver,
  keptPort,
  revealId,
} from "./page-channel";

const flagsPageSource = readFileSync(
  resolve(process.cwd(), "src/page-world/flags-page.js"),
  "utf8",
);

/** src/page-world/flags-page.js in a page of its own, with gradebook-grid.js's grid handle
    stood in: what its transforms do to a student cell, how often it was
    asked to repaint, and its end of the channel. */
function canvasHalf(rerenderOk: () => boolean = () => true) {
  const transforms: ((c: unknown) => unknown)[] = [];
  let repaints = 0;
  const listeners: ((e: { ports: MessagePort[] }) => void)[] = [];
  const win: Record<string, unknown> = {
    __GBX_PRIVATE__: {
      addTransform: (fn: (c: unknown) => unknown) =>
        !transforms.includes(fn) && transforms.push(fn),
      removeTransform: (fn: (c: unknown) => unknown) =>
        transforms.includes(fn) && transforms.splice(transforms.indexOf(fn), 1),
      rerender: () => (repaints++, rerenderOk()),
    },
    addEventListener: (
      type: string,
      fn: (e: { ports: MessagePort[] }) => void,
    ) => type === PORT_EVENT && listeners.push(fn),
    removeEventListener: () => {},
  };
  runInNewContext(flagsPageSource, {
    window: win,
    MessagePort,
    MessageEvent,
    setTimeout: () => 0,
  });
  /* the handle is gone from the page's window at once */
  expect("__GBX_PRIVATE__" in win).toBe(false);
  const channel = new MessageChannel();
  for (const fn of listeners) fn({ ports: [channel.port2] });
  const icons = (id: string) => {
    let c: unknown = {
      kind: "custom",
      data: {
        cellType: "studentV2",
        alertIcons: [{ icon: "medical" }],
        value: [{ title: "A", alertIcons: [{ icon: "x" }] }],
        tooltip: { type: "AccessPoint", props: { id, userType: "student" } },
      },
    };
    for (const fn of transforms) c = fn(c) || c;
    const d = (
      c as {
        data: { alertIcons: unknown[]; value: { alertIcons: unknown[] }[] };
      }
    ).data;
    return d.alertIcons.length + d.value[0]!.alertIcons.length;
  };
  /* resolved once the canvas half has heard everything posted before it:
     its answer to a repaint asked for after it (not counted) */
  const heard = () =>
    new Promise<void>((resolve) => {
      const before = channel.port1.onmessage;
      channel.port1.onmessage = (e: MessageEvent) => {
        if ((e.data as { seq?: unknown }).seq !== -7)
          return before?.call(channel.port1, e);
        channel.port1.onmessage = before;
        repaints--;
        resolve();
      };
      channel.port1.postMessage({ t: "repaint", seq: -7 });
    });
  return {
    port: channel.port1,
    heard,
    icons,
    repaints: () => repaints,
    transforms: () => transforms.length,
  };
}

const settle = () => new Promise((r) => setTimeout(r, 5));
/** Wait until `ok()`, for up to two seconds: a real channel answers in
    its own time. */
async function until(ok: () => boolean) {
  for (let i = 0; i < 400 && !ok(); i++) await settle();
}

afterEach(() => vi.unstubAllGlobals());

describe("the canvas half (src/page-world/flags-page.js)", () => {
  it("is concealed from the start, before it is told anything", () => {
    const page = canvasHalf();
    expect(page.icons("8001")).toBe(0);
  });

  it("shows only on exactly hidden: false; anything else conceals", async () => {
    const page = canvasHalf();
    page.port.postMessage({ t: "state", hidden: false, reveal: null });
    await page.heard();
    expect(page.icons("8001")).toBe(2);
    /* while shown, nothing of ours is in the grid at all */
    expect(page.transforms()).toBe(0);
    for (const hidden of [true, "false", 0, null, undefined]) {
      page.port.postMessage({ t: "state", hidden: false });
      await page.heard();
      page.port.postMessage({ t: "state", hidden });
      await page.heard();
      expect(page.icons("8001")).toBe(0);
    }
  });

  it("a reveal keeps one student's row as Toddle drew it, by Toddle's own id only", async () => {
    const page = canvasHalf();
    page.port.postMessage({ t: "state", hidden: true, reveal: "8001" });
    await page.heard();
    expect(page.icons("8001")).toBe(2);
    expect(page.icons("8002")).toBe(0);
    for (const reveal of ["8001 ", "Alex", 8001, "", null]) {
      page.port.postMessage({ t: "state", hidden: true, reveal });
      await page.heard();
      expect(page.icons("8001")).toBe(0);
    }
  });

  it("repaints when asked, and says whether the grid took it", async () => {
    let ok = false;
    const page = canvasHalf(() => ok);
    const heard: unknown[] = [];
    page.port.onmessage = (e) => heard.push(e.data);
    page.port.postMessage({ t: "repaint", seq: 3 });
    await page.heard();
    ok = true;
    page.port.postMessage({ t: "repaint", seq: 4 });
    page.port.postMessage({ t: "repaint", seq: "x" });
    await page.heard();
    expect(heard).toEqual([
      { t: "painted", seq: 3, ok: false },
      { t: "painted", seq: 4, ok: true },
      { t: "painted", seq: -1, ok: true },
    ]);
    expect(page.repaints()).toBe(3);
  });

  it("draws nothing, decides nothing, and puts nothing on the window", () => {
    const code = flagsPageSource
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    for (const re of [
      /postMessage\(/,
      /localStorage/,
      /classList|setAttribute|createElement|style/,
      /addEventListener\("message"/,
      /nonce|data-tee-fn/i,
      /setTimeout\((?!function \(\) \{\s*window\.removeEventListener)/,
    ])
      expect(code).not.toMatch(re);
    expect(code).toMatch(/delete window\.__GBX_PRIVATE__;/);
  });
});

describe("the flags feature's side of the channel", () => {
  it("the page's copy conceals at start unless it says exactly shown", () => {
    expect(concealedAtStart("0")).toBe(false);
    for (const v of [null, "1", "", "false", "shown"])
      expect(concealedAtStart(v)).toBe(true);
  });

  it("a reveal is a Toddle student id or nothing", () => {
    expect(revealId("8001")).toBe("8001");
    for (const v of [8001, "8001 ", "", "a1", null, undefined, "1".repeat(31)])
      expect(revealId(v)).toBe(null);
  });

  it("hands the page half its end at document_start and tells it the page's copy", async () => {
    vi.stubGlobal("window", new EventTarget());
    let got: MessagePort | null = null;
    const take = (e: Event) => {
      got = (e as MessageEvent).ports[0] ?? null;
    };
    window.addEventListener(PORT_EVENT, take);
    const kept = handOver("0");
    window.removeEventListener(PORT_EVENT, take);
    expect(kept).toBeInstanceOf(MessagePort);
    expect(keptPort()).toBe(kept);
    expect(got).toBeInstanceOf(MessagePort);
    const heard: unknown[] = [];
    got!.onmessage = (e) => heard.push(e.data);
    await until(() => heard.length > 0);
    expect(heard).toEqual([{ t: "state", hidden: false, reveal: null }]);
  });

  it("tells the state, and repaints on a change, or a new grid while concealed", () => {
    const sent: Record<string, unknown>[] = [];
    const port = {
      postMessage: (m: Record<string, unknown>) => void sent.push(m),
    } as unknown as MessagePort;
    const c = canvasFlags(port, { set: () => 0 });
    c.tell(true, "state", "8001");
    expect(sent).toEqual([
      { t: "state", hidden: true, reveal: "8001" },
      { t: "repaint", seq: 1 },
    ]);
    sent.length = 0;
    c.tell(true, "state", "8001");
    expect(sent).toEqual([{ t: "state", hidden: true, reveal: "8001" }]);
    sent.length = 0;
    c.tell(true, "grid", "8001");
    expect(sent.at(-1)).toEqual({ t: "repaint", seq: 2 });
    sent.length = 0;
    /* shown: no reveal, ever, and a new grid needs no repaint */
    c.tell(false, "state", "8001");
    expect(sent).toEqual([
      { t: "state", hidden: false, reveal: null },
      { t: "repaint", seq: 3 },
    ]);
    sent.length = 0;
    c.tell(false, "grid");
    expect(sent).toEqual([{ t: "state", hidden: false, reveal: null }]);
  });

  /* timers run by hand: the page half answers on a real channel */
  function byHand() {
    const due: { fn: () => void; ms: number }[] = [];
    return {
      set: (fn: () => void, ms: number) => void due.push({ fn, ms }),
      /* each timer in turn, waiting after each for the page half's
         answer to schedule the next (or for the page half to have been
         asked, when nothing more is scheduled) */
      async run(repaints: () => number) {
        for (let i = 0; i < 50 && due.length; i++) {
          const next = due.shift()!;
          const before = repaints();
          next.fn();
          await until(() => due.length > 0 || repaints() > before);
          await settle();
        }
      },
      due,
    };
  }

  it("tries the repaint again while the grid does not take it, then nudges once after it does", async () => {
    let landing = 3; // the grid takes the third repaint
    const page = canvasHalf(() => --landing <= 0);
    const timers = byHand();
    const c = canvasFlags(page.port, timers);
    c.tell(true, "state");
    await until(() => timers.due.length > 0);
    /* the waits between tries are the schedule's */
    expect(timers.due.map((t) => t.ms)).toEqual([RETRY_MS[1]! - RETRY_MS[0]!]);
    await timers.run(page.repaints);
    /* three tries until it landed, and one nudge */
    expect(page.repaints()).toBe(4);
    expect(NUDGE_MS).toBe(300);
  });

  it("gives up after the last retry, and a newer change takes over", async () => {
    const page = canvasHalf(() => false);
    const timers = byHand();
    const c = canvasFlags(page.port, timers);
    c.tell(true, "state");
    await until(() => timers.due.length > 0);
    await timers.run(page.repaints);
    expect(page.repaints()).toBe(RETRY_MS.length);
    c.tell(false, "state");
    await until(() => timers.due.length > 0);
    await timers.run(page.repaints);
    expect(page.repaints()).toBe(RETRY_MS.length * 2);
  });

  it("a retry from an older change is dropped once a newer change is told", async () => {
    const page = canvasHalf(() => false);
    const timers = byHand();
    const c = canvasFlags(page.port, timers);
    c.tell(true, "state");
    await until(() => timers.due.length > 0);
    expect(timers.due).toHaveLength(1);
    c.tell(false, "state");
    await until(() => timers.due.length > 1);
    await timers.run(page.repaints);
    /* the first change's one try, then the second change's every try */
    expect(page.repaints()).toBe(1 + RETRY_MS.length);
  });

  it("without a port, says nothing and throws nothing", () => {
    expect(() => canvasFlags(null).tell(true, "state")).not.toThrow();
  });
});
