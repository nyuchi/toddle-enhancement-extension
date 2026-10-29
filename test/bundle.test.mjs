/**
 * What ships, checked as it ships. The closed-loop and security tests read
 * the source (src/); this reads build/, the bundles Vite+ made from
 * it, React, Radix and every other npm package included: the code that
 * actually runs on Toddle's pages and on the extension's own. `npm test`
 * builds first (scripts/build-pages.mjs), so these are never stale.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";

const root = new URL("../build/", import.meta.url);
const walk = (u) =>
  readdirSync(u).flatMap((n) => {
    const c = new URL(n, u);
    return statSync(c).isDirectory() ? walk(new URL(`${n}/`, u)) : [c];
  });
const files = walk(root);
const name = (u) => u.pathname.slice(root.pathname.length);
const JS = files.filter((u) => u.pathname.endsWith(".js"));
const HTML = files.filter((u) => u.pathname.endsWith(".html"));
const text = (u) => readFileSync(u, "utf8");
const CONTENT = "content/toddle.js"; // runs on Toddle's pages
const START = "content/start.js"; // runs on Toddle's pages, at document_start

const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";

test("the build is there: the pages and the script that runs on Toddle", () => {
  assert.ok(JS.some((u) => name(u) === CONTENT));
  assert.ok(JS.some((u) => name(u) === START));
  assert.deepEqual(HTML.map(name).sort(), [
    "src/pages/menu.html",
    "src/pages/options.html",
    "src/pages/welcome.html",
  ]);
});

test("no shipped script evaluates strings, reads cookies or opens another channel", () => {
  for (const u of JS) {
    const c = text(u);
    for (const re of [
      /\beval\(/,
      /new Function\(/,
      /document\.cookie/,
      /indexedDB/,
      /XMLHttpRequest/,
      /sendBeacon/,
      /\bWebSocket\b/,
      /\bEventSource\b/,
      /importScripts/,
      /chrome\.(cookies|history|scripting|webRequest|downloads|management|debugger|identity|tabs\.executeScript)/,
    ])
      assert.doesNotMatch(c, re, `${name(u)}: ${re}`);
  }
});

/* Three fetches in everything that ships, deliberately: the feedback
   form's, in the menu; the background worker's daily GET of the signed
   revocation list (build/background.js, built from src/background since
   the page-half trim; before it, src/background.js, outside build/); and
   the licence page's redemption of a claim link (src/lib/claim.ts, 0.12.0).
   None runs on Toddle's pages. */
test("three fetches in everything that ships: the feedback form's, the worker's revocation list, the licence page's claim", () => {
  /* the worker is built unminified, with its doc comments: read its code */
  const code = (u) =>
    name(u) === "background.js"
      ? text(u).replace(/\/\*[\s\S]*?\*\//g, "")
      : text(u);
  const hits = JS.flatMap((u) =>
    [...code(u).matchAll(/[^\w$.]fetch[^\w]/g)].map(() => name(u)),
  );
  assert.equal(hits.length, 3, hits.join(","));
  assert.ok(hits.includes("background.js"), hits.join(","));
  const optionsFile = hits.find((h) => /^(assets\/)?options-/.test(h));
  assert.ok(optionsFile, hits.join(","));
  const options = text(JS.find((u) => name(u) === optionsFile));
  /* the claim API, and the claim page's origin (to read a pasted link) */
  assert.deepEqual(
    options.match(/https:\/\/licenses\.nyuchi\.com[^\s"'`]*/g).sort(),
    [
      "https://licenses.nyuchi.com",
      "https://licenses.nyuchi.com/v1/claims/redeem",
    ],
  );
  const menuFile = hits.find((h) => h !== "background.js" && h !== optionsFile);
  const menu = text(JS.find((u) => name(u) === menuFile));
  assert.deepEqual(menu.match(/https:\/\/formspree\.io[^\s"'`]*/g), [
    FEEDBACK_URL,
  ]);
  assert.ok(!menuFile.startsWith("content/"), "never on Toddle's pages");
  const worker = text(JS.find((u) => name(u) === "background.js"));
  assert.match(
    worker,
    /fetch\(REVOCATIONS_URL, \{\s*method: "GET",\s*credentials: "omit",/,
  );
  assert.deepEqual(worker.match(/https?:\/\/[^\s"'`]+/g), [
    "https://licenses.nyuchi.com/v1/revocations",
    /* the claim page's origin, which a message must come from */
    "https://licenses.nyuchi.com",
  ]);
});

/* Every address in the bundles: pages a teacher opens in a tab, XML
   namespaces (the Excel export's too), React's error-page links (text in an error message, never
   fetched), a licence comment, Mzizi's documentation labels (data
   attributes), Toddle, and the feedback form. */
const ALLOWED = [
  /^http:\/\/www\.w3\.org\/(1999\/xlink|2000\/svg|XML\/1998\/namespace|1998\/Math\/MathML)$/,
  /* the Excel export's namespaces (src/lib/xlsx.ts), written into the file */
  /^http:\/\/schemas\.openxmlformats\.org\/(spreadsheetml\/2006\/main|officeDocument\/2006\/relationships|package\/2006\/(relationships|content-types))$/,
  /^https:\/\/react\.dev\/errors\/$/,
  /^https:\/\/tailwindcss\.com$/,
  /^https:\/\/mzizi\.dev\/components\/[\w-]+$/,
  /^https:\/\/web\.toddleapp\.com$/,
  /^https:\/\/learning\.nyuchi\.com\/toddle-enhancement-extension(#pricing)?$/,
  /^https:\/\/support\.nyuchi\.com\/en\/collections\/19764027-how-to-use-the-toddle-enhancement-extension$/,
  /^https:\/\/learning\.nyuchi\.com\/toddle-enhancement-extension\/releases#v$/,
  /^https:\/\/formspree\.io\/f\/xdekjwvj$/,
  /* the two plans' checkouts (src/lib/licence.ts PLANS): pages a teacher
     opens to buy, never fetched */
  /^https:\/\/buymeacoffee\.com\/bryany\/e\/58173[78]$/,
];
test("every address in the shipped bundles is a known one", () => {
  for (const u of JS)
    for (const url of text(u).match(/https?:\/\/[^\s"'`)<>\\]+/g) || [])
      assert.ok(
        ALLOWED.some((re) => re.test(url)) ||
          /* the worker's one GET, of the signed revocation list */
          (name(u) === "background.js" &&
            url === "https://licenses.nyuchi.com/v1/revocations") ||
          /* the claim page's origin: what the worker checks a message
             against, and where the licence page redeems a claim link */
          ((name(u) === "background.js" ||
            /^(assets\/)?options-/.test(name(u))) &&
            url === "https://licenses.nyuchi.com") ||
          /* the licence page's one POST, redeeming a claim link */
          (/^(assets\/)?options-/.test(name(u)) &&
            url === "https://licenses.nyuchi.com/v1/claims/redeem"),
        `${name(u)}: unexpected address ${url}`,
      );
});

/* On Toddle's pages the extension reads its storage, asks the background
   worker to open the licence page (gradebook toolbar, a person's click
   only) and reads its own version (the toolbar): nothing else of chrome. */
test("on Toddle's pages: one shadow root mode, closed; storage, the licence page and the version the only chrome APIs", () => {
  const c = text(JS.find((u) => name(u) === CONTENT));
  assert.equal((c.match(/attachShadow\(/g) || []).length, 1);
  assert.equal((c.match(/`closed`|"closed"/g) || []).length, 1);
  assert.doesNotMatch(c, /mode:\s*[`"]open[`"]/);
  const apis = new Set(c.match(/chrome\.[a-zA-Z]+\.[a-zA-Z]+/g) || []);
  assert.deepEqual([...apis].sort(), [
    "chrome.runtime.getManifest",
    "chrome.runtime.sendMessage",
    "chrome.storage.local",
    "chrome.storage.onChanged",
  ]);
  /* the one message it sends: open the licence page */
  assert.deepEqual(
    [...new Set(c.match(/sendMessage\(\{[^}]*\}/g) || [])],
    ["sendMessage({type:`GBX_OPEN_OPTIONS`}"],
  );
});

/* At document_start, before Toddle's scripts: no React, nothing drawn. It
   sets the flags class from the page's copy, hands every page half its
   private port, installs the switches and the licence, and carries them
   into the page; and it answers the home page's half about Toddle's
   course list (src/toddle/home/). Its chrome APIs: storage, and the
   licence's one message to the background worker. */
test("on Toddle's pages at document_start: the flags class, the page halves' ports, the switches and the licence, and nothing else", () => {
  const c = text(JS.find((u) => name(u) === START));
  assert.ok(c.length < 24000, `start.js is ${c.length} bytes`);
  assert.doesNotMatch(c, /attachShadow|createElement|innerHTML|react/i);
  for (const ev of [
    "tee-flags-port",
    "tee-home-port",
    "tee-sidebar-port",
    "tee-attendance-port",
    "tee-gradebook-port",
    "tee-viewer-port",
  ])
    assert.match(c, new RegExp(ev));
  assert.match(c, /tee-conceal-flags/);
  const apis = new Set(c.match(/chrome\.[a-zA-Z]+\.[a-zA-Z]+/g) || []);
  assert.deepEqual([...apis].sort(), [
    "chrome.runtime.lastError",
    "chrome.runtime.sendMessage",
    "chrome.storage.local",
    /* the licence: the school's key, when Chrome policy sets one */
    "chrome.storage.managed",
    "chrome.storage.onChanged",
  ]);
  /* messages on private ports only (the canvas half's first state, the
     home page service's answers, the viewer question); nothing on the
     window, and no settings message or nonce any more */
  assert.doesNotMatch(c, /window\.postMessage|TEE_SETTINGS|data-tee-sn/);
  assert.equal((c.match(/\.postMessage\(/g) || []).length, 3);
});

/* The Attendance dashboard (src/features/attendance-now): its lines in the
   same closed shadow roots, and on Toddle's own cells only the rules for
   the hidden line and the border, its colour Toddle's token. */
test("on Toddle's pages: the dashboard's rules for Toddle's own cells, and no more", () => {
  const c = text(JS.find((u) => name(u) === CONTENT));
  for (const s of [
    "attendance-now",
    "tee-attendance-style",
    "[data-tee-sub=hidden]{display:none!important}",
    ".tee-now-col:after",
    /* Toddle's teal where src/tokens/live.ts adopted it, ours otherwise */
    "--tee-now-border:var(--tee-live-interactive-secondary,#008392)",
  ])
    assert.ok(c.replace(/\s+/g, "").includes(s.replace(/\s+/g, "")), s);
});

test("the built pages load only the extension's own files, with no inline script", () => {
  for (const u of HTML) {
    const html = text(u);
    for (const [, src] of html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g))
      assert.match(
        src,
        /^(\.\.\/\.\.\/assets\/[\w-]+\.js|\/src\/(licence|settings)\.js)$/,
        `${name(u)}: ${src}`,
      );
    for (const [, href] of html.matchAll(/<link[^>]*\bhref="([^"]+)"/g))
      assert.match(
        href,
        /^\.\.\/\.\.\/assets\/[\w-]+\.(css|js)$/,
        `${name(u)}: ${href}`,
      );
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>\s*\S/, name(u));
    assert.doesNotMatch(html, /\son[a-z]+=/i, `${name(u)}: inline handler`);
  }
});
