/**
 * A Vite plugin: React DOM, as bundled into the extension, with its two
 * innerHTML writes taken out. Mozilla's validator (addons.mozilla.org)
 * flags each as "Unsafe assignment to innerHTML", and neither is a path the
 * extension uses:
 *
 *  - rendering a <script> element: React makes one through
 *    div.innerHTML = "<script></script>" so that it never runs. The
 *    extension renders no <script>; here, asking for one throws.
 *  - dangerouslySetInnerHTML: the extension never uses it
 *    (test/security.test.mjs); here, it throws instead of writing markup.
 *
 * So the bundle carries no innerHTML write at all, and the rule the
 * security test holds the source to also holds for what ships. If React
 * changes the code these match, the build fails: nothing is skipped
 * quietly (test/no-inner-html.test.mjs).
 */

const FILE = /[\\/]react-dom[\\/]cjs[\\/]react-dom-client\.production\.js$/;

const SCRIPT =
  /(\w+) = (\w+)\.createElement\("div"\);\s*\1\.innerHTML = "<script>\\x3c\/script>";\s*\1 = \1\.removeChild\(\s*\1\.firstChild\s*\);/g;
const INNER = /\(domElement\.innerHTML = key\)/g;

const NO_SCRIPT =
  'throw Error("The Toddle Enhancement Extension renders no <script> element.");';
const NO_INNER =
  '(function () { throw Error("dangerouslySetInnerHTML is not used by the Toddle Enhancement Extension."); })()';

/** The patch itself, on React DOM's source text. Pure. */
export function stripInnerHtml(code) {
  const scripts = code.match(SCRIPT)?.length ?? 0;
  const inners = code.match(INNER)?.length ?? 0;
  if (scripts !== 1 || inners !== 2)
    throw new Error(
      `no-inner-html: React DOM no longer looks as expected (script ${scripts}/1, dangerouslySetInnerHTML ${inners}/2); update scripts/lib/no-inner-html.mjs`,
    );
  return code.replace(SCRIPT, NO_SCRIPT).replace(INNER, NO_INNER);
}

export function noInnerHtml() {
  return {
    name: "tee-no-inner-html",
    enforce: "pre",
    transform(code, id) {
      if (!FILE.test(id.split("?")[0])) return null;
      return { code: stripInnerHtml(code), map: null };
    },
  };
}
