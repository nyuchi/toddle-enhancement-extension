/**
 * The flags feature on a Toddle page (ISOLATED world): flag visibility,
 * the concealing, the one reveal, and the switch in Toddle's top bar.
 * Free, and answers to the master switch only (its own choice is a
 * separate key, gbxHideFlags). Toddle's own flags and popover are never
 * hidden or changed (concealing.ts); while flags are shown, nothing of
 * ours touches them.
 */
import { noteContract } from "@/toddle/compat/record";
import { feature } from "@/features/registry";
import { createStore, useStore } from "@/lib/store";
import type { CanvasFlags } from "@/toddle/flags/page-channel";
import { type Mounted, mountFeature } from "@/runtime/mount";

import { FlagsSwitch } from "./FlagsSwitch";
import { placeInHeader } from "./header";
import {
  DEFAULT_KEY,
  FLAGS_KEY,
  type FlagsState,
  applyClass,
  concealedFrom,
  concealingNow,
  concealStyle,
  cssInert,
  FLAG_SELECTORS,
  forgetOldHide,
  mirror,
} from "./concealing";
import {
  MARK_ATTR,
  type RevealStore,
  newToken,
  revealRule,
  revealable,
} from "./reveal";

/** The sidebar's page half, as far as flags need it: told whose flags to
    mark for a reveal, on its private port (src/page-world/student-sidebar.js). */
export interface FlagsPage {
  say(msg: { t: "flags"; id: string | null; token: string }): void;
}

const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY
const REVEAL_STYLE_ID = "tee-flags-reveal-style";
/* The module runs while the extension and its own switch (flag
   visibility) are both on. Off, it does exactly what the master switch's
   off does: nothing concealed, no top-bar switch, flags left to Toddle. */
const masterOn = (stored: unknown) => {
  const s =
    stored && typeof stored === "object"
      ? (stored as { enabled?: unknown; flagVisibility?: unknown })
      : {};
  return s.enabled !== false && s.flagVisibility !== false;
};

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
  canvas: CanvasFlags,
): void {
  const state = createStore<FlagsState>({
    concealed: false,
    extensionOn: true,
  });
  let mounted: Mounted | null = null;
  /* Nothing is decided until the stored choice has been read: until then
     flags stay as build/content/start.js left them at document_start
     (concealed, unless the page's copy said exactly "shown"), and no
     switch is shown. */
  let known = false;

  function Switch() {
    const s = useStore(state);
    return (
      <FlagsSwitch
        shown={!s.concealed}
        onToggle={() => {
          const concealed = !state.get().concealed;
          state.set((p) => ({ ...p, concealed }));
          void chrome.storage.local.set({ [FLAGS_KEY]: concealed });
        }}
      />
    );
  }

  /* The switch in Toddle's header, kept there through Toddle's re-renders;
     none while the extension is off ("off" leaves no trace of us). */
  function ensureSwitch() {
    if (!known) return;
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
    const look = headerLook(at.before ?? at.group.querySelector("button"));
    /* Toddle compatibility: Toddle's own header button, measured so the
       switch matches it. What did not measure as plausible keeps our own
       size and colour (the switch's defaults): changed, recovered. */
    const parts = look ? look.split(";").length : 0;
    noteContract(
      "flags.style.header-button",
      parts >= 3 ? "ok" : "changed",
      { measured: parts },
      { recovered: parts < 3 },
    );
    mounted = mountFeature(feature("flags"), Switch, {
      parent: at.group,
      before: at.before,
      css,
      hostStyle:
        "display:flex;align-items:center;flex:0 0 auto;position:relative;z-index:1;" +
        look,
    });
  }

  /* ---- the one reveal: the sidebar's student, while concealed ---- */
  /* Whose flags are shown in Toddle's page now: the sidebar's reveal, only
     while flags are concealed (shown, there is nothing to reveal). A reveal
     from before flags were last shown or concealed is never taken up again:
     after such a change, only a new reveal counts (a fast double toggle
     must not bring back the one that was showing). */
  let revealGen = 0;
  let blockedGen = -1;
  reveal.subscribe(() => {
    revealGen++;
  });
  const revealNow = () => {
    const id = reveal.get();
    return concealingNow(state.get()) &&
      revealGen !== blockedGen &&
      revealable(id)
      ? id
      : null;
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
      canvas.tell(concealingNow(state.get()), "reveal", id);
      if (!id && ended) page?.say({ t: "flags", id: null, token: "" });
    }
    if (shownFor) page?.say({ t: "flags", id: shownFor, token });
    syncInert();
  }
  reveal.subscribe(followReveal);

  /* Everything follows the state: the class on <html>, the page world's
     canvas grids, the switch, the reveal. */
  let last: FlagsState | null = null;
  state.subscribe(() => {
    const s = state.get();
    const now = concealingNow(s);
    if (last && concealingNow(last) !== now) blockedGen = revealGen;
    /* the page's copy is what is in force: the master switch off is
       "shown", and leaves nothing of ours */
    mirror(now);
    concealStyle(now);
    applyClass(now);
    if (!last || concealingNow(last) !== now)
      canvas.tell(
        now,
        last && last.extensionOn !== s.extensionOn ? "master" : "state",
        now ? revealNow() : null,
      );
    last = s;
    ensureSwitch();
    followReveal();
    syncInert();
  });

  /* Concealed flags are out of reach of the keyboard too. Chrome 135 and
     later do it from the stylesheet (interactivity: inert); an older Chrome
     gets the inert attribute here, on concealed flags only, and has it
     taken off again when they are shown or revealed. */
  const INERT_MARK = "data-tee-inert";
  const needInert = !cssInert();
  function syncInert() {
    if (!needInert) return;
    const now = known && concealingNow(state.get());
    for (const el of document.querySelectorAll(
      `[${INERT_MARK}], ${FLAG_SELECTORS.join(",")}`,
    )) {
      const want =
        now &&
        el.matches(FLAG_SELECTORS.join(",")) &&
        !(token && el.getAttribute(MARK_ATTR) === token);
      if (want && !el.hasAttribute("inert")) {
        el.setAttribute("inert", "");
        el.setAttribute(INERT_MARK, "");
      } else if (!want && el.hasAttribute(INERT_MARK)) {
        el.removeAttribute("inert");
        el.removeAttribute(INERT_MARK);
      }
    }
  }

  /* The page half marks a revealed student's flags (and unmarks them) by
     an attribute, which adds no element: an older Chrome's inert follows
     those marks as they change, not on the next element Toddle adds. */
  if (needInert)
    new MutationObserver(() => syncInert()).observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: [MARK_ATTR],
    });

  /* Canvas grids appearing later are told the state again. */
  let grids: Element[] = [];
  function checkGrids() {
    const now = [...document.querySelectorAll(".dvn-scroller")];
    const fresh = now.some((g) => !grids.includes(g));
    grids = now;
    if (fresh && concealingNow(state.get()))
      canvas.tell(true, "grid", revealNow());
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  function tick() {
    timer = null;
    try {
      ensureSwitch();
      if (!known) return;
      checkGrids();
      applyClass(concealingNow(state.get()));
      /* Toddle drew something: a revealed student's flags there too */
      if (shownFor) followReveal();
      syncInert();
    } catch {
      /* Toddle mid-render: the next mutation tries again */
    }
  }
  const schedule = () => {
    timer ??= setTimeout(tick, 150);
  };

  /* The canvas half (src/page-world/flags-page.js) is told on its private channel,
     on every change and every new grid, and on nothing else. */

  chrome.storage.onChanged.addListener((changes, area) => {
    /* before the first read, the read itself brings the latest */
    if (area !== "local" || !known) return;
    if (changes[FLAGS_KEY] || changes[DEFAULT_KEY])
      void chrome.storage.local.get([FLAGS_KEY, DEFAULT_KEY]).then((got) => {
        const concealed = concealedFrom(got[FLAGS_KEY], got[DEFAULT_KEY]);
        state.set((p) => ({ ...p, concealed }));
      });
    const settings = changes[SETTINGS_KEY];
    if (settings)
      state.set((p) => ({ ...p, extensionOn: masterOn(settings.newValue) }));
  });

  /* the old "hide flags" mirror, from before flags were concealed */
  forgetOldHide();
  void chrome.storage.local
    .get([FLAGS_KEY, DEFAULT_KEY, SETTINGS_KEY])
    .then((got) => {
      const concealed = concealedFrom(got[FLAGS_KEY], got[DEFAULT_KEY]);
      known = true;
      state.set({ concealed, extensionOn: masterOn(got[SETTINGS_KEY]) });
      /* the first state is always told, changed or not */
      canvas.tell(concealingNow(state.get()), "state", revealNow());
      tick();
    });
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}
