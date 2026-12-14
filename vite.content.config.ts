// The extension's code that runs on Toddle's pages, in the extension's own
// isolated world (docs/rebuild-plan.md, "Two worlds"). A content script is
// a classic script, so each is built as one self-contained IIFE:
//
//  - build/content/toddle.js (the default mode): every rebuilt feature and
//    React once, at document_idle, styles included as text for each shadow
//    root;
//  - build/content/start.js (`--mode start`): what has to be in place at
//    document_start, before Toddle's own scripts run. No React, no styles.
//  - build/content/classroom.js (`--mode classroom`): the extension on a
//    Google Classroom page, registered by the worker once a teacher turns
//    Classroom on (src/background/lms-scripts.ts).
//
// scripts/lib/pages.mjs runs both after the pages' build (vite.config.ts).
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

import { noInnerHtml } from "./scripts/lib/no-inner-html.mjs";

const ENTRIES = {
  toddle: { entry: "./src/content/toddle.tsx", name: "TEEToddle" },
  start: { entry: "./src/content/start.ts", name: "TEEStart" },
  classroom: { entry: "./src/content/classroom.tsx", name: "TEEClassroom" },
} as const;

export default defineConfig(({ mode }) => {
  const which =
    mode === "start" ? "start" : mode === "classroom" ? "classroom" : "toddle";
  const { entry, name } = ENTRIES[which];
  return {
    plugins: which === "start" ? [] : [noInnerHtml(), react(), tailwindcss()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir: "build/content",
      emptyOutDir: false,
      cssCodeSplit: false,
      lib: {
        entry: fileURLToPath(new URL(entry, import.meta.url)),
        formats: ["iife"],
        name,
        fileName: () => `${which}.js`,
      },
    },
  };
});
