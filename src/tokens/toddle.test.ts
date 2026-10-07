// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./toddle.css", import.meta.url), "utf8");

describe("N1 tokens", () => {
  it("every theme colour is defined from a token, and every token reads Toddle", () => {
    const theme = /@theme inline \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    const used = [
      ...theme.matchAll(/--color-[a-z-]+: var\(--([a-z-]+)\)/g),
    ].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(10);
    const root = /:root,\s*:host \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    for (const name of used) expect(root).toMatch(new RegExp(`--${name}: `));
    /* every token but the white on primary falls back from a Toddle variable */
    const defs = [...root.matchAll(/^\s*--([a-z-]+): (.+);$/gm)];
    for (const [, name, value] of defs)
      if (name !== "primary-foreground")
        expect(value, name).toMatch(/^var\(--/);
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
});
