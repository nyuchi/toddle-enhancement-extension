// @vitest-environment node
/**
 * The isolated world at document_start (start.ts and what it starts): every
 * page half's private channel (channels.ts) and the stored flags choice
 * (stored-flags.ts). Run against a stand-in window: an
 * EventTarget, as the page halves listen on it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { CHANNELS, handOverPorts } from "./channels";
import { concealAsStored } from "./stored-flags";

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

describe("the stored flags choice", () => {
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
