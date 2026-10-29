// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { CONTRACTS, FEATURES } from "./contract";

const doc = readFileSync(
  new URL("../../docs/data-schema.md", import.meta.url),
  "utf8",
);
const at = doc.indexOf("## Toddle compatibility");
const section = doc.slice(at, doc.indexOf("\n## ", at + 3));
const FEATURE_IDS = FEATURES.map((f) => f.id).join("|");
const documented = new Set(
  [
    ...section.matchAll(
      new RegExp(`\`((?:${FEATURE_IDS})\\.[a-z-]+\\.[A-Za-z.-]+)\``, "g"),
    ),
  ].map((m) => m[1]),
);

describe("the Toddle contract", () => {
  it("every entry has a unique id, under its feature", () => {
    const ids = CONTRACTS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CONTRACTS)
      expect(c.id.startsWith(c.feature + ".")).toBe(true);
    for (const f of FEATURES)
      expect(CONTRACTS.some((c) => c.feature === f.id)).toBe(true);
  });

  it("docs/data-schema.md has a Toddle compatibility section", () => {
    expect(at).toBeGreaterThan(0);
    expect(documented.size).toBeGreaterThan(10);
  });

  it("every contract is documented, and the document lists no other", () => {
    for (const c of CONTRACTS) expect(documented, c.id).toContain(c.id);
    for (const id of documented)
      expect(
        CONTRACTS.some((c) => c.id === id),
        `${id} is documented but not in src/toddle/contract.ts`,
      ).toBe(true);
  });

  it("every GraphQL operation a contract names is one the extension reads (documented in data-schema.md)", () => {
    for (const c of CONTRACTS.filter((x) => x.kind === "graphql"))
      expect(doc, c.what).toContain("`" + c.what + "`");
  });

  it("the sidebar no longer relies on Toddle's icon module", () => {
    expect(CONTRACTS.some((c) => /icon module|webpack/i.test(c.what))).toBe(
      false,
    );
  });
});
