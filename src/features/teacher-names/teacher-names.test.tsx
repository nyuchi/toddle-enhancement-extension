import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { catchShadowRoots, testEnv } from "@/features/home/test-env";

import { teacherNames } from "./index";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const HOME = (id: string, title: string) =>
  `<div data-test-id="course-feed-table-class-${id}"><div class="CourseFeed__classesLeftContainer___x"><div class="text-body">${title}</div></div></div>`;
const PROFILE = (id: string, title: string) =>
  `<div class="Classes__classContainer___x"><div class="Classes__titleLabel___x">${title}</div><button data-test-id="studentProfile-classes-removeClass-${id}-button"></button></div>`;

const teachers = (o: Record<string, string>) =>
  new Map(
    Object.entries(o).map(([id, primary]) => [id, { primary, mine: false }]),
  );

const hosts = () => [
  ...document.querySelectorAll('[data-tee-feature="teacher-names"]'),
];

describe("teacher names", () => {
  it("beside each class that has a primary teacher, in a closed shadow root, as text", async () => {
    const roots = catchShadowRoots();
    document.body.innerHTML =
      HOME("7001", "Biology 1") + HOME("7003", "Physics 1");
    const t = testEnv({
      page: { teachers: teachers({ "7001": "Sam <b>Price</b>", "7003": "" }) },
    });
    const part = teacherNames(t.env);
    await act(async () => part.scan());
    const [host] = hosts();
    expect(hosts()).toHaveLength(1);
    expect(host?.closest('[data-test-id$="-7001"]')).not.toBeNull();
    expect(host?.shadowRoot).toBeNull(); // closed
    const span = roots.get(host!)?.querySelector(".tee-primary-teacher");
    expect(span?.textContent).toBe("Sam <b>Price</b>");
    expect(span?.querySelector("b")).toBeNull();
    expect(span?.getAttribute("title")).toBe("Primary teacher");
    /* Toddle's own text is untouched */
    expect(document.body.textContent).toBe("Biology 1Physics 1");
  });

  it("follows a changed name, and a scan with nothing new changes nothing", async () => {
    const roots = catchShadowRoots();
    document.body.innerHTML = HOME("7001", "Biology 1");
    const t = testEnv({
      page: { teachers: teachers({ "7001": "Ada Huang" }) },
    });
    const part = teacherNames(t.env);
    await act(async () => part.scan());
    const host = hosts()[0]!;
    await act(async () => part.scan());
    expect(hosts()[0]).toBe(host);
    await act(async () =>
      t.page.set((p) => ({
        ...p,
        teachers: teachers({ "7001": "Sam Price" }),
      })),
    );
    await act(async () => part.scan());
    expect(hosts()[0]).toBe(host);
    expect(roots.get(host)?.textContent).toBe("Sam Price");
  });

  for (const [why, opts] of [
    ["the licence unknown", { licence: "unknown" }],
    ["no licence", { licence: "none" }],
    ["its switch off", { settings: { teacherNames: false } }],
    ["the master switch off", { settings: { enabled: false } }],
  ] as const)
    it(`none with ${why}, and any shown are taken away`, async () => {
      document.body.innerHTML = HOME("7001", "Biology 1");
      const t = testEnv({
        page: { teachers: teachers({ "7001": "Sam Price" }) },
      });
      const part = teacherNames(t.env);
      await act(async () => part.scan());
      expect(hosts()).toHaveLength(1);
      await act(async () =>
        t.context.set((c) => ({
          ...c,
          ...("licence" in opts ? { licence: opts.licence } : {}),
          ...("settings" in opts ? { settings: opts.settings } : {}),
        })),
      );
      await act(async () => part.scan());
      expect(hosts()).toHaveLength(0);
      expect(t.half.classTeachers).not.toHaveBeenCalled();
    });

  it("the page half's state arriving before the switches are read shows nothing, and asks nothing, until they are", async () => {
    document.body.innerHTML =
      HOME("7001", "Biology 1") + PROFILE("7004", "Chemistry 1");
    const t = testEnv({
      page: { teachers: teachers({ "7001": "Sam Price" }) },
    });
    await act(async () => t.context.set((c) => ({ ...c, settings: null })));
    const part = teacherNames(t.env);
    await act(async () => part.scan());
    expect(hosts()).toHaveLength(0);
    expect(t.half.classTeachers).not.toHaveBeenCalled();
    /* read, and on: they show */
    await act(async () => t.context.set((c) => ({ ...c, settings: {} })));
    await act(async () => part.scan());
    expect(hosts()).toHaveLength(1);
    expect(t.half.classTeachers).toHaveBeenCalledWith(["7004"]);
  });

  it("a profile with more classes than the page half takes at once: every one is asked", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => String(9000 + i));
    document.body.innerHTML = ids.map((id) => PROFILE(id, "Class")).join("");
    const t = testEnv();
    const part = teacherNames(t.env);
    await act(async () => part.scan());
    const asked = t.half.classTeachers.mock.calls.flatMap(
      ([list]) => list as string[],
    );
    expect(new Set(asked)).toEqual(new Set(ids));
  });

  it("a profile's classes are asked of the page half, once each", async () => {
    document.body.innerHTML =
      PROFILE("7001", "Biology 1") + PROFILE("7004", "Chemistry 1");
    const t = testEnv({
      page: { teachers: teachers({ "7001": "Sam Price" }) },
    });
    const part = teacherNames(t.env);
    await act(async () => part.scan());
    await act(async () => part.scan());
    expect(t.half.classTeachers).toHaveBeenCalledTimes(1);
    expect(t.half.classTeachers).toHaveBeenCalledWith(["7004"]);
    expect(hosts()).toHaveLength(1);
  });

  it("without the page half: nothing", async () => {
    document.body.innerHTML = HOME("7001", "Biology 1");
    const t = testEnv({
      page: { teachers: teachers({ "7001": "Sam Price" }) },
    });
    const part = teacherNames({ ...t.env, half: null });
    await act(async () => part.scan());
    expect(hosts()).toHaveLength(0);
  });
});
