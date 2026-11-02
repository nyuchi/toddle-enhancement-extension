// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { COMPAT_TOPIC, FEEDBACK_URL } from "../menu/feedback";
import type { CompatRecord } from "@/toddle/compat/record";

import {
  AUTO_EVERY_MS,
  autoDue,
  autoSend,
  readStored,
  sendReport,
} from "./compat";

const broken: CompatRecord = {
  v: 1,
  at: 1,
  checks: {
    "gradebook.header.tool-key": {
      s: "changed",
      at: 1,
      p: "/platform/<digits>/gradebook/assessments",
      shape: { keys: ["<word>_<digits>"] },
    },
  },
};
const fine: CompatRecord = {
  v: 1,
  at: 1,
  checks: { "home.graphql.getCoursesFeed": { s: "ok", at: 1, p: "/" } },
};

function storage() {
  const store: Record<string, unknown> = {};
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: (_k: unknown, cb: (x: Record<string, unknown>) => void) =>
          cb(store),
        set: (v: Record<string, unknown>) => {
          Object.assign(store, v);
          return Promise.resolve();
        },
      },
    },
  });
  return store;
}
afterEach(() => vi.unstubAllGlobals());

describe("sending a compatibility report", () => {
  it("off unless switched on, exactly true", () => {
    expect(readStored({}).auto).toBe(false);
    expect(readStored({ teeCompatAuto: "true" }).auto).toBe(false);
    expect(readStored({ teeCompatAuto: true }).auto).toBe(true);
  });

  it("due only when opted in, something is not ok, and it is not the one sent last (or within the hour)", () => {
    const now = 10 * AUTO_EVERY_MS;
    expect(autoDue({ record: broken, auto: false, sent: null }, now)).toBe(
      false,
    );
    expect(autoDue({ record: fine, auto: true, sent: null }, now)).toBe(false);
    expect(autoDue({ record: broken, auto: true, sent: null }, now)).toBe(true);
    const s = readStored({ teeCompat: broken });
    expect(
      autoDue({ ...s, auto: true, sent: { fp: "other", at: now - 1000 } }, now),
    ).toBe(false);
    expect(
      autoDue(
        {
          ...s,
          auto: true,
          sent: { fp: "other", at: now - AUTO_EVERY_MS - 1 },
        },
        now,
      ),
    ).toBe(true);
  });

  it("through the feedback form: its URL, its fields, the report as the message, its own topic, a plain-English first line, Nyuchi's no-reply address", async () => {
    storage();
    const posts: { url: string; body: FormData }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      posts.push({ url, body: init.body as FormData });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const r = await sendReport(broken, "0.12.0", fetchImpl);
    expect(r.ok).toBe(true);
    expect(posts.length).toBe(1);
    expect(posts[0]!.url).toBe(FEEDBACK_URL);
    const fields = Object.fromEntries(posts[0]!.body.entries());
    const message = posts[0]!.body.get("message") as string;
    expect(Object.keys(fields)).toEqual([
      "_subject",
      "topic",
      "message",
      "email",
      "version",
    ]);
    expect(fields.email).toBe("no-reply@nyuchi.com");
    expect(fields.topic).toBe(COMPAT_TOPIC);
    const [first, json] = message.split("\n\n");
    expect(first).toMatch(
      /^Toddle compatibility report, extension 0\.12\.0 on Chrome /,
    );
    expect(JSON.parse(json!)).toMatchObject({
      kind: "tee-compat-report",
      extension: "0.12.0",
    });
    expect(message.length).toBeLessThanOrEqual(5000);
  });

  it("automatically: once per change, never without the opt-in", async () => {
    const store = storage();
    const send = vi.fn(async () => ({ ok: true as const }));
    store.teeCompat = broken;
    expect(await autoSend("0.12.0", undefined, send)).toBe(false);
    expect(send).not.toHaveBeenCalled();
    store.teeCompatAuto = true;
    expect(await autoSend("0.12.0", undefined, send)).toBe(true);
    expect(await autoSend("0.12.0", undefined, send)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("a send that fails gives its claim back", async () => {
    const store = storage();
    store.teeCompat = broken;
    store.teeCompatAuto = true;
    const send = vi.fn(async () => ({
      ok: false as const,
      message: "offline",
    }));
    expect(await autoSend("0.12.0", undefined, send)).toBe(false);
    expect(store.teeCompatSent).toEqual({ fp: "", at: 0 });
  });
});
