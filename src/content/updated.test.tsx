/**
 * After an update, a Toddle tab that was already open (updated.tsx, #186):
 * this copy notices it was replaced, hides every part of the extension on
 * the page, and asks for a reload; it never reloads by itself.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RELOAD_LINE,
  ReloadLine,
  UPDATED,
  extensionGone,
  watchForUpdate,
} from "./updated";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

const alive = () => vi.stubGlobal("chrome", { runtime: { id: "abc" } });
/* what an old copy sees once Chrome has replaced it */
const replaced = () => vi.stubGlobal("chrome", { runtime: {} });

function host(id: string): HTMLElement {
  const h = document.createElement("div");
  h.setAttribute("data-tee-feature", id);
  document.body.appendChild(h);
  return h;
}

const line = () =>
  document.querySelector(`[data-tee-feature="${UPDATED.id}"]`);

describe("whether this copy has been replaced", () => {
  it("is alive while its runtime id is there; replaced when it is gone, or reading it throws", () => {
    alive();
    expect(extensionGone()).toBe(false);
    replaced();
    expect(extensionGone()).toBe(true);
    vi.stubGlobal("chrome", {
      get runtime(): never {
        throw new Error("Extension context invalidated.");
      },
    });
    expect(extensionGone()).toBe(true);
  });
});

describe("watching for the update", () => {
  it("does nothing while the extension is alive", () => {
    alive();
    const toolbar = host("gradebook-columns");
    const stop = watchForUpdate("");
    fireEvent.pointerDown(document.body);
    window.dispatchEvent(new Event("focus"));
    expect(line()).toBeNull();
    expect(toolbar.style.display).toBe("");
    stop();
  });

  it("once replaced, a press on the page hides every part and shows the line, once", async () => {
    alive();
    const toolbar = host("gradebook-columns");
    const names = host("teacher-names");
    watchForUpdate("");
    replaced();
    fireEvent.pointerDown(document.body);
    expect(line()).not.toBeNull();
    expect(toolbar.style.getPropertyValue("display")).toBe("none");
    expect(toolbar.style.getPropertyPriority("display")).toBe("important");
    expect(names.style.display).toBe("none");
    expect((line() as HTMLElement).style.display).not.toBe("none");
    /* a part this copy draws later is hidden too */
    const later = host("student-sidebar");
    await new Promise((r) => setTimeout(r, 0));
    expect(later.style.display).toBe("none");
    /* one line, however often it is asked */
    window.dispatchEvent(new Event("focus"));
    fireEvent.pointerDown(document.body);
    expect(
      document.querySelectorAll(`[data-tee-feature="${UPDATED.id}"]`),
    ).toHaveLength(1);
  });

  it("notices on its own, every 30 seconds, with no press at all", () => {
    vi.useFakeTimers();
    alive();
    watchForUpdate("");
    replaced();
    vi.advanceTimersByTime(29_000);
    expect(line()).toBeNull();
    vi.advanceTimersByTime(1_000);
    expect(line()).not.toBeNull();
  });

  it("stopped, it watches no more", () => {
    alive();
    const stop = watchForUpdate("");
    stop();
    replaced();
    fireEvent.pointerDown(document.body);
    expect(line()).toBeNull();
  });
});

describe("the line", () => {
  it("says what happened, and reloads only when the teacher presses Reload", () => {
    const reload = vi.fn();
    render(<ReloadLine reload={reload} />);
    expect(screen.getByRole("status").textContent).toContain(RELOAD_LINE);
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
