import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Switch } from "./switch";

describe("Switch (local change: Radix's data-state)", () => {
  it("colours the track by the state Radix actually sets", () => {
    render(<Switch aria-label="on" defaultChecked />);
    const sw = screen.getByRole("switch");
    expect(sw.getAttribute("data-state")).toBe("checked");
    expect(sw.className).toContain("data-[state=checked]:bg-primary");
    expect(sw.className).toContain("data-[state=unchecked]:bg-input");
    expect(sw.className).not.toMatch(/(^|\s)data-(un)?checked:/);
  });
});
