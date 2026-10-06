/**
 * The flags feature on a Toddle page (ISOLATED world): the choice, the
 * blurring, and the switch in Toddle's top bar. Free, and answers to the
 * master switch only (its own choice is a separate key, gbxHideFlags).
 * Toddle's own flags and popover are never hidden (blurring.ts).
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
  REVEALED,
  applyClass,
  blurredFrom,
  blurringNow,
  ensureBlurStyle,
  flagAt,
  forgetOldHide,
  mirror,
  tellPage,
} from "./blurring";

const SETTINGS_KEY = "teeSettings"; // src/settings.js KEY
const masterOn = (stored: unknown) =>
  !(
    stored &&
    typeof stored === "object" &&
    (stored as { enabled?: unknown }).enabled === false
  );

/** Toddle's own header icon button, measured, so the switch matches it:
    the same button size, icon size and icon colour (light header or dark).
    Only plausible values are taken; the rest keep the switch's defaults. */
function headerLook(button: Element | null): string {
  if (!button) return "";
  const out: string[] = [];
  const rgb = /^rgba?\([\d.,\s]+\)$/;
  const box = button.getBoundingClientRect();
  const side = Math.round(Math.max(box.width, box.height));
  if (side >= 20 && side <= 64) out.push(`--tee-header-btn:${side}px`);
  const svg = button.querySelector("svg");
  if (svg) {
    const g = svg.getBoundingClientRect();
    const glyph = Math.round(Math.max(g.width, g.height));
    if (glyph >= 12 && glyph <= side) out.push(`--tee-header-glyph:${glyph}px`);
    /* the colour the icon is drawn in: its fill or stroke where Toddle sets
       one, else the colour it inherits */
    const shape = svg.querySelector("path,circle,rect,polygon,line") ?? svg;
    const cs = getComputedStyle(shape);
    const drawn = [cs.fill, cs.stroke, getComputedStyle(svg).color].find(
      (c) => rgb.test(c) && !/,\s*0\)$/.test(c),
    );
    if (drawn) out.push(`--tee-header-icon:${drawn}`);
  } else {
    const c = getComputedStyle(button).color;
    if (rgb.test(c)) out.push(`--tee-header-icon:${c}`);
  }
  return out.join(";");
}

export function startFlags(css: string, icons: IconSource | null = null): void {
  const state = createStore<FlagsState>({ blurred: false, extensionOn: true });
  let mounted: Mounted | null = null;

  function Switch() {
    const s = useStore(state);
    return (
      <FlagsSwitch
        blurred={s.blurred}
        onToggle={() => {
          const blurred = !state.get().blurred;
          state.set((p) => ({ ...p, blurred }));
          mirror(blurred);
          void chrome.storage.local.set({ [FLAGS_KEY]: blurred });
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
    mounted = mountFeature(feature("flags"), Switch, {
      parent: at.group,
      before: at.before,
      css,
      hostStyle:
        "display:flex;align-items:center;flex:0 0 auto;position:relative;z-index:1;" +
        headerLook(at.before ?? at.group.querySelector("button")),
    });
  }

  /* The eye in Toddle's own student popover, while flags are blurred:
     shows one student's flags clearly there only. Toddle draws the popover
     afresh for each student, and the eye goes with it. */
  let eye: { alerts: Element; mounted: Mounted } | null = null;
  function ensureEye() {
    const want = blurringNow(state.get())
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
    applyClass(blurringNow(s));
    if (!last || blurringNow(last) !== blurringNow(s))
      tellPage(
        blurringNow(s),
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
    if (fresh && blurringNow(state.get())) tellPage(true, "grid");
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  function tick() {
    timer = null;
    try {
      ensureSwitch();
      ensureEye();
      checkGrids();
      applyClass(blurringNow(state.get()));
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
      const blurred = blurredFrom(changes[FLAGS_KEY].newValue);
      mirror(blurred);
      state.set((p) => ({ ...p, blurred }));
    }
    const settings = changes[SETTINGS_KEY];
    if (settings)
      state.set((p) => ({ ...p, extensionOn: masterOn(settings.newValue) }));
  });

  /* A flag clicked while blurred stays clear: a person's click on Toddle's
     own flag (which Toddle then acts on as usual). */
  document.addEventListener(
    "click",
    (e) => {
      if (!e.isTrusted || !blurringNow(state.get())) return;
      flagAt(e.target)?.classList.add(REVEALED);
    },
    true,
  );

  /* the old "hide flags" mirror, from before flags were blurred instead */
  forgetOldHide();
  ensureBlurStyle();
  void chrome.storage.local.get([FLAGS_KEY, SETTINGS_KEY]).then((got) => {
    const blurred = blurredFrom(got[FLAGS_KEY]);
    mirror(blurred);
    state.set({ blurred, extensionOn: masterOn(got[SETTINGS_KEY]) });
    /* the first state is always told, changed or not */
    tellPage(blurringNow(state.get()), "state");
    tick();
  });
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}
