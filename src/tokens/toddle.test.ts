// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./toddle.css", import.meta.url), "utf8");

describe("N1 tokens", () => {
  it("inside Toddle the extension wears Mzizi: toddle.css builds on Mzizi's globals, and answers each extra name from a Mzizi token, never a colour or a Toddle value", () => {
    expect(css).toMatch(/@import "\.\/mzizi-globals\.css";/);
    expect(css).not.toMatch(/--tee-live-/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    const defs = [...css.matchAll(/^\s*--([a-z0-9-]+): (.+);$/gm)];
    expect(defs.length).toBeGreaterThan(20);
    for (const [, name, value] of defs)
      expect(value, name).toMatch(
        /^var\(--[a-z0-9-]+(, [^)]+)?\)$|^color-mix\(in oklab, var\(--[a-z-]+\) \d+%, transparent\)$|^\d+(\.\d+)?(px)?$/,
      );
  });

  it("no component in src/ names a colour: only tokens/ does", async () => {
    const { readdirSync, statSync } = await import("node:fs");
    const path = await import("node:path");
    const root = new URL("..", import.meta.url).pathname;
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = path.join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    const offenders = walk(root)
      .filter(
        (p) =>
          /\.(tsx?|css)$/.test(p) &&
          !p.includes("/tokens/") &&
          !/\.test\./.test(p),
      )
      .filter((p) =>
        /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(p, "utf8")),
      );
    expect(offenders).toEqual([]);
  });

  it("no rule reads a Toddle variable but through the live layer, and the live layer names only checked tokens", async () => {
    const { LIVE_TOKENS } = await import("./live");
    const files = [
      "./toddle.css",
      "./toddle-page.css",
      "./gradebook.ts",
      "../features/flags/FlagsSwitch.tsx",
      "../features/student-sidebar/sidebar.css",
    ].map((f) => readFileSync(new URL(f, import.meta.url), "utf8"));
    for (const text of files) {
      for (const m of text.matchAll(/var\(--tee-live-([a-z0-9-]+)/g))
        expect(LIVE_TOKENS, m[1]).toHaveProperty(m[1]!);
      for (const name of Object.keys(LIVE_TOKENS))
        expect(text).not.toMatch(new RegExp(`var\\(--${name}[,)]`));
    }
  });
});
