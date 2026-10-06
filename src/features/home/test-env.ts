/**
 * For the home page features' tests: an environment without Chrome or the
 * page half, and a way to read inside the closed shadow roots they mount.
 */
import { createRequire } from "node:module";

import { vi } from "vitest";

import type { LicenceState } from "@/features/define";
import { createStore } from "@/lib/store";
import { EMPTY_STATE, type PageState } from "@/toddle/home/page-half";

import type { HomeContext } from "./context";
import type { HomeEnv } from "./env";

export function testEnv(
  opts: {
    /** the switches as read; null: not read yet (default: read, all on) */
    settings?: Record<string, boolean> | null;
    licence?: LicenceState;
    page?: Partial<PageState>;
  } = {},
) {
  const context = createStore<HomeContext>({
    settings: opts.settings === undefined ? {} : opts.settings,
    licence: opts.licence ?? "valid",
    path: "/platform/1/courses",
  });
  const page = createStore<PageState>({ ...EMPTY_STATE, ...opts.page });
  const half = { refetch: vi.fn(), classTeachers: vi.fn() };
  const env: HomeEnv = { css: "", context, page, half };
  return { env, context, page, half };
}

/* jsdom keeps an event's isTrusted on its own side of the event, which a
   script cannot reach (as in a browser), and dispatchEvent() makes it false.
   Its wrapper-to-implementation lookup reaches both sides, and its own
   dispatch is the one it uses for the events it fires itself. Test only. */
const jsdomUtils = createRequire(import.meta.url)(
  "jsdom/lib/generated/idl/utils.js",
) as { implForWrapper(wrapper: object): unknown };
interface EventImpl {
  isTrusted: boolean;
}
interface TargetImpl {
  _dispatch(ev: EventImpl): boolean;
}

/** A person's click: a real click event, with isTrusted true, as a
    browser's own click would have. (An element's click(), or any event a
    script dispatches, is not trusted.) */
export function personClick(el: Element): void {
  const ev = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  const evImpl = jsdomUtils.implForWrapper(ev) as EventImpl | null;
  const target = jsdomUtils.implForWrapper(el) as TargetImpl | null;
  if (!evImpl || typeof target?._dispatch !== "function")
    throw new Error("jsdom changed: cannot make a person's click");
  evImpl.isTrusted = true;
  target._dispatch(evImpl);
}

/** Every shadow root attached from now on, closed ones included. */
export function catchShadowRoots(): Map<Element, ShadowRoot> {
  const roots = new Map<Element, ShadowRoot>();
  // oxlint-disable-next-line typescript/unbound-method -- called with .call
  const attach = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (
    this: Element,
    init: ShadowRootInit,
  ) {
    const r = attach.call(this, init);
    roots.set(this, r);
    return r;
  });
  return roots;
}
