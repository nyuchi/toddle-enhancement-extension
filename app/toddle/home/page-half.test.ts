import { afterEach, describe, expect, it, vi } from "vitest";

import { connectPageHalf, homeNonce, readState } from "./page-half";

const NONCE = "0123456789abcdef0123456789abcdef";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("what the page half says, checked for shape", () => {
  it("a state: teachers by class id, whether the school has a class of yours, when the list came", () => {
    const s = readState({
      type: "state",
      teachers: {
        "7001": { primary: "Sam Price", mine: false },
        "7002": { primary: "", mine: true },
      },
      haveMine: true,
      feedAt: 12,
    });
    expect(s?.haveMine).toBe(true);
    expect(s?.feedAt).toBe(12);
    expect([...(s?.teachers ?? [])]).toEqual([
      ["7001", { primary: "Sam Price", mine: false }],
      ["7002", { primary: "", mine: true }],
    ]);
  });

  it("anything else is not a state", () => {
    for (const bad of [
      null,
      "state",
      [],
      { type: "other", teachers: {}, haveMine: true, feedAt: 0 },
      { type: "state", teachers: {}, haveMine: "yes", feedAt: 0 },
      { type: "state", teachers: {}, haveMine: true, feedAt: -1 },
      { type: "state", teachers: {}, haveMine: true, feedAt: Infinity },
      { type: "state", teachers: [], haveMine: true, feedAt: 0 },
      { type: "state", teachers: null, haveMine: true, feedAt: 0 },
    ])
      expect(readState(bad)).toBeNull();
  });

  it("a class that is not a plain id, or a teacher that is not text, is dropped; long names are cut", () => {
    const teachers = JSON.parse(
      '{"__proto__":{"primary":"x","mine":true},"7001":{"primary":"<b>A</b>","mine":false}}',
    ) as Record<string, unknown>;
    Object.assign(teachers, {
      abc: { primary: "Ada", mine: false },
      "7002": { primary: 3, mine: false },
      "7003": { primary: "Ada", mine: "yes" },
      "7004": { primary: "x".repeat(900), mine: false },
    });
    const s = readState({
      type: "state",
      teachers,
      haveMine: false,
      feedAt: 0,
    });
    expect([...(s?.teachers.keys() ?? [])]).toEqual(["7001", "7004"]);
    /* text, as text: React never reads it as markup */
    expect(s?.teachers.get("7001")?.primary).toBe("<b>A</b>");
    expect(s?.teachers.get("7004")?.primary.length).toBe(500);
  });
});

describe("the page half's secret", () => {
  it("is this world's own property, 32 hex characters, or nothing", () => {
    const win = {} as Window;
    expect(homeNonce(win)).toBe("");
    Object.defineProperty(win, "__TEE_HOME_NONCE__", { value: NONCE });
    expect(homeNonce(win)).toBe(NONCE);
    const short = {} as Window;
    Object.defineProperty(short, "__TEE_HOME_NONCE__", { value: "abc" });
    expect(homeNonce(short)).toBe("");
  });

  it("an element of Toddle's page with that id is not a secret (DOM clobbering)", () => {
    document.body.innerHTML = '<a id="__TEE_HOME_NONCE__" href="x"></a>';
    expect(homeNonce(window)).toBe("");
  });
});

describe("connecting", () => {
  it("without a secret, nothing is sent and there is nothing to ask", () => {
    const post = vi.spyOn(window, "postMessage");
    expect(connectPageHalf(() => {})).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it("with it: one message, the secret and a port, to this page's origin only", async () => {
    const post = vi.fn();
    const win = {
      location: { origin: "https://web.toddleapp.com" },
      postMessage: post,
    } as unknown as Window;
    Object.defineProperty(win, "__TEE_HOME_NONCE__", { value: NONCE });
    const states: unknown[] = [];
    const half = connectPageHalf((s) => states.push(s), win);
    expect(half).not.toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
    const [msg, origin, transfer] = post.mock.calls[0] as unknown as [
      unknown,
      string,
      MessagePort[],
    ];
    expect(msg).toEqual({ source: "TEE_HOME", type: "connect", nonce: NONCE });
    expect(origin).toBe("https://web.toddleapp.com");
    expect(transfer).toHaveLength(1);

    /* the page half's end: what it says arrives, checked; what this side
       asks goes there */
    const port = transfer[0]!;
    const asked: unknown[] = [];
    port.onmessage = (e: MessageEvent) => asked.push(e.data);
    port.postMessage({
      type: "state",
      teachers: {},
      haveMine: false,
      feedAt: 5,
    });
    port.postMessage({ type: "nonsense" });
    half!.refetch(7);
    half!.classTeachers(["7001", "x", "7002"]);
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    await vi.waitFor(() => expect(states).toHaveLength(1));
    expect(asked).toEqual([
      { type: "refetch", since: 7 },
      { type: "classTeachers", ids: ["7001", "7002"] },
    ]);
    port.close();
  });
});
