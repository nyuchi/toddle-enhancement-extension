// @vitest-environment node
import { describe, expect, it } from "vitest";

import { shadowSafe } from "./shadow-css";

describe("shadowSafe", () => {
  it("gives each @property its initial value, plainly, for the whole shadow root", () => {
    const css =
      '@property --tw-border-style{syntax:"*";inherits:false;initial-value:solid}' +
      '@property --tw-ring-shadow{syntax:"*";inherits:false;initial-value:0 0 #0000}' +
      '@property --tw-x{syntax:"*";inherits:false}' +
      ".border{border-style:var(--tw-border-style)}";
    const out = shadowSafe(css);
    expect(
      out.startsWith("@layer properties{:host,*,::before,::after,::backdrop{"),
    ).toBe(true);
    expect(out).toContain("--tw-border-style:solid");
    expect(out).toContain("--tw-ring-shadow:0 0 #0000");
    expect(out).not.toContain("--tw-x:");
    expect(out.endsWith(css)).toBe(true);
  });

  it("leaves CSS without @property alone", () => {
    expect(shadowSafe(".a{color:red}")).toBe(".a{color:red}");
  });
});
