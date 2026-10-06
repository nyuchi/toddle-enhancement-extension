/**
 * Primary teacher names (ISOLATED world): beside every class on Toddle's
 * home page, and beside each of a student's classes on their profile.
 * Licensed, with its own switch (teacherNames); off while the licence is
 * unknown, and off with the master switch.
 *
 * Each name is its own small mount, in a closed shadow root inside Toddle's
 * row, so a page script can neither read it nor change it. The names come
 * from the page half (src/courses-page.js): the home page's from Toddle's
 * own course list, a profile's from the roster, asked for once per class.
 */
import { shouldRun } from "@/features/define";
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

  function show(home: Element, text: string): Shown {
    const store = createStore(text);
    function Name() {
      return <TeacherName text={useStore(store)} />;
    }
    const mounted = mountFeature(feature("teacher-names"), Name, {
      parent: home,
      css: env.css,
      inline: true,
    });
    return { mounted, text: store };
  }

  function scan() {
    const half = env.half;
    if (!half || !shouldRun(feature("teacher-names"), env.context.get()).run) {
      clear();
      return;
    }
    const { teachers } = env.page.get();
    const live = new Set<Element>();
    const missing: string[] = [];
    for (const { id, row, home, profile } of classRows()) {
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
      else shown.set(row, show(home, text));
    }
    for (const row of shown.keys()) if (!live.has(row)) drop(row);
    if (missing.length) {
      missing.forEach((id) => asked.add(id));
      half.classTeachers(missing);
    }
  }

  return { scan, clear };
}
