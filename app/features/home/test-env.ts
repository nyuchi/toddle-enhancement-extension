/**
 * For the home page features' tests: an environment without Chrome or the
 * page half, and a way to read inside the closed shadow roots they mount.
 */
import { vi } from "vitest";

import type { LicenceState } from "@/features/define";
import { createStore } from "@/lib/store";
import { EMPTY_STATE, type PageState } from "@/toddle/home/page-half";

import type { HomeContext } from "./context";
import type { HomeEnv } from "./env";

export function testEnv(
  opts: {
    settings?: Record<string, boolean>;
    licence?: LicenceState;
    page?: Partial<PageState>;
  } = {},
) {
  const context = createStore<HomeContext>({
    settings: opts.settings ?? {},
    licence: opts.licence ?? "valid",
    path: "/platform/1/courses",
  });
  const page = createStore<PageState>({ ...EMPTY_STATE, ...opts.page });
  const half = { refetch: vi.fn(), classTeachers: vi.fn() };
  const env: HomeEnv = { css: "", context, page, half };
  return { env, context, page, half };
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
