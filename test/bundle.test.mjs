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

/* Either licence server host (licenses.nyuchi.com, licences.nyuchi.dev). */
const LICENCE_HOST = /licen[cs]es\.nyuchi\./;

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
const SIGNUP_URL = "https://formspree.io/f/mwlognpj";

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
      /chrome\.(cookies|history|webRequest|downloads|management|debugger|tabs\.executeScript)/,
      /* the teacher's Google sign-in and Classroom's script: the worker's
         alone (src/background/classroom.ts, lms-scripts.ts) */
      ...(name(u) === "background.js" ? [] : [/chrome\.(scripting|identity)/]),
    ])
      assert.doesNotMatch(c, re, `${name(u)}: ${re}`);
  }
});

/* One fetch in the extension's pages and content scripts, deliberately:
   the feedback form's, in the extension's own pages (the toolbar menu's
   form, and a Toddle compatibility report sent the same way). The
   background worker's one: Google Classroom's API, for a teacher who
   turned Classroom on (src/background/classroom.ts). From 0.22.0 there is
   no revocation list and no claim link to redeem. None runs on Toddle's
   pages, or on Classroom's. */
test("one fetch in everything that ships: the feedback form's, and the worker's Classroom API", () => {
  /* the worker is built unminified, with its doc comments: read its code */
  const code = (u) =>
    name(u) === "background.js"
      ? text(u).replace(/\/\*[\s\S]*?\*\//g, "")
      : text(u);
  const hits = JS.filter((u) => name(u) !== "background.js").flatMap((u) =>
    [...code(u).matchAll(/[^\w$.]fetch[^\w]/g)].map(() => name(u)),
  );
  assert.equal(hits.length, 1, hits.join(","));
  /* the worker: one call of fetch, through classroom.ts's deps */
  const wcode = code(JS.find((u) => name(u) === "background.js"));
  assert.deepEqual(
    wcode.match(/[^\w$.]fetch\(.*$/gm)?.map((l) => l.trim()),
    ["fetch(url, init)"],
  );
  const formFile = hits[0];
  assert.ok(!formFile.startsWith("content/"), "never on Toddle's pages");
  assert.notEqual(formFile, "background.js");
  const form = text(JS.find((u) => name(u) === formFile));
  /* the two forms, each once (the feedback form, the opt-in sign-up) */
  assert.deepEqual(
    [...new Set(form.match(/https:\/\/formspree\.io[^\s"'`]*/g))].sort(),
    [FEEDBACK_URL, SIGNUP_URL].sort(),
  );
  /* the worker names Classroom's API, its read-only scopes (the grades
     export's included) and its site; for attendance, the Sheets API,
     drive.file and the address of the spreadsheet it made; nothing else */
  const worker = text(JS.find((u) => name(u) === "background.js"));
  assert.deepEqual([...new Set(worker.match(/https?:\/\/[^\s"'`]+/g))].sort(), [
    "https://classroom.google.com/*",
    "https://classroom.googleapis.com/v1/",
    "https://docs.google.com/spreadsheets/d/${id}/edit",
    "https://sheets.googleapis.com/v4/spreadsheets",
    "https://www.googleapis.com/auth/classroom.courses.readonly",
    "https://www.googleapis.com/auth/classroom.coursework.students.readonly",
    "https://www.googleapis.com/auth/classroom.rosters.readonly",
    "https://www.googleapis.com/auth/drive.file",
  ]);
  /* nothing that ships writes innerHTML: React DOM's two writes are
     taken out at build (scripts/lib/no-inner-html.mjs), so Mozilla's
     validator has nothing to flag */
  for (const u of JS)
    assert.doesNotMatch(text(u), /\.innerHTML\s*=(?!=)/, name(u));
  /* nothing that ships names the licence server */
  for (const u of JS) assert.doesNotMatch(text(u), LICENCE_HOST, name(u));
});

/* Every address in the bundles: pages a teacher opens in a tab, XML
   namespaces (the Excel export's too), React's error-page links (text in an error message, never
   fetched), a licence comment, Mzizi's documentation labels (data
   attributes), Toddle, the feedback form, and the source code (Apache
   License 2.0) on GitHub. */
const ALLOWED = [
  /^http:\/\/www\.w3\.org\/(1999\/xlink|2000\/svg|XML\/1998\/namespace|1998\/Math\/MathML)$/,
  /* the Excel export's namespaces (src/lib/xlsx.ts), written into the file */
  /^http:\/\/schemas\.openxmlformats\.org\/(spreadsheetml\/2006\/main|officeDocument\/2006\/relationships|package\/2006\/(relationships|content-types))$/,
  /^https:\/\/react\.dev\/errors\/$/,
  /^https:\/\/tailwindcss\.com$/,
  /^https:\/\/mzizi\.dev\/components\/[\w-]+$/,
  /* Toddle, and its match pattern (src/lms/toddle.ts hosts): never fetched */
  /^https:\/\/web\.toddleapp\.com(\/\*)?$/,
  /* Google Classroom's match pattern (src/lms/classroom.ts hosts): never
     fetched */
  /^https:\/\/classroom\.google\.com\/\*$/,
  /^https:\/\/learning\.nyuchi\.com\/toddle-enhancement-extension(#support)?$/,
  /^https:\/\/support\.nyuchi\.com\/en\/collections\/19764027-how-to-use-the-toddle-enhancement-extension$/,
  /^https:\/\/learning\.nyuchi\.com\/toddle-enhancement-extension\/releases#v$/,
  /^https:\/\/formspree\.io\/f\/(xdekjwvj|mwlognpj)$/,
  /* the source and its licence (src/pages/menu/links.ts): pages a teacher
     opens, never fetched */
  /^https:\/\/github\.com\/nyuchi\/toddle-enhancement-extension(\/blob\/main\/LICENSE)?$/,
];
test("every address in the shipped bundles is a known one", () => {
  for (const u of JS)
    if (name(u) !== "background.js")
      for (const url of text(u).match(/https?:\/\/[^\s"'`)<>\\]+/g) || [])
        assert.ok(
          ALLOWED.some((re) => re.test(url)),
          `${name(u)}: unexpected address ${url}`,
        );
});

/* On Classroom's pages (registered only once a teacher turns Classroom
   on): the same closed shadow root, the switches, and questions to the
   extension's own worker, which answers Classroom's script alone. No
   fetch, and no other chrome API. */
test("on Classroom's pages: one shadow root mode, closed; storage, and questions to the worker", () => {
  const c = text(JS.find((u) => name(u) === "content/classroom.js"));
  assert.equal((c.match(/attachShadow\(/g) || []).length, 1);
  assert.doesNotMatch(c, /mode:\s*[`"]open[`"]/);
  const apis = new Set(c.match(/chrome\.[a-zA-Z]+\.[a-zA-Z]+/g) || []);
  assert.deepEqual([...apis].sort(), [
    "chrome.runtime.sendMessage",
    "chrome.storage.local",
    "chrome.storage.onChanged",
  ]);
  assert.doesNotMatch(c, /[^\w$.]fetch\(|googleapis/);
});

/* On Toddle's pages the extension reads its storage and its own version
   (the toolbar): nothing else of chrome, and no message to the background
   worker (it used to ask it to open the licence page, up to 0.21). */
test("on Toddle's pages: one shadow root mode, closed; storage and the version the only chrome APIs", () => {
  const c = text(JS.find((u) => name(u) === CONTENT));
  assert.equal((c.match(/attachShadow\(/g) || []).length, 1);
  assert.equal((c.match(/`closed`|"closed"/g) || []).length, 1);
  assert.doesNotMatch(c, /mode:\s*[`"]open[`"]/);
  const apis = new Set(c.match(/chrome\.[a-zA-Z]+\.[a-zA-Z]+/g) || []);
  assert.deepEqual([...apis].sort(), [
    "chrome.runtime.getManifest",
    "chrome.storage.local",
    "chrome.storage.onChanged",
  ]);
  assert.doesNotMatch(c, /sendMessage/);
});

/* At document_start, before Toddle's scripts: no React, nothing drawn. It
   sets the flags class from the page's copy, hands every page half its
   private port, installs the switches, and carries them into the page;
   and it answers the home page's half about Toddle's course list
   (src/toddle/home/). Its chrome APIs: storage only. No licence, and no
   question about who is signed in to Toddle (up to 0.21, for the licence). */
test("on Toddle's pages at document_start: the flags class, the page halves' ports, the switches, and nothing else", () => {
  const c = text(JS.find((u) => name(u) === START));
  assert.ok(c.length < 24000, `start.js is ${c.length} bytes`);
  assert.doesNotMatch(c, /attachShadow|createElement|innerHTML|react/i);
  for (const ev of [
    "tee-flags-port",
    "tee-home-port",
    "tee-sidebar-port",
    "tee-attendance-port",
    "tee-gradebook-port",
  ])
    assert.match(c, new RegExp(ev));
  assert.doesNotMatch(c, /tee-viewer-port|TEELicence/);
  assert.match(c, /tee-conceal-flags/);
  const apis = new Set(c.match(/chrome\.[a-zA-Z]+\.[a-zA-Z]+/g) || []);
  assert.deepEqual([...apis].sort(), [
    "chrome.storage.local",
    "chrome.storage.onChanged",
  ]);
  /* messages on private ports only (the canvas half's first state, the
     home page service's answers); nothing on the window, and no settings
     message or nonce any more */
  assert.doesNotMatch(c, /window\.postMessage|TEE_SETTINGS|data-tee-sn/);
  assert.equal((c.match(/\.postMessage\(/g) || []).length, 2);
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
    /* Mzizi's --info (src/tokens/toddle-page.css) */
    "--tee-now-border:#0047ab",
  ])
    assert.ok(c.replace(/\s+/g, "").includes(s.replace(/\s+/g, "")), s);
});

test("the built pages load only the extension's own files, with no inline script", () => {
  for (const u of HTML) {
    const html = text(u);
    for (const [, src] of html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g))
      assert.match(
        src,
        /^(\.\.\/\.\.\/assets\/[\w-]+\.js|\/src\/settings\.js)$/,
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
