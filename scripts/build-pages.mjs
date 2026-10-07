#!/usr/bin/env node
/* Build src/ (all but src/page-world) into build/ (scripts/lib/pages.mjs): the pages, and the script
   that runs on Toddle. `npm test` runs it first, so the manifest's checks
   and the tests read what will ship. */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPages } from "./lib/pages.mjs";

buildPages(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
