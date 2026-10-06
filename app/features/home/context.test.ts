import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { shouldRun } from "@/features/define";
import { feature } from "@/features/registry";

import { homeContext, licenceFor, switchesFrom } from "./context";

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

  it("without it: only booleans, as stored", () => {
    expect(
      switchesFrom({ myClasses: false, teacherNames: "no", enabled: 1 }, {
        TEESettings: undefined,
      } as unknown as Window),
    ).toEqual({ myClasses: false });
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
  beforeEach(() => {
    changed = null;
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn(() =>
            Promise.resolve({ teeSettings: { teacherNames: true } }),
          ),
        },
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
      runs: () => shouldRun(feature("teacher-names"), ctx.get()).run,
    };
  };
  const page = (extra: object = {}) =>
    ({
      location: { pathname: "/platform/1/courses" },
      ...extra,
    }) as unknown as Window;

  it("no licence.js: teacher names never run; My classes (free) does", async () => {
    const { ctx, runs } = names(page());
    await vi.waitFor(() =>
      expect(ctx.get().settings["teacherNames"]).toBe(true),
    );
    expect(ctx.get().licence).toBe("unknown");
    expect(runs()).toBe(false);
    expect(shouldRun(feature("my-classes"), ctx.get()).run).toBe(true);
  });

  it("an element of Toddle's page named TEELicence is not a licence (DOM clobbering)", () => {
    document.body.innerHTML =
      '<form id="TEELicence"><input name="onChange"></form>';
    const { runs } = names(window);
    expect(runs()).toBe(false);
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
    const { ctx, runs } = names(win);
    await vi.waitFor(() =>
      expect(ctx.get().settings["teacherNames"]).toBe(true),
    );
    expect(runs()).toBe(false);
    tell({ ready: true, features: { teacherNames: true } });
    expect(runs()).toBe(true);
    changed?.({ teeSettings: { newValue: { enabled: false } } }, "local");
    expect(runs()).toBe(false);
    changed?.(
      { teeSettings: { newValue: { enabled: true, teacherNames: false } } },
      "local",
    );
    expect(runs()).toBe(false);
    changed?.({ teeSettings: { newValue: {} } }, "local");
    expect(runs()).toBe(true);
    /* another area's change is not ours */
    changed?.({ teeSettings: { newValue: { enabled: false } } }, "sync");
    expect(runs()).toBe(true);
    tell({ ready: true, features: { teacherNames: false } });
    expect(runs()).toBe(false);
  });
});
