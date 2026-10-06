import { describe, expect, it, vi } from "vitest";

import { followSystemTheme } from "./theme";

describe("followSystemTheme", () => {
  it("sets data-theme from the system setting and follows a change", () => {
    let listener = () => {};
    const mq = {
      matches: true,
      addEventListener: (_: string, fn: () => void) => (listener = fn),
    };
    vi.stubGlobal("matchMedia", () => mq);
    const root = document.createElement("html");
    followSystemTheme(root);
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    mq.matches = false;
    listener();
    expect(root.dataset.theme).toBe("light");
    expect(root.style.colorScheme).toBe("light");
    vi.unstubAllGlobals();
  });
});
