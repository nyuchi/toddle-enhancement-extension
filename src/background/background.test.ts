// @vitest-environment node
/**
 * The background worker's pure parts: the 0.8.2 flags migration's version
 * test (flags-default.ts) and what the update to 0.22.0 deletes
 * (forget-licence.ts). The worker as it ships, listeners and storage
 * included, is run in test/background.test.mjs and test/closed-loop.test.mjs.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { hidByDefault } from "./flags-default";
import { LOCAL_KEYS, SYNC_KEYS, forgetLicence } from "./forget-licence";

afterEach(() => vi.unstubAllGlobals());

describe("the 0.8.2 flags migration", () => {
  it("0.8.2 and earlier, or anything unreadable, counts as hidden by default", () => {
    for (const v of ["0.8.2", "0.8.1", "0.7.1", "0.5.0", "0.8", "0.8.2.1"])
      expect(hidByDefault(v), v).toBe(true);
    for (const v of [undefined, "", "x.y", null, "1"])
      expect(hidByDefault(v), String(v)).toBe(true);
    for (const v of ["0.8.3", "0.8.14", "0.9.0", "1.0.0"])
      expect(hidByDefault(v), v).toBe(false);
  });
});

describe("what the licences kept, deleted on the update", () => {
  it("the key, the cancelled-key result and the Toddle account's email, here and in sync", () => {
    const local = vi.fn(() => Promise.resolve());
    const sync = vi.fn(() => Promise.resolve());
    vi.stubGlobal("chrome", {
      storage: { local: { remove: local }, sync: { remove: sync } },
    });
    forgetLicence();
    expect(local).toHaveBeenCalledWith([
      "licence",
      "licenceViewer",
      "licenceCheck",
    ]);
    expect(sync).toHaveBeenCalledWith(["licence"]);
    expect(LOCAL_KEYS).toEqual(["licence", "licenceViewer", "licenceCheck"]);
    expect(SYNC_KEYS).toEqual(["licence"]);
  });

  it("no synced storage (switched off, or Firefox without it): the local copy still goes", () => {
    const local = vi.fn(() => Promise.resolve());
    vi.stubGlobal("chrome", { storage: { local: { remove: local } } });
    expect(() => forgetLicence()).not.toThrow();
    expect(local).toHaveBeenCalledTimes(1);
  });

  it("a storage that throws stops nothing", () => {
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          remove: () => {
            throw new Error("no");
          },
        },
        sync: {
          remove: () => {
            throw new Error("no");
          },
        },
      },
    });
    expect(() => forgetLicence()).not.toThrow();
  });
});
