import { describe, expect, it } from "vitest";

import { hostTokens } from "./shadow-css";

describe("hostTokens: Mzizi's page stylesheet, for a shadow root on Toddle", () => {
  it("moves :root and the Learning brand to :host, and leaves other brands alone", () => {
    const out = hostTokens(
      ':root{--a:1}:root:not([data-theme]){x:y}[data-brand="learning"]{--primary:gold}[data-brand="nyuchi"]{--primary:red}',
    );
    expect(out).toBe(
      ':host{--a:1}:host:not([data-theme]){x:y}:host{--primary:gold}[data-brand="nyuchi"]{--primary:red}',
    );
  });

  it("turns rem into px at 16px to the rem, whatever Toddle's root font size", () => {
    expect(
      hostTokens("a{padding:0.25rem 1rem;margin:-.5rem;width:1.5rem}"),
    ).toBe("a{padding:4px 16px;margin:-8px;width:24px}");
  });

  it("leaves names that only contain 'rem' alone", () => {
    expect(hostTokens(".remove{--premium:1}")).toBe(".remove{--premium:1}");
  });
});
