// @vitest-environment node
import { describe, expect, it } from "vitest";

import { cleanIcon, cleanShape, svgValue } from "./shape";

const path = (attrs: Record<string, unknown>) => ({
  tag: "path",
  attrs,
  children: [],
});

describe("Toddle's icons, checked again before they are drawn", () => {
  it("SVG drawing elements and attributes, as React names them", () => {
    expect(
      cleanShape({
        tag: "svg",
        attrs: { viewBox: "0 0 100 100" },
        children: [path({ d: "M10 10L90 90", "fill-rule": "evenodd" })],
      }),
    ).toEqual({
      tag: "svg",
      attrs: { viewBox: "0 0 100 100" },
      children: [
        {
          tag: "path",
          attrs: { d: "M10 10L90 90", fillRule: "evenodd" },
          children: [],
        },
      ],
    });
  });

  it("no handler, reference, markup or foreign element survives; colours become currentColor", () => {
    const shape = cleanShape({
      tag: "svg",
      attrs: {
        viewBox: "0 0 24 24",
        onload: "alert(1)",
        style: "x",
        href: "javascript:alert(1)",
      },
      children: [
        path({ d: "M0 0", fill: "#ff0000", stroke: "url(#g)" }),
        path({ d: 'M0 0" onload="x' }),
        path({ d: "M0 0<script>" }),
        { tag: "foreignObject", attrs: {}, children: [] },
        { tag: "script", attrs: {}, children: [] },
        { tag: "image", attrs: { href: "https://evil.example/x.png" } },
        "text",
        null,
      ],
    });
    expect(shape).toEqual({
      tag: "svg",
      attrs: { viewBox: "0 0 24 24" },
      children: [
        /* the colour recoloured; the reference (url(#g)) dropped */
        {
          tag: "path",
          attrs: { d: "M0 0", fill: "currentColor" },
          children: [],
        },
        { tag: "path", attrs: {}, children: [] },
        { tag: "path", attrs: {}, children: [] },
      ],
    });
  });

  it("values: numbers and plain drawing values only", () => {
    expect(svgValue("r", 4)).toBe("4");
    expect(svgValue("r", Infinity)).toBeNull();
    expect(svgValue("d", { toString: () => "M0 0" })).toBeNull();
    expect(svgValue("d", "x".repeat(4001))).toBeNull();
    expect(svgValue("fill", "none")).toBe("none");
    expect(svgValue("transform", "rotate(45)")).toBe("rotate(45)");
  });

  it("bounded: too deep, or too many children, is cut off", () => {
    let deep: unknown = { tag: "g", attrs: {}, children: [] };
    for (let i = 0; i < 40; i++)
      deep = { tag: "g", attrs: {}, children: [deep] };
    let depth = 0;
    for (
      let s = cleanShape(deep);
      s?.children.length;
      s = s.children[0] ?? null
    )
      depth++;
    expect(depth).toBeLessThanOrEqual(16);
    const wide = cleanShape({
      tag: "svg",
      attrs: {},
      children: Array.from({ length: 500 }, () => path({ d: "M0 0" })),
    });
    expect(wide?.children).toHaveLength(64);
  });

  it("an icon for a role: one of the names Toddle uses for it, an <svg> with something in it", () => {
    const svg = { tag: "svg", attrs: {}, children: [path({ d: "M0 0" })] };
    expect(
      cleanIcon("close", { name: "CloseOutlined", shape: svg })?.name,
    ).toBe("CloseOutlined");
    expect(cleanIcon("close", { name: "CopyOutlined", shape: svg })).toBeNull();
    expect(
      cleanIcon("toString", { name: "CloseOutlined", shape: svg }),
    ).toBeNull();
    expect(
      cleanIcon("__proto__", { name: "CloseOutlined", shape: svg }),
    ).toBeNull();
    expect(
      cleanIcon("close", {
        name: "CloseOutlined",
        shape: { tag: "svg", attrs: {}, children: [] },
      }),
    ).toBeNull();
    expect(
      cleanIcon("close", { name: "CloseOutlined", shape: path({ d: "M0" }) }),
    ).toBeNull();
  });
});
