import { describe, expect, it } from "vitest";

import { placeInHeader } from "./header";

const header = (inner: string) => {
  document.body.innerHTML = `<div data-test-id="globalHeaderWrapper-globalHeader-container">${inner}</div>`;
  return document;
};

describe("placeInHeader", () => {
  it("goes just before Toddle's help button", () => {
    const doc = header(
      '<div class="g"><button aria-label="Search"></button><button data-test-id="x-help-goToSelectedUtilityMenu"></button></div>',
    );
    const at = placeInHeader(doc)!;
    expect(at.group.className).toBe("g");
    expect(at.before?.getAttribute("data-test-id")).toBe(
      "x-help-goToSelectedUtilityMenu",
    );
  });

  it("without a help button, first in Toddle's icon group", () => {
    const doc = header(
      '<div data-test-id="g-validUtilityMenuItemsList"><button id="a"></button></div>',
    );
    expect(placeInHeader(doc)!.before?.id).toBe("a");
  });

  it("no header: nowhere", () => {
    document.body.innerHTML = "<main></main>";
    expect(placeInHeader(document)).toBeNull();
  });
});
