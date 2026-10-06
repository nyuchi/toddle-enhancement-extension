// The extension's code that runs on Toddle's pages, in the extension's own
// isolated world: one script, build/content/toddle.js, holding every
// feature rebuilt so far and React once (docs/rebuild-plan.md, "Two
// worlds"). A content script is a classic script, so it is built as one
// self-contained IIFE, styles included as text for each shadow root.
// scripts/lib/pages.mjs runs this build after the pages' (vite.config.ts).
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./app", import.meta.url)) },
  },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "build/content",
    emptyOutDir: false,
    cssCodeSplit: false,
    lib: {
      entry: fileURLToPath(
        new URL("./app/content/toddle.tsx", import.meta.url),
      ),
      formats: ["iife"],
      name: "TEEToddle",
      fileName: () => "toddle.js",
    },
  },
});
