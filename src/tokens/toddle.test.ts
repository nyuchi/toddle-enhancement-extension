// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./toddle.css", import.meta.url), "utf8");

describe("N1 tokens", () => {
  it("every theme colour is defined from a token, and every token is ours, with Toddle's only as adopted", () => {
    const theme = /@theme inline \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    const used = [
      ...theme.matchAll(/--color-[a-z-]+: var\(--([a-z-]+)\)/g),
    ].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(10);
    const root = /:root,\s*:host \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    for (const name of used) expect(root).toMatch(new RegExp(`--${name}: `));
    /* every token but the white on primary is the adopted Toddle value
       (src/tokens/live.ts) over our own, or another of our tokens */
    const defs = [...root.matchAll(/^\s*--([a-z-]+): (.+);$/gm)];
    for (const [, name, value] of defs)
      if (name !== "primary-foreground")
        expect(value, name).toMatch(
          /^var\(--tee-live-[a-z0-9-]+, [^)]|^var\(--[a-z-]+\)$/,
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
