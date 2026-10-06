/**
 * Toddle's home page (and a student's profile), in the extension's world:
 * My classes and the primary teacher names, started together because they
 * share what they read. Each looks at the page at most once a frame, after
 * Toddle changes it, after the switches or the licence change, and after
 * the course list service (app/toddle/home/service.ts) learns something new
 * from Toddle's course list.
 */
import { myClasses } from "@/features/my-classes";
import { teacherNames } from "@/features/teacher-names";
import { log } from "@/lib/observability";
import { createStore } from "@/lib/store";
import {
  EMPTY_STATE,
  type PageState,
  connectPageHalf,
} from "@/toddle/home/page-half";

import { homeContext } from "./context";
import type { HomeEnv, HomePart } from "./env";

export function startHome(css: string): void {
  const page = createStore<PageState>(EMPTY_STATE);
  const env: HomeEnv = {
    css,
    context: homeContext(),
    page,
    half: connectPageHalf((s) => page.set(s)),
  };
  const parts: HomePart[] = [myClasses(env), teacherNames(env)];

  let queued = false;
  function scan() {
    queued = false;
    for (const part of parts) {
      try {
        part.scan();
      } catch (error) {
        /* Toddle mid-render, most likely: the next change tries again */
        log.warn("home page scan failed", {
          module: "home",
          error: error instanceof Error ? error : new Error(String(error)),
        });
      }
    }
  }
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(scan);
  };

  env.context.subscribe(schedule);
  page.subscribe(schedule);
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  schedule();
}
