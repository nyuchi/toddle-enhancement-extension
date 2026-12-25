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
 * Every feature is free from 0.22.0: there is no licence to activate.
 *
 * A fresh profile is a fresh install, so a launch also opens the welcome
 * page (background.js); the first section checks it.
 *
 * Screenshots land in e2e/artifacts/.
 *
 * This file is the runner: it builds the test copy, launches one browser and
 * runs every section below, in order. The checks are one file per feature:
 *
 *   e2e/pages.mjs       the welcome page, the About page and the toolbar menu
 *   e2e/policy.mjs      the modules a school sets by Chrome policy
 *   e2e/flags.mjs       the flag switch: Toddle's top bar, the sidebar's
 *                       reveal, and the update from hide or blur
 *   e2e/home.mjs        teacher names and My classes
 *   e2e/sidebar.mjs     the student sidebar, everywhere it runs
 *   e2e/attendance.mjs  the Attendance dashboard's tabs
 *   e2e/gradebook.mjs   the gradebook's tools, table view and export
 *   e2e/xlsx.mjs        reads back the exported workbook (no extension code)
 *   e2e/network.mjs     the closed loop: every request goes to Toddle
 *   e2e/classroom.mjs   Google Classroom: its script, the Class list button
 *                       and the sidebar on the stand-in Classroom
 *                       (e2e/classroom-standin.mjs), with its own closed loop
 *   e2e/compat.mjs      Toddle compatibility: a changed stand-in Toddle,
 *                       the panel, the report, and sending it
 *   e2e/spacing.mjs     the spacing audit: every surface measured against
 *                       the Mzizi floors and the icon-button standard
 *   e2e/updated.mjs     after an update, an open tab asks for a reload
 *                       (last: it replaces the extension)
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
import * as policy from "./policy.mjs";
import * as flags from "./flags.mjs";
import * as home from "./home.mjs";
import * as sidebar from "./sidebar.mjs";
import * as attendance from "./attendance.mjs";
import * as gradebook from "./gradebook.mjs";
import * as edit from "./edit.mjs";
import * as network from "./network.mjs";
import * as classroom from "./classroom.mjs";
import * as compat from "./compat.mjs";
import * as spacing from "./spacing.mjs";
import * as updated from "./updated.mjs";

/* ------------------------------ the run ------------------------------ */

/* One browser, one profile: each step takes up where the one before left
   it (a switch set, a clock installed), so the order is the run. */
const steps = [
  pages.welcome,
  pages.about,
  pages.settingsShell,
  pages.signup,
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
  gradebook.classList,
  edit.editGrades,
  network.closedLoop,
  /* after the Toddle closed loop: it checks its own requests */
  classroom.classroom,
  compat.toddleChanged,
  policy.modules,
  flags.update,
  /* last: the surfaces no screenshot covers, then the audit's verdict */
  spacing.tour,
  spacing.report,
  /* after everything: it reloads the extension under the run */
  updated.reloadAfterUpdate,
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
