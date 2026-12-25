/**
 * The student sidebar on a Toddle page (ISOLATED world): one panel, the
 * extension's own, in a closed shadow root no page script can reach. A
 * click on a student (any avatar, a profile link, the gradebook's student
 * column, a photo in the class portfolio's list) opens it; the page half
 * (src/page-world/student-sidebar.js) says who, on a private channel. Free, with
 * its own switch; the teacher group (TeacherGroup.tsx) is part of it.
 *
 * Whether it runs is the feature registry's decision (shouldRun): the
 * master switch and the sidebar's switch, both read here, in
 * the extension's world. The page half is only told the answer.
 */
import { shouldRun } from "@/features/define";
import {
  DEFAULT_KEY,
  FLAGS_KEY,
  concealedFrom,
  concealingNow,
} from "@/features/flags/concealing";
import type { RevealStore } from "@/features/flags/reveal";
import { feature } from "@/features/registry";
import { currentLms, pagePath } from "@/lms/active";
import type { Person } from "@/lms/data";
import { type Store, createStore } from "@/lib/store";
import { type Mounted, mountFeature } from "@/runtime/mount";

import { createModel, type PanelView } from "./model";
import type { PageHalf } from "./page";
import { Sidebar } from "./Sidebar";
import sidebarCss from "./sidebar.css?inline";

const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY
/* what a click that opens the panel can be focused back to */
const FOCUSABLE =
  'a,button,[tabindex],[aria-label^="Show profile details for"]';

interface Settings {
  normalise(stored: unknown): Record<string, boolean>;
}

/** A class's list in the sidebar, for the extension's other features (the
    gradebook toolbar's Class list, issue 184). */
export interface ClassLists {
  /** The sidebar and its Class lists part are both on. */
  readonly on: Store<boolean>;
  /** The class on its Students tab; the same class again closes it. */
  open(classId: string): void;
  /** A teacher's own class lists (their view's Class lists section); the
      same again closes it. */
  openStaffLists(person: Person): void;
  /** Another feature's panel as the sidebar's view (issue 214); false
      while the sidebar is off (the feature shows its panel its own way). */
  openPanel?(p: Omit<PanelView, "kind">, quiet?: boolean): boolean;
  closePanel?(id: string): void;
}

export function startSidebar(
  css: string,
  page: PageHalf,
  reveal: RevealStore,
): ClassLists {
  /* what this page's LMS answers (src/lms/data.ts) */
  const model = createModel(page, currentLms()?.data() ?? null);
  const me = feature("student-sidebar");
  let mounted: Mounted | null = null;
  const listsOn = createStore(false);

  /* ---- on or off ---- */
  const S = (window as { TEESettings?: Settings }).TEESettings;
  /* null until the switches are read: off meanwhile */
  let settings: Record<string, boolean> | null = null;
  const decide = () => {
    const part = (k: string) => !!settings && settings[k] !== false;
    model.setParts({
      family: part("sidebarFamily"),
      timetable: part("sidebarTimetable"),
      classLists: part("sidebarClassLists"),
      flags: part("sidebarFlags"),
    });
    model.setOn(
      !!settings &&
        shouldRun(me, {
          settings,
          path: pagePath(window.location.pathname),
        }).run,
    );
  };
  const read = (stored: unknown) =>
    (settings = S ? S.normalise(stored) : { enabled: false });
  /* Flags concealed everywhere: from the extension's own storage, as the
     flags feature decides it (concealingNow), not from the class on
     Toddle's <html>, which a page script can change. */
  let flagsStored = false;
  const flags = () =>
    model.setFlagsConcealed(
      concealingNow({
        concealed: flagsStored,
        /* the flag visibility module's own switch too: off, flags are
           Toddle's, shown as Toddle shows them */
        extensionOn:
          !!settings &&
          settings.enabled === true &&
          settings.flagVisibility !== false,
      }),
    );
  void chrome.storage.local
    .get([SETTINGS_KEY, FLAGS_KEY, DEFAULT_KEY])
    .then((got) => {
      read(got[SETTINGS_KEY]);
      flagsStored = concealedFrom(got[FLAGS_KEY], got[DEFAULT_KEY]);
      flags();
      decide();
    });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[FLAGS_KEY] || changes[DEFAULT_KEY])
      void chrome.storage.local.get([FLAGS_KEY, DEFAULT_KEY]).then((got) => {
        flagsStored = concealedFrom(got[FLAGS_KEY], got[DEFAULT_KEY]);
        flags();
      });
    if (!changes[SETTINGS_KEY]) return;
    read(changes[SETTINGS_KEY].newValue);
    flags();
    decide();
  });

  /* ---- where focus goes back to, when the panel closes ---- */
  let pointer: { el: Element; at: number } | null = null;
  document.addEventListener(
    "pointerdown",
    (e) => {
      /* a person's pointer only: a page script cannot choose where focus
         goes back to */
      if (e.isTrusted && e.target instanceof Element)
        pointer = { el: e.target, at: Date.now() };
    },
    true,
  );
  let returnTo: HTMLElement | null = null;
  function whereFrom(): HTMLElement | null {
    const recent =
      pointer && Date.now() - pointer.at < 2000 && pointer.el.isConnected
        ? pointer.el.closest<HTMLElement>(FOCUSABLE)
        : null;
    if (recent) return recent;
    const active = document.activeElement;
    return active instanceof HTMLElement &&
      active !== document.body &&
      !active.closest("[data-tee-feature]")
      ? active
      : null;
  }

  /* ---- the panel follows the state ---- */
  let last = model.state.get();
  model.state.subscribe(() => {
    const s = model.state.get();
    const was = last;
    last = s;
    /* another feature's panel gone: closed, or another view in its place */
    const wasPanel = was.open?.view?.kind === "panel" ? was.open.view : null;
    if (wasPanel && s.open?.key !== was.open?.key)
      try {
        wasPanel.onClose?.(s.open ? "replaced" : "dismissed");
      } catch {
        /* the feature's own; the sidebar carries on */
      }
    const lists = s.on && s.parts.classLists;
    if (listsOn.get() !== lists) listsOn.set(lists);
    /* whose flags Toddle's page shows while concealed: the student open
       here after "Show flags", or no one (the flags feature acts on it) */
    reveal.set(model.flagsRevealed());
    if (!s.on) {
      mounted?.unmount();
      mounted = null;
      return;
    }
    if (s.open && s.open.n !== was.open?.n) {
      /* a new panel (or another student): remember where it came from */
      returnTo = whereFrom() ?? (was.open ? returnTo : null);
      if (!mounted?.host.isConnected) {
        mounted?.unmount();
        mounted = mountFeature(me, () => <Sidebar model={model} />, {
          css: `${css}\n${sidebarCss}`,
        });
      }
    }
    if (was.open && !s.open) {
      /* closed: focus back to where it was opened from, if it was inside */
      const inside = !!mounted?.root.activeElement;
      if (inside && returnTo?.isConnected) returnTo.focus();
      returnTo = null;
    }
  });

  /* ---- the keyboard: Esc goes back to the student, or closes ---- */
  window.addEventListener("keydown", (e) => {
    /* a person's key only: a page script cannot close the panel */
    if (e.isTrusted && e.key === "Escape" && model.state.get().open)
      model.escape();
  });

  /* ---- the page moving on: decided again, and the panel closed ---- */
  /* Toddle is a single-page app: a new address comes without a reload. On
     every move the registry decides again (the admin portal is not one of
     the sidebar's pages), so moving to School setup takes the sidebar down
     and moving back brings it back, with no reload. */
  let path = window.location.pathname;
  let queued = false;
  let asked = 0;
  function check() {
    queued = false;
    if (window.location.pathname !== path) {
      path = window.location.pathname;
      decide();
    }
    const open = model.state.get().open;
    if (!open) return;
    if (window.location.pathname !== open.path) return model.close();
    /* the academic year, Toddle's settings and chat may arrive later */
    if (Date.now() - asked > 1000) {
      asked = Date.now();
      model.refresh();
    }
  }
  const soon = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  };
  new MutationObserver(soon).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  window.addEventListener("popstate", soon);
  /* an address changed with nothing redrawn yet: still noticed */
  setInterval(() => {
    if (window.location.pathname !== path) soon();
  }, 1000);

  return {
    on: listsOn,
    open: (classId) => model.openClassList(classId),
    openStaffLists: (person) => model.openStaffLists(person),
    openPanel: (p, quiet) => model.openPanel(p, quiet),
    closePanel: (id) => model.closePanel(id),
  };
}
