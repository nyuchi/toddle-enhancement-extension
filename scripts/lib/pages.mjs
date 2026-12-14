/**
 * Build what src/ ships (all but src/page-world, which ships as it is), with Vite+, into build/: the extension's own pages
 * (src/pages: the menu, About and welcome pages; vite.config.ts), then the
 * scripts that run on Toddle's pages (build/content/toddle.js and
 * build/content/start.js; vite.content.config.ts), and the background
 * worker (build/background.js; vite.worker.config.ts). Used by
 * scripts/build.mjs before packaging, by e2e/harness.mjs before loading the
 * extension, and by `npm test`, so none of them can run against a build
 * older than its source.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/* The build runs third-party code (Vite+, Tailwind, their native binaries,
   every plugin), so it gets only what a build needs, never a secret: the
   release job's CRX_PRIVATE_KEY, store credentials and tokens sit in the
   environment of scripts/build.mjs, and must not reach that code. An
   allow-list, so a secret added later is kept out without anyone
   remembering to. */
const BUILD_ENV = [
  "PATH",
  "HOME",
  "TMPDIR",
  "TMP",
  "TEMP",
  "LANG",
  "LC_ALL",
  "TERM",
  "CI",
  "SystemRoot",
  "ComSpec",
  "PATHEXT",
  "APPDATA",
  "LOCALAPPDATA",
  "USERPROFILE",
];

export function buildEnv(env) {
  const out = { NODE_ENV: "production" };
  for (const k of BUILD_ENV) if (env[k] !== undefined) out[k] = env[k];
  return out;
}

export function buildPages(root) {
  const vp = join(root, "node_modules", ".bin", "vp");
  if (!existsSync(vp))
    throw new Error("Vite+ is not installed: run `npm ci` first.");
  /* stdout captured and dropped rather than closed: Vite+ skips the second
     build when its stdout is closed */
  const quiet = {
    cwd: root,
    stdio: ["ignore", "pipe", "inherit"],
    env: buildEnv(process.env),
  };
  execFileSync(vp, ["build"], quiet);
  execFileSync(vp, ["build", "--config", "vite.content.config.ts"], quiet);
  execFileSync(
    vp,
    ["build", "--config", "vite.content.config.ts", "--mode", "start"],
    quiet,
  );
  execFileSync(
    vp,
    ["build", "--config", "vite.content.config.ts", "--mode", "classroom"],
    quiet,
  );
  execFileSync(vp, ["build", "--config", "vite.worker.config.ts"], quiet);
  /* the concealing rules Chrome injects before the page is drawn */
  copyFileSync(
    join(root, "src", "content", "flags.css"),
    join(root, "build", "content", "flags.css"),
  );
  for (const out of [
    "src/pages/menu.html",
    "content/toddle.js",
    "content/start.js",
    "content/classroom.js",
    "background.js",
    "content/flags.css",
  ])
    if (!existsSync(join(root, "build", out)))
      throw new Error(`the build wrote no build/${out}`);
}
