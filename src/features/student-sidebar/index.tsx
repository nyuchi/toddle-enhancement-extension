/**
 * The student sidebar on a Toddle page (ISOLATED world): one panel, the
 * extension's own, in a closed shadow root no page script can reach. A
 * click on a student (any avatar, a profile link, the gradebook's student
 * column, a photo in the class portfolio's list) opens it; the page half
 * (src/page-world/student-sidebar.js) says who, on a private channel. Licensed, with
 * its own switch; the teacher group (TeacherGroup.tsx) is part of it.
 *
 * Whether it runs is the feature registry's decision (shouldRun): the
 * master switch, the sidebar's switch, and the licence, all read here, in
 * the extension's world. The page half is only told the answer.
 */
import { shouldRun, type LicenceState } from "@/features/define";
import {
  DEFAULT_KEY,
  FLAGS_KEY,
  concealedFrom,
  concealingNow,
} from "@/features/flags/concealing";
import type { RevealStore } from "@/features/flags/reveal";
import { feature, pagePath } from "@/features/registry";
import { type Mounted, mountFeature } from "@/runtime/mount";

import { createModel } from "./model";
import type { PageHalf } from "./page";
import { Sidebar } from "./Sidebar";
import sidebarCss from "./sidebar.css?inline";

const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY
/* what a click that opens the panel can be focused back to */
const FOCUSABLE =
  'a,button,[tabindex],[aria-label^="Show profile details for"]';

interface Licence {
  onChange(fn: (s: { ready?: boolean; features?: unknown }) => void): void;
}
interface Settings {
  normalise(stored: unknown): Record<string, boolean>;
}

/** The licence as the registry reads it: the sidebar's feature, from
    src/lib/licence.ts's state. Pure. */
export function licenceFor(s: {
  ready?: boolean;
  features?: unknown;
}): LicenceState {
  if (!s.ready) return "unknown";
  const f = s.features as Record<string, unknown> | undefined;
  return f && f["sidebar"] === true ? "valid" : "none";
}

export function startSidebar(
  css: string,
  page: PageHalf,
  reveal: RevealStore,
): void {
  const model = createModel(page, window.TEE_ROSTER ?? null);
  const me = feature("student-sidebar");
  let mounted: Mounted | null = null;

  /* ---- on or off ---- */
  const S = (window as { TEESettings?: Settings }).TEESettings;
  const L = (window as { TEELicence?: Licence }).TEELicence;
  /* null until the switches are read: off meanwhile */
  let settings: Record<string, boolean> | null = null;
  let licence: LicenceState = "unknown";
  const decide = () =>
    model.setOn(
      !!settings &&
        shouldRun(me, {
          settings,
          licence,
          path: pagePath(window.location.pathname),
        }).run,
    );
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
  L?.onChange((state) => {
    licence = licenceFor(state);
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
}
