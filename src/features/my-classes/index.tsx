/**
 * My classes (ISOLATED world): a third view in the Courses section of
 * Toddle's home page filter (All courses, My courses, My classes: only the
 * classes you teach, and only the courses that still have one of them), and
 * a tag by the section's heading while it is applied. Free, with its own
 * switch (myClasses), off with the master switch.
 *
 * The list itself is narrowed by the extension's course list service
 * (src/toddle/home/feed.ts, in build/content/start.js) as Toddle's own
 * request comes back through the page half (src/page-world/courses-page.js), so
 * Toddle renders an ordinary table. Here: the option, what it shows as
 * chosen, Apply and Cancel, and asking for the list again when nothing of
 * Toddle's changed.
 *
 * The option is offered only where it can mean something: in a school
 * where the teacher is on at least one class (Toddle's own My courses
 * follows the same rule). An option that can only ever return an empty list
 * is a dead end that makes the home page look broken.
 */
import { runs } from "@/features/home/context";
import type { HomeEnv, HomePart } from "@/features/home/env";
import { feature } from "@/features/registry";
import { log } from "@/lib/observability";
import { createStore, useStore } from "@/lib/store";
import { type Mounted, mountFeature } from "@/runtime/mount";
import {
  ALL_COURSES,
  CLASS_PREFIX,
  courseFilter,
  coursesHeading,
  popupButton,
  toddleRadios,
} from "@/toddle/home/selectors";

import { applied, choose, chosen } from "./choice";
import { MyClassesOption } from "./MyClassesOption";
import { ViewBadge } from "./ViewBadge";

interface View {
  /** What the open popup will apply: true, false, or null (untouched). */
  pending: boolean | null;
  /** The teacher's stored choice. */
  chosen: boolean;
  /** Since when the list is loading again after Apply, and to what; null
      once it has come (or never was). */
  loading: { since: number; to: boolean } | null;
}

/** How long the loading tag waits for the list before it gives up. */
export const LOADING_FOR_MS = 20000;

export function myClasses(env: HomeEnv): HomePart {
  const view = createStore<View>({
    pending: null,
    chosen: chosen(),
    loading: null,
  });
  let option: Mounted | null = null;
  let badge: Mounted | null = null;
  let selfClick = false; // our own click on Toddle's All courses
  const delegated = new WeakSet<Element>();
  const hooked = new WeakSet<Element>();

  const running = () =>
    !!env.half && runs(feature("my-classes"), env.context.get());
  const isApplied = () =>
    applied({
      running: running(),
      haveMine: env.page.get().haveMine,
      chosen: view.get().chosen,
    });
  const setPending = (pending: boolean | null) =>
    view.set((v) => (v.pending === pending ? v : { ...v, pending }));

  /* What the open popup shows as chosen: what was clicked (pending), else
     what is stored. Toddle's radios are React's: React sets their `checked`
     again when it re-renders, so this is done again on every scan while
     the popup is open. With My classes chosen, it alone shows checked. */
  function paint() {
    const f = courseFilter();
    if (!f) return;
    const v = view.get();
    if (!(v.pending ?? v.chosen)) return;
    for (const input of toddleRadios(f.group))
      if (input.checked) input.checked = false;
  }

  /* Ours chosen in the popup. Toddle asks for every course for All
     courses, so its own filter is moved there; the page half then narrows
     the list. */
  function onChoose() {
    setPending(true);
    const f = courseFilter();
    const all = f?.group.querySelector<HTMLElement>(ALL_COURSES);
    const allInput = all?.querySelector("input");
    if (all && allInput && !allInput.checked) {
      selfClick = true;
      try {
        all.click();
      } finally {
        selfClick = false;
      }
    }
    setTimeout(paint, 0);
  }

  function Badge() {
    const v = useStore(view);
    return <ViewBadge loading={v.loading ? v.loading.to : null} />;
  }

  function Option() {
    const v = useStore(view);
    return (
      <MyClassesOption checked={v.pending ?? v.chosen} onChoose={onChoose} />
    );
  }

  /* One listener on Toddle's radio group (React may replace the radios in
     it): one of Toddle's own options chosen takes ours off. A click on ours
     reaches here as a click on its host, and is ours to handle. A person's
     click only: a page script's click() changes nothing of ours. Chrome
     hands a label's click on to its radio as a trusted click even when a
     script clicked the label, so the radio's click that follows a
     scripted one on its option, in the same task, is the script's too.
     (Our own click on All courses, in onChoose, is skipped by selfClick.) */
  let scripted: Element | null = null;
  function onGroupClick(e: Event) {
    if (selfClick) return;
    const t = e.target;
    if (!(t instanceof Element) || t.closest("[data-tee-feature]")) return;
    const option = t.closest('[data-test-id$="-radio-button"]');
    if (!option) return;
    if (!e.isTrusted) {
      scripted = option;
      setTimeout(() => {
        if (scripted === option) scripted = null;
      }, 0);
      return;
    }
    if (scripted === option) return;
    setPending(false);
    setTimeout(paint, 0);
  }

  function onApply(group: Element) {
    const pending = view.get().pending;
    if (pending === null) return;
    const was = isApplied();
    choose(pending);
    view.set((v) => ({ ...v, pending: null, chosen: pending }));
    markHeading();
    if (was === pending) return;
    /* Toddle loads the list again when its own filter changed. Between All
       courses and My classes nothing changed that Toddle knows of: the page
       half asks Toddle's client for it (or reloads, without one). */
    const since = Date.now();
    view.set((v) => ({ ...v, loading: { since, to: pending } }));
    markHeading();
    setTimeout(() => env.half?.refetch(since), 100);
    setTimeout(() => doneLoading(since), LOADING_FOR_MS);
    /* Toddle leaves its popup open when nothing of its own changed: close
       it as its Cancel does (Toddle's state is already applied). */
    const open = () =>
      group.isConnected && !!(group as HTMLElement).offsetParent;
    /* Toddle's own Apply has run by the next task: if it closed the popup,
       it is not ours to touch again (a teacher may reopen it at once) */
    setTimeout(() => {
      if (!open()) return;
      setTimeout(() => {
        if (open()) popupButton(group, "Cancel")?.click();
      }, 150);
    }, 0);
  }

  function offer() {
    const f = courseFilter();
    if (!f) return;
    if (option?.host.parentElement !== f.list) {
      option?.unmount();
      option = mountFeature(feature("my-classes"), Option, {
        parent: f.list,
        css: env.css,
      });
      /* spaced like Toddle's own options: their wrapper's class */
      option.host.className = f.item.className;
    }
    if (!delegated.has(f.group)) {
      delegated.add(f.group);
      f.group.addEventListener("click", onGroupClick, true);
    }
    const apply = popupButton(f.group, "Apply");
    if (apply && !hooked.has(apply)) {
      hooked.add(apply);
      const group = f.group;
      /* a person's click on Apply only: a page script's click() does not
         store a choice or ask for the list again */
      apply.addEventListener(
        "click",
        (e) => {
          if (selfClick || !e.isTrusted) return;
          onApply(group);
        },
        true,
      );
    }
    paint();
  }

  function withdraw() {
    option?.unmount();
    option = null;
  }

  /* The list came (or the wait gave up): the tag says what is applied. */
  function doneLoading(since: number) {
    const l = view.get().loading;
    if (!l || l.since !== since) return;
    view.set((v) => ({ ...v, loading: null }));
    const took = Date.now() - since;
    const came = env.page.get().feedAt >= since;
    log.info(
      came
        ? `course list ${l.to ? "narrowed" : "back in full"} in ${took}ms`
        : `course list did not come within ${LOADING_FOR_MS}ms`,
      { module: "my-classes" },
    );
    markHeading();
  }

  function markHeading() {
    const shown = isApplied() || view.get().loading !== null;
    const heading = shown ? coursesHeading() : null;
    if (!heading) {
      if (!shown) {
        badge?.unmount();
        badge = null;
      }
      return;
    }
    if (badge?.host.parentElement === heading) return;
    badge?.unmount();
    badge = mountFeature(feature("my-classes"), Badge, {
      parent: heading,
      css: env.css,
      inline: true,
    });
  }

  function scan() {
    const l = view.get().loading;
    if (l && env.page.get().feedAt >= l.since) doneLoading(l.since);
    const stored = chosen();
    view.set((v) => (v.chosen === stored ? v : { ...v, chosen: stored }));
    const f = courseFilter();
    if (f && running() && env.page.get().haveMine) offer();
    else withdraw();
    /* closed (gone, or hidden) without Apply: nothing pending */
    if (!f?.open) setPending(null);
    if (badge || document.querySelector(`[data-test-id^="${CLASS_PREFIX}"]`))
      markHeading();
  }

  return { scan };
}
