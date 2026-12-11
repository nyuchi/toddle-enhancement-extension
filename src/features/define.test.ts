import { describe, expect, it } from "vitest";

import { TODDLE } from "@/lms/toddle";

import { defineFeature, shouldRun, type RunContext } from "./define";

const sidebar = defineFeature({
  id: "student-sidebar",
  title: "Student sidebar",
  switch: "sidebar",
  pages: ["any"],
  needs: [],
});
const flags = defineFeature({
  id: "flags",
  title: "Show student flags",
  switch: null,
  pages: ["any"],
  needs: [],
});
const at = (over: Partial<RunContext> = {}): RunContext => ({
  settings: {},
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
      module: "gradebook",
      switch: "gradebookExport",
      pages: ["any"],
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

  it("every feature is free: nothing asks for a licence, and no decision is about one", () => {
    expect(shouldRun(sidebar, at()).run).toBe(true);
    expect(shouldRun(flags, at()).run).toBe(true);
    expect(Object.keys(at())).not.toContain("licence");
    expect(sidebar).not.toHaveProperty("tier");
  });

  it("only on its pages", () => {
    const gradebook = defineFeature({
      ...sidebar,
      id: "g",
      pages: ["gradebook"],
    });
    expect(shouldRun(gradebook, at()).reason).toBe("wrong-page");
    expect(
      shouldRun(gradebook, at({ path: "/platform/1/gradebook/assessments" }))
        .run,
    ).toBe(true);
  });

  it("a feature of one LMS's own runs on that LMS alone", () => {
    const own = defineFeature({ ...sidebar, id: "own", lms: ["toddle"] });
    expect(shouldRun(own, at({ lms: TODDLE })).run).toBe(true);
    expect(
      shouldRun(own, at({ lms: { ...TODDLE, id: "classroom" } })).reason,
    ).toBe("other-lms");
    expect(
      shouldRun(sidebar, at({ lms: { ...TODDLE, id: "classroom" } })).run,
    ).toBe(true);
  });

  it("off every LMS, nothing runs", () => {
    expect(shouldRun(sidebar, at({ lms: null })).reason).toBe("wrong-page");
    expect(shouldRun(sidebar, at({ lms: TODDLE })).run).toBe(true);
  });

  it("ids are kebab-case", () => {
    expect(() => defineFeature({ ...flags, id: "Bad Id" })).toThrow(
      /kebab-case/,
    );
  });
});
