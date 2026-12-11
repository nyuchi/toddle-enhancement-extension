// @vitest-environment node
/**
 * The home page's two halves together: the real page half
 * (src/page-world/courses-page.js, in a realm of its own) and the course list service
 * (service.ts), on a real MessageChannel, with Toddle's answers stood in.
 * What Toddle gets, what the extension learns, and what happens when the
 * extension's world does not answer.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createFeed } from "./feed";
import { homeService, startHomeService, teacherNames } from "./service";
import { ME, QUERY, feed } from "./test-feed";

const SOURCE = readFileSync(
  resolve(process.cwd(), "src/page-world/courses-page.js"),
  "utf8",
);
const API = "https://web.toddleapp.com/graphql";

afterEach(() => vi.unstubAllGlobals());

/** The extension's world: a window, its storage and chrome's. */
function isolated(
  stored: Record<string, unknown> = {},
  ls: Record<string, string> = {},
) {
  const win = {} as Window & Record<string, unknown>;
  vi.stubGlobal("window", win);
  vi.stubGlobal("chrome", {
    storage: {
      local: { get: (_k: unknown, cb: (g: object) => void) => cb(stored) },
      onChanged: { addListener: () => {} },
    },
  });
  return {
    win,
    storage: { getItem: (k: string) => ls[k] ?? null },
    ls,
  };
}

/** The page half on Toddle's page: `answer` is Toddle's server. */
function page(answer: (body: unknown) => unknown) {
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const sent: unknown[] = [];
  let reloads = 0;
  const window = {
    location: {
      origin: "https://web.toddleapp.com",
      href: "https://web.toddleapp.com/platform/1/courses",
      reload: () => reloads++,
    },
    addEventListener: (t: string, fn: (e: unknown) => void) =>
      (listeners[t] ||= []).push(fn),
    removeEventListener: (t: string, fn: (e: unknown) => void) => {
      const l = listeners[t] || [];
      if (l.includes(fn)) l.splice(l.indexOf(fn), 1);
    },
    TEEQueries: { isToddleGraphql: (u: string) => u === API },
    fetch: (_u: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as unknown;
      sent.push(body);
      return Promise.resolve(
        new Response(JSON.stringify(answer(body)), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    },
  };
  const ctx = createContext({
    window,
    document: { getElementById: () => null },
    URL,
    Response,
    Request,
    MessagePort,
    MessageEvent,
    JSON,
    Promise,
    setTimeout,
  });
  runInContext(SOURCE, ctx);
  const channel = new MessageChannel();
  for (const fn of listeners["tee-home-port"] || [])
    fn({ ports: [channel.port2] });
  return {
    window,
    sent,
    reloads: () => reloads,
    port: channel.port1,
    close: () => channel.port1.close(),
    feed: (variables: Record<string, unknown>) =>
      window
        .fetch(API, {
          body: JSON.stringify([
            { operationName: "getCoursesFeed", query: QUERY, variables },
          ]),
        } as never)
        .then((r: Response) => r.json() as Promise<unknown[]>),
  };
}

const settle = () => new Promise((r) => setTimeout(r, 20));
const vars = (extra: Record<string, unknown> = {}) => ({
  organizationId: "org",
  classesFilters: { userId: ME },
  ...extra,
});

describe("the home page's two halves", () => {
  it("Toddle gets the shape it asked for; the extension learns each class's teachers", async () => {
    const w = isolated();
    const p = page(() => [feed()]);
    const service = startHomeService(
      p.port,
      createFeed({ storage: w.storage }),
    );
    expect(homeService(w.win)).toBe(service);
    await settle();
    const [back] = (await p.feed(vars())) as [ReturnType<typeof feed>];
    const k1 = back.data.node.learningCourses.edges[0]!.node.classes[0]!;
    expect("collaborator" in k1).toBe(false);
    expect("userMap" in k1).toBe(false);
    /* the request went out with the fields added, inside the classes */
    expect(JSON.stringify(p.sent[0])).toMatch(
      /classes\(filters: \$classesFilters\) \{ collaborator/,
    );
    const s = service.state();
    expect(s.teachers.get("k1")).toEqual({ primary: "Sam Price", mine: false });
    expect(s.teachers.get("k2")?.mine).toBe(true);
    expect(s.haveMine).toBe(true);
    expect(s.feedAt).toBeGreaterThan(0);
    p.close();
  });

  it("My classes, chosen and switched on: bigger pages, and only your classes", async () => {
    const w = isolated({}, { "tee-course-view": "MY_CLASSES" });
    const p = page(() => [feed()]);
    startHomeService(p.port, createFeed({ storage: w.storage }));
    await settle();
    const [back] = (await p.feed(vars())) as [ReturnType<typeof feed>];
    expect(JSON.stringify(p.sent[0])).toMatch(/learningCourses\(first: 50/);
    expect(back.data.node.learningCourses.edges.map((e) => e.node.id)).toEqual([
      "c1",
    ]);
    p.close();
  });

  it("the switches off: the page half is told, and Toddle's request goes as Toddle made it", async () => {
    const w = isolated({
      teeSettings: { myClasses: false, teacherNames: false },
    });
    const p = page(() => [{ data: { ok: true } }]);
    startHomeService(p.port, createFeed({ storage: w.storage }));
    await settle();
    await p.feed(vars());
    expect(JSON.stringify(p.sent[0])).not.toMatch(/collaborator/);
    p.close();
  });

  it("the switches not read yet: the first list waits for them, and is not narrowed for a teacher who switched My classes off", async () => {
    const w = isolated({}, { "tee-course-view": "MY_CLASSES" });
    let answer: (g: object) => void = () => {};
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: (_k: unknown, cb: (g: object) => void) => {
            answer = cb;
          },
        },
        onChanged: { addListener: () => {} },
      },
    });
    const p = page(() => [feed()]);
    startHomeService(p.port, createFeed({ storage: w.storage }));
    const pending = p.feed(vars());
    await settle();
    expect(p.sent).toHaveLength(0); // waiting for the switches
    answer({ teeSettings: { myClasses: false } });
    const [back] = (await pending) as [ReturnType<typeof feed>];
    expect(JSON.stringify(p.sent[0])).not.toMatch(/first: 50/);
    expect(back.data.node.learningCourses.edges).toHaveLength(3);
    p.close();
  });

  it("'none of yours here' only after a whole walk of the list", async () => {
    const w = isolated();
    let next = true;
    const p = page(() => {
      const f = feed();
      f.data.node.learningCourses.pageInfo.hasNextPage = next;
      return [f];
    });
    const service = startHomeService(
      p.port,
      createFeed({ storage: w.storage }),
    );
    await settle();
    const v = (after?: string) =>
      vars({
        after,
        filters: { fetchOnlyMappedLearningCourses: false },
        classesFilters: { userId: "999999" },
      });
    await p.feed(v());
    expect(service.state().haveMine).toBe(true);
    next = false;
    await p.feed(v("x"));
    expect(service.state().haveMine).toBe(false);
    p.close();
  });

  it("asked for the list again: Toddle's client, else a reload; and the kept first page answers the next first page, narrowed as it stands now", async () => {
    const w = isolated();
    const p = page(() => [feed()]);
    const service = startHomeService(
      p.port,
      createFeed({ storage: w.storage }),
    );
    await settle();
    await p.feed(vars());
    expect(p.sent).toHaveLength(1);
    /* the list came since: nothing to do */
    service.refetch(0);
    await settle();
    expect(p.reloads()).toBe(0);
    /* not since: no Toddle client on this stub page, so a reload */
    service.refetch(Date.now() + 1);
    await settle();
    expect(p.reloads()).toBe(1);
    /* the next first page comes from the kept one, now with My classes */
    w.ls["tee-course-view"] = "MY_CLASSES";
    const [back] = (await p.feed(vars())) as [ReturnType<typeof feed>];
    expect(p.sent).toHaveLength(1);
    expect(back.data.node.learningCourses.edges.map((e) => e.node.id)).toEqual([
      "c1",
    ]);
    p.close();
  });

  it("a profile's classes' teachers, from what Toddle answers, once per class, plain ids only", async () => {
    const w = isolated();
    /* on Toddle's page: the page's LMS answers (src/lms/active.ts) */
    vi.stubGlobal("location", { href: "https://web.toddleapp.com/" });
    const asked: string[][] = [];
    Object.defineProperty(w.win, "TEE_ROSTER", {
      value: {
        studentRoster: () => Promise.reject(new Error("not asked")),
        classTeachers: (ids: string[]) => {
          asked.push(ids);
          return Promise.resolve({
            7004: { primaryTeachers: [{ name: "Ian Page" }] },
          });
        },
      },
    });
    const service = startHomeService(null, createFeed({ storage: w.storage }));
    service.classTeachers(["7004", "x", "7004 OR 1"]);
    service.classTeachers(["7004"]);
    await settle();
    expect(asked).toEqual([["7004"]]);
    expect(service.state().teachers.get("7004")).toEqual({
      primary: "Ian Page",
      mine: false,
    });
  });

  it("off every LMS, nobody is asked", async () => {
    const w = isolated();
    vi.stubGlobal("location", { href: "https://elsewhere.example/" });
    const asked: string[][] = [];
    Object.defineProperty(w.win, "TEE_ROSTER", {
      value: {
        studentRoster: () => Promise.reject(new Error("not asked")),
        classTeachers: (ids: string[]) => {
          asked.push(ids);
          return Promise.resolve({});
        },
      },
    });
    startHomeService(null, createFeed({ storage: w.storage })).classTeachers([
      "7004",
    ]);
    await settle();
    expect(asked).toEqual([]);
  });

  it("two teachers' names, read as the home page shows them", () => {
    expect(
      teacherNames([
        { id: "1", name: "Ada Huang", email: "", title: "" },
        { id: "2", name: "", email: "", title: "" },
        { id: "3", name: "Sam Price", email: "", title: "" },
      ]),
    ).toBe("Ada Huang, Sam Price");
    expect(teacherNames(undefined)).toBe("");
  });

  it("no answer from the extension's world: Toddle gets its own answer, the added fields taken out", async () => {
    isolated();
    const p = page(() => [feed()]);
    /* nobody answers on the other end */
    p.port.onmessage = () => {};
    const [back] = (await p.feed(vars())) as [ReturnType<typeof feed>];
    const k1 = back.data.node.learningCourses.edges[0]!.node.classes[0]!;
    expect("collaborator" in k1).toBe(false);
    expect("userMap" in k1).toBe(false);
    expect(back.data.node.learningCourses.edges).toHaveLength(3);
    p.close();
  }, 10000);

  it("a page script that plays the page half is checked: nothing of the wrong shape is answered", async () => {
    isolated();
    const channel = new MessageChannel();
    startHomeService(channel.port1, createFeed({ storage: null }));
    const heard: unknown[] = [];
    channel.port2.onmessage = (e) => heard.push(e.data);
    channel.port2.postMessage({
      type: "before",
      id: "x",
      ops: "nope",
      batched: false,
    });
    channel.port2.postMessage({
      type: "after",
      id: "y",
      ops: ["{}"],
      batched: false,
      targets: [0],
      text: "not json",
    });
    await settle();
    expect(
      heard.filter((m) => (m as { type: string }).type === "answer"),
    ).toEqual([{ type: "answer", id: "y", text: null }]);
    channel.port1.close();
  });
});
