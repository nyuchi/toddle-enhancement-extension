// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ORG_KEY_REFUSED } from "@/lib/licence";

import { FREE_AND_LICENSED, statusView } from "./licence-status";

const fmt = () => "5 October 2027";

describe("statusView", () => {
  it("checking, until the licence is known", () => {
    expect(statusView(null).title).toBe("Checking your licence…");
  });

  it("licensed: the plan, the person, the end date", () => {
    const v = statusView(
      {
        ready: true,
        valid: true,
        email: "tari@school.example",
        expires: new Date(),
      },
      fmt,
    );
    expect(v.title).toBe("Licensed");
    expect(v.detail).toBe(
      "Individual licence for tari@school.example, until 5 October 2027.",
    );
    expect(v.removable).toBe(true);
  });

  it("an organisation licence not yet checked against Toddle says so", () => {
    const v = statusView({
      ready: true,
      valid: true,
      plan: "org",
      email: "office@school.example",
      binding: "unconfirmed",
    });
    expect(v.detail).toMatch(
      /^Organisation licence for office@school\.example\./,
    );
    expect(v.detail).toMatch(/Not yet checked against your Toddle account/);
  });

  it("revoked: says why, with a way to write to support", () => {
    const v = statusView({
      ready: true,
      valid: false,
      revoked: true,
      reason: "This licence has been revoked.",
      support: "support@nyuchi.com",
    });
    expect(v.title).toBe("Not licensed");
    expect(v.detail).toBe("This licence has been revoked.");
    expect(v.support).toEqual({
      href: "mailto:support@nyuchi.com?subject=Revoked%20licence",
      label: "Contact support",
    });
    expect(v.removable).toBe(true);
  });

  it("no key: what is free and what needs one", () => {
    const v = statusView({ ready: true, valid: false, reason: "no key" });
    expect(v.detail).toBe(FREE_AND_LICENSED);
    expect(v.removable).toBe(false);
    expect(v.support).toBeNull();
  });

  it("the school's key: provided by the school, and nothing to remove", () => {
    const v = statusView(
      {
        ready: true,
        valid: true,
        managed: true,
        plan: "org",
        email: "office@school.example",
        expires: new Date(),
      },
      fmt,
    );
    expect(v.title).toBe("Licensed");
    expect(v.detail).toBe(
      "Provided by your school. Organisation licence for office@school.example, until 5 October 2027.",
    );
    expect(v.managed).toBe(true);
    expect(v.removable).toBe(false);
  });

  it("the school's key, not working: says why, and who to ask, and nothing to remove", () => {
    const v = statusView({
      ready: true,
      valid: false,
      managed: true,
      reason: "That licence has expired.",
    });
    expect(v.title).toBe("Not licensed");
    expect(v.detail).toBe(
      "Provided by your school. That licence has expired. Ask your school's IT admin about the licence.",
    );
    expect(v.removable).toBe(false);
  });

  it("a school key typed here: refused, and nothing to remove", () => {
    const v = statusView({
      ready: true,
      valid: false,
      reason: ORG_KEY_REFUSED,
    });
    expect(v.detail).toBe(ORG_KEY_REFUSED);
    expect(v.removable).toBe(false);
  });
});
