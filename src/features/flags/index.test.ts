/**
 * The flags feature on a page (index.tsx), with a stand-in for the
 * extension's storage: what it leaves on the page, what it tells the page
 * world, and when a reveal counts. Fail closed throughout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startFlags, type FlagsPage } from "./index";
import { HTML_CLASS, LS_KEY } from "./concealing";
import { createReveal } from "./reveal";
import type { CanvasFlags } from "@/toddle/flags/page-channel";

type Listener = (
  changes: Record<string, { newValue?: unknown }>,
  area: string,
) => void;

function setup(stored: Record<string, unknown>) {
  const store = { ...stored };
  const listeners: Listener[] = [];
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: () => Promise.resolve({ ...store }),
        set: (o: Record<string, unknown>) => {
          const changes: Record<string, { newValue?: unknown }> = {};
          for (const [k, v] of Object.entries(o)) {
            store[k] = v;
            changes[k] = { newValue: v };
          }
          listeners.forEach((fn) => fn(changes, "local"));
          return Promise.resolve();
        },
      },
      onChanged: { addListener: (fn: Listener) => listeners.push(fn) },
    },
  });
  const said: { id: string | null; token: string }[] = [];
  const page: FlagsPage = { say: (m) => void said.push(m) };
  /* what the canvas half (src/page-world/flags-page.js) is told */
  const posted: { hidden: boolean; reveal: string | null; reason: string }[] =
    [];
  const canvas: CanvasFlags = {
    tell: (hidden, reason, reveal = null) =>
      void posted.push({ hidden, reveal: hidden ? reveal : null, reason }),
  };
  /* nothing goes on the window */
  const onWindow: unknown[] = [];
  window.addEventListener("message", (e: MessageEvent) => {
    if (e.origin !== window.location.origin) return;
    onWindow.push(e.data);
  });
  const reveal = createReveal();
  startFlags("", page, reveal, canvas);
  const set = (o: Record<string, unknown>) =>
    (chrome.storage.local.set as (o: Record<string, unknown>) => void)(o);
  return { reveal, said, posted, onWindow, set };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const concealedClass = () =>
  document.documentElement.classList.contains(HTML_CLASS);
const ours = () =>
  ["tee-flags-conceal-style", "tee-flags-reveal-style"].filter((id) =>
    document.getElementById(id),
  );

beforeEach(() => {
  document.documentElement.className = "";
  document.head.innerHTML = "";
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("the flags feature on a page", () => {
  it("the master switch off: nothing of ours, and the page's copy says shown", async () => {
    setup({ gbxHideFlags: true, teeSettings: { enabled: false } });
    await settle();
    expect(concealedClass()).toBe(false);
    expect(ours()).toEqual([]);
    expect(window.localStorage.getItem(LS_KEY)).toBe("0");
  });

  it("the flag visibility module off: nothing of ours, flags left to Toddle even when concealed; on again, concealed again", async () => {
    const s = setup({
      gbxHideFlags: true,
      teeSettings: { enabled: true, flagVisibility: false },
    });
    await settle();
    expect(concealedClass()).toBe(false);
    expect(ours()).toEqual([]);
    expect(window.localStorage.getItem(LS_KEY)).toBe("0");
    s.set({ teeSettings: { enabled: true, flagVisibility: true } });
    await settle();
    expect(concealedClass()).toBe(true);
  });

  it("concealed: the class, the rules and the copy; shown again: every one gone", async () => {
    const s = setup({ gbxHideFlags: true });
    await settle();
    expect(concealedClass()).toBe(true);
    expect(ours()).toEqual(["tee-flags-conceal-style"]);
    expect(window.localStorage.getItem(LS_KEY)).toBe("1");
    s.set({ gbxHideFlags: false });
    await settle();
    expect(concealedClass()).toBe(false);
    expect(ours()).toEqual([]);
    expect(window.localStorage.getItem(LS_KEY)).toBe("0");
  });

  it("before the stored choice is read, nothing is decided (flags stay as document_start left them)", () => {
    document.documentElement.classList.add(HTML_CLASS); // start.js
    setup({ gbxHideFlags: false });
    /* not yet read */
    expect(concealedClass()).toBe(true);
  });

  it("a reveal counts while concealed, and a fast shown-and-concealed-again never brings it back", async () => {
    const s = setup({ gbxHideFlags: true });
    await settle();
    s.reveal.set("8001");
    await settle();
    expect(s.said.at(-1)).toMatchObject({ id: "8001" });
    expect(ours()).toContain("tee-flags-reveal-style");
    expect(s.posted.at(-1)).toMatchObject({ hidden: true, reveal: "8001" });
    /* shown and concealed again before the sidebar has ended its reveal */
    s.set({ gbxHideFlags: false });
    s.set({ gbxHideFlags: true });
    await settle();
    expect(s.said.at(-1)).toEqual({ t: "flags", id: null, token: "" });
    expect(ours()).toEqual(["tee-flags-conceal-style"]);
    expect(s.posted.at(-1)).toMatchObject({ hidden: true, reveal: null });
    /* the same reveal, still in the store, is not taken up again… */
    s.set({ gbxHideFlags: true });
    await settle();
    expect(s.said.filter((m) => m.id === "8001")).toHaveLength(1);
    /* …only a new one is */
    s.reveal.set(null);
    s.reveal.set("8001");
    expect(s.said.at(-1)).toMatchObject({ id: "8001" });
    await settle();
    expect(s.onWindow).toEqual([]);
  });

  it("the canvas half is told the first state, every change and every new grid, and nothing goes on the window", async () => {
    const s = setup({ gbxHideFlags: true });
    await settle();
    expect(s.posted[0]).toMatchObject({ hidden: true, reason: "state" });
    s.set({ gbxHideFlags: false });
    await settle();
    expect(s.posted.at(-1)).toMatchObject({ hidden: false, reveal: null });
    s.set({ gbxHideFlags: true });
    await settle();
    const before = s.posted.length;
    const grid = document.createElement("div");
    grid.className = "dvn-scroller";
    document.body.appendChild(grid);
    await new Promise((r) => setTimeout(r, 200));
    expect(s.posted.slice(before)).toContainEqual(
      expect.objectContaining({ hidden: true, reason: "grid" }),
    );
    grid.remove();
    expect(s.onWindow).toEqual([]);
  });
});
