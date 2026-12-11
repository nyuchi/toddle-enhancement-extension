import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defineFeature } from "@/features/define";

import { mountFeature } from "./mount";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const rows = defineFeature({
  id: "rows",
  title: "Rows",
  tier: "free",
  switch: null,
  pages: ["any"],
  needs: [],
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("a feature with a host per row", () => {
  it("parses its stylesheet once, and every shadow root adopts that one sheet", async () => {
    /* jsdom has no constructable stylesheets: Chrome's, as far as used */
    const parsed: string[] = [];
    class Sheet {
      replaceSync(css: string) {
        parsed.push(css);
      }
    }
    vi.stubGlobal("CSSStyleSheet", Sheet);
    const adopted: unknown[] = [];
    const had = Object.getOwnPropertyDescriptor(
      ShadowRoot.prototype,
      "adoptedStyleSheets",
    );
    Object.defineProperty(ShadowRoot.prototype, "adoptedStyleSheets", {
      configurable: true,
      get: () => [],
      set: (v: unknown[]) => {
        adopted.push(v[0]);
      },
    });
    try {
      const css = ".row-sheet-test{color:red}";
      const mounted: ReturnType<typeof mountFeature>[] = [];
      await act(async () => {
        for (let i = 0; i < 5; i++)
          mounted.push(mountFeature(rows, () => <p>row</p>, { css }));
      });
      expect(parsed.filter((c) => c.includes("row-sheet-test"))).toHaveLength(
        1,
      );
      expect(adopted).toHaveLength(5);
      expect(new Set(adopted).size).toBe(1);
      expect(adopted[0]).toBeInstanceOf(Sheet);
      /* another stylesheet is its own sheet */
      await act(async () => {
        mounted.push(mountFeature(rows, () => <p>x</p>, { css: ".other{}" }));
      });
      expect(new Set(adopted).size).toBe(2);
      await act(async () => mounted.forEach((m) => m.unmount()));
    } finally {
      if (had)
        Object.defineProperty(ShadowRoot.prototype, "adoptedStyleSheets", had);
      else
        delete (ShadowRoot.prototype as { adoptedStyleSheets?: unknown })
          .adoptedStyleSheets;
    }
  });
});
