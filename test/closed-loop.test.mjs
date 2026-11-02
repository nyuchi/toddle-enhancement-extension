/**
 * The extension is a closed loop: it reads from Toddle, for the teacher at the
 * screen, and sends nothing anywhere else. The export (an Excel or CSV file the teacher
 * saves) is the only way Toddle data leaves the page.
 *
 * There are exactly three outside destinations: the feedback form in the
 * toolbar menu (src/pages/menu/feedback.ts), which posts to Nyuchi Learning's Formspree form
 * only when the person presses Send, carrying only what they typed plus the
 * version; the background worker's daily GET of the signed revocation
 * list (background.js), which carries nothing; and, since 0.12.0, the
 * licence page's redemption of a claim link (src/lib/claim.ts), which
 * carries the link's token and nothing else.
 *
 * And exactly one way in from the web: the licence server's claim page
 * (externally_connectable names it alone) may hand the background worker a
 * claim link's token, which only opens the extension's own licence page.
 *
 * These tests hold every file to that, so a change that opens a door fails
 * here rather than in review:
 *
 *  - the manifest asks for nothing beyond storage and Toddle's own site;
 *  - no code can talk to the network except through Toddle's own requests or
 *    the one Toddle API call in hook.js;
 *  - every link and resource points at Toddle or Nyuchi's own pages, and the
 *    one feedback form URL appears only in src/pages/menu/feedback.ts;
 *  - the feedback form sends the form's own fields and the version, nothing
 *    more, and nothing that runs in a Toddle page refers to it;
 *  - every message listener only hears this window;
 *  - the query channel in hook.js runs only the extension's own queries,
 *    word for word (queries.js), and only to Toddle's own API host.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { runInNewContext } from "node:vm";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const manifest = JSON.parse(read("manifest.json"));
/* What ships as plain script: src/page-world/, and the background worker, built from
   src/background/ into build/background.js, unminified, and read here as
   it ships (`npm test` builds first). */
const WORKER = "background.js";
/* The roster: plain script too, now in the isolated world only, imported
   into build/content/toddle.js from src/toddle/. */
const ROSTER = "roster.js";
const SRC = [
  ...readdirSync(new URL("src/page-world/", root)).filter((f) =>
    /\.(js|html|css)$/.test(f),
  ),
  WORKER,
  ROSTER,
];
const JS = SRC.filter((f) => f.endsWith(".js"));
const pathOf = (f) =>
  f === WORKER
    ? "build/background.js"
    : f === ROSTER
      ? "src/toddle/roster.js"
      : `src/page-world/${f}`;
const source = (f) => read(pathOf(f));
const TODDLE = "https://web.toddleapp.com/*";
/* An address on Toddle: toddleapp.com or a subdomain, then (after a port,
   digits only) a path, a query or a fragment. Neither
   toddleapp.com.example.org nor a Toddle name used as the user part of
   another host (web.toddleapp.com:443@example.org) is one. */
const TODDLE_URL = /^https:\/\/([a-z0-9-]+\.)*toddleapp\.com(?::\d+)?[/?#]/;
/* Every address in `text` (the finder stops at a quote, a space or a
   bracket), with where it starts. */
const URL_FINDER = /\bhttps?:\/\/[^\s"'`)<>]+/g;
const addresses = (text) =>
  [...text.matchAll(URL_FINDER)].map((m) => ({ u: m[0], at: m.index }));
/* A bare Toddle host, with no path, can be the start of a string joined to
   another host's ("https://web.toddleapp.com" + "@example.org/x", or by
   concat, +=, join…), so it is allowed only where it is today, pinned:
   the welcome page's link to Toddle, as a JSX attribute. */
const BARE_TODDLE = {
  "src/pages/welcome/WelcomePage.tsx": ['href="https://web.toddleapp.com"\n'],
};
/* Is the address at `at` in `text` (file `f`) Toddle's? */
function isToddleAt(f, text, u, at) {
  if (TODDLE_URL.test(u)) return true;
  return (BARE_TODDLE[f] || []).some(
    (form) => text.slice(at - 6, at - 6 + form.length) === form,
  );
}

test("the Toddle address pattern takes Toddle's addresses only", () => {
  const ok = (src, f = "src/x.ts") =>
    addresses(src).every(({ u, at }) => isToddleAt(f, src, u, at));
  for (const src of [
    'fetch("https://web.toddleapp.com/graphql")',
    'x = "https://ap-southeast-1-production-apis.toddleapp.com/graphql"',
    "// https://toddleapp.com/ and https://web.toddleapp.com:443/x",
    'match: "https://web.toddleapp.com/*"',
  ])
    assert.ok(ok(src), src);
  assert.ok(
    ok(
      '<a\n  href="https://web.toddleapp.com"\n  target="_blank"',
      "src/pages/welcome/WelcomePage.tsx",
    ),
  );
  for (const src of [
    'fetch("https://toddleapp.com.example.org/x")',
    'fetch("https://web.toddleapp.com:443@example.org/x")',
    'fetch("https://web.toddleapp.com@example.org/x")',
    'fetch("https://eviltoddleapp.com/x")',
    'fetch("http://web.toddleapp.com/x")',
    /* a bare host, which could be joined to another string */
    'fetch("https://web.toddleapp.com" + "@example.org/x")',
    'fetch(("https://web.toddleapp.com") + "@example.org/x")',
    '"https://web.toddleapp.com".concat("@example.org/x")',
    "fetch(`https://web.toddleapp.com${tail}`)",
    'href="https://web.toddleapp.com"\n',
  ])
    assert.ok(!ok(src), src);
});

/* The rebuild's source (src/, docs/rebuild-plan.md): the extension's own
   pages and components, in TypeScript. Held to the same rules as src/. */
const walk = (dir) =>
  readdirSync(new URL(dir, root)).flatMap((n) =>
    statSync(new URL(dir + n, root)).isDirectory()
      ? walk(`${dir}${n}/`)
      : [dir + n],
  );
const APP = walk("src/").filter(
  (f) =>
    /\.(tsx?|html|css)$/.test(f) &&
    !/\.test\.tsx?$/.test(f) &&
    !f.startsWith("src/page-world/"),
);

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

test("one background worker (the welcome page), one way in (the claim page), no loosened CSP", () => {
  assert.deepEqual(
    manifest.background,
    { service_worker: "build/background.js" },
    "the only thing outside Toddle tabs is background.js",
  );
  /* No other extension (no `ids`), no TLS channel id, and one page: the
     licence server's claim page, which hands over a claim link's token. */
  assert.deepEqual(
    manifest.externally_connectable,
    { matches: ["https://licenses.nyuchi.com/claim*"] },
    "only the claim page may connect in",
  );
  assert.equal(
    manifest.content_security_policy,
    undefined,
    "Chrome's strict default stands",
  );
});

test("no extension page is reachable from a web page (no web_accessible_resources)", () => {
  /* The licence page opens from the extension itself (background.js on the
     toolbar's request), so no site can frame it, click it, or probe for the
     extension by loading it. */
  assert.equal(manifest.web_accessible_resources, undefined);
});

/* ------------------------------ the background worker ------------------------------ */

/* background.js: the welcome page on a fresh install; the licence page when
   the extension's own toolbar asks; the daily revocation list. It may touch
   these chrome APIs only. */
const BG = source("background.js");
const BG_CODE = BG.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const BG_APIS = [
  "chrome.runtime.onInstalled.addListener",
  "chrome.runtime.getURL",
  "chrome.tabs.create",
  "chrome.runtime.onMessage.addListener",
  "chrome.runtime.onStartup.addListener",
  /* the claim page's token (only that page: manifest and sender checked) */
  "chrome.runtime.onMessageExternal.addListener",
  "chrome.runtime.id",
  "chrome.runtime.openOptionsPage",
  "chrome.storage.local.get",
  "chrome.storage.local.set",
  /* the school's licence key, when Chrome policy sets one (read only) */
  "chrome.storage.managed",
  /* the modules the school sets by Chrome policy, applied to the switches
     (src/lib/school-modules.ts): the policy changing, or the switches */
  "chrome.storage.onChanged.addListener",
];

test("background.js uses only its few APIs", () => {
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

test("background.js registers five listeners and nothing else", () => {
  assert.equal((BG_CODE.match(/addListener\s*\(/g) || []).length, 5);
  assert.match(
    BG_CODE,
    /chrome\.storage\.onChanged\.addListener\(onStorageChanged\)/,
  );
  assert.match(BG_CODE, /chrome\.runtime\.onInstalled\.addListener\(/);
  assert.match(BG_CODE, /chrome\.runtime\.onMessage\.addListener\(/);
  assert.match(BG_CODE, /chrome\.runtime\.onStartup\.addListener\(/);
  assert.match(
    BG_CODE,
    /chrome\.runtime\.onMessageExternal\.addListener\(onMessageExternal\)/,
  );
  /* sendResponse only in the claim handler, and only {ok} */
  const replies = BG_CODE.match(/sendResponse\([^)]*\)/g) || [];
  assert.deepEqual(replies, [
    "sendResponse({ ok: false })",
    "sendResponse({ ok: true })",
  ]);
  for (const re of [
    /addEventListener/,
    /\bonmessage\b|\bonfetch\b|\bonpush\b/,
    /\bsetTimeout\b|\bsetInterval\b|\balarms\b/,
    /\blocalStorage\b|\bcaches\b|\bindexedDB\b/,
    /\bpostMessage\b|\bsendMessage\b|\bconnect\b|onConnect/,
  ])
    assert.doesNotMatch(BG_CODE, re, `background.js: ${re}`);
  /* one fetch, of the one address */
  assert.equal((BG_CODE.match(/\bfetch\(/g) || []).length, 1);
});

test("background.js opens only the extension's own pages", () => {
  const opens = [...BG_CODE.matchAll(/chrome\.tabs\.create\(([^;]*)\);?/g)];
  /* The property is what every call opens, not how many there are: one on
     install, one when a licence is activated elsewhere. Each must still be a
     page of ours, so a message can never make the worker open a web address. */
  assert.ok(opens.length >= 1, "at least one");
  for (const open of opens)
    assert.match(
      open[1],
      /^\{\s*url:\s*chrome\.runtime\.getURL\((WELCOME|page)\)\s*\}\)?$/,
      "the URL must be chrome.runtime.getURL of one of the extension's pages",
    );
  /* `page` is the licence page and a checked claim token, nothing else */
  assert.deepEqual(BG_CODE.match(/const page = [^;]+;/g), [
    "const page = LICENCE + CLAIM_HASH + token;",
  ]);
  assert.match(BG_CODE, /if \(!CLAIM_TOKEN\.test\(token\)\) \{/);
  assert.deepEqual(BG_CODE.match(/var LICENCE = "[^"]+";/g), [
    'var LICENCE = "build/src/pages/options.html";',
  ]);
  assert.equal(manifest.options_page, "build/src/pages/options.html");
  /* …and that page is a fixed literal, one of the extension's built pages */
  const welcome = BG_CODE.match(/var WELCOME = "([^"]+)";/g) || [];
  assert.deepEqual(welcome, ['var WELCOME = "build/src/pages/welcome.html";']);
  assert.doesNotMatch(BG_CODE.replace(welcome[0], ""), /WELCOME\s*=/);
  const web = BG.match(/https?:\/\/[^\s"']+/g) || [];
  assert.deepEqual(
    web.sort(),
    [CLAIM_ORIGIN, REVOCATIONS_URL].sort(),
    "no other web address",
  );
});

function runBackground(extra = {}) {
  const listeners = {};
  const opened = [];
  let options = 0;
  const chrome = {
    runtime: {
      id: "ourid",
      onInstalled: { addListener: (fn) => (listeners.installed = fn) },
      onMessage: { addListener: (fn) => (listeners.message = fn) },
      onStartup: { addListener: (fn) => (listeners.startup = fn) },
      onMessageExternal: { addListener: (fn) => (listeners.external = fn) },
      getURL: (p) => `chrome-extension://abc/${p}`,
      openOptionsPage: () => options++,
    },
    tabs: { create: (o) => opened.push(o.url) },
    storage: {
      local: {
        get: (keys, cb) => cb({}),
        set: () => {},
        remove: (k, cb) => cb && cb(),
        ...extra.storage,
      },
      onChanged: { addListener: (fn) => (listeners.storage = fn) },
      ...(extra.managed ? { managed: extra.managed } : {}),
    },
  };
  runInNewContext(BG, {
    chrome,
    URL,
    fetch: extra.fetch || (() => Promise.reject()),
  });
  return { listeners, opened, options: () => options };
}

test("background.js applies the modules the school set, over the teacher's switches, and writes only what differs", async () => {
  const writes = [];
  let local = { teeSettings: { sidebar: true, myClasses: true } };
  const bg = runBackground({
    storage: {
      get: (keys, cb) => cb(local),
      set: (o) => {
        writes.push(JSON.parse(JSON.stringify(o)));
        local = { ...local, ...o };
      },
    },
    managed: {
      get: () =>
        Promise.resolve({ modules: { myClasses: false, enabled: false } }),
    },
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  bg.listeners.storage({ modules: {} }, "managed");
  await flush();
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].teeSchoolModules, { myClasses: false });
  assert.equal(writes[0].teeSettings.myClasses, false);
  /* the master switch is never the school's */
  assert.equal(writes[0].teeSettings.enabled, true);
  assert.equal(writes[0].teeSettings.sidebar, true);
  /* its own write changes the switches: nothing differs, so nothing more */
  bg.listeners.storage({ teeSettings: {} }, "local");
  await flush();
  assert.equal(writes.length, 1);
  /* a page writing over the school's choice is put right */
  local = { ...local, teeSettings: { ...local.teeSettings, myClasses: true } };
  bg.listeners.storage({ teeSettings: {} }, "local");
  await flush();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].teeSettings.myClasses, false);
  /* other storage, or sync, is not its business */
  bg.listeners.storage({ licence: {} }, "local");
  bg.listeners.storage({ teeSettings: {} }, "sync");
  await flush();
  assert.equal(writes.length, 2);
});

test("background.js opens the licence page only when this extension asks", () => {
  const bg = runBackground();
  const ask = bg.listeners.message;
  assert.equal(typeof ask, "function");
  ask({ type: "GBX_OPEN_OPTIONS" }, { id: "another-extension" });
  ask({ type: "GBX_OPEN_OPTIONS" }, {});
  ask({ type: "GBX_OPEN_OPTIONS" }, undefined);
  ask({ type: "SOMETHING_ELSE" }, { id: "ourid" });
  assert.equal(bg.options(), 0, "nobody else, nothing else");
  ask({ type: "GBX_OPEN_OPTIONS" }, { id: "ourid" });
  assert.equal(bg.options(), 1);
  assert.deepEqual(bg.opened, []);
});

test("background.js takes a claim token from the claim page only, and only opens the licence page", () => {
  const bg = runBackground();
  const hear = bg.listeners.external;
  assert.equal(typeof hear, "function");
  const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
  const page = { origin: CLAIM_ORIGIN, url: `${CLAIM_ORIGIN}/claim` };
  const replies = [];
  /* replies are made in the worker's realm: compared as plain data */
  const reply = (r) => replies.push(JSON.parse(JSON.stringify(r)));
  /* Anyone else, or any other path of the server, is not answered at all. */
  for (const sender of [
    undefined,
    {},
    { origin: "https://evil.example", url: "https://evil.example/claim" },
    {
      origin: "https://licenses.nyuchi.com.evil.example",
      url: "https://licenses.nyuchi.com.evil.example/claim",
    },
    {
      origin: "http://licenses.nyuchi.com",
      url: "http://licenses.nyuchi.com/claim",
    },
    { origin: CLAIM_ORIGIN, url: `${CLAIM_ORIGIN}/claim.js` },
    { origin: CLAIM_ORIGIN, url: `${CLAIM_ORIGIN}/v1/claims/redeem` },
    { origin: CLAIM_ORIGIN, url: "not a url" },
    { id: "another-extension" },
  ])
    hear({ type: "TEE_CLAIM", token: TOKEN }, sender, reply);
  assert.deepEqual(replies, []);
  assert.deepEqual(bg.opened, []);
  /* The page, with anything but a well-formed token: {ok: false}. */
  for (const message of [
    null,
    { type: "TEE_CLAIM" },
    { type: "TEE_CLAIM", token: 42 },
    { type: "TEE_CLAIM", token: TOKEN.slice(1) },
    { type: "TEE_CLAIM", token: `${TOKEN}#x` },
    {
      type: "TEE_CLAIM",
      token: "javascript:alert(1)//aaaaaaaaaaaaaaaaaaaaaaaa",
    },
    { type: "OTHER", token: TOKEN },
  ])
    hear(message, page, reply);
  assert.deepEqual(replies, Array(7).fill({ ok: false }));
  assert.deepEqual(bg.opened, []);
  /* A token: the licence page, of this extension, with it in the hash. */
  hear(
    { type: "TEE_CLAIM", token: TOKEN },
    { ...page, url: `${CLAIM_ORIGIN}/claim#${TOKEN}` },
    reply,
  );
  assert.deepEqual(replies.at(-1), { ok: true });
  assert.deepEqual(bg.opened, [
    `chrome-extension://abc/build/src/pages/options.html#claim=${TOKEN}`,
  ]);
  assert.equal(bg.options(), 0);
});

test("the claim request carries the token and nothing else", () => {
  const code = read(CLAIM_FILE);
  assert.match(
    code,
    /export const CLAIM_ORIGIN = "https:\/\/licenses\.nyuchi\.com";/,
  );
  assert.match(
    code,
    /export const CLAIM_REDEEM_URL = `\$\{CLAIM_ORIGIN\}\/v1\/claims\/redeem`;/,
  );
  assert.equal((code.match(/fetchImpl\(/g) || []).length, 1);
  const call = code.slice(
    code.indexOf("res = await fetchImpl(CLAIM_REDEEM_URL, {"),
  );
  const opts = call.slice(0, call.indexOf("});") + 3);
  assert.match(opts, /method: "POST"/);
  assert.match(opts, /credentials: "omit"/);
  assert.match(opts, /referrerPolicy: "no-referrer"/);
  assert.match(opts, /body: JSON\.stringify\(\{ token \}\),/);
  assert.equal((opts.match(/:/g) || []).length, 8, "no other option");
  /* no page in Toddle loads it */
  for (const f of SRC) assert.doesNotMatch(source(f), /claims\/redeem/, f);
});

test("background.js opens the welcome page on install only", () => {
  const bg = runBackground();
  const listener = bg.listeners.installed;
  const opened = bg.opened;
  assert.equal(typeof listener, "function");
  for (const reason of ["update", "chrome_update", "shared_module_update"])
    listener({ reason, previousVersion: "0.8.0" });
  listener(undefined);
  assert.deepEqual(opened, [], "nothing on an update or reload");
  listener({ reason: "install" });
  assert.deepEqual(opened, [
    "chrome-extension://abc/build/src/pages/welcome.html",
  ]);
});

/* The update from 0.8.2 or earlier, when student flags were hidden by
   default (gbxHideFlags absent meant hidden): a teacher who never touched
   the switch keeps flags covered, as "conceal". A choice a teacher made
   stands; a new install, or an update from a later version, changes
   nothing; nothing is ever removed. */
function updateWith(stored, details) {
  const store = { ...stored };
  const storage = {
    get: (keys, cb) =>
      cb(
        Object.fromEntries(
          []
            .concat(keys)
            .filter((k) => k in store)
            .map((k) => [k, store[k]]),
        ),
      ),
    set: (o, cb) => {
      Object.assign(store, o);
      if (cb) cb();
    },
    remove: () => assert.fail("nothing is removed on an update"),
  };
  const bg = runBackground({ storage });
  bg.listeners.installed(details);
  return { store, opened: bg.opened };
}

test("the update from 0.8.2 or earlier conceals flags for a teacher who never touched the switch", () => {
  for (const previousVersion of ["0.8.2", "0.8.1", "0.7.1", "0.5.0", "0.8"])
    assert.equal(
      updateWith({}, { reason: "update", previousVersion }).store.gbxHideFlags,
      true,
      previousVersion,
    );
  /* unreadable: kept covered (fail closed) */
  for (const previousVersion of [undefined, "", "x.y"])
    assert.equal(
      updateWith({}, { reason: "update", previousVersion }).store.gbxHideFlags,
      true,
      String(previousVersion),
    );
  /* a choice made stands, either way */
  assert.equal(
    updateWith(
      { gbxHideFlags: false },
      { reason: "update", previousVersion: "0.8.2" },
    ).store.gbxHideFlags,
    false,
  );
  assert.equal(
    updateWith(
      { gbxHideFlags: true },
      { reason: "update", previousVersion: "0.8.2" },
    ).store.gbxHideFlags,
    true,
  );
  /* the migration and this install's default go in one write: no moment
     where the default says "shown" and the migrated choice is not stored */
  assert.deepEqual(
    updateWith({}, { reason: "update", previousVersion: "0.8.2" }).store,
    { gbxHideFlags: true, teeFlagsDefault: "shown" },
  );
  /* versions where absent already meant shown, and a new install: only the
     default, which says nothing stored is shown */
  for (const d of [
    { reason: "update", previousVersion: "0.8.3" },
    { reason: "update", previousVersion: "0.9.0" },
    { reason: "update", previousVersion: "1.0.0" },
  ])
    assert.deepEqual(
      updateWith({}, d).store,
      { teeFlagsDefault: "shown" },
      JSON.stringify(d),
    );
  /* a browser update: nothing written */
  for (const d of [
    { reason: "chrome_update", previousVersion: "0.8.2" },
    { reason: "shared_module_update" },
  ])
    assert.deepEqual(updateWith({}, d).store, {}, JSON.stringify(d));
  const fresh = updateWith({}, { reason: "install" });
  assert.deepEqual(
    fresh.store,
    { teeFlagsDefault: "shown" },
    "a new install stays shown",
  );
  assert.equal(fresh.opened.length, 1, "and opens the welcome page");
  assert.deepEqual(
    updateWith({}, { reason: "update", previousVersion: "0.8.2" }).opened,
    [],
    "no page opens on an update",
  );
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

/* fetch: only pass-throughs of Toddle's own requests, hook.js's one call to
   Toddle's API, and the toolbar menu's feedback form. Each use is listed; a
   new one fails until reviewed. */
const FETCH_ALLOWED = {
  "hook.js": [
    "var origFetch = window.fetch;",
    "window.fetch = function (input, init) {",
    "var p = origFetch.apply(this, arguments);",
    "origFetch(S.endpoint, init),",
  ],
  "courses-page.js": [
    "var origFetch = window.fetch;",
    "window.fetch = function (input, init) {",
    "return origFetch.apply(self, args);",
    "if (!targets.length) return origFetch.apply(self, args);",
    "return origFetch.call(self, input, nextInit).then(function (res) {",
  ],
  "attendance-page.js": [
    "var origFetch = window.fetch;",
    "window.fetch = function (input, init) {",
    "return origFetch.apply(this, arguments);",
    "if (!targets.length) return origFetch.apply(this, arguments);",
    "return origFetch.call(this, input, nextInit).then(function (res) {",
    /* Toddle's other requests on the dashboard (the Excusals tab's): sent
       as Toddle sent them, the answer read from a copy (review of 6
       October 2026) */
    "return readOnly(origFetch.apply(this, arguments), init.body);",
    /* off the dashboard, Toddle's other requests are not even read */
    "if (!onDashboard()) return origFetch.apply(this, arguments);",
  ],
  "student-sidebar.js": [
    "var origFetch = window.fetch;",
    "window.fetch = function (input, init) {",
    "return origFetch.apply(this, arguments);",
  ],
  /* the signed revocation list, from the background worker only */
  "background.js": ["fetch(REVOCATIONS_URL, {"],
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

/* Toddle's store: the sidebar's message button starts Toddle's own chat with
   the two actions Toddle's popover uses, and nothing else may be dispatched
   to it, from any file. A new dispatch fails here until reviewed. */
test("Toddle's store hears only the two chat actions, from the sidebar only", () => {
  for (const f of JS) {
    const dispatches = (source(f).match(/\.dispatch\(/g) || []).length;
    assert.equal(
      dispatches,
      f === "student-sidebar.js" ? 1 : 0,
      `${f}: dispatches to a store`,
    );
  }
  const sidebar = source("student-sidebar.js");
  const types = [...sidebar.matchAll(/\btype:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(types, [
    "SET_MESSAGING_USER_ID login",
    "SET_GLOBAL_TRAY_RETRACTED_STATE login",
  ]);
  /* a person's chat, or a student's family channel: nothing else */
  assert.match(sidebar, /isFamilyChannel: !!familyChannel/);
  /* dispatched only from openToddleChat, which only a click calls */
  assert.match(
    sidebar,
    /function openToddleChat\(user\) \{[\s\S]*?st\.dispatch\(action\);[\s\S]*?\n  \}/,
  );
  assert.equal((sidebar.match(/openToddleChat\(/g) || []).length, 2);
  /* …and its one caller is the extension's request on the sidebar's
     private port (a message button's click, a person's only: the trusted
     click is checked in src/features/student-sidebar/parts.tsx), with a
     numeric id. No window message reaches it. */
  assert.match(
    sidebar,
    /\} else if \(d\.t === "chat"\) \{\s*var ok =\s*sidebarOn\(\) &&\s*typeof d\.id === "string" &&\s*\/\^\\d\{1,30\}\$\/\.test\(d\.id\) &&\s*openToddleChat\(/,
  );
  assert.match(sidebar, /PORT\.onmessage = hear;/);
});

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
    const text = source(f);
    for (const { u, at } of addresses(text))
      assert.ok(
        URL_ALLOWED.some((re) => re.test(u)) ||
          isToddleAt(f, text, u, at) ||
          (f === FEEDBACK_FILE && u === FEEDBACK_URL) ||
          (f === "background.js" &&
            (u === REVOCATIONS_URL || u === CLAIM_ORIGIN)),
        `${f}: unexpected URL ${u}`,
      );
  });
}

/* ------------------------------ the revocation list ------------------------------ */

/* The second outside connection: the background worker's daily GET of the
   signed revocation list. Exactly this address, from background.js only. */
const REVOCATIONS_URL = "https://licenses.nyuchi.com/v1/revocations";
/* The claim page's origin: the one page that may message the worker, and
   (src/lib/claim.ts) where the licence page redeems a claim link. */
const CLAIM_ORIGIN = "https://licenses.nyuchi.com";
const CLAIM_FILE = "src/lib/claim.ts";
/* the worker's source, in src/ (built into build/background.js) */
const WORKER_SOURCE = "src/background/worker.ts";

test("the licence server is named in background.js and claim.ts only, and nothing in a Toddle page refers to it", () => {
  /* background.js: the revocation list, and the claim page's origin it
     checks a message against (inlined from claim.ts) */
  for (const f of SRC) {
    const n = (source(f).match(/licenses\.nyuchi\.com/g) || []).length;
    assert.equal(n, f === "background.js" ? 2 : 0, f);
  }
  /* in src/, only the worker's own source and the claim module name it */
  for (const f of APP)
    assert.equal(
      (read(f).match(/licenses\.nyuchi\.com/g) || []).length,
      f === WORKER_SOURCE || f === CLAIM_FILE ? 1 : 0,
      f,
    );
  const injected = manifest.content_scripts.flatMap((cs) => cs.js || []);
  assert.ok(!injected.includes("build/background.js"));
});

test("the revocation request carries nothing: a plain GET, no credentials, no query string", () => {
  const bg = source("background.js");
  assert.match(
    bg,
    /var REVOCATIONS_URL = "https:\/\/licenses\.nyuchi\.com\/v1\/revocations";/,
  );
  const call = bg.slice(bg.indexOf("fetch(REVOCATIONS_URL, {"));
  const opts = call.slice(0, call.indexOf("})") + 2);
  assert.match(opts, /method: "GET"/);
  assert.match(opts, /credentials: "omit"/);
  assert.match(opts, /referrerPolicy: "no-referrer"/);
  assert.doesNotMatch(opts, /body|headers/);
  assert.equal(bg.indexOf("licence.key", bg.indexOf("fetch(")), -1);
  /* the same public key as the licences (src/lib/licence.ts) */
  const key = source("background.js").match(
    /var LICENCE_PUBLIC_KEY = "([^"]+)";/,
  )[1];
  assert.match(
    read("src/lib/licence.ts"),
    new RegExp(`export const LICENCE_PUBLIC_KEY =\\s*"${key}";`),
  );
});

/* ------------------------------ the feedback form ------------------------------ */

/* The one outside destination, and the one file allowed to name it. */
const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
const FEEDBACK_FILE = "src/pages/menu/feedback.ts";

test("the feedback form URL is written once, exactly, and only in feedback.ts", () => {
  const files = [...SRC.map(pathOf), ...APP];
  assert.ok(files.includes(FEEDBACK_FILE));
  for (const f of files) {
    const code = read(f);
    if (f !== FEEDBACK_FILE) {
      /* The menu may say the word, telling people where feedback goes; no
         other file may hold an address there. */
      assert.doesNotMatch(
        code,
        /formspree\.|xdekjwvj/i,
        `${f} names a Formspree address`,
      );
      continue;
    }
    const urls = code.match(/\bhttps?:\/\/[^\s"'`)<>]*formspree[^\s"'`)<>]*/gi);
    assert.deepEqual(urls, [FEEDBACK_URL], "exactly one Formspree URL");
  }
});

test("nothing that runs in a Toddle page refers to the feedback form", () => {
  const injected = manifest.content_scripts.flatMap((cs) => [
    ...(cs.js || []),
    ...(cs.css || []),
  ]);
  assert.ok(injected.length > 0);
  for (const p of injected) {
    /* src/, and the built scripts of the rebuilt features: toddle.js at
       document_idle, start.js at document_start */
    assert.ok(
      p.startsWith("src/") ||
        p === "build/content/toddle.js" ||
        p === "build/content/start.js" ||
        p === "build/content/flags.css",
      `${p}: only src/ and build/content/ are injected into Toddle`,
    );
    assert.doesNotMatch(read(p), /formspree|xdekjwvj/i, p);
  }
  assert.equal(manifest.web_accessible_resources, undefined);
});

/* What is sent is pinned here, field by field, and run for real in
   src/pages/menu/feedback.test.ts and the end-to-end suite (the POST as it
   leaves the browser). */
test("feedback sends only the form's own fields and the version", () => {
  const code = read(FEEDBACK_FILE);
  const body = code.slice(code.indexOf("export function feedbackBody"));
  const appended = [
    ...body
      .slice(0, body.indexOf("return body;"))
      .matchAll(/body\.append\("([^"]+)"/g),
  ].map((m) => m[1]);
  assert.deepEqual(appended, [
    "_subject",
    "topic",
    "message",
    "email",
    "version",
  ]);
  assert.match(body, /body\.append\("email", f\.email \|\| NO_REPLY\);/);
  assert.match(code, /NO_REPLY = "no-reply@nyuchi\.com"/);
  /* one request, to the form, only from sendFeedback */
  assert.equal((code.match(/fetchImpl\(/g) || []).length, 1);
  assert.match(code, /await fetchImpl\(FEEDBACK_URL, \{\n\s+method: "POST",/);
});

/* src/: every address is a page a teacher reads (opened in a tab), Toddle's,
   or a Mzizi component's documentation label (data-portal, never fetched). */
const APP_URLS = [
  "https://learning.nyuchi.com/toddle-enhancement-extension",
  "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension",
  "https://learning.nyuchi.com/toddle-enhancement-extension/releases#v",
  /* where to buy a licence: a page a teacher opens (src/lib/licence.ts) */
  "https://learning.nyuchi.com/toddle-enhancement-extension#pricing",
  /* the two plans' checkout pages (src/lib/licence.ts PLANS): pages a
     teacher opens to buy, never fetched */
  "https://buymeacoffee.com/bryany/e/581737",
  "https://buymeacoffee.com/bryany/e/581738",
  FEEDBACK_URL,
  /* where the copied Mzizi stylesheet (src/tokens/mzizi-globals.css) says it
     came from: a comment in the source, never fetched, not in the build */
  "https://api.mzizi.dev/v1/ui/nyuchi-globals",
  /* the Excel export's XML namespaces (src/lib/xlsx.ts): names inside the
     file, never fetched */
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  "http://schemas.openxmlformats.org/package/2006/relationships",
  "http://schemas.openxmlformats.org/package/2006/content-types",
];
for (const f of APP) {
  test(`${f}: every URL is Nyuchi's own, Toddle's, or a known page`, () => {
    const text = read(f);
    for (const { u, at } of addresses(text))
      assert.ok(
        APP_URLS.includes(u) ||
          /^https:\/\/mzizi\.dev\/components\/[\w-]+$/.test(u) ||
          /* RFC 2606 reserved names, which never resolve, in the one file
             that documents them (src/lib/markdown-parse.ts: a credentials
             link it refuses). The host, after any `user@`, is .example, and no
             backslash can move it. */
          (f.endsWith("markdown-parse.ts") &&
            /^https?:\/\/[^/?#\\@]*@?[^/?#\\@]*\.example(?:[/?#]|$)/.test(u)) ||
          (f === WORKER_SOURCE && u === REVOCATIONS_URL) ||
          (f === CLAIM_FILE && u === CLAIM_ORIGIN) ||
          isToddleAt(f, text, u, at),
        `${f}: unexpected URL ${u}`,
      );
  });

  test(`${f}: no network use but the feedback form's`, () => {
    const lines = read(f)
      .split("\n")
      .map((l) => l.trim())
      .filter(
        (l) =>
          /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bimport\(/.test(
            l,
          ) && !/^(\*|\/\/|\/\*)/.test(l),
      );
    const allowed =
      f === FEEDBACK_FILE
        ? [
            "fetchImpl: typeof fetch = fetch,",
            "res = await fetchImpl(FEEDBACK_URL, {",
          ]
        : f === WORKER_SOURCE
          ? ["fetch(REVOCATIONS_URL, {"]
          : f === CLAIM_FILE
            ? [
                "fetchImpl: typeof fetch = fetch,",
                "res = await fetchImpl(CLAIM_REDEEM_URL, {",
              ]
            : f === "src/pages/shared/ClaimCard.tsx"
              ? ["fetchImpl?: typeof fetch,", "fetchImpl?: typeof fetch;"]
              : /* a Toddle compatibility report: handed to the feedback
                   form's own sendFeedback, which makes the one request */
                f === "src/pages/shared/compat.ts"
                ? ["fetchImpl?: typeof fetch,"]
                : [];
    for (const l of lines)
      assert.ok(allowed.includes(l), `${f}: unreviewed network use: ${l}`);
  });
}

test("the extension's own pages load only the extension's own files, with no inline script", () => {
  for (const f of APP.filter((x) => x.endsWith(".html"))) {
    const html = read(f);
    for (const [, src] of html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g))
      assert.match(
        src,
        /^(\.{0,2}\/)?[\w./-]+\.(js|tsx?)$/,
        `${f}: remote or odd script ${src}`,
      );
    assert.doesNotMatch(html, /<link[^>]*href="https?:/, `${f}: remote link`);
    assert.doesNotMatch(
      html,
      /<script(?![^>]*\bsrc=)[^>]*>\s*\S/,
      `${f}: inline script`,
    );
  }
});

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
        /(ev\.source|evSource\(ev\)) !== window/,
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

test("the gradebook query without grade colours is the same query, less `color`", () => {
  assert.equal(
    Q.allowed("gbxAssessment", Q.GRADEBOOK_PLAIN, { id: "123", uids: lg() }),
    true,
  );
  assert.equal((Q.GRADEBOOK.match(/\bcolor\b/g) || []).length, 4);
  assert.doesNotMatch(Q.GRADEBOOK_PLAIN, /\bcolor\b/);
  assert.equal(Q.GRADEBOOK.replace(/ color \}/g, " }"), Q.GRADEBOOK_PLAIN);
  /* colour is only ever asked of a grade scale value */
  for (const m of Q.GRADEBOOK.matchAll(/(\w+) \{[^{}]* color \}/g))
    assert.match(m[1], /^gradeScaleValues?$/, m[0]);
});

test("the roster queries are allowed, exactly as the roster sends them", () => {
  assert.equal(
    Q.allowed("teeStudentRoster", Q.studentRoster(), { id: "1" }),
    true,
  );
  assert.equal(
    Q.allowed("teeClassTeachers", Q.classTeachers(2), { c0: "11", c1: "12" }),
    true,
  );
  assert.equal(
    Q.allowed("teeClassDetails", Q.classDetails(2), { c0: "11", c1: "12" }),
    true,
  );
});

/* Pinned word for word: a change to what the roster reads about a class
   fails here until it is reviewed. Staff emails (collaborator, userMap) for
   the sidebar's class view; timetable slots for the room. No student email
   is asked for here. */
test("a class's fields are exactly these: staff emails, never students'", () => {
  assert.equal(
    Q.CLASS_FIELDS,
    "id title learningCourse { id title } " +
      "collaborator { edges { node { id firstName lastName email ... on Staff { designation { id title } displayRole } } } } " +
      "userMap(filters: {userTypes: [staff]}) { edges { node { isRemovedFromClass entities { entityType user { id firstName lastName email ... on Staff { designation { id title } displayRole } } } } } }",
  );
  assert.ok(Q.classTeachers(1).includes(Q.CLASS_FIELDS));
  assert.ok(Q.studentRoster().includes(Q.CLASS_FIELDS));
});

const dayVars = (over = {}) => ({
  id: "8001",
  att: {
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    academicYearIds: "9001",
    curriculumProgramIds: "1",
    isPeriodByAttendance: true,
    onlyHomeroomAttendance: false,
    ...over.att,
  },
  daily: {
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    academicYearIds: "9001",
    curriculumProgramIds: "1",
    isPeriodByAttendance: false,
    onlyHomeroomAttendance: true,
    ...over.daily,
  },
  per: {
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    academicYearId: "9001",
    isAllDayPeriods: false,
    onlySelectedSlots: true,
    filterByViewerClassAccess: false,
    ...over.per,
  },
  ...over.top,
});

test("the day queries: one student, one day, the year Toddle shows; both timetable models", () => {
  for (const [op, v3] of [
    ["teeStudentDay", false],
    ["teeStudentDayV3", true],
  ]) {
    assert.equal(Q.allowed(op, Q.studentDay(v3), dayVars()), true, op);
    assert.equal(
      Q.allowed(op, Q.studentDay(!v3), dayVars()),
      false,
      op + " text",
    );
    const refused = [
      ["a date range", dayVars({ att: { endDate: "2026-10-31" } })],
      [
        "a date that is not a date",
        dayVars({ att: { startDate: "today", endDate: "today" } }),
      ],
      [
        "the filters on different days",
        dayVars({ per: { startDate: "2026-10-02", endDate: "2026-10-02" } }),
      ],
      ["another year in one filter", dayVars({ per: { academicYearId: "1" } })],
      [
        "an id that is not an id",
        dayVars({ att: { academicYearIds: "1 OR 1" } }),
      ],
      ["ids as a list", dayVars({ att: { curriculumProgramIds: ["1"] } })],
      ["homeroom only", dayVars({ att: { onlyHomeroomAttendance: true } })],
      [
        "the daily mark by period",
        dayVars({ daily: { onlyHomeroomAttendance: false } }),
      ],
      [
        "the daily mark on another day",
        dayVars({ daily: { startDate: "2026-10-02", endDate: "2026-10-02" } }),
      ],
      ["every slot", dayVars({ per: { onlySelectedSlots: false } })],
      [
        "by the viewer's classes",
        dayVars({ per: { filterByViewerClassAccess: true } }),
      ],
      ["an extra filter", dayVars({ per: { userIds: ["1"] } })],
      ["an extra variable", dayVars({ top: { x: "1" } })],
    ];
    for (const [why, vars] of refused)
      assert.equal(
        Q.allowed(op, Q.studentDay(v3), vars),
        false,
        op + ": " + why,
      );
  }
  /* pinned word for word: today's marks and timetable, nothing else */
  const marks =
    "attendanceV2(filters: $att) { edges { node { id date value { id label abbreviation color attendanceCategory { id color } } period { id label startTime endTime } course { id title } isHomeroomAttendance } } } " +
    "daily: attendanceV2(filters: $daily) { edges { node { id date value { id label abbreviation color attendanceCategory { id color } } isHomeroomAttendance } } } ";
  const common =
    "date isSelected day timetableSlotId location locationV2 { id label } startTime endTime period { id label startTime endTime } course { id title } ";
  assert.equal(
    Q.studentDay(false),
    "query teeStudentDay($id: ID!, $att: StudentAttendanceFilters, $daily: StudentAttendanceFilters, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id " +
      marks +
      "enrolledPeriodsV2(filters: $per) { " +
      common +
      "teachers { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } teachersV2 { staff { id firstName lastName email ... on Staff { designation { id title } displayRole } } type } } } } }",
  );
  assert.equal(
    Q.studentDay(true),
    "query teeStudentDayV3($id: ID!, $att: StudentAttendanceFilters, $daily: StudentAttendanceFilters, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id " +
      marks +
      "enrolledPeriodsV3(filters: $per) { " +
      common +
      "teachers { staff { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } type } } } } }",
  );
});

test("the homeroom query: one student, one academic year, pinned", () => {
  assert.equal(
    Q.studentHomeroom(),
    "query teeStudentHomeroom($id: ID!, $ay: ID!) { node(id: $id, type: STUDENT) { ... on Student { id " +
      'staffRelation(filters: {academicYearIds: [$ay], archivalState: ALL, relation: "HOMEROOM"}) { totalCount edges { node { id ... on Staff { id firstName lastName email profileImage designation { id title } displayRole } } } } } } }',
  );
  assert.equal(
    Q.allowed("teeStudentHomeroom", Q.studentHomeroom(), {
      id: "8001",
      ay: "9001",
    }),
    true,
  );
  for (const [why, v] of [
    ["no year", { id: "8001" }],
    ["a year that is not an id", { id: "8001", ay: "9001 OR 1" }],
    ["years as a list", { id: "8001", ay: ["9001"] }],
    ["an extra variable", { id: "8001", ay: "9001", relation: "ALL" }],
  ])
    assert.equal(
      Q.allowed("teeStudentHomeroom", Q.studentHomeroom(), v),
      false,
      why,
    );
});

test("the flags query: one student, asked for only when shown; pinned", () => {
  assert.equal(
    Q.studentAlerts(),
    "query teeStudentAlerts($id: ID!) { node(id: $id, type: STUDENT) { ... on Student { id " +
      "alerts(first: 50, filters: { status: ACTIVE }) { edges { node { id title description createdAt alertType { id name icon } } } } } } }",
  );
  assert.equal(
    Q.allowed("teeStudentAlerts", Q.studentAlerts(), { id: "8001" }),
    true,
  );
  assert.equal(
    Q.allowed("teeStudentAlerts", Q.studentAlerts(), { id: "x" }),
    false,
  );
  assert.equal(
    Q.allowed("teeStudentAlerts", Q.studentAlerts(), {
      id: "8001",
      first: 500,
    }),
    false,
  );
  /* never kept: not in the roster's cache, not in storage */
  const roster = source("roster.js");
  assert.match(
    roster,
    /function studentAlerts\(studentId\) \{\s*return query\(/,
  );
  assert.doesNotMatch(
    source("student-sidebar.js"),
    /localStorage[^\n]*[Ff]lag/,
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
      Q.studentRoster().replace("email ", "email password "),
      { id: "1" },
    ],
    [
      "an extra variable",
      "teeStudentRoster",
      Q.studentRoster(),
      { id: "1", x: "2" },
    ],
    ["a missing variable", "teeStudentRoster", Q.studentRoster(), {}],
    [
      "an id that is not an id",
      "teeStudentRoster",
      Q.studentRoster(),
      { id: "1 OR 1=1" },
    ],
    [
      "an object for an id",
      "teeStudentRoster",
      Q.studentRoster(),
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
  const gate = hook.indexOf("Q.allowed(d.opName");
  const recheck = hook.indexOf("Q.isToddleGraphql(S.endpoint)");
  const send = hook.indexOf("origFetch(S.endpoint");
  assert.ok(gate > 0 && send > gate, "the gate must come before the request");
  assert.ok(
    recheck > gate && send > recheck,
    "the endpoint is checked again right before Toddle's sign-in is sent",
  );
  /* the gate is the one captured at load, never looked up on window again */
  assert.doesNotMatch(hook, /window\.TEEQueries\.(allowed|isToddleGraphql)/);
});
