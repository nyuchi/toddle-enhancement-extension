import { afterEach, describe, expect, it, vi } from "vitest";

import * as gate from "./gate";
import { gradebookOn } from "./gate";

type W = { TEESettings?: unknown };
const w = window as unknown as W;

afterEach(() => {
  delete w.TEESettings;
  vi.unstubAllGlobals();
});

describe("no licence", () => {
  it("the gradebook has no licence gate to ask, and opens no licence page", () => {
    expect(gate).not.toHaveProperty("licensed");
    expect(gate).not.toHaveProperty("onLicenceChange");
    expect(gate).not.toHaveProperty("openLicencePage");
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
