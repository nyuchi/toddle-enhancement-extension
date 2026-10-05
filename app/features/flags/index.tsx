/**
 * The flags feature on a Toddle page (ISOLATED world): the choice, the
 * hiding, and the switch in Toddle's top bar. Free, and answers to the
 * master switch only (its own choice is a separate key, gbxHideFlags).
 */
import { feature } from "@/features/registry";
import { createStore, useStore } from "@/lib/store";
import { type Mounted, mountFeature } from "@/runtime/mount";
import type { IconSource } from "@/toddle/icons";

import eyeCss from "./eye.css?inline";
import { FlagsSwitch } from "./FlagsSwitch";
import { placeInHeader } from "./header";
import { POPOVER_ALERTS, PopoverEye } from "./PopoverEye";
import {
  FLAGS_KEY,
  type FlagsState,
  applyClass,
  ensureHideStyle,
  hiddenFrom,
  hidingNow,
  mirror,
  tellPage,
} from "./hiding";

const SETTINGS_KEY = "teeSettings"; // src/settings.js KEY
const masterOn = (stored: unknown) =>
  !(
    stored &&
    typeof stored === "object" &&
    (stored as { enabled?: unknown }).enabled === false
  );

export function startFlags(css: string, icons: IconSource | null = null): void {
  const state = createStore<FlagsState>({ hidden: false, extensionOn: true });
  let mounted: Mounted | null = null;

  function Switch() {
    const s = useStore(state);
    return (
      <FlagsSwitch
        hidden={s.hidden}
        onToggle={() => {
          const hidden = !state.get().hidden;
          state.set((p) => ({ ...p, hidden }));
          mirror(hidden);
          void chrome.storage.local.set({ [FLAGS_KEY]: hidden });
        }}
      />
    );
  }

  /* The switch in Toddle's header, kept there through Toddle's re-renders;
     none while the extension is off ("off" leaves no trace of us). */
  function ensureSwitch() {
    if (!state.get().extensionOn) {
      mounted?.unmount();
      mounted = null;
      return;
    }
    const at = placeInHeader();
    if (!at) return;
    const host = mounted?.host;
    if (
      host?.isConnected &&
      host.parentElement === at.group &&
      (at.before ? host.nextElementSibling === at.before : true)
    )
      return;
    mounted?.unmount();
    /* the colour Toddle draws its own header icons in, light header or dark */
    const icon = at.before?.querySelector("svg") ?? at.before ?? at.group;
    const colour = getComputedStyle(icon).color;
    mounted = mountFeature(feature("flags"), Switch, {
      parent: at.group,
      before: at.before,
      css,
      hostStyle:
        "display:flex;align-items:center;flex:0 0 auto;" +
        (/^rgba?\([\d.,\s]+\)$/.test(colour)
          ? `--tee-header-icon:${colour}`
          : ""),
    });
  }

  /* The eye in Toddle's own student popover, while flags are hidden: shows
     one student's flags there only. Toddle draws the popover afresh for
     each student, and the eye goes with it. */
  let eye: { alerts: Element; mounted: Mounted } | null = null;
  function ensureEye() {
    const want = hidingNow(state.get())
      ? document.querySelector(POPOVER_ALERTS)
      : null;
    if (eye && (eye.alerts !== want || !eye.mounted.host.isConnected)) {
      eye.mounted.unmount();
      eye = null;
    }
    if (!want?.parentElement || eye) return;
    const alerts = want;
    eye = {
      alerts,
      mounted: mountFeature(
        feature("flags"),
        () => <PopoverEye alerts={alerts} icons={icons} />,
        {
          parent: alerts.parentElement!,
          before: alerts,
          css: `${css}\n${eyeCss}`,
        },
      ),
    };
  }

  /* Everything follows the state: the class on <html>, the page world's
     canvas grids, the switch. */
  let last: FlagsState | null = null;
  state.subscribe(() => {
    const s = state.get();
    applyClass(hidingNow(s));
    if (!last || hidingNow(last) !== hidingNow(s))
      tellPage(
        hidingNow(s),
        last && last.extensionOn !== s.extensionOn ? "master" : "state",
      );
    last = s;
    ensureSwitch();
    ensureEye();
  });

  /* Canvas grids appearing later are told the state again. */
  let grids: Element[] = [];
  function checkGrids() {
    const now = [...document.querySelectorAll(".dvn-scroller")];
    const fresh = now.some((g) => !grids.includes(g));
    grids = now;
    if (fresh && hidingNow(state.get())) tellPage(true, "grid");
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  function tick() {
    timer = null;
    try {
      ensureSwitch();
      ensureEye();
      checkGrids();
      applyClass(hidingNow(state.get()));
    } catch {
      /* Toddle mid-render: the next mutation tries again */
    }
  }
  const schedule = () => {
    timer ??= setTimeout(tick, 150);
  };

  /* No reply to a request for the state: nothing on the page can make
     this send its message (and the secret in it) on demand. flags-page.js
     starts first and is told on every change and every new grid. */

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[FLAGS_KEY]) {
      const hidden = hiddenFrom(changes[FLAGS_KEY].newValue);
      mirror(hidden);
      state.set((p) => ({ ...p, hidden }));
    }
    const settings = changes[SETTINGS_KEY];
    if (settings)
      state.set((p) => ({ ...p, extensionOn: masterOn(settings.newValue) }));
  });

  ensureHideStyle();
  void chrome.storage.local.get([FLAGS_KEY, SETTINGS_KEY]).then((got) => {
    const hidden = hiddenFrom(got[FLAGS_KEY]);
    mirror(hidden);
    state.set({ hidden, extensionOn: masterOn(got[SETTINGS_KEY]) });
    /* the first state is always told, changed or not */
    tellPage(hidingNow(state.get()), "state");
    tick();
  });
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}
