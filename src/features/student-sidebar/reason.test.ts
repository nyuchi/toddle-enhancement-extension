import { describe, expect, it } from "vitest";

import { failed, isFailed, notFound, reasonOf } from "./reason";

describe("why something is not there", () => {
  it("reads hook.js's codes and Toddle's own errors", () => {
    expect(reasonOf(new Error("blocked"))).toBe("blocked");
    expect(reasonOf(new Error("offline"))).toBe("offline");
    expect(reasonOf(new Error("not-ready"))).toBe("not-ready");
    expect(
      reasonOf(new Error("TRYING TO ACCESS DELETED/UNAVAILABLE STUDENT")),
    ).toBe("not-found");
    expect(reasonOf(new Error("not-allowed"))).toBe("refused");
    expect(
      reasonOf(new Error('Cannot query field "x" on type "Student"')),
    ).toBe("refused");
    expect(reasonOf(undefined)).toBe("refused");
  });

  it("says what is missing and why, as one sentence", () => {
    const text = notFound("This student's details", "blocked");
    expect(text).toMatch(/^This student's details not found: /);
    expect(text).toMatch(/refused the extension's request/);
    expect(notFound("Flags", "offline")).toMatch(/could not be reached/);
    expect(notFound("This class", "not-found")).toMatch(/archived or deleted/);
  });

  it("tells a failure from an answer", () => {
    expect(isFailed(failed("blocked"))).toBe(true);
    expect(isFailed({ student: {} })).toBe(false);
    expect(isFailed([])).toBe(false);
    expect(isFailed("loading")).toBe(false);
    expect(isFailed(null)).toBe(false);
  });
});
