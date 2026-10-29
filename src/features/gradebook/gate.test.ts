import { afterEach, describe, expect, it, vi } from "vitest";

import { gradebookOn, licensed, openLicencePage } from "./gate";

type W = { TEELicence?: unknown; TEESettings?: unknown };
const w = window as unknown as W;

afterEach(() => {
  delete w.TEELicence;
  delete w.TEESettings;
  vi.unstubAllGlobals();
});

describe("the licence check fails closed", () => {
  it("locked when the licence code is missing", () => {
    expect(licensed("columns")).toBe(false);
    expect(licensed("export")).toBe(false);
  });

  it("locked when it throws, or answers anything but exactly true", () => {
    w.TEELicence = {
      can: () => {
        throw new Error("broken");
      },
    };
    expect(licensed("columns")).toBe(false);
    for (const answer of [1, "true", {}, [], null, undefined]) {
      w.TEELicence = { can: () => answer };
      expect(licensed("columns"), JSON.stringify(answer)).toBe(false);
    }
    w.TEELicence = { can: "yes" };
    expect(licensed("columns")).toBe(false);
  });

  it("unlocked only when the licence says true for that feature", () => {
    w.TEELicence = { can: (f: string) => f === "columns" };
    expect(licensed("columns")).toBe(true);
    expect(licensed("export")).toBe(false);
  });
});

describe("the export's gate", () => {
  it("Excel and CSV are one feature, asked for by that name", () => {
    const can = vi.fn((f: string) => f === "export");
    w.TEELicence = { can };
    expect(licensed("export")).toBe(true);
    expect(can).toHaveBeenCalledWith("export");
    /* the old name unlocks nothing */
    expect(can("csv")).toBe(false);
  });

  it("the licence's own list has it, licensed only", async () => {
    const { FREE, LICENSED } = await import("@/lib/licence");
    expect(FREE.export).toBe(false);
    expect(LICENSED.export).toBe(true);
    expect("csv" in LICENSED).toBe(false);
  });
});

describe("the licence page", () => {
  it("opens on a person's own action only", () => {
    const sendMessage = vi.fn(() => Promise.resolve());
    vi.stubGlobal("chrome", { runtime: { sendMessage } });
    openLicencePage(false);
    expect(sendMessage).not.toHaveBeenCalled();
    openLicencePage(true);
    expect(sendMessage).toHaveBeenCalledWith({ type: "GBX_OPEN_OPTIONS" });
  });
});

describe("the switches", () => {
  it("the master switch beats the gradebook's own; anything but false is on", () => {
    expect(gradebookOn(undefined)).toBe(true);
    expect(gradebookOn({})).toBe(true);
    expect(gradebookOn({ gradebook: "no" })).toBe(true);
    expect(gradebookOn({ gradebook: false })).toBe(false);
    expect(gradebookOn({ enabled: false, gradebook: true })).toBe(false);
  });

  it("asks src/lib/settings.ts when it is loaded", () => {
    const switchedOn = vi.fn(() => false);
    w.TEESettings = { normalise: (s: unknown) => s, switchedOn };
    expect(gradebookOn({ gradebook: true })).toBe(false);
    expect(switchedOn).toHaveBeenCalledWith({ gradebook: true }, "gradebook");
  });
});
