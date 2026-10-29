#!/usr/bin/env node
/**
 * End-to-end: the built extension, loaded into Chromium, driven on the
 * stand-in Toddle (e2e/toddle.mjs). Every check is something a teacher would
 * see or do. Every network request the browser makes is recorded, and the
 * run fails if any goes anywhere but Toddle.
 *
 *   npm run e2e              # needs: npx playwright install chromium
 *   E2E_HEADED=1 npm run e2e # watch it
 *
 * Licensed features need a licence. The production signing key never comes
 * near a test: this builds a copy of the extension whose public key is a
 * throwaway one made here, and activates a key signed with its pair through
 * the real options page.
 *
 * A fresh profile is a fresh install, so a launch also opens the welcome
 * page (background.js); the first section checks it.
 *
 * Screenshots land in e2e/artifacts/.
 *
 * This file is the runner: it builds the test copy, launches one browser and
 * runs every section below, in order. The checks are one file per feature:
 *
 *   e2e/pages.mjs       the welcome page and the toolbar menu
 *   e2e/licences.mjs    activating a licence; a person's or a school's,
 *                       revoked keys, the key set by Chrome policy, and
 *                       what works without one
 *   e2e/flags.mjs       the flag switch: Toddle's top bar, the sidebar's
 *                       reveal, and the update from hide or blur
 *   e2e/home.mjs        teacher names and My classes
 *   e2e/sidebar.mjs     the student sidebar, everywhere it runs
 *   e2e/attendance.mjs  the Attendance dashboard's tabs
 *   e2e/gradebook.mjs   the gradebook's tools, table view and export
 *   e2e/xlsx.mjs        reads back the exported workbook (no extension code)
 *   e2e/network.mjs     the closed loop: every request goes to Toddle
 *   e2e/compat.mjs      Toddle compatibility: a changed stand-in Toddle,
 *                       the panel, the report, and sending it
 *
 * and e2e/harness.mjs holds what they share: the clock, check(), the test
 * build, the browser with its network record, and the helpers. A new check
 * goes in its feature's file; a new section is a function there, added to
 * `steps` below where it should run.
 */

import { rmSync } from "node:fs";
import {
  buildExtension,
  extensionId,
  launch,
  results,
  useRun,
} from "./harness.mjs";
import * as pages from "./pages.mjs";
import * as licences from "./licences.mjs";
import * as flags from "./flags.mjs";
import * as home from "./home.mjs";
import * as sidebar from "./sidebar.mjs";
import * as attendance from "./attendance.mjs";
import * as gradebook from "./gradebook.mjs";
import * as network from "./network.mjs";
import * as compat from "./compat.mjs";

/* ------------------------------ the run ------------------------------ */

/* One browser, one profile: each step takes up where the one before left
   it (a licence activated, a clock installed), so the order is the run. */
const steps = [
  pages.welcome,
  licences.activate,
  pages.menu,
  flags.topBarSwitch,
  home.home,
  sidebar.classAttendance,
  attendance.withoutIcons,
  attendance.studentsTab,
  attendance.yearGroup,
  attendance.excusals,
  sidebar.classNow,
  sidebar.teachers,
  sidebar.studentNow,
  flags.inSidebar,
  sidebar.timetable,
  sidebar.fromAnywhere,
  sidebar.everywhere,
  sidebar.adminPortal,
  sidebar.studentProfile,
  gradebook.oneTool,
  gradebook.tableView,
  network.closedLoop,
  compat.toddleChanged,
  licences.personOrSchool,
  licences.fromPolicy,
  licences.without,
  flags.update,
];

const ext = buildExtension();
const id = extensionId(ext);
const { ctx, profile } = await launch(ext);
useRun(ctx, id);
let failedHard = null;

try {
  for (const step of steps) await step({ ctx, id, ext, profile });
} catch (e) {
  failedHard = e;
  console.error("\n✖ the run stopped:", e.message);
} finally {
  await ctx.close();
  rmSync(profile, { recursive: true, force: true });
  rmSync(ext, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok);
console.log(
  `\n${results.length - failed.length} of ${results.length} checks passed${failedHard ? " (run stopped early)" : ""}. Screenshots: e2e/artifacts/`,
);
/* In CI, each failure as an annotation on the run, so it can be read
   without the job's log. */
if (process.env.GITHUB_ACTIONS === "true") {
  const one = (t) =>
    String(t)
      .replace(/[\r\n%]/g, " ")
      .slice(0, 900);
  for (const r of failed)
    console.log(
      `::error title=e2e::${one(`${r.section}: ${r.name}${r.detail !== undefined ? ` (got ${JSON.stringify(r.detail)})` : ""}`)}`,
    );
  if (failedHard)
    console.log(`::error title=e2e stopped::${one(failedHard.message)}`);
}
if (failed.length || failedHard) process.exit(1);
