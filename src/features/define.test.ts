import { describe, expect, it } from "vitest";

import { defineFeature, shouldRun, type RunContext } from "./define";

const sidebar = defineFeature({
  id: "student-sidebar",
  title: "Student sidebar",
  tier: "licensed",
  switch: "sidebar",
  pages: [/^\//],
  needs: [],
});
const flags = defineFeature({
  id: "flags",
  title: "Show student flags",
  tier: "free",
  switch: null,
  pages: [/^\//],
  needs: [],
});
const at = (over: Partial<RunContext> = {}): RunContext => ({
  settings: {},
  licence: "valid",
  path: "/platform/1/courses",
  ...over,
});

describe("shouldRun: the one decision", () => {
  it("runs when everything says yes", () => {
    expect(shouldRun(sidebar, at())).toEqual({ run: true, reason: "ok" });
  });

  it("the master switch beats everything, free features included", () => {
    const off = at({ settings: { enabled: false } });
    expect(shouldRun(sidebar, off).reason).toBe("master-off");
    expect(shouldRun(flags, off).reason).toBe("master-off");
  });

  it("a feature's own switch turns it off; absent means on", () => {
    expect(
      shouldRun(sidebar, at({ settings: { sidebar: false } })).reason,
    ).toBe("switched-off");
    expect(
      shouldRun(sidebar, at({ settings: { sidebar: undefined } })).run,
    ).toBe(true);
  });

  it("a module's switch turns off every part of it, whatever the part's own says", () => {
    const part = defineFeature({
      id: "gradebook-export",
      title: "Gradebook export",
      tier: "licensed",
      module: "gradebook",
      switch: "gradebookExport",
      pages: [/^\//],
      needs: [],
    });
    expect(shouldRun(part, at()).run).toBe(true);
    expect(shouldRun(part, at({ settings: { gradebook: false } })).reason).toBe(
      "switched-off",
    );
    expect(
      shouldRun(
        part,
        at({ settings: { gradebook: false, gradebookExport: true } }),
      ).run,
    ).toBe(false);
    expect(
      shouldRun(part, at({ settings: { gradebookExport: false } })).reason,
    ).toBe("switched-off");
  });

  it("a licensed feature waits while the licence is unknown, and stays off without one", () => {
    expect(shouldRun(sidebar, at({ licence: "unknown" })).reason).toBe(
      "unlicensed",
    );
    expect(shouldRun(sidebar, at({ licence: "none" })).reason).toBe(
      "unlicensed",
    );
    expect(shouldRun(flags, at({ licence: "none" })).run).toBe(true);
  });

  it("only on its pages", () => {
    const gradebook = defineFeature({
      ...sidebar,
      id: "g",
      pages: [/\/gradebook\//],
    });
    expect(shouldRun(gradebook, at()).reason).toBe("wrong-page");
    expect(
      shouldRun(gradebook, at({ path: "/platform/1/gradebook/assessments" }))
        .run,
    ).toBe(true);
  });

  it("ids are kebab-case", () => {
    expect(() => defineFeature({ ...flags, id: "Bad Id" })).toThrow(
      /kebab-case/,
    );
  });
});
