/**
 * After an update, a Toddle tab that was already open (#186).
 *
 * When Chrome updates or reloads the extension, a Toddle tab already open
 * keeps this copy of the extension's scripts, and Chrome gives it no new
 * one. This copy's `chrome.runtime` is gone ("Extension context
 * invalidated"), and the page halves keep their guards, so nothing can
 * start fresh in that tab: the toolbar is drawn and does nothing. Toddle is
 * a single-page app that teachers keep open all day, so every store update
 * leaves open tabs like this.
 *
 * So this copy watches for the moment it is replaced: when the tab comes
 * back into view, when the window takes focus, on any press on the page,
 * and every 30 seconds. Then every part of the extension on the page is
 * hidden, and one line asks the teacher to reload. It never reloads for
 * them: a teacher may have unsaved grades or comments open.
 *
 * Not done: injecting the new copy with chrome.scripting on an update. It
 * needs the `scripting` permission, and the page halves cannot be replaced
 * in a live page (Toddle's wrapped fetch and patched grid stay with the old
 * copy).
 *
 * Concealed student flags stay concealed: that is Toddle's page and the
 * manifest's stylesheet, not a part hidden here.
 */
import { Button } from "@/components/ui/button";
import { defineFeature } from "@/features/define";
import { mountFeature } from "@/runtime/mount";

/** The line's own host: not a feature of the menu (no switch, every page). */
export const UPDATED = defineFeature({
  id: "extension-updated",
  title: "Reload after an update",
  switch: null,
  pages: [/^\//],
  needs: [],
});

export const RELOAD_LINE =
  "Toddle Enhancement was updated: reload this page to finish.";

/* Over Toddle's page, bottom right, above its own layers. */
const HOST_STYLE =
  "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:min(480px,calc(100vw - 32px))";

/** Whether this copy of the extension has been replaced (updated, reloaded
    or removed): its runtime id is gone, or reading it throws. */
export function extensionGone(): boolean {
  try {
    return typeof chrome === "undefined" || !chrome.runtime?.id;
  } catch {
    return true;
  }
}

export function ReloadLine({
  reload = () => location.reload(),
}: {
  reload?: () => void;
}) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-background p-3.5 text-sm text-foreground shadow-lg"
    >
      <span>{RELOAD_LINE}</span>
      <Button size="toddle" onClick={reload}>
        Reload
      </Button>
    </div>
  );
}

/* Every part of the extension on the page but the line itself: hidden now,
   and any drawn later by this copy too. */
function hideTheRest(): void {
  const hide = (el: Element) => {
    const id = el.getAttribute("data-tee-feature");
    if (id && id !== UPDATED.id && el instanceof HTMLElement)
      el.style.setProperty("display", "none", "important");
  };
  const within = (el: Element) => {
    hide(el);
    for (const h of el.querySelectorAll("[data-tee-feature]")) hide(h);
  };
  within(document.documentElement);
  new MutationObserver((records) => {
    for (const r of records)
      for (const n of r.addedNodes) if (n instanceof Element) within(n);
  }).observe(document.documentElement, { childList: true, subtree: true });
}

/**
 * Watch for this copy being replaced. Once it is: hide the rest, show the
 * line, and stop watching. Returns a stop function.
 */
export function watchForUpdate(css: string, every = 30_000): () => void {
  let done = false;
  let timer = 0;
  const stop = () => {
    done = true;
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", check);
    document.removeEventListener("pointerdown", check, true);
    window.clearInterval(timer);
  };
  const check = () => {
    if (done || !extensionGone()) return;
    stop();
    hideTheRest();
    mountFeature(UPDATED, ReloadLine, { css, hostStyle: HOST_STYLE });
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") check();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", check);
  document.addEventListener("pointerdown", check, true);
  timer = window.setInterval(check, every);
  return stop;
}
