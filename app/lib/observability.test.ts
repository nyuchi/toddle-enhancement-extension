import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearRecord,
  diagnostics,
  log,
  measure,
  recent,
  RECORD_SIZE,
} from "./observability";

afterEach(() => {
  clearRecord();
  vi.restoreAllMocks();
});

describe("local observability", () => {
  it("logs to the console and keeps a short record", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    log.error("load failed", {
      module: "student-sidebar",
      error: new TypeError("x is null"),
    });
    expect(err).toHaveBeenCalledOnce();
    expect(recent()).toMatchObject([
      {
        level: "error",
        module: "student-sidebar",
        message: "load failed",
        error: "TypeError: x is null",
      },
    ]);
  });

  it("never keeps the data: a diagnostics report carries no student data", () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    log.info("opened", {
      module: "student-sidebar",
      data: { student: "Moyo, Alex" },
    });
    expect(JSON.stringify(recent())).not.toContain("Moyo");
    expect(diagnostics()).not.toContain("Moyo");
    expect(diagnostics()).toMatch(/info student-sidebar: opened$/);
  });

  it("keeps the latest RECORD_SIZE events", () => {
    vi.spyOn(console, "debug").mockImplementation(() => {});
    for (let i = 0; i < RECORD_SIZE + 5; i++) log.debug(`e${i}`);
    expect(recent()).toHaveLength(RECORD_SIZE);
    expect(recent()[0]?.message).toBe("e5");
  });

  it("measure logs a failure, and rethrows it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      measure("roster", () => Promise.reject(new Error("timeout"))),
    ).rejects.toThrow("timeout");
    expect(recent()[0]).toMatchObject({
      level: "error",
      error: "Error: timeout",
    });
  });
});
