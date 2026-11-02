// @vitest-environment node
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  followsSchool,
  readSchoolModules,
  schoolModules,
  withSchool,
} from "./school-modules";
import { DEFAULTS } from "./settings";

afterEach(() => vi.unstubAllGlobals());

describe("the modules a school sets", () => {
  it("takes known module and part switches set to true or false, and nothing else", () => {
    expect(
      schoolModules({
        gradebookExport: false,
        attendance: true,
        sidebar: "off",
        enabled: false,
        junk: false,
      }),
    ).toEqual({ gradebookExport: false, attendance: true });
  });

  it("no policy, or not an object: nothing is the school's", () => {
    for (const p of [undefined, null, "x", 1, [false], true])
      expect(schoolModules(p)).toEqual({});
  });

  it("the school's choices go over the teacher's own; the rest stay the teacher's", () => {
    const mine = { ...DEFAULTS, sidebar: false, myClasses: false };
    const school = { sidebar: true, gradebookExport: false };
    const got = withSchool(mine, school);
    expect(got).toMatchObject({
      sidebar: true,
      gradebookExport: false,
      myClasses: false,
      enabled: true,
    });
    expect(followsSchool(mine, school)).toBe(false);
    expect(followsSchool(got, school)).toBe(true);
    expect(followsSchool(mine, {})).toBe(true);
  });

  it("reads Chrome's managed policy, and nothing when it cannot", async () => {
    vi.stubGlobal("chrome", {
      storage: {
        managed: {
          get: () => Promise.resolve({ modules: { teacherNames: false } }),
        },
      },
    });
    await expect(readSchoolModules()).resolves.toEqual({ teacherNames: false });
    vi.stubGlobal("chrome", {
      storage: { managed: { get: () => Promise.reject(new Error("no")) } },
    });
    await expect(readSchoolModules()).resolves.toEqual({});
    vi.stubGlobal("chrome", undefined);
    await expect(readSchoolModules()).resolves.toEqual({});
  });

  it("the policy IT sees names every module and part, and only those", () => {
    const schema = JSON.parse(
      readFileSync(
        new URL("../../managed_schema.json", import.meta.url),
        "utf8",
      ),
    ) as {
      properties: { modules: { properties: Record<string, { type: string }> } };
    };
    const props = schema.properties.modules.properties;
    expect(Object.keys(props).sort()).toEqual(
      Object.keys(DEFAULTS)
        .filter((k) => k !== "enabled")
        .sort(),
    );
    for (const p of Object.values(props)) expect(p.type).toBe("boolean");
  });
});
