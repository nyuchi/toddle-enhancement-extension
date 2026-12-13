// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { DEFAULTS } from "@/lib/settings";

import { shouldRun } from "./define";
import { ADMIN_PORTAL, TODDLE } from "@/lms/toddle";

import { FEATURES, feature } from "./registry";

/* src/lib/settings.ts defines the menu's switches, once */
function settingsDefaults(): Record<string, boolean> {
  return { ...DEFAULTS };
}

describe("the feature registry", () => {
  it("declares each feature once", () => {
    const ids = FEATURES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every switch it names is one of the menu's switches", () => {
    const keys = Object.keys(settingsDefaults());
    for (const f of FEATURES) if (f.switch) expect(keys).toContain(f.switch);
  });

  it("every module it names is one of the menu's switches", () => {
    const keys = Object.keys(settingsDefaults());
    for (const f of FEATURES)
      if ("module" in f && f.module) expect(keys).toContain(f.module);
  });

  it("every menu switch but the master belongs to a feature", () => {
    const used = new Set<string | null>(
      FEATURES.flatMap((f) => [
        f.switch,
        "module" in f && f.module ? f.module : null,
        ...("parts" in f && f.parts ? f.parts : []),
      ]),
    );
    for (const key of Object.keys(settingsDefaults()))
      if (key !== "enabled") expect(used.has(key)).toBe(true);
  });

  it("every query it names is on the allow-list in src/page-world/queries.js", () => {
    const queries = readFileSync(
      new URL("../../src/page-world/queries.js", import.meta.url),
      "utf8",
    );
    for (const f of FEATURES)
      for (const q of f.needs) expect(queries).toContain(q);
  });

  it("the sidebar and its teacher group never run in Toddle's admin portal", () => {
    const ctx = (path: string) => ({
      settings: {},
      path,
      lms: TODDLE,
    });
    for (const id of ["student-sidebar", "teacher-group"] as const) {
      const f = feature(id);
      for (const path of [
        "/platform/school/1001/students",
        "/platform/school/1001",
        "/platform/school",
      ])
        expect(shouldRun(f, ctx(path)).reason).toBe("wrong-page");
      for (const path of [
        "/platform/1/class-settings/7001/students",
        "/platform/schoolyard/1",
        "/platform/1/school/students",
      ])
        expect(shouldRun(f, ctx(path)).run).toBe(true);
    }
    expect(ADMIN_PORTAL.test("/platform/school/1001/students")).toBe(true);
    // as a router that ignores case, repeated slashes and encoding reads it
    for (const odd of [
      "/platform/School/1001",
      "//platform/school/1001",
      "/platform//school/1001",
    ])
      expect(ADMIN_PORTAL.test(odd)).toBe(true);
    expect(ADMIN_PORTAL.test(TODDLE.pagePath("/platform/%73chool/1001"))).toBe(
      true,
    );
    expect(TODDLE.pagePath("/bad/%E0%A4%A")).toBe("/bad/%E0%A4%A");
    for (const id of ["student-sidebar", "teacher-group"] as const)
      expect(
        shouldRun(feature(id), ctx("/platform/School/1001/students")).reason,
      ).toBe("wrong-page");
    expect(ADMIN_PORTAL.test("/platform/1/students")).toBe(false);
    /* the flags switch is Toddle's header's, everywhere */
    expect(
      shouldRun(feature("flags"), ctx("/platform/school/1001/students")).run,
    ).toBe(true);
  });
});
