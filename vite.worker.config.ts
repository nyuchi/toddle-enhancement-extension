// The extension's background worker (src/background/worker.ts), built into
// build/background.js, the manifest's service_worker. A classic worker
// script: no imports or exports left in it, so the "es" format is a plain
// script. Not minified, so what ships reads as it was written (and the
// end-to-end run can point a test copy at its stand-in revocation list).
// scripts/lib/pages.mjs runs this after the pages' and the content builds.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    outDir: "build",
    emptyOutDir: false,
    minify: false,
    lib: {
      entry: fileURLToPath(
        new URL("./src/background/worker.ts", import.meta.url),
      ),
      formats: ["es"],
      fileName: () => "background.js",
    },
  },
});
