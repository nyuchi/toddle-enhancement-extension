// @vitest-environment node
import { describe, expect, it } from "vitest";

import { FLAG_SELECTORS, hiddenFrom, hideRules, hidingNow } from "./hiding";

describe("flags hiding", () => {
  it("only an explicit true hides: absent or anything else is shown", () => {
    expect(hiddenFrom(true)).toBe(true);
    for (const v of [undefined, null, false, "true", 1, {}])
      expect(hiddenFrom(v)).toBe(false);
  });

  it("the master switch off hides nothing, whatever the choice", () => {
    expect(hidingNow({ hidden: true, extensionOn: true })).toBe(true);
    expect(hidingNow({ hidden: true, extensionOn: false })).toBe(false);
    expect(hidingNow({ hidden: false, extensionOn: true })).toBe(false);
  });

  it("every rule is under the class on <html>, and the name wrapper is never hidden", () => {
    const rules = hideRules();
    for (const sel of FLAG_SELECTORS)
      expect(rules).toContain(`html.gbx-hide-flags ${sel}`);
    expect(rules).not.toMatch(/StudentAlertsWrapper/);
    expect(rules.endsWith("{display:none!important}")).toBe(true);
  });
});
