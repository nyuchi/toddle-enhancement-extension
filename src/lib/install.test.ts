/**
 * DOM clobbering (security review, finding 15): an element with id
 * "TEESettings" on Toddle's page is a named property of
 * the window, in the isolated world too. Installing defines an own,
 * read-only property, which shadows it: readers get the module, never the
 * element. jsdom does not do named access itself, so the element is put
 * where the browser puts it: on the window's prototype chain.
 */
import { afterEach, describe, expect, it } from "vitest";

import { installSettings, settings } from "./settings";

/** A real element with that id, reachable as window[id] as in Chrome. */
function clobber(id: string): HTMLElement {
  const el = document.createElement("div");
  el.id = id;
  document.body.appendChild(el);
  Object.defineProperty(Object.getPrototypeOf(window) as object, id, {
    get: () => el,
    configurable: true,
  });
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("an element of Toddle's page cannot stand in for the switches", () => {
  it("TEESettings", () => {
    const el = clobber("TEESettings");
    expect((window as unknown as Record<string, unknown>).TEESettings).toBe(el);
    installSettings();
    expect(window.TEESettings).toBe(settings);
  });
});
