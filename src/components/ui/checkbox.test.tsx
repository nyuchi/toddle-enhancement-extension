import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Checkbox } from "./checkbox";

afterEach(cleanup);

describe("Checkbox: Mzizi's, keyed on Radix's data-state", () => {
  it("its checked colours apply to Radix's data-state, not Base UI's data-checked", () => {
    const { container } = render(<Checkbox defaultChecked />);
    const box = container.querySelector<HTMLElement>('[data-slot="checkbox"]')!;
    expect(box.getAttribute("data-state")).toBe("checked");
    expect(box.className).toContain("data-[state=checked]:bg-primary");
    expect(box.className).not.toMatch(/(^|\s)data-checked:/);
  });

  it("a click toggles it and says so", () => {
    const changed = vi.fn();
    const { container } = render(
      <Checkbox checked={false} onCheckedChange={changed} />,
    );
    const box = container.querySelector<HTMLElement>('[data-slot="checkbox"]')!;
    expect(box.getAttribute("role")).toBe("checkbox");
    expect(box.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(box);
    expect(changed).toHaveBeenCalledWith(true);
  });
});
