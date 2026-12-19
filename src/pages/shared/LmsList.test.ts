import { describe, expect, it } from "vitest";

import { ADAPTERS } from "@/lms/active";
import type { LmsAdapter } from "@/lms/adapter";
import { TODDLE } from "@/lms/toddle";

import { lmsRows, lmsState } from "./LmsList";

describe("Settings, Learning platforms", () => {
  it("one row per LMS the extension works on, with where", () => {
    expect(lmsRows(ADAPTERS, ["https://web.toddleapp.com/*"])).toEqual([
      {
        id: "toddle",
        name: "Toddle",
        where: "web.toddleapp.com",
        hosts: ["https://web.toddleapp.com/*"],
        optional: false,
      },
      {
        id: "classroom",
        name: "Google Classroom",
        where: "classroom.google.com",
        hosts: ["https://classroom.google.com/*"],
        optional: true,
      },
    ]);
  });

  it("an LMS on two hosts names both", () => {
    const two: LmsAdapter = {
      ...TODDLE,
      id: "classroom",
      name: "Google Classroom",
      hosts: ["https://classroom.google.com/*", "https://*.example.com/*"],
    };
    expect(lmsRows([two])[0]?.where).toBe(
      "classroom.google.com, *.example.com",
    );
  });

  it("says on only where Chrome grants the hosts", () => {
    expect(lmsState(true)).toBe("On");
    expect(lmsState(false)).toMatch(/^Off: allow it in Chrome's site access/);
    expect(lmsState(undefined)).toMatch(/Checking/);
    /* an optional LMS is turned on with its own button */
    expect(lmsState(false, true)).toBe("Off");
    expect(lmsState(true, true)).toBe("On");
  });
});
