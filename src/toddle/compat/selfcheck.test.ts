// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { LmsData } from "@/lms/data";
import { contract } from "@/toddle/contract";

import {
  SELF_CHECKS,
  SELF_EVERY_MS,
  due,
  runSelfChecks,
  verdict,
} from "./selfcheck";

const lms = (answer: () => Promise<unknown>) =>
  ({
    studentRoster: answer,
    classTeachers: answer,
  }) as unknown as LmsData;

describe("compatibility checks that run by themselves", () => {
  it("each checks a contract the report knows, at run time", () => {
    for (const c of SELF_CHECKS)
      expect(contract(c.contract)?.runtime).toBe(true);
  });

  it("Toddle answering, even 'no such record', is ok; refusing is blocked; silence says nothing", () => {
    expect(verdict({ ok: true })).toBe("ok");
    expect(
      verdict({
        error: new Error("TRYING TO ACCESS DELETED/UNAVAILABLE STUDENT"),
      }),
    ).toBe("ok");
    expect(verdict({ error: new Error('Cannot query field "x"') })).toBe("ok");
    expect(verdict({ error: new Error("blocked") })).toBe("blocked");
    expect(verdict({ error: new Error("offline") })).toBe(null);
    expect(verdict({ error: new Error("not-ready") })).toBe(null);
  });

  it("runs when never run, or every few hours", () => {
    expect(due(undefined, 1000)).toBe(true);
    expect(due(0, SELF_EVERY_MS)).toBe(true);
    expect(due(1000, 1000 + SELF_EVERY_MS - 1)).toBe(false);
    expect(due("x", 1000)).toBe(true);
  });

  it("notes ok, or changed with { blocked: true }, and nothing for silence", async () => {
    const notes: unknown[][] = [];
    const note = (...a: unknown[]) => void notes.push(a);
    expect(
      await runSelfChecks(
        lms(() => Promise.resolve({})),
        note,
      ),
    ).toEqual(["ok", "ok"]);
    expect(notes).toEqual([
      ["sidebar.page-hook.query-channel", "ok"],
      ["attendance.page-hook.query-channel", "ok"],
    ]);
    notes.length = 0;
    await runSelfChecks(
      lms(() => Promise.reject(new Error("blocked"))),
      note,
    );
    expect(notes).toEqual([
      ["sidebar.page-hook.query-channel", "changed", { blocked: true }],
      ["attendance.page-hook.query-channel", "changed", { blocked: true }],
    ]);
    notes.length = 0;
    await runSelfChecks(
      lms(() => Promise.reject(new Error("offline"))),
      note,
    );
    expect(notes).toEqual([]);
  });

  it("asks about no one: a record Toddle does not have", async () => {
    const asked: unknown[] = [];
    await runSelfChecks(
      {
        studentRoster: (id: string) => (asked.push(id), Promise.resolve({})),
        classTeachers: (ids: string[]) => (
          asked.push(ids),
          Promise.resolve({})
        ),
      } as unknown as LmsData,
      () => {},
    );
    expect(asked).toEqual(["0", ["0"]]);
  });
});
