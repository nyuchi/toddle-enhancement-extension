/**
 * scripts/lib/no-inner-html.mjs: React DOM's two innerHTML writes come out
 * of what ships, and the build fails rather than skip if React changes them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { stripInnerHtml } from "../scripts/lib/no-inner-html.mjs";

const REACT_DOM = readFileSync(
  new URL(
    "../node_modules/react-dom/cjs/react-dom-client.production.js",
    import.meta.url,
  ),
  "utf8",
);
const WRITES = /\.innerHTML\s*=(?!=)/g;

test("React DOM as installed has the writes the patch expects", () => {
  assert.equal(REACT_DOM.match(WRITES)?.length, 3);
});

test("patched, React DOM writes innerHTML nowhere; <script> and dangerouslySetInnerHTML throw", () => {
  const out = stripInnerHtml(REACT_DOM);
  assert.equal(out.match(WRITES), null);
  assert.match(out, /renders no <script> element/);
  assert.equal(out.match(/dangerouslySetInnerHTML is not used by/g)?.length, 2);
});

test("a React DOM that no longer matches fails the build, never a quiet skip", () => {
  assert.throws(
    () =>
      stripInnerHtml(REACT_DOM.replace("(domElement.innerHTML = key)", "x")),
    /React DOM no longer looks as expected/,
  );
  assert.throws(() => stripInnerHtml(""), /no-inner-html/);
});
