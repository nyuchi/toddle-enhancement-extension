// @vitest-environment node
import { describe, expect, it } from "vitest";

import { CONTRACTS } from "@/toddle/contract";

import type { CompatRecord } from "./record";
import {
  buildReport,
  chromeVersion,
  featureHealth,
  fingerprint,
  levelOf,
  reportSummary,
  reportText,
  summary,
} from "./report";

const rec = (checks: CompatRecord["checks"]): CompatRecord => ({
  v: 1,
  at: 1,
  checks,
});
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.7390.55 Safari/537.36";

describe("compatibility reports", () => {
  it("levels: ok green; broken red where the feature needs it, amber where it can do without or recovered", () => {
    expect(levelOf("gradebook.header.assignment-key", undefined)).toBe("grey");
    expect(
      levelOf("gradebook.header.assignment-key", { s: "ok", at: 1, p: "/" }),
    ).toBe("green");
    expect(
      levelOf("gradebook.header.assignment-key", {
        s: "changed",
        at: 1,
        p: "/",
      }),
    ).toBe("red");
    expect(
      levelOf("gradebook.header.assignment-key", {
        s: "changed",
        at: 1,
        p: "/",
        recovered: true,
      }),
    ).toBe("amber");
    /* a tool column the header no longer labels never pauses the
       gradebook (#225): amber, the feature still works */
    expect(
      levelOf("gradebook.header.tool-key", { s: "changed", at: 1, p: "/" }),
    ).toBe("amber");
  });

  it("per feature, the worst of its checks; unchecked features grey", () => {
    const h = featureHealth(
      rec({
        "gradebook.header.tool-key": { s: "ok", at: 5, p: "/" },
        "gradebook.header.assignment-key": { s: "changed", at: 7, p: "/" },
        "home.graphql.getCoursesFeed": { s: "ok", at: 3, p: "/" },
      }),
    );
    const by = Object.fromEntries(h.map((f) => [f.id, f]));
    expect(by.gradebook).toMatchObject({
      level: "red",
      checkedAt: 7,
      problems: ["gradebook.header.assignment-key"],
    });
    expect(by.home!.level).toBe("green");
    expect(by.attendance!.level).toBe("grey");
    expect(summary(rec({})).level).toBe("grey");
    expect(
      summary(
        rec({ "home.graphql.getCoursesFeed": { s: "ok", at: 3, p: "/" } }),
      ).text,
    ).toBe("All working with Toddle");
  });

  it("a report: version, Chrome's major version, every contract, shapes masked, no student data", () => {
    const r = buildReport(
      rec({
        "gradebook.header.assignment-key": {
          s: "changed",
          at: 1_700_000_000_000,
          p: "/platform/<digits>/gradebook/assessments",
          shape: {
            keys: ["Alex Moyo", "alex.moyo@school.example", "4001-cell"],
          },
        },
      }),
      { version: "0.12.0", userAgent: UA, now: 1_700_000_061_000 },
    );
    expect(r.extension).toBe("0.12.0");
    expect(r.chrome).toBe("141");
    expect(r.at).toBe("2023-11-14T22:14:00.000Z");
    expect(r.features.gradebook).toBe("red");
    expect(r.contracts.length).toBe(CONTRACTS.length);
    const tk = r.contracts.find(
      (c) => c.id === "gradebook.header.assignment-key",
    )!;
    expect(tk.shape).toEqual({ keys: ["<text>", "<email>", "<digits>-cell"] });
    const text = reportText(r);
    expect(text).not.toMatch(/Alex|Moyo|alex|@school|4001/);
    expect(JSON.parse(text).kind).toBe("tee-compat-report");
    expect(chromeVersion("curl/8")).toBe("unknown");
  });

  it("the text fits the feedback form, dropping what is ok first", () => {
    const checks: CompatRecord["checks"] = {};
    for (const c of CONTRACTS)
      checks[c.id] = {
        s: "ok",
        at: 1,
        p: "/x",
        shape: { keys: Array(12).fill("assessment") },
      };
    checks["gradebook.header.tool-key"] = {
      s: "changed",
      at: 1,
      p: "/x",
      shape: { cells: 3 },
    };
    const text = reportText(
      buildReport(rec(checks), { version: "1", userAgent: UA, now: 1 }),
      2500,
    );
    expect(text.length).toBeLessThanOrEqual(2500);
    expect(
      JSON.parse(text).contracts.find(
        (c: { id: string }) => c.id === "gradebook.header.tool-key",
      ).shape,
    ).toEqual({ cells: 3 });
  });

  it("a fingerprint of what is not ok, empty when everything is", () => {
    expect(
      fingerprint(
        rec({ "home.graphql.getCoursesFeed": { s: "ok", at: 3, p: "/" } }),
      ),
    ).toBe("");
    const a = fingerprint(
      rec({
        "gradebook.header.tool-key": {
          s: "changed",
          at: 1,
          p: "/",
          shape: { n: 1 },
        },
      }),
    );
    const b = fingerprint(
      rec({
        "gradebook.header.tool-key": {
          s: "changed",
          at: 9,
          p: "/",
          shape: { n: 1 },
        },
      }),
    );
    expect(a).toBe(b);
    expect(a).not.toBe("");
  });

  it("a sent report leads with one plain-English line: version, what changed and why, what works, what was not checked", () => {
    const r = buildReport(
      rec({
        "gradebook.header.table": { s: "missing", at: 1, p: "/x" },
        "gradebook.grid.container": { s: "ok", at: 1, p: "/x" },
        "flags.dom.alerts": { s: "ok", at: 1, p: "/x" },
      }),
      { version: "0.13.0", userAgent: UA, now: 1 },
    );
    const line = reportSummary(r);
    expect(line).toMatch(
      /^Toddle compatibility report, extension 0\.13\.0 on Chrome 141\. /,
    );
    expect(line).toContain(
      "Toddle changed something: Gradebook columns and export (gradebook.header.table missing)",
    );
    expect(line).toContain("Working: Student flags switch");
    expect(line).toContain("Not checked: ");
    expect(line).not.toContain("\n");
    const fine = buildReport(
      rec({ "flags.dom.alerts": { s: "ok", at: 1, p: "/x" } }),
      { version: "0.14.0", userAgent: UA, now: 1 },
    );
    expect(reportSummary(fine)).toMatch(
      /^Toddle compatibility report, extension 0\.14\.0 on Chrome 141: all working\. /,
    );
  });

  it("Toddle refusing the extension's queries pauses the sidebar and the gradebook: red", () => {
    for (const id of [
      "sidebar.page-hook.query-channel",
      "gradebook.page-hook.query-channel",
    ])
      expect(
        levelOf(id, { s: "changed", at: 1, p: "/", shape: { blocked: true } }),
        id,
      ).toBe("red");
  });
});
