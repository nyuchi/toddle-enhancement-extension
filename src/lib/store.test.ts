// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { createStore } from "./store";

describe("createStore", () => {
  it("tells its listeners of a change, and only of a change", () => {
    const s = createStore({ n: 1 });
    const fn = vi.fn();
    const off = s.subscribe(fn);
    s.set((p) => ({ n: p.n + 1 }));
    expect(s.get()).toEqual({ n: 2 });
    const same = s.get();
    s.set(same);
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    s.set({ n: 3 });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
