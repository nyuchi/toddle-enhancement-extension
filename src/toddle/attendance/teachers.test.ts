import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { classTeachers, parseClassTeachers, primaryTeachers } from "./teachers";

/* The allow-list itself (src/page-world/queries.js), as the isolated world loads it. */
const queriesWindow: {
  TEEQueries?: Window["TEEQueries"] & {
    allowed(op: string, q: string, v: unknown): boolean;
  };
} = {};
runInNewContext(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../src/page-world/queries.js",
    ),
    "utf8",
  ),
  { window: queriesWindow, URL },
);
const Q = queriesWindow.TEEQueries!;

const staff = (id: string, first: string, last: string, role = "") => ({
  id,
  firstName: first,
  lastName: last,
  email: `${first}@school.example`,
  designation: { id: "d", title: "Teacher" },
  displayRole: role,
});
const classNode = {
  id: "7004",
  title: "Chemistry 1",
  collaborator: {
    edges: [{ node: staff("2", "Tari", "Teacher") }],
  },
  userMap: {
    edges: [
      {
        node: {
          isRemovedFromClass: false,
          entities: [
            {
              entityType: "COURSE",
              user: staff("1", "Ian", "Page", "Head of Science"),
            },
          ],
        },
      },
      {
        node: {
          isRemovedFromClass: true,
          entities: [
            { entityType: "COURSE", user: staff("3", "Old", "Teacher") },
          ],
        },
      },
      {
        node: {
          isRemovedFromClass: false,
          entities: [
            { entityType: "SUBJECT", user: staff("1", "Ian", "Page") },
            { entityType: "SUBJECT", user: staff("4", "Sam", "Price") },
          ],
        },
      },
    ],
  },
};

afterEach(() => {
  vi.restoreAllMocks();
  delete window.TEEQueries;
});

describe("a class's primary teachers", () => {
  it("are the staff linked to the class, not removed, each once; never the class's first teacher", () => {
    expect(primaryTeachers(classNode)).toEqual({
      names: "Ian Page, Sam Price",
      titles: "Ian Page — Head of Science, Sam Price — Teacher",
    });
  });

  it("none set, or an answer that is not one: none", () => {
    for (const bad of [
      null,
      "x",
      {},
      { userMap: { edges: "x" } },
      {
        userMap: {
          edges: [null, { node: { entities: [{ user: { id: {} } }] } }],
        },
      },
    ])
      expect(primaryTeachers(bad)).toEqual({ names: "", titles: "" });
  });

  it("each class asked for, by its place in the answer; a class Toddle did not return has none", () => {
    expect(
      parseClassTeachers({ data: { c0: classNode, c1: null } }, [
        "7004",
        "7009",
      ]),
    ).toEqual({
      "7004": primaryTeachers(classNode),
      "7009": { names: "", titles: "" },
    });
    expect(parseClassTeachers(null, ["1"])).toEqual({
      "1": { names: "", titles: "" },
    });
  });
});

describe("asking Toddle, through the query channel", () => {
  function channel(reply: (msg: Record<string, unknown>) => unknown) {
    const sent: Record<string, unknown>[] = [];
    vi.spyOn(window, "postMessage").mockImplementation(((
      data: Record<string, unknown>,
      origin: string,
      transfer: MessagePort[],
    ) => {
      expect(origin).toBe(location.origin);
      sent.push(data);
      transfer[0]!.postMessage(reply(data));
    }) as typeof window.postMessage);
    return sent;
  }

  it("sends the allow-list's own query, word for word, with the ids as variables", async () => {
    window.TEEQueries = Q;
    const sent = channel((m) => ({
      id: m["id"],
      result: { data: { c0: classNode, c1: null } },
    }));
    const got = await classTeachers(["7004", "7009", "7004", "not-an-id"]);
    expect(sent).toHaveLength(1);
    const m = sent[0]!;
    expect(m).toMatchObject({
      source: "GBX_CONTENT",
      type: "GBX_QUERY",
      opName: "getCourseDetailsBatch",
      variables: { c0: "7004", c1: "7009" },
    });
    /* hook.js runs it only if the gate allows it, exactly */
    expect(
      Q.allowed("getCourseDetailsBatch", m["query"] as string, m["variables"]),
    ).toBe(true);
    expect(got["7004"]?.names).toBe("Ian Page, Sam Price");
    expect(got["7009"]?.names).toBe("");
  });

  it("asks in batches the allow-list allows", async () => {
    window.TEEQueries = Q;
    const sent = channel((m) => ({ id: m["id"], result: { data: {} } }));
    const ids = Array.from({ length: Q.MAX_CLASSES + 5 }, (_, i) =>
      String(9000 + i),
    );
    const got = await classTeachers(ids);
    expect(
      sent.map((m) => Object.keys(m["variables"] as object).length),
    ).toEqual([Q.MAX_CLASSES, 5]);
    for (const m of sent)
      expect(
        Q.allowed(
          "getCourseDetailsBatch",
          m["query"] as string,
          m["variables"],
        ),
      ).toBe(true);
    expect(Object.keys(got)).toHaveLength(ids.length);
  });

  it("an answer to another question, or an error, is no answer", async () => {
    window.TEEQueries = Q;
    channel(() => ({
      id: "someone-else",
      result: { data: { c0: classNode } },
    }));
    await expect(classTeachers(["7004"])).rejects.toThrow("bad answer");
    vi.restoreAllMocks();
    channel((m) => ({ id: m["id"], error: "not-allowed" }));
    await expect(classTeachers(["7004"])).rejects.toThrow("not-allowed");
  });

  it("without the allow-list in this world, nothing is asked", async () => {
    const post = vi.spyOn(window, "postMessage");
    await expect(classTeachers(["7004"])).rejects.toThrow("no query list");
    expect(post).not.toHaveBeenCalled();
  });
});
