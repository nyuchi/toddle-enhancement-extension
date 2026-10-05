/**
 * Build what app/ ships, with Vite+, into build/: the extension's own pages
 * (app/pages: the menu, licence and welcome pages; vite.config.ts), then the
 * script that runs on Toddle's pages (build/content/toddle.js;
 * vite.content.config.ts). Used by scripts/build.mjs before packaging, by
 * e2e/run.mjs before loading the extension, and by `npm test`, so none of
 * them can run against a build older than its source.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export function buildPages(root) {
  const vp = join(root, "node_modules", ".bin", "vp");
  if (!existsSync(vp))
    throw new Error("Vite+ is not installed: run `npm ci` first.");
  /* stdout captured and dropped rather than closed: Vite+ skips the second
     build when its stdout is closed */
  const quiet = { cwd: root, stdio: ["ignore", "pipe", "inherit"] };
  execFileSync(vp, ["build"], quiet);
  execFileSync(vp, ["build", "--config", "vite.content.config.ts"], quiet);
  for (const out of ["app/pages/menu.html", "content/toddle.js"])
    if (!existsSync(join(root, "build", out)))
      throw new Error(`the build wrote no build/${out}`);
}
