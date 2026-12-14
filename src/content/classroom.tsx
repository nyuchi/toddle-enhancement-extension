/**
 * The extension on a Google Classroom page, in its isolated world.
 * Registered by the worker only once a teacher turns Classroom on
 * (src/background/lms-scripts.ts), at document_idle. Built by
 * vite.content.config.ts (mode "classroom") into build/content/classroom.js.
 *
 * The shared core, unchanged: the switches, the student sidebar (its class
 * lists), and the line after an update. Classroom has no page half, so the
 * sidebar is opened only by the extension's own Class list button
 * (src/lms/classroom-launch.tsx), and its data is Classroom's API, asked
 * through the worker (src/lms/classroom-data.ts).
 */
import { createReveal } from "@/features/flags/reveal";
import { startSidebar } from "@/features/student-sidebar";
import type { PageHalf } from "@/features/student-sidebar/page";
import { installSettings } from "@/lib/settings";
import { provideClassroomData } from "@/lms/classroom";
import { classroomData } from "@/lms/classroom-data";
import { startClassroomLaunch } from "@/lms/classroom-launch";

import { watchForUpdate } from "./updated";

import css from "./toddle.css?inline";

declare global {
  interface Window {
    __TEE_CLASSROOM__?: unknown;
  }
}

/** Classroom has no page half: nothing is said to the page or heard from
    it, and Toddle's chat and popover are not there. */
export const NO_PAGE_HALF: PageHalf = Object.freeze({
  say() {},
  listen() {},
  chat: () => Promise.resolve(false),
  popover: () => Promise.resolve(false),
});

/* Exactly true: an element with this id on the page would otherwise make
   the property truthy (DOM clobbering, which reaches the isolated world). */
if (window.__TEE_CLASSROOM__ !== true) {
  window.__TEE_CLASSROOM__ = true;
  installSettings();
  const data = classroomData();
  provideClassroomData(data);
  const lists = startSidebar(css, NO_PAGE_HALF, createReveal());
  startClassroomLaunch(css, lists, data);
  watchForUpdate(css);
}
