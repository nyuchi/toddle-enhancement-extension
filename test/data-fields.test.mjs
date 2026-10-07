/**
 * docs/data-schema.md is what schools and Toddle read to know what the
 * extension takes from Toddle. It says it is checked against the code; this
 * is that check. The query allow-list (src/page-world/queries.js allowed()) is the
 * only way the extension can ask Toddle for anything, so every query it
 * allows must have its section in the document, and the document must
 * describe no query the code does not allow. The rebuild's typed list of
 * queries (src/features/define.ts QueryName) must be the same list.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const allowedFn = (() => {
  const src = read("src/page-world/queries.js");
  const at = src.indexOf("function allowed(");
  return src.slice(at, src.indexOf("\n  }\n", at));
})();
const ALLOWED = new Set(
  [...allowedFn.matchAll(/opName === "(\w+)"/g)].map((m) => m[1]),
);

const doc = read("docs/data-schema.md");
const section = doc.slice(
  doc.indexOf("## The queries, field by field"),
  doc.indexOf("\n## ", doc.indexOf("## The queries, field by field") + 3),
);
const DOCUMENTED = new Set(
  [...section.matchAll(/^### (.+)$/gm)].flatMap((m) =>
    [...m[1].matchAll(/`(\w+)`/g)].map((x) => x[1]),
  ),
);

test("the code allows queries, and the document has a section for them", () => {
  assert.ok(ALLOWED.size >= 6, [...ALLOWED].join(","));
  assert.ok(DOCUMENTED.size >= 6, [...DOCUMENTED].join(","));
});

test("every query the code allows is described in docs/data-schema.md", () => {
  for (const q of ALLOWED)
    assert.ok(DOCUMENTED.has(q), `${q} is allowed but not documented`);
});

test("the document describes no query the code does not allow", () => {
  for (const q of DOCUMENTED)
    assert.ok(ALLOWED.has(q), `${q} is documented but not allowed`);
});

test("the rebuild's typed query list is the same list", () => {
  const define = read("src/features/define.ts");
  const block = define.slice(
    define.indexOf("export type QueryName"),
    define.indexOf(";", define.indexOf("export type QueryName")),
  );
  const typed = new Set([...block.matchAll(/"(\w+)"/g)].map((m) => m[1]));
  assert.deepEqual([...typed].sort(), [...ALLOWED].sort());
});

test("every query a feature needs is one the code allows", () => {
  const reg = read("src/features/registry.ts");
  for (const m of reg.matchAll(/needs: \[([^\]]*)\]/g))
    for (const q of m[1].matchAll(/"(\w+)"/g))
      assert.ok(ALLOWED.has(q[1]), `registry needs ${q[1]}`);
});
