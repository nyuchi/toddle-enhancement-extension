// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { FEATURES } from "@/features/registry";

import { LMS } from "./active";
import { onPage, type LmsAdapter } from "./adapter";
import { TODDLE } from "./toddle";

const manifest = JSON.parse(
  readFileSync(new URL("../../manifest.json", import.meta.url), "utf8"),
) as {
  host_permissions: string[];
  content_scripts: { matches: string[] }[];
};

describe("the LMS adapter", () => {
  it("this build runs on Toddle", () => {
    expect(LMS).toBe(TODDLE);
  });

  it("the manifest runs where the adapter says, and nowhere else", () => {
    expect(manifest.host_permissions).toEqual(TODDLE.hosts);
    for (const script of manifest.content_scripts)
      expect(script.matches).toEqual(TODDLE.hosts);
  });

  it("Toddle has every kind of page a feature is declared for", () => {
    for (const f of FEATURES)
      for (const kind of f.pages)
        expect(TODDLE.pages[kind], kind).not.toBe(null);
  });

  it("Toddle's pages are where they were before the adapter", () => {
    const at = (path: string) =>
      (["any", "teaching", "gradebook", "attendance"] as const).filter((k) =>
        onPage(TODDLE, [k], TODDLE.pagePath(path)),
      );
    expect(at("/platform/1/courses")).toEqual(["any", "teaching"]);
    expect(at("/platform/1/class/7/gradebook/assessments")).toEqual([
      "any",
      "teaching",
      "gradebook",
    ]);
    expect(at("/platform/1/attendance/dashboard")).toEqual([
      "any",
      "teaching",
      "attendance",
    ]);
    expect(at("/platform/school/1001/students")).toEqual(["any"]);
    expect(at("/platform/%73chool/1001")).toEqual(["any"]);
    expect(at("//Platform//School")).toEqual(["any"]);
  });

  it("a kind of page an LMS does not have never matches", () => {
    const none: LmsAdapter = {
      ...TODDLE,
      pages: { ...TODDLE.pages, attendance: null },
    };
    expect(onPage(none, ["attendance"], "/platform/1/attendance")).toBe(false);
    expect(onPage(none, ["attendance", "any"], "/platform/1/attendance")).toBe(
      true,
    );
  });
});
