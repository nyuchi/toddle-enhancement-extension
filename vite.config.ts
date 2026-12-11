// Vite+ configuration: the org's standard check, lint and format settings.
// See nyuchi/.github/.github/workflows/reusable-vite-plus.yml.
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

import { noInnerHtml } from "./scripts/lib/no-inner-html.mjs";

export default defineConfig({
  // The rebuild (docs/rebuild-plan.md): src/ is the extension in TypeScript,
  // React and Mzizi's components, on Toddle's tokens.
  plugins: [noInnerHtml(), react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // The extension's own pages, built into build/ (packaged by
  // scripts/build.mjs, loaded by e2e/run.mjs). Relative paths, because an
  // extension page lives at chrome-extension://<id>/build/src/pages/…; no
  // inline script and no eval, as MV3's content security policy requires.
  base: "./",
  build: {
    outDir: "build",
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        menu: fileURLToPath(new URL("./src/pages/menu.html", import.meta.url)),
        options: fileURLToPath(
          new URL("./src/pages/options.html", import.meta.url),
        ),
        welcome: fileURLToPath(
          new URL("./src/pages/welcome.html", import.meta.url),
        ),
      },
    },
  },
  test: {
    environment: "jsdom",
    /* Toddle's address, as the extension's content scripts see it: the
       page's LMS is the one whose hosts it matches (src/lms/active.ts) */
    environmentOptions: { jsdom: { url: "https://web.toddleapp.com/" } },
    include: ["src/**/*.test.{ts,tsx}"],
  },
  // `vp check` reads ONLY this block, not .oxfmtrc.json. These values mirror
  // nyuchi/.github/.oxfmtrc.json, which the org-required `vite-plus / fmt`
  // job uses on Markdown and JSON. Keep the two identical: two formatters
  // with different settings on one file can never both pass.
  fmt: {
    printWidth: 80,
    proseWrap: "preserve",
    tabWidth: 2,
    useTabs: false,
    endOfLine: "lf",
    trailingComma: "all",
    sortPackageJson: false,
    overrides: [
      {
        files: ["*.md", "*.mdx"],
        options: { embeddedLanguageFormatting: "off" },
      },
    ],
  },
  lint: {
    // Without typeCheck, `vp check` is oxlint only and passes type errors.
    options: { typeAware: true, typeCheck: true },
    rules: {
      /* node:test's test(), describe() and it() return a promise the test
         runner itself awaits: those calls, and only those, are known safe.
         Every other unhandled promise is still reported. */
      "typescript/no-floating-promises": [
        "warn",
        {
          allowForKnownSafeCalls: [
            {
              from: "package",
              package: "node:test",
              name: ["test", "describe", "it", "suite"],
            },
          ],
        },
      ],
    },
  },
});
