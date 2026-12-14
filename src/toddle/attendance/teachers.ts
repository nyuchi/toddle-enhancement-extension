/**
 * A class's primary teachers, for the dashboard's "Now: class · teacher"
 * line: Toddle's getCourseDetailsBatch query, through the extension's one query
 * channel (src/page-world/hook.js, in the page world, which holds Toddle's sign-in,
 * runs only the queries on the allow-list and refuses any mutation).
 *
 * The query text is the allow-list's own (src/page-world/queries.js, TEEQueries, also
 * loaded in this world), never a copy: hook.js runs a query only when it is
 * that text word for word. The answer comes back on a port of ours (a
 * MessageChannel), so no other script on the page hears it; one already
 * listening can answer first (SECURITY.md, "The honest limit"), so the
 * answer is shape-checked here and only ever drawn as text.
 *
 * "Primary teacher" is Toddle's own setting (Class settings > Staff members
 * > Primary teacher), stored as the staff member's userMap link to the
 * class; never the order of a list. As src/toddle/roster.js reads it.
 */

interface QueriesApi {
  classTeachers(n: number): string;
  readonly MAX_CLASSES: number;
}

declare global {
  interface Window {
    /** src/page-world/queries.js: every query the extension may send. */
    TEEQueries?: QueriesApi;
  }
}

/** A class's primary teachers, as the line shows them. */
export interface ClassTeachers {
  /** "Ian Page" (", " between several); "" when none is set. */
  names: string;
  /** "Ian Page — Head of Science": each with their Display Title, for
      hover. */
  titles: string;
}

const NONE: ClassTeachers = { names: "", titles: "" };

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function personName(u: Record<string, unknown>): string {
  return [str(u["preferredName"]) || str(u["firstName"]), str(u["lastName"])]
    .filter(Boolean)
    .join(" ")
    .slice(0, 200);
}

/** The staff member's Display Title (displayRole), else the generic type
    (designation.title, "Teacher"). */
function displayTitle(u: Record<string, unknown>): string {
  const d = u["designation"];
  return (
    str(u["displayRole"]) ||
    (d && typeof d === "object"
      ? str((d as Record<string, unknown>)["title"])
      : "")
  ).slice(0, 200);
}

const edgesOf = (v: unknown): unknown[] => {
  const e =
    v && typeof v === "object" ? (v as { edges?: unknown }).edges : null;
  return Array.isArray(e) ? e : [];
};

/** The primary teachers of one class node: staff linked to the learning
    course or a subject, not removed from the class, each once. Pure. */
export function primaryTeachers(node: unknown): ClassTeachers {
  if (!node || typeof node !== "object") return NONE;
  const seen = new Set<string>();
  const people: { name: string; title: string }[] = [];
  for (const e of edgesOf((node as { userMap?: unknown }).userMap)) {
    const n =
      e && typeof e === "object" ? (e as { node?: unknown }).node : null;
    if (!n || typeof n !== "object") continue;
    const { isRemovedFromClass, entities } = n as {
      isRemovedFromClass?: unknown;
      entities?: unknown;
    };
    if (isRemovedFromClass || !Array.isArray(entities)) continue;
    for (const en of entities as unknown[]) {
      const u =
        en && typeof en === "object" ? (en as { user?: unknown }).user : null;
      if (!u || typeof u !== "object") continue;
      const user = u as Record<string, unknown>;
      const id = user["id"];
      if (
        (typeof id !== "string" && typeof id !== "number") ||
        seen.has(`${id}`)
      )
        continue;
      seen.add(`${id}`);
      people.push({ name: personName(user), title: displayTitle(user) });
    }
  }
  return {
    names: people
      .map((p) => p.name)
      .filter(Boolean)
      .join(", "),
    titles: people
      .map((p) => p.name + (p.title ? ` — ${p.title}` : ""))
      .join(", "),
  };
}

/** { classId: ClassTeachers } from a getCourseDetailsBatch answer for `ids`
    (c0, c1, …). A class Toddle did not return has none. Pure. */
export function parseClassTeachers(
  result: unknown,
  ids: readonly string[],
): Record<string, ClassTeachers> {
  const data =
    result && typeof result === "object"
      ? (result as { data?: unknown }).data
      : null;
  const out: Record<string, ClassTeachers> = {};
  ids.forEach((id, i) => {
    const node =
      data && typeof data === "object"
        ? (data as Record<string, unknown>)[`c${i}`]
        : null;
    out[id] = primaryTeachers(node);
  });
  return out;
}

/* ---------- the query channel (src/page-world/hook.js) ---------- */

const NOT_READY_RETRIES = 10;
let seq = 0;

/** Run one allowed query through hook.js. Waits (up to ten seconds) for
    the hook to have Toddle's sign-in: it has none until Toddle makes its
    first request. */
function query(
  opName: string,
  text: string,
  variables: Record<string, string>,
  attempt = 0,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const id = `tee-att-q${++seq}`;
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error("timeout"));
    }, 25000);
    channel.port1.onmessage = (ev: MessageEvent) => {
      clearTimeout(timer);
      channel.port1.close();
      const p: unknown = ev.data;
      if (!p || typeof p !== "object" || (p as { id?: unknown }).id !== id)
        return reject(new Error("bad answer"));
      const { error, result } = p as { error?: unknown; result?: unknown };
      if (error === "not-ready" && attempt < NOT_READY_RETRIES) {
        setTimeout(() => {
          query(opName, text, variables, attempt + 1).then(resolve, reject);
        }, 1000);
        return;
      }
      if (error)
        return reject(
          new Error(typeof error === "string" ? error : "query failed"),
        );
      if (!result || typeof result !== "object")
        return reject(new Error("no result"));
      resolve(result);
    };
    window.postMessage(
      {
        source: "GBX_CONTENT",
        type: "GBX_QUERY",
        id,
        opName,
        query: text,
        variables,
      },
      location.origin,
      [channel.port2],
    );
  });
}

/**
 * The primary teachers of each class asked for (ids of digits only), in as
 * few requests as the allow-list lets (MAX_CLASSES a request). Rejects when
 * the allow-list is not loaded in this world, or Toddle cannot be asked.
 */
export async function classTeachers(
  classIds: readonly string[],
): Promise<Record<string, ClassTeachers>> {
  const Q = window.TEEQueries;
  if (!Q || typeof Q.classTeachers !== "function")
    throw new Error("no query list");
  const ids = [...new Set(classIds)].filter((id) => /^\d{1,30}$/.test(id));
  const batch = Math.max(1, Math.min(40, Number(Q.MAX_CLASSES) || 40));
  const out: Record<string, ClassTeachers> = {};
  for (let i = 0; i < ids.length; i += batch) {
    const part = ids.slice(i, i + batch);
    const variables: Record<string, string> = {};
    part.forEach((id, n) => (variables[`c${n}`] = id));
    const result = await query(
      "getCourseDetailsBatch",
      Q.classTeachers(part.length),
      variables,
    );
    Object.assign(out, parseClassTeachers(result, part));
  }
  return out;
}
