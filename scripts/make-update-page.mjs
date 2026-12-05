#!/usr/bin/env node
/**
 * Write the index page that sits beside update.xml on the update host.
 *
 * Anyone who finds that URL — usually an IT admin reading a policy — should land
 * on something that says what it is and where the real documentation lives,
 * rather than a directory listing or a 404.
 *
 *   node scripts/make-update-page.mjs site/index.html
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2];
if (!target) {
  console.error(
    "usage: node scripts/make-update-page.mjs <path-to-index.html>",
  );
  process.exit(1);
}

const build = JSON.parse(
  readFileSync(join(root, "dist", "build.json"), "utf8"),
);
const escape = (value) =>
  String(value).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

writeFileSync(
  resolve(target),
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Toddle Enhancement Extension — update host</title>
    <style>
      :root { color-scheme: light dark; --fg: #1a1a17; --bg: #faf9f4; --muted: #5d5c57; --border: #e7e5e0; }
      @media (prefers-color-scheme: dark) { :root { --fg: #f0efe9; --bg: #100f0e; --muted: #a8a6a0; --border: #2a2927; } }
      body { margin: 0; padding: 3rem 1.5rem; background: var(--bg); color: var(--fg);
             font: 400 16px/1.6 "Noto Sans", system-ui, sans-serif; }
      main { max-width: 42rem; margin: 0 auto; }
      h1 { font-family: "Noto Serif", Georgia, serif; font-size: 1.75rem; line-height: 1.2; margin: 0 0 1rem; }
      p { color: var(--muted); }
      dl { display: grid; grid-template-columns: max-content 1fr; gap: .5rem 1.5rem; margin: 2rem 0; }
      dt { color: var(--muted); font-size: .875rem; }
      dd { margin: 0; font-family: "JetBrains Mono", ui-monospace, monospace; font-size: .875rem; word-break: break-all; }
      a { color: inherit; }
      hr { border: 0; border-top: 1px solid var(--border); margin: 2rem 0; }
    </style>
  </head>
  <body>
    <main>
      <h1>Toddle Enhancement Extension</h1>
      <p>
        This host serves the Chrome update manifest for managed installations. It is not the
        product page — that is
        <a href="https://learning.nyuchi.com/toddle-enhancement-extension">learning.nyuchi.com/toddle-enhancement-extension</a>.
      </p>
      <dl>
        <dt>Version</dt><dd>${escape(build.version)}</dd>
        <dt>Extension ID</dt><dd>${escape(build.extensionId || "—")}</dd>
        <dt>Update URL</dt><dd><a href="./update.xml">update.xml</a></dd>
        <dt>Package</dt><dd><a href="./${escape(build.crx || "")}">${escape(build.crx || "—")}</a></dd>
      </dl>
      <hr />
      <p>
        Built by <a href="https://www.nyuchi.com">Nyuchi Web Services</a>.
        Release notes at <a href="https://learning.nyuchi.com/toddle-enhancement-extension/releases">learning.nyuchi.com/toddle-enhancement-extension/releases</a>.
      </p>
    </main>
  </body>
</html>
`,
);
console.log(`wrote ${target} for v${build.version}`);
