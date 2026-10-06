import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { feature } from "@/features/registry";

import { homeContext, licenceFor, runs, switchesFrom } from "./context";

/* src/settings.js, loaded as the extension loads it, onto a window */
function withSettingsJs(): Window {
  const win = {} as Window;
  runInNewContext(
    readFileSync(resolve(process.cwd(), "src/settings.js"), "utf8"),
    { window: win, globalThis: win },
  );
  return win;
}

describe("the switches", () => {
  it("src/settings.js's reading where it is loaded: defaults on, and the attendance details stay off for a teacher who switched teacher names off before they had their own switch", () => {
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

  it("an element of Toddle's page named TEESettings is not src/settings.js (DOM clobbering)", () => {
    document.body.innerHTML =
      '<form id="TEESettings"><input name="normalise"></form>';
    expect(switchesFrom({ enabled: true }, window)).toEqual({ enabled: false });
    document.body.innerHTML = "";
  });
});

describe("one decision: runs()", () => {
  const ctx = (settings: Record<string, boolean> | null) => ({
    settings,
    licence: "valid" as const,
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

describe("the licence, failing closed", () => {
  it("valid only when ready and the feature is exactly true", () => {
    expect(
      licenceFor(
        { ready: true, features: { teacherNames: true } },
        "teacherNames",
      ),
    ).toBe("valid");
    expect(
      licenceFor(
        { ready: false, features: { teacherNames: true } },
        "teacherNames",
      ),
    ).toBe("unknown");
    for (const features of [
      { teacherNames: false },
      { teacherNames: "true" },
      {},
      null,
    ])
      expect(licenceFor({ ready: true, features }, "teacherNames")).toBe(
        "none",
      );
    for (const s of [null, undefined, "valid", 1])
      expect(licenceFor(s, "teacherNames")).toBe("unknown");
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
  /* a window with src/settings.js loaded, as the extension has it */
  const page = () => {
    const win = withSettingsJs();
    Object.defineProperty(win, "location", {
      value: { pathname: "/platform/1/courses" },
    });
    return win;
  };
  const licensed = (win: Window) => {
    Object.defineProperty(win, "TEELicence", {
      value: {
        onChange: (fn: (s: unknown) => void) =>
          fn({ ready: true, features: { teacherNames: true } }),
      },
    });
    return win;
  };

  it("no licence.js: teacher names never run; My classes (free) does", async () => {
    const { ctx, runs: namesRun } = names(page());
    await vi.waitFor(() =>
      expect(ctx.get().settings?.["teacherNames"]).toBe(true),
    );
    expect(ctx.get().licence).toBe("unknown");
    expect(namesRun()).toBe(false);
    expect(runs(feature("my-classes"), ctx.get())).toBe(true);
  });

  it("everything is off until storage answers, licence or not", async () => {
    let answer: (v: Record<string, unknown>) => void = () => {};
    read = () => new Promise((r) => (answer = r));
    const { ctx, runs: namesRun } = names(licensed(page()));
    expect(ctx.get().settings).toBeNull();
    expect(ctx.get().licence).toBe("valid");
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
    const { ctx, runs: namesRun } = names(licensed(page()));
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.get().settings).toBeNull();
    expect(namesRun()).toBe(false);
    expect(runs(feature("my-classes"), ctx.get())).toBe(false);
  });

  it("a change heard before the first read answers is not undone by it", async () => {
    let answer: (v: Record<string, unknown>) => void = () => {};
    read = () => new Promise((r) => (answer = r));
    const { ctx } = names(licensed(page()));
    changed?.({ teeSettings: { newValue: { enabled: false } } }, "local");
    answer({ teeSettings: { enabled: true } });
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.get().settings?.["enabled"]).toBe(false);
  });

  it("without src/settings.js: everything off, once read too", async () => {
    const win = licensed({} as Window);
    Object.defineProperty(win, "location", {
      value: { pathname: "/platform/1/courses" },
    });
    const { ctx, runs: namesRun } = names(win);
    await vi.waitFor(() => expect(ctx.get().settings).not.toBeNull());
    expect(ctx.get().settings).toEqual({ enabled: false });
    expect(namesRun()).toBe(false);
    expect(runs(feature("my-classes"), ctx.get())).toBe(false);
  });

  it("an element of Toddle's page named TEELicence is not a licence (DOM clobbering)", () => {
    document.body.innerHTML =
      '<form id="TEELicence"><input name="onChange"></form>';
    const { runs: namesRun } = names(window);
    expect(namesRun()).toBe(false);
  });

  it("a licence.js that throws leaves them off", () => {
    const win = page();
    Object.defineProperty(win, "TEELicence", {
      value: {
        onChange: () => {
          throw new Error("broken");
        },
      },
    });
    expect(names(win).runs()).toBe(false);
  });

  it("a licence for them turns them on, and losing it turns them off; the switches answer too", async () => {
    let tell: (s: unknown) => void = () => {};
    const win = page();
    Object.defineProperty(win, "TEELicence", {
      value: { onChange: (fn: (s: unknown) => void) => (tell = fn) },
    });
    const { ctx, runs: namesRun } = names(win);
    await vi.waitFor(() =>
      expect(ctx.get().settings?.["teacherNames"]).toBe(true),
    );
    expect(namesRun()).toBe(false);
    tell({ ready: true, features: { teacherNames: true } });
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
    tell({ ready: true, features: { teacherNames: false } });
    expect(namesRun()).toBe(false);
  });
});
