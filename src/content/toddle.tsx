/**
 * The extension on a Toddle page, in its isolated world: every feature
 * rebuilt so far (docs/rebuild-plan.md), each in its own closed shadow
 * root, each from one place. Built by vite.content.config.ts into
 * build/content/toddle.js, injected by the manifest at document_idle.
 */
/* the roster (TEE_ROSTER), in this world: before any feature asks it */
import "@/toddle/roster.js";
import { startAttendanceExcusals } from "@/features/attendance-excusals";
import { startAttendanceNow } from "@/features/attendance-now";
import { followSwitches } from "@/features/attendance-now/switches";
import { startFlags } from "@/features/flags";
import { createReveal } from "@/features/flags/reveal";
import { startHome } from "@/features/home";
import { startGradebook } from "@/features/gradebook";
import { startSidebar } from "@/features/student-sidebar";
import { pageHalf } from "@/features/student-sidebar/page";
import { pageChannel } from "@/toddle/attendance/page-channel";
import { canvasFlags } from "@/toddle/flags/page-channel";

import { TODDLE } from "@/lms/toddle";
import { startSelfChecks } from "@/toddle/compat/selfcheck";

import { watchForUpdate } from "./updated";

import css from "./toddle.css?inline";

declare global {
  interface Window {
    __TEE_TODDLE__?: unknown;
  }
}

/* Exactly true: an element with this id on Toddle's page would otherwise
   make the window property truthy (DOM clobbering, which reaches the
   isolated world) and stop every feature here from starting. */
if (window.__TEE_TODDLE__ !== true) {
  window.__TEE_TODDLE__ = true;
  /* Toddle compatibility checks of no one feature's (the licence's) */
  /* the Attendance dashboard's private channel to its page-world half
     (src/page-world/attendance-page.js): one, shared by its two features and the
     sidebar's "Now" */
  const attendance = pageChannel();
  /* the private channel to the page half (src/content/channels.ts): who a
     click is about, Toddle's icons, and whose flags to mark; with the
     student's "Now" on the dashboard, from the attendance channel */
  const page = pageHalf(undefined, (id) => attendance.nowFor(id));
  /* whose flags the sidebar shows while flags are concealed: set by the
     sidebar alone, on a person's click; in this world's memory only */
  const reveal = createReveal();
  /* the canvas half of flags (src/page-world/flags-page.js), on its private channel */
  startFlags(css, page, reveal, canvasFlags());
  const classLists = startSidebar(css, page, reveal);
  startHome(css);
  /* the toolbar's Class list opens the sidebar on the class (issue 184) */
  startGradebook(css, undefined, classLists);
  /* what it is told is on: it decides nothing itself */
  followSwitches(attendance);
  startAttendanceNow(css, attendance);
  startAttendanceExcusals(css, attendance);
  /* once Chrome replaces this copy (an update), a line asks for a reload
     instead of a toolbar that does nothing (./updated.tsx, issue 186) */
  watchForUpdate(css);
  /* the compatibility checks that run by themselves, at most every few
     hours (src/toddle/compat/selfcheck.ts, issue 201) */
  startSelfChecks(() => TODDLE.data());
}
