// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  COMPAT_KEY,
  noteContract,
  onCheck,
  readRecord,
  resetRecorder,
  sameCheck,
  withCheck,
} from "./record";

afterEach(() => {
  resetRecorder();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the compatibility record", () => {
  it("reads back only known contracts and statuses, masked again", () => {
    const rec = readRecord({
      at: 5,
      checks: {
        "gradebook.header.tool-key": {
          s: "changed",
          at: 4,
          p: "/platform/1/gradebook?x=alex.moyo@school.example",
          shape: { keys: ["Alex", "4001__x"] },
        },
        "made.up": { s: "ok", at: 1, p: "/" },
        "gradebook.header.assignment-key": { s: "broken", at: 1, p: "/" },
      },
    });
    expect(Object.keys(rec.checks)).toEqual(["gradebook.header.tool-key"]);
    expect(rec.checks["gradebook.header.tool-key"]).toEqual({
      s: "changed",
      at: 4,
      p: "/platform/<digits>/gradebook",
      shape: { keys: ["<word>", "<digits>__x"] },
    });
    expect(readRecord("junk")).toEqual({ v: 1, at: 0, checks: {} });
  });

  it("a check replaces the last one of its contract", () => {
    const one = { s: "ok" as const, at: 1, p: "/" };
    const two = { s: "missing" as const, at: 2, p: "/" };
    const rec = withCheck(
      withCheck(readRecord(null), "home.graphql.getCoursesFeed", one),
      "home.graphql.getCoursesFeed",
      two,
    );
    expect(rec.checks["home.graphql.getCoursesFeed"]).toBe(two);
    expect(sameCheck(one, { ...one, at: 9 })).toBe(true);
    expect(sameCheck(one, two)).toBe(false);
  });

  it("noting: masked, coalesced into one write, unknown contracts ignored", () => {
    vi.useFakeTimers();
    const store: Record<string, unknown> = {};
    const set = vi.fn((v: Record<string, unknown>) => {
      Object.assign(store, v);
      return Promise.resolve();
    });
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: (_k: string, cb: (x: Record<string, unknown>) => void) =>
            cb(store),
          set,
        },
      },
    });
    const heard: string[] = [];
    onCheck((id) => heard.push(id));
    noteContract("gradebook.header.tool-key", "changed", {
      keys: ["alex.moyo@school.example"],
    });
    noteContract("gradebook.header.assignment-key", "ok");
    noteContract("no.such.contract", "ok");
    vi.advanceTimersByTime(600);
    expect(set).toHaveBeenCalledTimes(1);
    const rec = readRecord(store[COMPAT_KEY]);
    expect(Object.keys(rec.checks).sort()).toEqual([
      "gradebook.header.assignment-key",
      "gradebook.header.tool-key",
    ]);
    expect(JSON.stringify(rec)).not.toContain("alex");
    expect(heard).toEqual([
      "gradebook.header.tool-key",
      "gradebook.header.assignment-key",
    ]);
    /* the same again within the minute: not written again */
    noteContract("gradebook.header.assignment-key", "ok");
    vi.advanceTimersByTime(600);
    expect(set).toHaveBeenCalledTimes(1);
  });
});
