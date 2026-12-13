// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MZIZI } from "./gradebook";

const css = readFileSync(new URL("./toddle.css", import.meta.url), "utf8");
const mzizi = readFileSync(
  new URL("./mzizi-globals.css", import.meta.url),
  "utf8",
);
/** A Mzizi token's light-theme value: its first definition in the file. */
const mziziValue = (name: string) =>
  new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "m").exec(mzizi)?.[1]?.trim();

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

  it("Mzizi only: nothing reads Toddle's own look (owner, 11 December 2026)", async () => {
    const { readdirSync, statSync } = await import("node:fs");
    const path = await import("node:path");
    const root = new URL("..", import.meta.url).pathname;
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = path.join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    const readers = walk(root)
      .filter((p) => /\.(tsx?|css|js)$/.test(p) && !/\.test\./.test(p))
      .filter((p) =>
        /--tee-live-|var\(--(surface|interactive|icon)-[a-z]/.test(
          readFileSync(p, "utf8"),
        ),
      );
    expect(readers).toEqual([]);
  });

  it("what the extension paints where CSS variables cannot reach (Toddle's canvas, its header table, the export, the attendance border) is Mzizi's own values, token by token", () => {
    for (const [name, value] of Object.entries(MZIZI))
      expect(value.toLowerCase(), name).toBe(mziziValue(name)?.toLowerCase());
    const page = readFileSync(
      new URL("./toddle-page.css", import.meta.url),
      "utf8",
    );
    expect(/--tee-now-border:\s*([^;]+);/.exec(page)?.[1]).toBe(
      mziziValue("info"),
    );
  });
});
