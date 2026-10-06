import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  catchShadowRoots,
  personClick,
  testEnv,
} from "@/features/home/test-env";

import { LS_KEY, applied, choose, chosen } from "./choice";
import { LOADING_FOR_MS, myClasses } from "./index";
import { OPTION_TEST_ID } from "./MyClassesOption";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/* Toddle's filter popup and home page, trimmed (e2e/toddle.mjs has the
   same). Its own radios: clicking one checks it and unchecks the other. */
const PAGE = `<h6>Courses and classes</h6>
<div id="popup" class="FiltersPopup__innerContainer___x"><div role="radiogroup" class="FiltersPopup__sectionContainer___x">
<div class="Item__x"><label data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"><input type="radio" value="ALL_COURSES"><span>All courses</span></label></div>
<div class="Item__x"><label data-test-id="learningCoursesList-FilterHeader-courseView-MY_COURSES-radio-button"><input type="radio" value="MY_COURSES" checked><span>My courses</span></label></div>
</div><div><button id="cancel">Cancel</button><button id="apply">Apply</button></div></div>
<div data-test-id="course-feed-table-class-7001"></div>`;

let toddleChose: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = PAGE;
  toddleChose = [];
  for (const label of document.querySelectorAll(
    '[data-test-id^="learningCoursesList-"]',
  ))
    label.addEventListener("click", () => {
      const v = label.querySelector("input")!.value;
      toddleChose.push(v);
      for (const i of document.querySelectorAll<HTMLInputElement>(
        '[data-test-id^="learningCoursesList-"] input',
      ))
        i.checked = i.value === v;
    });
  /* the popup is showing (jsdom lays nothing out) */
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(
    document.body,
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const host = (where: string) =>
  document.querySelector(`${where} [data-tee-feature="my-classes"]`);

describe("the choice", () => {
  it("is kept in Toddle's site storage, and applies only where it means something", () => {
    expect(chosen()).toBe(false);
    choose(true);
    expect(window.localStorage.getItem(LS_KEY)).toBe("MY_CLASSES");
    expect(chosen()).toBe(true);
    choose(false);
    expect(window.localStorage.getItem(LS_KEY)).toBeNull();
    expect(applied({ running: true, haveMine: true, chosen: true })).toBe(true);
    expect(applied({ running: false, haveMine: true, chosen: true })).toBe(
      false,
    );
    expect(applied({ running: true, haveMine: false, chosen: true })).toBe(
      false,
    );
    expect(applied({ running: true, haveMine: true, chosen: false })).toBe(
      false,
    );
  });
});

describe("My classes in Toddle's filter", () => {
  it("is offered after Toddle's own options, in a closed shadow root, spaced like them", async () => {
    const roots = catchShadowRoots();
    const t = testEnv({ licence: "none" }); // free: no licence needed
    const part = myClasses(t.env);
    await act(async () => part.scan());
    const h = host("[role=radiogroup]");
    expect(h).not.toBeNull();
    expect(h?.previousElementSibling?.className).toBe("Item__x");
    expect(h?.className).toBe("Item__x");
    expect(h?.shadowRoot).toBeNull();
    const label = roots
      .get(h!)
      ?.querySelector(`[data-test-id="${OPTION_TEST_ID}"]`);
    expect(label?.tagName).toBe("LABEL");
    expect(label?.textContent).toBe("My classes");
    expect(label?.querySelector("input")?.type).toBe("radio");
  });

  for (const [why, opts] of [
    ["its switch off", { settings: { myClasses: false } }],
    ["the master switch off", { settings: { enabled: false } }],
    ["no class of yours in this school", { page: { haveMine: false } }],
    ["the switches not yet read from storage", { settings: null }],
  ] as const)
    it(`is not offered with ${why}`, async () => {
      const t = testEnv(opts);
      const part = myClasses(t.env);
      await act(async () => part.scan());
      expect(host("[role=radiogroup]")).toBeNull();
    });

  it("chosen: moves Toddle to All courses, shows only itself chosen; Apply stores it, tags the heading and has the list loaded again", async () => {
    const roots = catchShadowRoots();
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    const input = roots
      .get(host("[role=radiogroup]")!)!
      .querySelector("input")!;
    await act(async () => input.click());
    await act(async () => vi.advanceTimersByTime(1));
    /* (a label click reaches its listener twice: the label, then its input) */
    expect([...new Set(toddleChose)]).toEqual(["ALL_COURSES"]);
    const radios = [
      ...document.querySelectorAll<HTMLInputElement>("[role=radiogroup] input"),
    ];
    expect(radios.map((i) => i.checked)).toEqual([false, false]);
    expect(input.checked).toBe(true);
    expect(chosen()).toBe(false); // not before Apply

    await act(async () => personClick(document.getElementById("apply")!));
    expect(chosen()).toBe(true);
    expect(host("h6")).not.toBeNull();
    const cancel = vi.fn();
    document.getElementById("cancel")!.addEventListener("click", cancel);
    await act(async () => vi.advanceTimersByTime(400));
    expect(t.half.refetch).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1); // Toddle's popup closed for it
  });

  it("says the list is loading after Apply, until it comes; and leaves a popup Toddle closed alone", async () => {
    const roots = catchShadowRoots();
    choose(true);
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    const tag = () => roots.get(host("h6")!)?.textContent ?? null;
    expect(tag()).toBe("My classes");
    const all = document.querySelector<HTMLElement>(
      '[data-test-id$="ALL_COURSES-radio-button"]',
    )!;
    await act(async () => personClick(all));
    /* Toddle closes its popup itself on this Apply */
    document
      .getElementById("apply")!
      .addEventListener("click", () =>
        vi
          .spyOn(HTMLElement.prototype, "offsetParent", "get")
          .mockReturnValue(null),
      );
    const cancel = vi.fn();
    document.getElementById("cancel")!.addEventListener("click", cancel);
    await act(async () => personClick(document.getElementById("apply")!));
    expect(chosen()).toBe(false);
    expect(tag()).toBe("Loading all courses…");
    await act(async () => vi.advanceTimersByTime(400));
    expect(t.half.refetch).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    /* the list came: the tag goes, as My classes is off */
    await act(async () => {
      t.page.set((s) => ({ ...s, feedAt: Date.now() }));
      part.scan();
    });
    expect(host("h6")).toBeNull();
  });

  it("gives up saying it is loading if the list never comes", async () => {
    const roots = catchShadowRoots();
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    const input = roots
      .get(host("[role=radiogroup]")!)!
      .querySelector("input")!;
    await act(async () => input.click());
    await act(async () => personClick(document.getElementById("apply")!));
    expect(roots.get(host("h6")!)?.textContent).toBe("Loading your classes…");
    await act(async () => vi.advanceTimersByTime(LOADING_FOR_MS + 1));
    expect(roots.get(host("h6")!)?.textContent).toBe("My classes");
  });

  it("one of Toddle's options chosen instead takes it off; Cancel changes nothing", async () => {
    const roots = catchShadowRoots();
    choose(true);
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    const input = roots
      .get(host("[role=radiogroup]")!)!
      .querySelector("input")!;
    expect(input.checked).toBe(true);
    const mine = document.querySelector<HTMLElement>(
      '[data-test-id$="MY_COURSES-radio-button"]',
    )!;
    await act(async () => personClick(mine));
    expect(input.checked).toBe(false);
    await act(async () => personClick(document.getElementById("apply")!));
    expect(chosen()).toBe(false);
    /* loading the full list again: said, until it comes */
    expect(host("h6")).not.toBeNull();
    await act(async () => vi.advanceTimersByTime(400));
    expect(t.half.refetch).toHaveBeenCalledTimes(1);
    await act(async () => {
      t.page.set((s) => ({ ...s, feedAt: Date.now() }));
      part.scan();
    });
    expect(host("h6")).toBeNull();
  });

  it("Apply with nothing chosen in the popup does nothing", async () => {
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    await act(async () => personClick(document.getElementById("apply")!));
    await act(async () => vi.advanceTimersByTime(400));
    expect(t.half.refetch).not.toHaveBeenCalled();
    expect(chosen()).toBe(false);
  });

  it("a page script's clicks change nothing of ours: not Apply, not one of Toddle's options", async () => {
    const roots = catchShadowRoots();
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    const input = roots
      .get(host("[role=radiogroup]")!)!
      .querySelector("input")!;
    await act(async () => input.click());
    await act(async () => vi.advanceTimersByTime(1));
    expect(input.checked).toBe(true);

    /* a scripted click on Toddle's My courses does not take ours off: on
       its radio, or on its label (which jsdom, like Chrome, hands on to the
       radio as a trusted click) */
    const mine = document.querySelector<HTMLElement>(
      '[data-test-id$="MY_COURSES-radio-button"]',
    )!;
    await act(async () => mine.querySelector("input")!.click());
    await act(async () => vi.advanceTimersByTime(1));
    expect(input.checked).toBe(true);
    await act(async () => mine.click());
    await act(async () => vi.advanceTimersByTime(1));
    expect(input.checked).toBe(true);

    /* nor does a scripted Apply store anything or load the list again */
    await act(async () => document.getElementById("apply")!.click());
    await act(async () =>
      document
        .getElementById("apply")!
        .dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    await act(async () => vi.advanceTimersByTime(400));
    expect(chosen()).toBe(false);
    expect(host("h6")).toBeNull();
    expect(t.half.refetch).not.toHaveBeenCalled();

    /* a person's Apply still works */
    await act(async () => personClick(document.getElementById("apply")!));
    expect(chosen()).toBe(true);
  });

  it("a person's click right on one of Toddle's radios, after a script's, still takes ours off", async () => {
    const roots = catchShadowRoots();
    choose(true);
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    const input = roots
      .get(host("[role=radiogroup]")!)!
      .querySelector("input")!;
    const mine = document.querySelector<HTMLElement>(
      '[data-test-id$="MY_COURSES-radio-button"]',
    )!;
    await act(async () => mine.click()); // the script's
    await act(async () => vi.advanceTimersByTime(1)); // its task is over
    expect(input.checked).toBe(true);
    await act(async () => personClick(mine.querySelector("input")!));
    expect(input.checked).toBe(false);
  });

  it("the tag follows the switches: gone with the master switch off, back with it on", async () => {
    choose(true);
    const t = testEnv();
    const part = myClasses(t.env);
    await act(async () => part.scan());
    expect(host("h6")).not.toBeNull();
    await act(async () =>
      t.context.set((c) => ({ ...c, settings: { enabled: false } })),
    );
    await act(async () => part.scan());
    expect(host("h6")).toBeNull();
    expect(host("[role=radiogroup]")).toBeNull();
    await act(async () => t.context.set((c) => ({ ...c, settings: {} })));
    await act(async () => part.scan());
    expect(host("h6")).not.toBeNull();
  });
});
