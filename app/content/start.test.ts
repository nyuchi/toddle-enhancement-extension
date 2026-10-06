// @vitest-environment node
/**
 * The isolated world at document_start (start.ts and what it starts): every
 * page half's private channel (channels.ts) and the switches and licence
 * into the page (settings-bridge.ts). Run against a stand-in window: an
 * EventTarget, as the page halves listen on it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { CHANNELS, handOverPorts } from "./channels";
import { startSettingsBridge } from "./settings-bridge";
import type { Licence, State } from "@/lib/licence";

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
  const attrs = new Map<string, string>([["data-tee-sn", "n0nce"]]);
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

describe("the switches and licence into the page", () => {
  function licence(features: Record<string, boolean> | null) {
    const listeners: ((s: State) => void)[] = [];
    const seen: string[] = [];
    const L = {
      onChange: (fn: (s: State) => void) => void listeners.push(fn),
      setViewer: (e: string) => void seen.push(e),
    } as unknown as Licence;
    return {
      L,
      seen,
      ready: () =>
        listeners.forEach((fn) =>
          fn({ ready: true, features } as unknown as State),
        ),
    };
  }
  function storage(items: Record<string, unknown>) {
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: (_k: string[], cb: (got: Record<string, unknown>) => void) =>
            cb(items),
        },
        onChanged: { addListener: () => {} },
      },
    });
  }

  it("takes the page half's secret off <html> at once, and every message carries it", () => {
    const p = page();
    storage({ teeSettings: { sidebar: false } });
    const l = licence({ sidebar: true });
    startSettingsBridge().follow(l.L);
    expect(p.attrs.has("data-tee-sn")).toBe(false);
    l.ready();
    expect(p.posted.at(-1)).toEqual({
      data: {
        source: "TEE_SETTINGS",
        state: {
          settings: expect.objectContaining({ sidebar: false, enabled: true }),
          features: { sidebar: true },
        },
        nonce: "n0nce",
      },
      origin: "https://web.toddleapp.com",
    });
    /* the mirror, for the next page load */
    expect(JSON.parse(p.store.get("tee-settings")!)).toMatchObject({
      features: { sidebar: true },
    });
  });

  it("the secret is off <html> as soon as the bridge starts, before anything else is set up", () => {
    const p = page();
    startSettingsBridge();
    expect(p.attrs.has("data-tee-sn")).toBe(false);
    expect(p.posted).toEqual([]);
  });

  it("without the page half's secret nothing is posted on the window", () => {
    const p = page();
    p.attrs.clear();
    storage({});
    const l = licence({ sidebar: true });
    startSettingsBridge().follow(l.L);
    l.ready();
    expect(p.posted).toEqual([]);
  });

  it("the signed-in account is taken only from a message carrying the secret", () => {
    const p = page();
    storage({});
    const l = licence(null);
    startSettingsBridge().follow(l.L);
    const say = (data: unknown) =>
      p.win.dispatchEvent(
        Object.assign(new Event("message"), { data, source: p.win }),
      );
    say({ source: "TEE_VIEWER", email: "x@evil.example" });
    say({ source: "TEE_VIEWER", email: "x@evil.example", nonce: "guess" });
    say({ source: "TEE_VIEWER", email: "tari@school.org", nonce: "n0nce" });
    expect(l.seen).toEqual(["tari@school.org"]);
  });

  it("concealed flags, as stored, are concealed at once; never shown from here", () => {
    const p = page();
    storage({ gbxHideFlags: true });
    startSettingsBridge().follow(null);
    expect(p.classes.has("tee-conceal-flags")).toBe(true);
    const q = page();
    storage({ gbxHideFlags: true, teeSettings: { enabled: false } });
    startSettingsBridge().follow(null);
    expect(q.classes.has("tee-conceal-flags")).toBe(false);
  });
});
