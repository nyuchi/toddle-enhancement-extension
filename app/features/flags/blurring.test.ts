// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  FLAG_SELECTORS,
  HTML_CLASS,
  OLD_LS_KEY,
  blurRules,
  blurredFrom,
  blurringNow,
} from "./blurring";

describe("flags blurring", () => {
  it("only an explicit true blurs: absent or anything else is clear", () => {
    expect(blurredFrom(true)).toBe(true);
    for (const v of [undefined, null, false, "true", 1, {}])
      expect(blurredFrom(v)).toBe(false);
  });

  it("the master switch off blurs nothing, whatever the choice", () => {
    expect(blurringNow({ blurred: true, extensionOn: true })).toBe(true);
    expect(blurringNow({ blurred: true, extensionOn: false })).toBe(false);
    expect(blurringNow({ blurred: false, extensionOn: true })).toBe(false);
  });

  it("every rule blurs, under the class on <html>, and clears on hover, focus or a click", () => {
    const rules = blurRules();
    for (const sel of FLAG_SELECTORS)
      expect(rules).toContain(
        `html.${HTML_CLASS} ${sel}:not(:hover):not(:focus-within):not(.tee-flags-revealed)`,
      );
    expect(
      rules.endsWith(
        "{filter:blur(6px)!important;transition:filter .12s ease!important}",
      ),
    ).toBe(true);
    // clearing waits for a pointer to rest: one passing over shows nothing
    expect(rules).toContain("{transition:filter .12s ease 0.4s!important}");
    expect(rules).not.toMatch(/StudentAlertsWrapper/);
  });

  it("nothing of Toddle's flags is ever hidden: no display:none, here or in src/flags.css", () => {
    const css = readFileSync(
      new URL("../../../src/flags.css", import.meta.url),
      "utf8",
    );
    const flagRules = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("}")
      .filter((r) => /StudentAlert/.test(r));
    // the blur, the wait before a pointer clears it, and clear at once
    // when shown on purpose
    expect(flagRules.length).toBe(3);
    expect(
      flagRules.some((r) => /transition:\s*filter 0\.12s ease 0\.4s/.test(r)),
    ).toBe(true);
    expect(
      flagRules.some((r) =>
        /tee-flags-revealed[\s\S]*transition:\s*none/.test(r),
      ),
    ).toBe(true);
    for (const text of [blurRules(), ...flagRules]) {
      expect(text).not.toMatch(/display:\s*none/);
      expect(text).not.toMatch(/visibility:\s*hidden/);
      expect(text).not.toMatch(/gbx-hide-flags/);
    }
    /* src/flags.css (injected before the page draws) has the same rules */
    for (const sel of FLAG_SELECTORS)
      expect(
        css.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")"),
      ).toContain(
        `html.${HTML_CLASS} ${sel}:not(:hover):not(:focus-within):not(.tee-flags-revealed)`,
      );
    expect(OLD_LS_KEY).toBe("gbx-hide-flags");
  });
});
