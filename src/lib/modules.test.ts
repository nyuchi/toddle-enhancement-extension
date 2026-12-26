// @vitest-environment node
import { describe, expect, it } from "vitest";

import { FEATURES } from "@/features/registry";
import { PART_OF } from "@/pages/menu/model";

import { BUCKETS, allSwitches, bucketsFor } from "./modules";
import { DEFAULTS } from "./settings";

describe("every switch in a bucket", () => {
  const ids = allSwitches().map((s) => s.id);

  it("every switch in DEFAULTS (but the master) is in exactly one bucket, and nothing else is", () => {
    const keys = Object.keys(DEFAULTS).filter((k) => k !== "enabled");
    expect([...ids].sort()).toEqual([...keys, "flags"].sort());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every switch a feature reads has a place: its switch, its module, its parts", () => {
    for (const f of FEATURES) {
      const read: (string | null | undefined)[] = [
        f.switch,
        "module" in f ? f.module : null,
        ...("parts" in f && f.parts ? f.parts : []),
      ];
      for (const k of read.filter((x): x is string => !!x))
        expect(ids, `${f.id}: ${k}`).toContain(k);
    }
  });

  it("a part sits under the module the menu says it belongs to", () => {
    for (const b of BUCKETS)
      for (const m of b.modules)
        for (const p of m.parts)
          if (p.id !== "flags")
            expect(PART_OF[p.id as keyof typeof PART_OF], p.id).toBe(m.id);
    /* and every part the menu knows is drawn under its module */
    for (const [part, module] of Object.entries(PART_OF)) {
      const m = BUCKETS.flatMap((b) => b.modules).find((x) => x.id === module);
      expect(
        m?.parts.map((p) => p.id),
        part,
      ).toContain(part);
    }
  });

  it("every switch says what it does, short and in full; every bucket has a summary", () => {
    for (const s of allSwitches()) {
      expect(s.name.length, s.id).toBeGreaterThan(2);
      expect(s.short.length, s.id).toBeGreaterThan(5);
      expect(s.short.length, s.id).toBeLessThanOrEqual(52);
      expect(s.description.length, s.id).toBeGreaterThan(s.short.length - 10);
    }
    for (const b of BUCKETS) expect(b.summary.length, b.id).toBeGreaterThan(10);
    expect(new Set(BUCKETS.map((b) => b.id)).size).toBe(BUCKETS.length);
  });
});

describe("one LMS's own features", () => {
  it("a feature of one LMS's own sits in a bucket, module or part of that LMS's own", () => {
    const own = (id: string) => {
      for (const b of BUCKETS)
        for (const m of b.modules) {
          if (m.id === id) return m.lms ?? b.lms;
          const p = m.parts.find((x) => x.id === id);
          if (p) return p.lms ?? m.lms ?? b.lms;
        }
      return undefined;
    };
    for (const f of FEATURES)
      if (f.switch)
        expect(own(f.switch), f.id).toEqual("lms" in f ? f.lms : undefined);
  });

  it("on Toddle alone, every bucket but Classroom's own shows, as before", () => {
    expect(bucketsFor(["toddle"])).toEqual(
      BUCKETS.filter((b) => b.id !== "classroom"),
    );
  });

  it("on an LMS without them, Toddle's own buckets and parts are left out", () => {
    const shown = bucketsFor(["classroom"]);
    expect(shown.map((b) => b.id)).toEqual(["sidebar", "home", "classroom"]);
    const sidebar = shown[0]!.modules[0]!.parts.map((p) => p.id);
    expect(sidebar).toEqual(["sidebarFamily", "sidebarClassLists"]);
    expect(bucketsFor(["toddle", "classroom"])).toEqual(BUCKETS);
  });
});
