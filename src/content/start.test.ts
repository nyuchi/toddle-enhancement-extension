// @vitest-environment node
/**
 * The isolated world at document_start (start.ts and what it starts): every
 * page half's private channel (channels.ts), who is signed in
 * (viewer.ts, with the real src/page-world/viewer-page.js on a real channel) and the
 * stored flags choice (stored-flags.ts). Run against a stand-in window: an
 * EventTarget, as the page halves listen on it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

import { CHANNELS, handOverPorts, keptPort } from "./channels";
import { concealAsStored } from "./stored-flags";
import { ASK_TIMES, askViewer, viewerFrom } from "./viewer";
import type { Licence } from "@/lib/licence";

afterEach(() => vi.unstubAllGlobals());

function page() {
  const win = new EventTarget() as EventTarget & Record<string, unknown>;
  const posted: { data: unknown; origin: string }[] = [];
  win.postMessage = (data: unknown, origin: string) =>
    void posted.push({ data, origin });
  win.location = { origin: "https://web.toddleapp.com" };
  const store = new Map<string, string>();
  win.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  const attrs = new Map<string, string>();
  const classes = new Set<string>();
  const documentElement = {
    getAttribute: (k: string) => attrs.get(k) ?? null,
    removeAttribute: (k: string) => void attrs.delete(k),
    classList: { add: (c: string) => void classes.add(c) },
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", { documentElement });
  return { win, posted, store, attrs, classes };
}

describe("every page half's private channel", () => {
  it("each page half is handed its own port, in a synchronous event; this world keeps the other end, read-only", () => {
    const { win } = page();
    const got: Record<string, MessagePort> = {};
    for (const c of CHANNELS)
      win.addEventListener(c.event, (e) => {
        got[c.event] = (e as MessageEvent).ports[0]!;
      });
    handOverPorts();
    expect(Object.keys(got).sort()).toEqual(
      [
        "tee-attendance-port",
        "tee-gradebook-port",
        "tee-home-port",
        "tee-sidebar-port",
        "tee-viewer-port",
      ].sort(),
    );
    for (const c of CHANNELS) {
      expect(win[c.keep]).toBeInstanceOf(MessagePort);
      expect(Object.getOwnPropertyDescriptor(win, c.keep)).toMatchObject({
        writable: false,
        configurable: false,
      });
      (win[c.keep] as MessagePort).close();
      got[c.event]!.close();
    }
  });
});

describe("who is signed in, and the stored flags choice", () => {
  const viewerPage = readFileSync(
    resolve(process.cwd(), "src/page-world/viewer-page.js"),
    "utf8",
  );
  /** src/page-world/viewer-page.js on its own page, reading `email` from a stand-in
      of Toddle's store, with its end of a real channel. */
  function viewerHalf(email: () => string) {
    const listeners: ((e: { ports: MessagePort[] }) => void)[] = [];
    const store = {
      getState: () => ({ login: { userInfo: { email: email() } } }),
    };
    const root = {
      __reactContainer$x: {
        memoizedProps: { store },
        child: null,
        sibling: null,
      },
    };
    const win = {
      addEventListener: (
        t: string,
        fn: (e: { ports: MessagePort[] }) => void,
      ) => t === "tee-viewer-port" && listeners.push(fn),
      removeEventListener: () => {},
    };
    runInNewContext(viewerPage, {
      window: win,
      document: { getElementById: () => root },
      MessagePort,
      MessageEvent,
      setTimeout: () => 0,
    });
    const ch = new MessageChannel();
    for (const fn of listeners) fn({ ports: [ch.port2] });
    return ch.port1;
  }
  function licence() {
    const seen: string[] = [];
    return {
      seen,
      L: { setViewer: (e: string) => void seen.push(e) } as unknown as Licence,
    };
  }
  /** timers by hand, with real channel deliveries between them */
  function byHand() {
    const due: (() => void)[] = [];
    return {
      set: (fn: () => void) => void due.push(fn),
      async run(n = 100) {
        for (let i = 0; i < n && due.length; i++) {
          due.shift()!();
          await new Promise((r) => setTimeout(r, 15));
        }
      },
    };
  }

  it("asks the page half until it has an address, and hands it to the licence once", async () => {
    let email = "";
    const port = viewerHalf(() => email);
    const l = licence();
    const t = byHand();
    askViewer(port, l.L, t.set);
    await t.run(3);
    expect(l.seen).toEqual([]);
    email = "Tari@School.org";
    await t.run(3);
    expect(l.seen).toEqual(["Tari@School.org"]);
    await t.run(5);
    expect(l.seen).toHaveLength(1);
    port.close();
  });

  it("gives up after its last ask; an answer that is not one is nothing", async () => {
    const port = viewerHalf(() => "");
    const l = licence();
    const t = byHand();
    askViewer(port, l.L, t.set);
    await t.run(ASK_TIMES + 10);
    expect(l.seen).toEqual([]);
    expect(viewerFrom({ t: "viewer", email: 5 })).toBe("");
    expect(viewerFrom({ email: "a@b.org" })).toBe("");
    expect(viewerFrom({ t: "viewer", email: "a@b.org" })).toBe("a@b.org");
    port.close();
  });

  it("this world's end of a channel is a real port, never an element of the page", () => {
    const win = {} as Record<string, unknown>;
    Object.defineProperty(win, "__TEE_VIEWER_PORT__", { value: { fake: 1 } });
    expect(keptPort("__TEE_VIEWER_PORT__", win as unknown as Window)).toBe(
      null,
    );
  });

  it("concealed flags, as stored, are concealed at once; never shown from here", () => {
    const classes = new Set<string>();
    vi.stubGlobal("document", {
      documentElement: { classList: { add: (c: string) => classes.add(c) } },
    });
    const stored = (items: Record<string, unknown>) =>
      vi.stubGlobal("chrome", {
        storage: {
          local: {
            get: (_k: string[], cb: (g: Record<string, unknown>) => void) =>
              cb(items),
          },
        },
      });
    stored({ gbxHideFlags: true });
    concealAsStored();
    expect(classes.has("tee-conceal-flags")).toBe(true);
    classes.clear();
    stored({ gbxHideFlags: true, teeSettings: { enabled: false } });
    concealAsStored();
    /* the flag visibility module off: flags are Toddle's */
    stored({ gbxHideFlags: true, teeSettings: { flagVisibility: false } });
    concealAsStored();
    stored({ gbxHideFlags: false });
    concealAsStored();
    expect(classes.size).toBe(0);
  });
});
