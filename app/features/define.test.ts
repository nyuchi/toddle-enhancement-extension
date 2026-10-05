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
  title: "Hide student flags",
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
