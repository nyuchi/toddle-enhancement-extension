import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defineFeature } from "@/features/define";
import { clearRecord, recent } from "@/lib/observability";

import { mountFeature } from "./mount";

// React's act() environment, for rendering outside a test renderer
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const demo = defineFeature({
  id: "demo",
  title: "Demo",
  tier: "free",
  switch: null,
  pages: [/^\//],
  needs: [],
});

afterEach(() => {
  clearRecord();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("mounting a feature", () => {
  it("renders in a closed shadow root on its own host, with the stylesheet", async () => {
    let m!: ReturnType<typeof mountFeature>;
    await act(async () => {
      m = mountFeature(demo, () => <p>Hello</p>, { css: ":host{color:red}" });
    });
    expect(m.host.getAttribute("data-tee-feature")).toBe("demo");
    expect(m.host.shadowRoot).toBeNull(); // closed: the page cannot reach in
    expect(m.root.textContent).toContain("Hello");
    expect(document.body.textContent).not.toContain("Hello"); // only in the shadow
    await act(async () => m.unmount());
    expect(document.querySelector("[data-tee-feature]")).toBeNull();
  });

  it("a feature that throws shows its own error, logs it, and breaks nothing else", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Broken = () => {
      throw new Error("boom");
    };
    let broken!: ReturnType<typeof mountFeature>;
    let fine!: ReturnType<typeof mountFeature>;
    await act(async () => {
      broken = mountFeature(demo, Broken, { css: "" });
      fine = mountFeature(
        { ...demo, id: "fine", title: "Fine" },
        () => <p>Still here</p>,
        {
          css: "",
        },
      );
    });
    const alert = broken.root.querySelector("[role=alert]");
    expect(alert?.textContent).toContain("Demo failed to load");
    expect(fine.root.textContent).toContain("Still here");
    expect(
      recent().some((e) => e.level === "error" && e.error === "Error: boom"),
    ).toBe(true);
  });
});
