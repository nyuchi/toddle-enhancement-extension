import { describe, expect, it } from "vitest";

import { cn } from "@/lib/utils";

import { buttonVariants } from "./button";

/* What <Button> renders: its variants, merged by cn() as Button does. */
const classes = (size: Parameters<typeof buttonVariants>[0]) =>
  cn(buttonVariants(size)).split(/\s+/);

describe("Button: Mzizi's sizes, and the local Toddle sizes", () => {
  it("Mzizi's sizes are unchanged: a 56px pill by default, 48px at the least", () => {
    expect(classes({})).toEqual(
      expect.arrayContaining(["h-14", "rounded-full"]),
    );
    expect(classes({ size: "sm" })).toContain("h-12");
  });

  it("Toddle sizes match Toddle's controls, with Toddle's corners instead of the pill", () => {
    const toddle = classes({ size: "toddle" });
    expect(toddle).toContain("h-9"); // 36px
    expect(toddle).toContain("rounded-[var(--radius-control)]");
    expect(toddle).not.toContain("rounded-full");
    expect(classes({ size: "toddle-sm" })).toContain("h-8"); // 32px
    const icon = classes({ size: "toddle-icon" });
    expect(icon).toContain("size-9"); // 36 x 36, the icon-button standard
    expect(icon).toContain("rounded-[var(--radius-control-icon)]");
    expect(icon).not.toContain("rounded-full");
  });
});
