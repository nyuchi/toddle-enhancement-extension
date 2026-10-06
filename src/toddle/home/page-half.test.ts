import { afterEach, describe, expect, it, vi } from "vitest";

import { EMPTY_STATE, MAX_ASK, connectPageHalf, homePort } from "./page-half";
import type { HomeService } from "./service";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("this world's end of the channel", () => {
  it("is src/content/channels.ts's own property holding a real port, or nothing", () => {
    const win = {} as Window;
    expect(homePort(win)).toBeNull();
    const { port1, port2 } = new MessageChannel();
    Object.defineProperty(win, "__TEE_HOME_PORT__", { value: port1 });
    expect(homePort(win)).toBe(port1);
    /* something that only looks like a port is not one */
    const fake = {} as Window;
    Object.defineProperty(fake, "__TEE_HOME_PORT__", {
      value: { postMessage() {}, onmessage: null },
    });
    expect(homePort(fake)).toBeNull();
    port1.close();
    port2.close();
  });

  it("an element of Toddle's page with that id is not a port, nor the service (DOM clobbering)", () => {
    document.body.innerHTML =
      '<a id="__TEE_HOME_PORT__" href="x"></a><a id="__TEE_HOME_SERVICE__"></a>';
    expect(homePort(window)).toBeNull();
    expect(connectPageHalf(() => {})).toBeNull();
  });
});

describe("the home page features and the course list service", () => {
  it("without the service there is nothing to ask, and nothing is posted on the window", () => {
    const post = vi.spyOn(window, "postMessage");
    expect(connectPageHalf(() => {}, {} as Window)).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it("follows the service's state, and asks it for the list again and for teachers, in batches", () => {
    const listeners: (() => void)[] = [];
    let state = EMPTY_STATE;
    const refetch = vi.fn();
    const classTeachers = vi.fn<(ids: readonly string[]) => void>();
    const service: HomeService = {
      state: () => state,
      subscribe: (fn) => (listeners.push(fn), () => {}),
      refetch,
      classTeachers,
    };
    const win = {} as Window;
    Object.defineProperty(win, "__TEE_HOME_SERVICE__", { value: service });
    const seen: unknown[] = [];
    const half = connectPageHalf((s) => seen.push(s), win)!;
    expect(seen).toEqual([EMPTY_STATE]);
    state = { ...EMPTY_STATE, feedAt: 5 };
    listeners.forEach((fn) => fn());
    expect(seen.at(-1)).toMatchObject({ feedAt: 5 });
    half.refetch(7);
    expect(refetch).toHaveBeenCalledWith(7);
    const ids = Array.from({ length: MAX_ASK + 3 }, (_, i) => String(i + 1));
    half.classTeachers([...ids, "x", "1 OR 2"]);
    expect(classTeachers.mock.calls.map((c) => c[0].length)).toEqual([
      MAX_ASK,
      3,
    ]);
  });
});
