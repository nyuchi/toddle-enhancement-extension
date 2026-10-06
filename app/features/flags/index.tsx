/**
 * The flags feature on a Toddle page (ISOLATED world): flag visibility,
 * the concealing, the one reveal, and the switch in Toddle's top bar.
 * Free, and answers to the master switch only (its own choice is a
 * separate key, gbxHideFlags). Toddle's own flags and popover are never
 * hidden or changed (concealing.ts); while flags are shown, nothing of
 * ours touches them.
 */
import { feature } from "@/features/registry";
import { createStore, useStore } from "@/lib/store";
import { type Mounted, mountFeature } from "@/runtime/mount";

import { FlagsSwitch } from "./FlagsSwitch";
import { placeInHeader } from "./header";
import {
  FLAGS_KEY,
  type FlagsState,
  applyClass,
  concealedFrom,
  concealingNow,
  ensureConcealStyle,
  forgetOldHide,
  mirror,
  tellPage,
} from "./concealing";
import { type RevealStore, newToken, revealRule, revealable } from "./reveal";

/** The sidebar's page half, as far as flags need it: told whose flags to
    mark for a reveal, on its private port (src/student-sidebar.js). */
export interface FlagsPage {
  say(msg: { t: "flags"; id: string | null; token: string }): void;
}

const SETTINGS_KEY = "teeSettings"; // src/settings.js KEY
const REVEAL_STYLE_ID = "tee-flags-reveal-style";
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

export function startFlags(
  css: string,
  page: FlagsPage | null,
  reveal: RevealStore,
): void {
  const state = createStore<FlagsState>({
    concealed: false,
    extensionOn: true,
  });
  let mounted: Mounted | null = null;

  function Switch() {
    const s = useStore(state);
    return (
      <FlagsSwitch
        shown={!s.concealed}
        onToggle={() => {
          const concealed = !state.get().concealed;
          state.set((p) => ({ ...p, concealed }));
          mirror(concealed);
          void chrome.storage.local.set({ [FLAGS_KEY]: concealed });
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

  /* ---- the one reveal: the sidebar's student, while concealed ---- */
  /* Whose flags are shown in Toddle's page now: the sidebar's reveal, only
     while flags are concealed (shown, there is nothing to reveal). */
  const revealNow = () => {
    const id = reveal.get();
    return concealingNow(state.get()) && revealable(id) ? id : null;
  };
  let shownFor: string | null = null;
  let token = "";
  function revealStyle(rule: string) {
    let el = document.getElementById(REVEAL_STYLE_ID);
    if (!rule) return el?.remove();
    if (!el) {
      el = document.createElement("style");
      el.id = REVEAL_STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = rule;
  }
  /* A new reveal (or its end): a fresh token, the rule for it alone, and
     the canvas told. Then the page half marks that student's flags, now
     and on every change to the page while the reveal lasts. */
  function followReveal() {
    const id = revealNow();
    if (id !== shownFor) {
      const ended = shownFor !== null;
      shownFor = id;
      token = id ? newToken() : "";
      revealStyle(token ? revealRule(token) : "");
      tellPage(concealingNow(state.get()), "reveal", id);
      if (!id && ended) page?.say({ t: "flags", id: null, token: "" });
    }
    if (shownFor) page?.say({ t: "flags", id: shownFor, token });
  }
  reveal.subscribe(followReveal);

  /* Everything follows the state: the class on <html>, the page world's
     canvas grids, the switch, the reveal. */
  let last: FlagsState | null = null;
  state.subscribe(() => {
    const s = state.get();
    const now = concealingNow(s);
    if (now) ensureConcealStyle();
    applyClass(now);
    if (!last || concealingNow(last) !== now)
      tellPage(
        now,
        last && last.extensionOn !== s.extensionOn ? "master" : "state",
        now ? revealNow() : null,
      );
    last = s;
    ensureSwitch();
    followReveal();
  });

  /* Canvas grids appearing later are told the state again. */
  let grids: Element[] = [];
  function checkGrids() {
    const now = [...document.querySelectorAll(".dvn-scroller")];
    const fresh = now.some((g) => !grids.includes(g));
    grids = now;
    if (fresh && concealingNow(state.get()))
      tellPage(true, "grid", revealNow());
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  function tick() {
    timer = null;
    try {
      ensureSwitch();
      checkGrids();
      applyClass(concealingNow(state.get()));
      /* Toddle drew something: a revealed student's flags there too */
      if (shownFor) followReveal();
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
      const concealed = concealedFrom(changes[FLAGS_KEY].newValue);
      mirror(concealed);
      state.set((p) => ({ ...p, concealed }));
    }
    const settings = changes[SETTINGS_KEY];
    if (settings)
      state.set((p) => ({ ...p, extensionOn: masterOn(settings.newValue) }));
  });

  /* the old "hide flags" mirror, from before flags were concealed */
  forgetOldHide();
  void chrome.storage.local.get([FLAGS_KEY, SETTINGS_KEY]).then((got) => {
    const concealed = concealedFrom(got[FLAGS_KEY]);
    mirror(concealed);
    state.set({ concealed, extensionOn: masterOn(got[SETTINGS_KEY]) });
    /* the first state is always told, changed or not */
    tellPage(concealingNow(state.get()), "state", revealNow());
    tick();
  });
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}
