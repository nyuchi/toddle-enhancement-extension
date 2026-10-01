/**
 * The extension is a closed loop: it reads from Toddle, for the teacher at the
 * screen, and sends nothing anywhere else. The CSV export (a file the teacher
 * saves) is the only way data leaves the page.
 *
 * These tests hold every file to that, so a change that opens a door fails
 * here rather than in review:
 *
 *  - the manifest asks for nothing beyond storage and Toddle's own site;
 *  - no code can talk to the network except through Toddle's own requests or
 *    the one Toddle API call in hook.js;
 *  - every link and resource points at Toddle or Nyuchi's own pages;
 *  - every message listener only hears this window;
 *  - the query channel in hook.js runs only the extension's own queries,
 *    word for word (queries.js), and only to Toddle's own API host.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const SRC = readdirSync(new URL("src/", root)).filter((f) =>
  /\.(js|html|css)$/.test(f),
);
const JS = SRC.filter((f) => f.endsWith(".js"));
const source = (f) => read(`src/${f}`);
const TODDLE = "https://web.toddleapp.com/*";

/* ------------------------------ the manifest ------------------------------ */

test("permissions: storage only", () => {
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
});

test("host access: Toddle only", () => {
  assert.deepEqual(manifest.host_permissions, [TODDLE]);
  for (const cs of manifest.content_scripts)
    assert.deepEqual(cs.matches, [TODDLE], cs.js.join(","));
});

test("one background worker (the welcome page), no outside connections, no loosened CSP", () => {
  assert.deepEqual(
    manifest.background,
    { service_worker: "src/background.js" },
    "the only thing outside Toddle tabs is background.js",
  );
  assert.equal(
    manifest.externally_connectable,
    undefined,
    "no site or extension may connect in",
  );
  assert.equal(
    manifest.content_security_policy,
    undefined,
    "Chrome's strict default stands",
  );
});

test("only the licence page is reachable from a page, and only from Toddle", () => {
  assert.deepEqual(manifest.web_accessible_resources, [
    { resources: ["src/options.html"], matches: [TODDLE] },
  ]);
  for (const war of manifest.web_accessible_resources)
    assert.ok(
      !war.resources.some((r) => /welcome/.test(r)),
      "only the extension itself opens the welcome page",
    );
});

/* ------------------------------ the background worker ------------------------------ */

/* background.js exists only to open the welcome page on a fresh install.
   It may touch three chrome APIs and nothing else. */
const BG = source("background.js");
const BG_CODE = BG.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const BG_APIS = [
  "chrome.runtime.onInstalled.addListener",
  "chrome.runtime.getURL",
  "chrome.tabs.create",
];

test("background.js uses only onInstalled, getURL and tabs.create", () => {
  const used = BG_CODE.match(/\bchrome(\.\w+)+/g) || [];
  assert.ok(used.length, "background.js uses no chrome API?");
  for (const api of used)
    assert.ok(BG_APIS.includes(api), `background.js uses ${api}`);
  assert.doesNotMatch(
    BG_CODE,
    /\bchrome\s*\[|\bbrowser\.|\bself\b|\bglobalThis\b|\bwindow\b/,
    "no indirect way at the APIs",
  );
});

test("background.js registers one listener, onInstalled, and nothing else", () => {
  assert.equal((BG_CODE.match(/addListener\s*\(/g) || []).length, 1);
  assert.match(BG_CODE, /chrome\.runtime\.onInstalled\.addListener\(/);
  for (const re of [
    /addEventListener/,
    /\bon[A-Z]\w*\b(?<!onInstalled)/,
    /\bonmessage\b|\bonfetch\b|\bonpush\b/i,
    /\bsetTimeout\b|\bsetInterval\b|\balarms\b/,
    /\bstorage\b|\blocalStorage\b|\bcaches\b/,
    /\bfetch\b/,
    /\bpostMessage\b|\bsendMessage\b|\bconnect\b/,
  ])
    assert.doesNotMatch(BG_CODE, re, `background.js: ${re}`);
});

test("background.js opens only the extension's own page, never a web URL", () => {
  const opens = [...BG_CODE.matchAll(/chrome\.tabs\.create\(([^;]*)\);?/g)];
  assert.equal(opens.length, 1, "one tab, opened once");
  assert.match(
    opens[0][1],
    /^\{\s*url:\s*chrome\.runtime\.getURL\("src\/[\w-]+\.html"\)\s*\}\)?$/,
    "the URL must be chrome.runtime.getURL of one of the extension's pages",
  );
  assert.doesNotMatch(BG_CODE, /https?:|\/\/[a-z]/i, "no web address at all");
});

test("background.js opens the welcome page on install only", () => {
  let listener;
  const opened = [];
  const chrome = {
    runtime: {
      onInstalled: { addListener: (fn) => (listener = fn) },
      getURL: (p) => `chrome-extension://abc/${p}`,
    },
    tabs: { create: (o) => opened.push(o.url) },
  };
  runInNewContext(BG, { chrome });
  assert.equal(typeof listener, "function");
  for (const reason of ["update", "chrome_update", "shared_module_update"])
    listener({ reason, previousVersion: "0.8.0" });
  listener(undefined);
  assert.deepEqual(opened, [], "nothing on an update or reload");
  listener({ reason: "install" });
  assert.deepEqual(opened, ["chrome-extension://abc/src/welcome.html"]);
});

/* ------------------------------ the code ------------------------------ */

const FORBIDDEN = [
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"],
  [/\bsendBeacon\b/, "navigator.sendBeacon"],
  [/\bimportScripts\b/, "importScripts"],
  [/\beval\s*\(/, "eval"],
  [/\bnew Function\b/, "new Function"],
  [/document\.cookie/, "document.cookie"],
  [
    /chrome\.(cookies|webRequest|history|downloads|identity|scripting|tabs\.executeScript)\b/,
    "privileged chrome API",
  ],
  [
    /chrome\.runtime\.(connect|sendMessage)\s*\(\s*["'][a-p]{32}/,
    "messaging another extension",
  ],
  [/\bindexedDB\b/, "IndexedDB"],
];

for (const f of JS) {
  test(`${f}: no network or storage side doors`, () => {
    const code = source(f);
    for (const [re, what] of FORBIDDEN)
      assert.doesNotMatch(code, re, `${f} uses ${what}`);
  });
}

/* fetch: only pass-throughs of Toddle's own requests, and hook.js's one call
   to Toddle's API. Each use is listed; a new one fails until reviewed. */
const FETCH_ALLOWED = {
  "hook.js": [
    "var origFetch = window.fetch;",
    "window.fetch = function (input, init) {",
    "var p = origFetch.apply(this, arguments);",
    "origFetch(S.endpoint, {",
  ],
  "courses-page.js": [
    "var origFetch = window.fetch;",
    "window.fetch = function (input, init) {",
    "return origFetch.apply(this, arguments);",
    "if (!targets.length) return origFetch.apply(this, arguments);",
    "return origFetch.call(this, input, nextInit).then(function (res) {",
  ],
  "student-sidebar.js": [
    "var origFetch = window.fetch;",
    "window.fetch = function (input, init) {",
    "return origFetch.apply(this, arguments);",
  ],
};

for (const f of JS) {
  test(`${f}: every fetch is accounted for`, () => {
    const lines = source(f)
      .split("\n")
      .map((l) => l.trim())
      .filter(
        (l) => /\bfetch\b|origFetch/i.test(l) && !/^(\*|\/\/|\/\*)/.test(l),
      );
    const allowed = FETCH_ALLOWED[f] || [];
    for (const l of lines)
      assert.ok(allowed.includes(l), `${f}: unreviewed network use: ${l}`);
  });
}

test("hook.js sends only to the endpoint Toddle itself used, on Toddle's host", () => {
  const hook = source("hook.js");
  assert.match(hook, /if \(!S\.endpoint\) S\.endpoint = url;/);
  assert.match(
    hook,
    /isToddleGraphql\(url\)/,
    "the endpoint must be Toddle's own API",
  );
});

const URL_ALLOWED = [
  /^https:\/\/learning\.nyuchi\.com(\/|$)/,
  /^http:\/\/www\.w3\.org\/2000\/svg$/, // SVG namespace, not a request
];

for (const f of SRC) {
  test(`${f}: every URL is Nyuchi's own or Toddle's`, () => {
    const urls = source(f).match(/\bhttps?:\/\/[^\s"'`)<>]+/g) || [];
    for (const u of urls)
      assert.ok(
        URL_ALLOWED.some((re) => re.test(u)) ||
          /^https:\/\/([a-z0-9-]+\.)*toddleapp\.com/.test(u),
        `${f}: unexpected URL ${u}`,
      );
  });
}

test("pages load only their own scripts and styles", () => {
  for (const f of SRC.filter((x) => x.endsWith(".html"))) {
    const html = source(f);
    for (const [, src] of html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g))
      assert.match(src, /^[\w./-]+\.js$/, `${f}: remote or odd script ${src}`);
    for (const [, href] of html.matchAll(
      /<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g,
    ))
      assert.match(href, /^[\w./-]+\.css$/, `${f}: remote stylesheet ${href}`);
    assert.doesNotMatch(
      html,
      /<script(?![^>]*\bsrc=)[^>]*>\s*\S/,
      `${f}: inline script`,
    );
  }
});

test("every message listener hears this window only", () => {
  for (const f of JS) {
    const code = source(f);
    for (const m of code.matchAll(
      /addEventListener\(\s*"message",\s*(\w+)?/g,
    )) {
      /* An inline listener is checked where it is written; a named one,
         where its function is defined. */
      const name = m[1] && m[1] !== "function" ? m[1] : null;
      const at = name ? code.indexOf(`function ${name}(`) : m.index;
      assert.ok(at !== -1, `${f}: cannot find listener ${name}`);
      assert.match(
        code.slice(at, at + 400),
        /ev\.source !== window/,
        `${f}: a message listener must ignore other windows and frames`,
      );
    }
  }
});

test("the roster answers no messages — only the extension's own scripts call it", () => {
  const roster = source("roster.js");
  assert.doesNotMatch(roster, /source\s*!==?\s*"TEE_ROSTER"|TEE_ROSTER_RESULT/);
});

/* ------------------------------ the query gate ------------------------------ */

const ctx = { window: {}, URL };
runInNewContext(source("queries.js"), ctx);
const Q = ctx.window.TEEQueries;
const lg = () => [...Q.LG_UIDS];

test("the gradebook query is allowed, exactly as the gradebook sends it", () => {
  assert.equal(
    Q.allowed("gbxAssessment", Q.GRADEBOOK, { id: "123", uids: lg() }),
    true,
  );
});

test("the roster queries are allowed, exactly as the roster sends them", () => {
  assert.equal(
    Q.allowed("teeStudentRoster", Q.studentRoster(false), { id: "1" }),
    true,
  );
  assert.equal(
    Q.allowed("teeStudentRoster", Q.studentRoster(true), { id: "1", ay: "2" }),
    true,
  );
  assert.equal(
    Q.allowed("teeClassTeachers", Q.classTeachers(2), { c0: "11", c1: "12" }),
    true,
  );
});

test("anything else is refused", () => {
  const refused = [
    ["mutation", "gbxAssessment", "mutation x { deleteEverything }", {}],
    ["an unlisted query", "anything", "query anything { viewer { id } }", {}],
    [
      "a listed name with other text",
      "gbxAssessment",
      Q.GRADEBOOK + " ",
      { id: "1", uids: lg() },
    ],
    [
      "an extra field",
      "teeStudentRoster",
      Q.studentRoster(false).replace("email ", "email password "),
      { id: "1" },
    ],
    [
      "an extra variable",
      "teeStudentRoster",
      Q.studentRoster(false),
      { id: "1", x: "2" },
    ],
    [
      "a missing variable",
      "teeStudentRoster",
      Q.studentRoster(true),
      { id: "1" },
    ],
    [
      "an id that is not an id",
      "teeStudentRoster",
      Q.studentRoster(false),
      { id: "1 OR 1=1" },
    ],
    [
      "an object for an id",
      "teeStudentRoster",
      Q.studentRoster(false),
      { id: { $ne: 1 } },
    ],
    [
      "other field uids",
      "gbxAssessment",
      Q.GRADEBOOK,
      { id: "1", uids: ["secrets"] },
    ],
    [
      "more classes than the text names",
      "teeClassTeachers",
      Q.classTeachers(1),
      { c0: "1", c1: "2" },
    ],
    [
      "more classes than one batch",
      "teeClassTeachers",
      Q.classTeachers(Q.MAX_CLASSES + 1),
      Object.fromEntries(
        Array.from({ length: Q.MAX_CLASSES + 1 }, (_, i) => [
          `c${i}`,
          String(i + 1),
        ]),
      ),
    ],
    ["no variables", "teeClassTeachers", Q.classTeachers(1), null],
  ];
  for (const [why, op, query, vars] of refused)
    assert.equal(Q.allowed(op, query, vars), false, why);
});

test("the list cannot be changed from the page", () => {
  assert.ok(Object.isFrozen(Q));
  assert.throws(() => {
    "use strict";
    Q.allowed = () => true;
  });
});

test("only Toddle's own API host counts as Toddle's API", () => {
  for (const ok of [
    "https://ap-southeast-1-production-apis.toddleapp.com/graphql",
    "https://toddleapp.com/graphql",
    "/graphql",
  ])
    assert.equal(Q.isToddleGraphql(ok), true, ok);
  for (const bad of [
    "https://evil.example/graphql",
    "https://toddleapp.com.evil.example/graphql",
    "https://eviltoddleapp.com/graphql",
    "http://api.toddleapp.com/graphql",
    "https://api.toddleapp.com/other",
    "javascript:alert(1)",
  ])
    assert.equal(Q.isToddleGraphql(bad), false, bad);
});

test("the hook refuses before it sends, and checks the gate on every query", () => {
  const hook = source("hook.js");
  const gate = hook.indexOf("TEEQueries.allowed(");
  const send = hook.indexOf("origFetch(S.endpoint");
  assert.ok(gate > 0 && send > gate, "the gate must come before the request");
});
