import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { feature } from "@/features/registry";
import { settings } from "@/lib/settings";

import { homeContext, runs, switchesFrom } from "./context";

/* a window with the switches installed, as the extension installs them
   (src/lib/settings.ts) */
function withSettingsJs(): Window {
  const win = {} as Window;
  win.TEESettings = settings;
  return win;
}

describe("the switches", () => {
  it("the switches' reading where they are installed: defaults on, and the attendance details stay off for a teacher who switched teacher names off before they had their own switch", () => {
    const win = withSettingsJs();
    const s = switchesFrom({ teacherNames: false }, win);
    expect(s["teacherNames"]).toBe(false);
    expect(s["attendance"]).toBe(false);
    expect(s["myClasses"]).toBe(true);
    expect(switchesFrom(null, win)["enabled"]).toBe(true);
  });

  it("without it, or if it throws: everything off, whatever is stored", () => {
    expect(
      switchesFrom({ myClasses: true, teacherNames: true, enabled: true }, {
        TEESettings: undefined,
      } as unknown as Window),
    ).toEqual({ enabled: false });
    const broken = {} as Window;
    Object.defineProperty(broken, "TEESettings", {
      value: {
        normalise: () => {
          throw new Error("broken");
        },
      },
    });
    expect(switchesFrom({ enabled: true }, broken)).toEqual({ enabled: false });
  });

  it("an element of Toddle's page named TEESettings is not src/lib/settings.ts (DOM clobbering)", () => {
    document.body.innerHTML =
      '<form id="TEESettings"><input name="normalise"></form>';
    expect(switchesFrom({ enabled: true }, window)).toEqual({ enabled: false });
    document.body.innerHTML = "";
  });
});

describe("one decision: runs()", () => {
  const ctx = (settings: Record<string, boolean> | null) => ({
    settings,
    path: "/platform/1/courses",
  });
  it("nothing runs while the switches are unread; then the registry decides", () => {
    for (const id of ["my-classes", "teacher-names"] as const) {
      expect(runs(feature(id), ctx(null))).toBe(false);
      expect(runs(feature(id), ctx({}))).toBe(true);
      expect(runs(feature(id), ctx({ enabled: false }))).toBe(false);
    }
  });
});

describe("following them", () => {
  let changed:
    | ((c: Record<string, { newValue?: unknown }>, area: string) => void)
    | null;
  let read: () => Promise<Record<string, unknown>>;
  beforeEach(() => {
    changed = null;
    read = () => Promise.resolve({ teeSettings: { teacherNames: true } });
    vi.stubGlobal("chrome", {
      storage: {
        local: { get: vi.fn(() => read()) },
        onChanged: {
          addListener: vi.fn((fn: typeof changed) => (changed = fn)),
        },
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  const names = (win: Window) => {
    const ctx = homeContext(win);
    return {
      ctx,
      runs: () => runs(feature("teacher-names"), ctx.get()),
    };
  };
  /* a window with the switches installed, as the extension has it */
  const page = () => {
    const win = withSettingsJs();
    Object.defineProperty(win, "location", {
      value: { pathname: "/platform/1/courses" },
    });
    return win;
  };
  it("free: once the switches are read, teacher names and My classes run, with no licence asked", async () => {
    const { ctx, runs: namesRun } = names(page());
    await vi.waitFor(() =>
      expect(ctx.get().settings?.["teacherNames"]).toBe(true),
    );
    expect(ctx.get()).not.toHaveProperty("licence");
    expect(namesRun()).toBe(true);
    expect(runs(feature("my-classes"), ctx.get())).toBe(true);
  });

  it("everything is off until storage answers", async () => {
    let answer: (v: Record<string, unknown>) => void = () => {};
    read = () => new Promise((r) => (answer = r));
    const { ctx, runs: namesRun } = names(page());
    expect(ctx.get().settings).toBeNull();
    expect(namesRun()).toBe(false);
    expect(runs(feature("my-classes"), ctx.get())).toBe(false);
    /* a teacher who turned My classes off never sees it on for a moment */
    answer({ teeSettings: { myClasses: false } });
    await vi.waitFor(() => expect(ctx.get().settings).not.toBeNull());
    expect(namesRun()).toBe(true);
    expect(runs(feature("my-classes"), ctx.get())).toBe(false);
  });

  it("a read that fails leaves everything off", async () => {
    read = () => Promise.reject(new Error("no storage"));
    const { ctx, runs: namesRun } = names(page());
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.get().settings).toBeNull();
    expect(namesRun()).toBe(false);
    expect(runs(feature("my-classes"), ctx.get())).toBe(false);
  });

  it("a change heard before the first read answers is not undone by it", async () => {
    let answer: (v: Record<string, unknown>) => void = () => {};
    read = () => new Promise((r) => (answer = r));
    const { ctx } = names(page());
    changed?.({ teeSettings: { newValue: { enabled: false } } }, "local");
    answer({ teeSettings: { enabled: true } });
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.get().settings?.["enabled"]).toBe(false);
  });

  it("without src/lib/settings.ts: everything off, once read too", async () => {
    const win = {} as Window;
    Object.defineProperty(win, "location", {
      value: { pathname: "/platform/1/courses" },
    });
    const { ctx, runs: namesRun } = names(win);
    await vi.waitFor(() => expect(ctx.get().settings).not.toBeNull());
    expect(ctx.get().settings).toEqual({ enabled: false });
    expect(namesRun()).toBe(false);
    expect(runs(feature("my-classes"), ctx.get())).toBe(false);
  });

  it("the switches turn them on and off as they change", async () => {
    const { ctx, runs: namesRun } = names(page());
    await vi.waitFor(() =>
      expect(ctx.get().settings?.["teacherNames"]).toBe(true),
    );
    expect(namesRun()).toBe(true);
    changed?.({ teeSettings: { newValue: { enabled: false } } }, "local");
    expect(namesRun()).toBe(false);
    changed?.(
      { teeSettings: { newValue: { enabled: true, teacherNames: false } } },
      "local",
    );
    expect(namesRun()).toBe(false);
    changed?.({ teeSettings: { newValue: {} } }, "local");
    expect(namesRun()).toBe(true);
    /* another area's change is not ours */
    changed?.({ teeSettings: { newValue: { enabled: false } } }, "sync");
    expect(namesRun()).toBe(true);
  });
});
