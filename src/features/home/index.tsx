/**
 * Toddle's home page (and a student's profile), in the extension's world:
 * My classes and the primary teacher names, started together because they
 * share what they read. Each looks at the page at most once a frame, after
 * Toddle changes it, after the switches or the licence change, and after
 * the course list service (src/toddle/home/service.ts) learns something new
 * from Toddle's course list.
 */
import { myClasses } from "@/features/my-classes";
import { teacherNames } from "@/features/teacher-names";
import { log } from "@/lib/observability";
import { createStore } from "@/lib/store";
import { noteContract } from "@/toddle/compat/record";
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

  /* Toddle compatibility: the home page's own course list, with the
     fields the extension adds, while My classes or teacher names extend it
     (src/toddle/home/service.ts). A list that came but gave no class its
     staff, while the page shows classes, is a list Toddle changed. */
  let lastFeed = 0;
  function checkFeed() {
    const st = page.get();
    const sw = env.context.get().settings as Record<string, unknown> | null;
    if (!st.feedAt || st.feedAt === lastFeed || !sw || sw["enabled"] === false)
      return;
    if (sw["myClasses"] === false && sw["teacherNames"] === false) return;
    const rows = document.querySelectorAll(
      '[data-test-id^="course-feed-table-class-"]',
    ).length;
    if (!rows) return;
    lastFeed = st.feedAt;
    noteContract(
      "home.graphql.getCoursesFeed",
      st.teachers.size ? "ok" : "changed",
      { classes: st.teachers.size, rows },
    );
  }

  let queued = false;
  function scan() {
    queued = false;
    try {
      checkFeed();
    } catch {
      /* a check never stops the features */
    }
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
