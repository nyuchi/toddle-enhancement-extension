import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defineFeature } from "@/features/define";
import { clearRecord, recent } from "@/lib/observability";

import { mountFeature, mountStatic } from "./mount";

// React's act() environment, for rendering outside a test renderer
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const demo = defineFeature({
  id: "demo",
  title: "Demo",
  tier: "free",
  switch: null,
  pages: ["any"],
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

  it("inline: in a line of Toddle's text, with no box of its own", async () => {
    document.body.innerHTML = "<p>Biology 1</p>";
    let m!: ReturnType<typeof mountFeature>;
    await act(async () => {
      m = mountFeature(demo, () => <span>Sam Price</span>, {
        css: "",
        inline: true,
        parent: document.querySelector("p")!,
      });
    });
    expect(m.host.getAttribute("style")).toBe("display:inline");
    const box = m.root.lastElementChild as HTMLElement;
    expect(box.tagName).toBe("SPAN");
    expect(box.style.display).toBe("contents");
    expect(document.querySelector("p")?.textContent).toBe("Biology 1");
    await act(async () => m.unmount());
  });

  it("one stylesheet, parsed once, for every root that adopts it", async () => {
    const made = vi.fn();
    class Sheet {
      replaceSync = made;
    }
    vi.stubGlobal("CSSStyleSheet", Sheet);
    const proto = ShadowRoot.prototype as unknown as Record<string, unknown>;
    // jsdom 31 implements adoptedStyleSheets itself and rejects the stand-in
    // Sheet, so the stand-in property replaces it for this test either way.
    const original = Object.getOwnPropertyDescriptor(
      proto,
      "adoptedStyleSheets",
    );
    Object.defineProperty(proto, "adoptedStyleSheets", {
      configurable: true,
      writable: true,
      value: [],
    });
    try {
      const ms: ReturnType<typeof mountFeature>[] = [];
      await act(async () => {
        for (let i = 0; i < 3; i++)
          ms.push(mountFeature(demo, () => null, { css: ".once{}" }));
      });
      expect(made).toHaveBeenCalledTimes(1);
      const sheets = ms.map(
        (x) =>
          (x.root as unknown as { adoptedStyleSheets: unknown[] })
            .adoptedStyleSheets[0],
      );
      expect(sheets[0]).toBeInstanceOf(Sheet);
      expect(sheets[1]).toBe(sheets[0]);
      await act(async () => ms.forEach((x) => x.unmount()));
    } finally {
      vi.unstubAllGlobals();
      if (original)
        Object.defineProperty(proto, "adoptedStyleSheets", original);
      else delete proto["adoptedStyleSheets"];
    }
  });
});

describe("mounting without React (a cell per row)", () => {
  it("a closed shadow root on its own host, where it is put, text only", () => {
    const cell = document.createElement("td");
    const first = document.createElement("span");
    cell.appendChild(first);
    document.body.appendChild(cell);
    const m = mountStatic(demo, {
      parent: cell,
      before: first,
      css: ":host{}",
    });
    m.body.textContent = "8:00 – 10:50 am";
    expect(m.host.getAttribute("data-tee-feature")).toBe("demo");
    expect(m.host.shadowRoot).toBeNull(); // closed
    expect(cell.firstChild).toBe(m.host);
    expect(cell.textContent).toBe(""); // the words only in the shadow
    m.unmount();
    expect(document.querySelector("[data-tee-feature]")).toBeNull();
  });
});
