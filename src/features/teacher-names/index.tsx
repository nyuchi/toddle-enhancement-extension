/**
 * Primary teacher names (ISOLATED world): beside every class on Toddle's
 * home page, and beside each of a student's classes on their profile.
 * Free, with its own switch (teacherNames), and off with the master
 * switch.
 *
 * Each name is its own small mount, in a closed shadow root inside Toddle's
 * row: a page script cannot reach inside it (it can only remove the host,
 * as it can anything on Toddle's page). The names come from the course list
 * service (src/toddle/home/service.ts): the home page's from Toddle's own
 * course list, handed over by the page half (src/page-world/courses-page.js), a
 * profile's from the roster in this world, asked for once per class. The
 * page half runs in Toddle's own world, where a script that was there
 * before it (SECURITY.md, "The honest limit") could make a name wrong; so
 * what it says is checked for shape (src/toddle/home/feed.ts) and only ever
 * shown as text.
 */
import { runs } from "@/features/home/context";
import type { HomeEnv, HomePart } from "@/features/home/env";
import { feature } from "@/features/registry";
import { createStore, type Store, useStore } from "@/lib/store";
import { type Mounted, mountFeature } from "@/runtime/mount";
import { classRows } from "@/toddle/home/selectors";

import { TeacherName } from "./TeacherName";

interface Shown {
  readonly mounted: Mounted;
  readonly text: Store<string>;
}

export function teacherNames(env: HomeEnv): HomePart & { clear(): void } {
  const shown = new Map<Element, Shown>();
  const asked = new Set<string>();

  function drop(row: Element) {
    shown.get(row)?.mounted.unmount();
    shown.delete(row);
  }
  function clear() {
    for (const row of shown.keys()) drop(row);
  }

  function show(
    home: Element,
    before: Element | null,
    profile: boolean,
    text: string,
  ): Shown {
    const store = createStore(text);
    function Name() {
      return <TeacherName text={useStore(store)} />;
    }
    const mounted = mountFeature(feature("teacher-names"), Name, {
      parent: home,
      before,
      css: env.css,
      /* on a profile, in the line of the class title; on the home page, at
         the end of the row: pushed to the far side of Toddle's flex row */
      ...(profile
        ? { inline: true }
        : {
            hostStyle:
              "display:inline-flex;align-items:center;margin-inline-start:auto;padding-inline:8px;",
          }),
    });
    return { mounted, text: store };
  }

  function scan() {
    const half = env.half;
    if (!half || !runs(feature("teacher-names"), env.context.get())) {
      clear();
      return;
    }
    const { teachers } = env.page.get();
    /* its two parts, each with a switch of its own: the home page's rows
       (teacherNamesHome) and a student profile's classes
       (teacherNamesProfile) */
    const settings = env.context.get().settings;
    const partOn = (k: string) =>
      !!settings && (settings as Record<string, unknown>)[k] !== false;
    const homeOn = partOn("teacherNamesHome");
    const profileOn = partOn("teacherNamesProfile");
    const live = new Set<Element>();
    const missing: string[] = [];
    for (const { id, row, home, before, profile } of classRows()) {
      if (!(profile ? profileOn : homeOn)) {
        drop(row);
        continue;
      }
      const info = teachers.get(id);
      if (!info && profile && !asked.has(id)) missing.push(id);
      const text = info?.primary ?? "";
      const cur = shown.get(row);
      /* Toddle re-drew the row (or moved our host out of it): start again */
      if (cur && cur.mounted.host.parentElement !== home) drop(row);
      if (!text) {
        drop(row);
        continue;
      }
      live.add(row);
      const now = shown.get(row);
      if (now) now.text.set(text);
      else shown.set(row, show(home, before, profile, text));
    }
    for (const row of shown.keys()) if (!live.has(row)) drop(row);
    /* every id is sent (page-half.ts batches them, MAX_ASK at a time, to
       the roster), so every id is asked */
    if (missing.length) {
      missing.forEach((id) => asked.add(id));
      half.classTeachers(missing);
    }
  }

  return { scan, clear };
}
