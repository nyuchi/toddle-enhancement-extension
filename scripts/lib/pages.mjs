/**
 * Build the extension's own pages (app/pages: the menu, licence and welcome
 * pages) with Vite+ into build/. Used by scripts/build.mjs before packaging
 * and by e2e/run.mjs before loading the extension, so neither can run
 * against pages older than their source.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export function buildPages(root) {
  const vp = join(root, "node_modules", ".bin", "vp");
  if (!existsSync(vp))
    throw new Error("Vite+ is not installed: run `npm ci` first.");
  execFileSync(vp, ["build"], {
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (!existsSync(join(root, "build", "app", "pages", "menu.html")))
    throw new Error("the page build wrote no build/app/pages/menu.html");
}
