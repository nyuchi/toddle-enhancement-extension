// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { FEATURES } from "@/features/registry";

import { ADAPTERS, lmsFor, matchesHost } from "./active";
import { onPage, type LmsAdapter } from "./adapter";
import { CLASSROOM, classSegment } from "./classroom";
import { TODDLE } from "./toddle";

const manifest = JSON.parse(
  readFileSync(new URL("../../manifest.json", import.meta.url), "utf8"),
) as {
  host_permissions: string[];
  optional_host_permissions?: string[];
  content_scripts: { matches: string[] }[];
};

describe("the LMS adapters", () => {
  it("one extension: every adapter in src/lms/adapters.json", () => {
    expect(ADAPTERS.map((a) => a.id)).toEqual(["toddle", "classroom"]);
  });

  it("the manifest asks for every adapter's hosts, and nothing else: Toddle's on install, Classroom's only when a teacher turns it on", () => {
    expect([
      ...manifest.host_permissions,
      ...(manifest.optional_host_permissions ?? []),
    ]).toEqual(ADAPTERS.flatMap((a) => a.hosts));
    expect(manifest.host_permissions).toEqual(TODDLE.hosts);
    expect(manifest.optional_host_permissions).toEqual(CLASSROOM.hosts);
  });

  it("Classroom: features declared for its kinds of page, none for the gradebook or attendance; a class page's segment, never decoded", () => {
    expect(onPage(CLASSROOM, ["teaching"], "/u/0/c/NjM0NTY3")).toBe(true);
    expect(onPage(CLASSROOM, ["gradebook", "attendance"], "/c/x")).toBe(false);
    expect(classSegment("/c/NjM0NTY3")).toBe("NjM0NTY3");
    expect(classSegment("/u/1/c/NjM0NTY3/a/1/details")).toBe("NjM0NTY3");
    for (const p of ["/", "/u/0/h", "/c/", "/x/c/abc", "/c/a.b", "/u/1234/c/x"])
      expect(classSegment(p), p).toBe(null);
    /* only the Classroom content script provides its answers */
    expect(CLASSROOM.data()).toBe(null);
  });

  it("every content script runs on one adapter's hosts only", () => {
    for (const script of manifest.content_scripts) {
      const owners = ADAPTERS.filter((a) =>
        script.matches.every((m) => a.hosts.includes(m)),
      );
      expect(owners, script.matches.join()).toHaveLength(1);
    }
  });

  it("a page's LMS is the adapter whose hosts its address matches", () => {
    const both = [TODDLE, CLASSROOM];
    expect(lmsFor("https://web.toddleapp.com/platform/1/courses", both)).toBe(
      TODDLE,
    );
    expect(lmsFor("https://classroom.google.com/c/123", both)).toBe(CLASSROOM);
    for (const url of [
      "http://web.toddleapp.com/",
      "https://evil.example/web.toddleapp.com/",
      "https://web.toddleapp.com.evil.example/",
      "chrome-extension://abc/build/src/pages/options.html",
      "not a url",
    ])
      expect(lmsFor(url, both), url).toBe(null);
  });

  it("match patterns read as Chrome reads them", () => {
    const m = matchesHost;
    expect(m("https://*.example.com/*", "https://a.example.com/x")).toBe(true);
    expect(m("https://*.example.com/*", "https://example.com/")).toBe(true);
    expect(m("https://*.example.com/*", "https://badexample.com/")).toBe(false);
    expect(m("*://a.example/*", "http://a.example/")).toBe(true);
    expect(m("https://a.example/app/*", "https://a.example/x")).toBe(false);
    expect(m("https://a.example/app/*", "https://a.example/app/")).toBe(true);
    expect(m("https://a.example/a*b", "https://a.example/a.b")).toBe(true);
    expect(m("https://a.example/a*b", "https://a.example/ab")).toBe(true);
    expect(m("https://a.example/a*b", "https://a.example/abc")).toBe(false);
    expect(
      m("https://a.example/a.b", "https://a.example/axb"),
      "a dot is a dot",
    ).toBe(false);
    expect(m("https://a.example/x*x", "https://a.example/x")).toBe(false);
    expect(m("https://a.example/*/c", "https://a.example/a/b/c?q=1")).toBe(
      false,
    );
    expect(m("https://a.example/*", "https://a.example/a?q=1")).toBe(true);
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

describe("the LMSs' names and homes", () => {
  it("named as a sentence reads them", async () => {
    const { lmsNames } = await import("./active");
    const named = (n: string): LmsAdapter => ({ ...TODDLE, name: n });
    expect(lmsNames([TODDLE])).toBe("Toddle");
    expect(lmsNames([TODDLE, named("Google Classroom")])).toBe(
      "Toddle or Google Classroom",
    );
    expect(lmsNames([named("A"), named("B"), named("C")])).toBe("A, B or C");
  });

  it("each opened at its first host, never a wildcard", async () => {
    const { lmsHome } = await import("./active");
    expect(lmsHome(TODDLE)).toBe("https://web.toddleapp.com");
    expect(lmsHome({ ...TODDLE, hosts: ["https://*.example.com/*"] })).toBe(
      null,
    );
  });
});
