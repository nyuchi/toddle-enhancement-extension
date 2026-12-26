/**
 * The extension is a closed loop: it reads from Toddle, for the teacher at the
 * screen, and sends nothing anywhere else. The export (an Excel or CSV file the teacher
 * saves) is the only way Toddle data leaves the page.
 *
 * There is exactly one outside destination: the feedback form in the
 * toolbar menu (src/pages/menu/feedback.ts), which posts to Nyuchi Learning's
 * Formspree form only when the person presses Send, carrying only what they
 * typed plus the version (a Toddle compatibility report goes the same way).
 * From 0.22.0 there is no licence, and nothing that ships names the licence
 * server.
 *
 * And one opt-in: Google Classroom. Its host is optional, so nothing runs
 * there until a teacher turns it on. Then the worker, and only the worker,
 * asks Classroom's read-only API with the teacher's Google sign-in, for the
 * extension's own content script on classroom.google.com and no one else
 * (src/background/classroom.ts): fixed addresses on
 * https://classroom.googleapis.com/v1/, answers cut to ids and names, kept
 * nowhere. And on the teacher's Save, a class's attendance appended to the
 * Google Sheet the extension made for that class in the teacher's own
 * Drive (src/background/attendance.ts): the Sheets API at one fixed
 * address, `drive.file` (only files the extension makes), the spreadsheet
 * named by the worker and never by a page. The worker makes no request on
 * install, update or startup.
 *
 * And no way in from the web: no externally_connectable, no
 * web_accessible_resources.
 *
 * These tests hold every file to that, so a change that opens a door fails
 * here rather than in review:
 *
 *  - the manifest asks for nothing beyond storage and Toddle's own site,
 *    and Classroom's site as an optional host (with `scripting` to register
 *    its script, and `identity` for the teacher's Google sign-in);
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

/* Google Classroom's site: optional, the teacher's to turn on */
const CLASSROOM = "https://classroom.google.com/*";
/* the only scopes a Google sign-in may ask for, all read only: classes
   and rosters (src/background/classroom.ts SCOPES), and, for the grades
   export alone, coursework and grades (GRADE_SCOPES) */
const CLASSROOM_SCOPES = [
  "https://www.googleapis.com/auth/classroom.courses.readonly",
  "https://www.googleapis.com/auth/classroom.coursework.students.readonly",
  "https://www.googleapis.com/auth/classroom.rosters.readonly",
];
/* attendance, to the class's Google Sheet: the Sheets API's base, the one
   Drive scope (files the extension makes) and the spreadsheet's address,
   from the worker's attendance.ts alone */
const SHEETS_URLS = [
  "https://sheets.googleapis.com/v4/spreadsheets",
  "https://www.googleapis.com/auth/drive.file",
  "https://docs.google.com/spreadsheets/d/${id}/edit",
];

test("permissions: storage; scripting and identity for Classroom, which warn of nothing on install", () => {
  assert.deepEqual(manifest.permissions, ["storage", "scripting", "identity"]);
  assert.equal(manifest.optional_permissions, undefined);
  assert.deepEqual(manifest.optional_host_permissions, [CLASSROOM]);
  /* identity.email would warn ("Know your email address") and is never
     asked for */
  assert.ok(!manifest.permissions.includes("identity.email"));
  /* a Google sign-in client, once the owner adds one: read-only scopes */
  if (manifest.oauth2)
    for (const scope of manifest.oauth2.scopes || [])
      assert.ok(CLASSROOM_SCOPES.includes(scope), `oauth2 scope ${scope}`);
});

test("host access: Toddle only", () => {
  assert.deepEqual(manifest.host_permissions, [TODDLE]);
  for (const cs of manifest.content_scripts)
    assert.deepEqual(cs.matches, [TODDLE], cs.js.join(","));
});

test("one background worker (the welcome page), no way in from the web, no loosened CSP", () => {
  assert.deepEqual(
    manifest.background,
    { service_worker: "build/background.js" },
    "the only thing outside Toddle tabs is background.js",
  );
  /* No page and no other extension may message it (the licence server's
     claim page could, up to 0.21) */
  assert.equal(
    manifest.externally_connectable,
    undefined,
    "nothing may connect in",
  );
  assert.equal(
    manifest.content_security_policy,
    undefined,
    "Chrome's strict default stands",
  );
});

test("no extension page is reachable from a web page (no web_accessible_resources)", () => {
  /* The About page opens from the extension itself (the toolbar menu), so
     no site can frame it, click it, or probe for the extension by loading
     it. */
  assert.equal(manifest.web_accessible_resources, undefined);
});

/* ------------------------------ the background worker ------------------------------ */

/* background.js: the welcome page on a fresh install; on an update, what
   the licences of 0.21 and earlier kept is deleted; the school's modules.
   It may touch these chrome APIs only. */
const BG = source("background.js");
const BG_CODE = BG.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const BG_APIS = [
  "chrome.runtime.onInstalled.addListener",
  "chrome.runtime.getURL",
  "chrome.tabs.create",
  "chrome.runtime.onStartup.addListener",
  "chrome.storage.local.get",
  "chrome.storage.local.set",
  /* on an update: the licence key, the cancelled-key result and the Toddle
     account's email of 0.21 and earlier (forget-licence.ts) */
  "chrome.storage.local.remove",
  "chrome.storage.sync",
  /* the school's policy (read only) */
  "chrome.storage.managed",
  /* the modules the school sets by Chrome policy, applied to the switches
     (src/lib/school-modules.ts): the policy changing, or the switches */
  "chrome.storage.onChanged.addListener",
  /* Google Classroom, once a teacher turns it on: its content script,
     registered while Chrome grants its host (lms-scripts.ts) */
  "chrome.permissions.contains",
  "chrome.permissions.onAdded.addListener",
  "chrome.permissions.onRemoved.addListener",
  "chrome.scripting.getRegisteredContentScripts",
  "chrome.scripting.registerContentScripts",
  "chrome.scripting.unregisterContentScripts",
  /* its questions, from its own script only (classroom.ts fromClassroom),
     answered with the teacher's Google sign-in */
  "chrome.runtime.onMessage.addListener",
  "chrome.runtime.id",
  "chrome.runtime.getManifest",
  "chrome.identity.getAuthToken",
  "chrome.identity.removeCachedAuthToken",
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

test("background.js registers six listeners and nothing else", () => {
  assert.equal((BG_CODE.match(/addListener\s*\(/g) || []).length, 6);
  assert.match(
    BG_CODE,
    /chrome\.storage\.onChanged\.addListener\(onStorageChanged\)/,
  );
  assert.match(BG_CODE, /chrome\.runtime\.onInstalled\.addListener\(/);
  assert.match(BG_CODE, /chrome\.runtime\.onStartup\.addListener\(/);
  assert.match(BG_CODE, /chrome\.permissions\.onAdded\.addListener\(/);
  assert.match(BG_CODE, /chrome\.permissions\.onRemoved\.addListener\(/);
  /* one message listener, the Classroom script's (onMessage, checked by
     fromClassroom); nothing from outside the extension */
  assert.equal((BG_CODE.match(/\.onMessage\b/g) || []).length, 1);
  assert.match(BG_CODE, /chrome\.runtime\.onMessage\.addListener\(onMessage\)/);
  assert.doesNotMatch(BG_CODE, /onMessageExternal|sendResponse/);
  for (const re of [
    /addEventListener/,
    /\bonmessage\b|\bonfetch\b|\bonpush\b/,
    /\bsetTimeout\b|\bsetInterval\b|\balarms\b/,
    /\blocalStorage\b|\bcaches\b|\bindexedDB\b/,
    /\bpostMessage\b|\bsendMessage\b|\bconnect\b|onConnect/,
  ])
    assert.doesNotMatch(BG_CODE, re, `background.js: ${re}`);
  /* no network use but Classroom's API: one fetch, through classroom.ts's
     deps, to addresses built on its API constant (every fetch below) */
  assert.doesNotMatch(BG_CODE, /XMLHttpRequest|WebSocket/);
  assert.equal((BG_CODE.match(/[^.\w]fetch\(/g) || []).length, 1);
});

test("background.js opens only the extension's own pages", () => {
  const opens = [...BG_CODE.matchAll(/chrome\.tabs\.create\(([^;]*)\);?/g)];
  /* one: the welcome page, on install */
  assert.equal(opens.length, 1);
  assert.match(
    opens[0][1],
    /^\{\s*url:\s*chrome\.runtime\.getURL\(WELCOME\)\s*\}\)?$/,
    "the URL must be chrome.runtime.getURL of the welcome page",
  );
  assert.equal(manifest.options_page, "build/src/pages/options.html");
  /* …and that page is a fixed literal, one of the extension's built pages */
  const welcome = BG_CODE.match(/var WELCOME = "([^"]+)";/g) || [];
  assert.deepEqual(welcome, ['var WELCOME = "build/src/pages/welcome.html";']);
  assert.doesNotMatch(BG_CODE.replace(welcome[0], ""), /WELCOME\s*=/);
  /* the web addresses it names: Classroom's API, its read-only scopes, and
     Classroom's own site, nothing else */
  const web = [...new Set(BG.match(/https?:\/\/[^\s"'`]+/g) || [])].sort();
  assert.deepEqual(
    web,
    [
      "https://classroom.google.com/*",
      "https://classroom.googleapis.com/v1/",
      ...CLASSROOM_SCOPES,
      ...SHEETS_URLS,
    ].sort(),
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
      onStartup: { addListener: (fn) => (listeners.startup = fn) },
      onMessage: { addListener: (fn) => (listeners.message = fn) },
      getURL: (p) => `chrome-extension://abc/${p}`,
      getManifest: () => ({}),
      openOptionsPage: () => options++,
    },
    permissions: {
      contains: () => Promise.resolve(false),
      onAdded: { addListener: () => {} },
      onRemoved: { addListener: () => {} },
    },
    scripting: {
      getRegisteredContentScripts: () => Promise.resolve([]),
      registerContentScripts: () => Promise.resolve(),
      unregisterContentScripts: () => Promise.resolve(),
    },
    tabs: { create: (o) => opened.push(o.url) },
    storage: {
      local: {
        get: (keys, cb) => cb({}),
        set: () => {},
        remove: (k, cb) => cb && cb(),
        ...extra.storage,
      },
      sync: { remove: () => {}, ...extra.sync },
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
   nothing. An update removes only what the licences of 0.21 and earlier
   kept; nothing else is ever removed. */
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
    remove: (keys) => {
      assert.deepEqual(
        [...keys],
        ["licence", "licenceViewer", "licenceCheck"],
        "only the licence's own keys are removed",
      );
      for (const k of keys) delete store[k];
    },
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
    /chrome\.(cookies|webRequest|history|downloads|tabs\.executeScript)\b/,
    "privileged chrome API",
  ],
  /* the teacher's Google sign-in and registering Classroom's script: the
     worker only (no page-world script, no roster) */
  [/chrome\.(identity|scripting)\b/, "chrome.identity or chrome.scripting"],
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
      if (!(f === WORKER && what === "chrome.identity or chrome.scripting"))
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
  /* the background worker: Classroom's API only, through its deps
     (src/background/classroom.ts chromeDeps; the question's address built
     by urlFor on API); from 0.22.0, no revocation list */
  "background.js": [
    "res = await deps.fetch(url, {",
    "fetch: (url, init) => fetch(url, init)",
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
/* Google Classroom's, exactly: its API's base, its read-only scopes (names
   the sign-in asks for, never fetched) and its site's match pattern. The
   worker and its Classroom files only. */
const CLASSROOM_URLS = [
  "https://classroom.googleapis.com/v1/",
  "https://classroom.google.com/*",
  ...CLASSROOM_SCOPES,
];
const CLASSROOM_FILES = [
  WORKER,
  "src/background/classroom.ts",
  "src/background/lms-scripts.ts",
];
const SHEETS_FILES = [WORKER, "src/background/attendance.ts"];

for (const f of SRC) {
  test(`${f}: every URL is Nyuchi's own or Toddle's`, () => {
    const text = source(f);
    for (const { u, at } of addresses(text))
      assert.ok(
        URL_ALLOWED.some((re) => re.test(u)) ||
          (CLASSROOM_FILES.includes(f) && CLASSROOM_URLS.includes(u)) ||
          (SHEETS_FILES.includes(f) && SHEETS_URLS.includes(u)) ||
          isToddleAt(f, text, u, at) ||
          (f === FEEDBACK_FILE && (u === FEEDBACK_URL || u === SIGNUP_URL)),
        `${f}: unexpected URL ${u}`,
      );
  });
}

/* ------------------------------ no licence server ------------------------------ */

/* Up to 0.21 the extension fetched a signed list of cancelled licence keys
   and redeemed claim links at the licence server, and the server's claim
   page could message the worker. From 0.22.0 there is no licence: nothing
   that ships names the server, and nothing can connect in. */
const LICENCE_SERVER = /licenses\.nyuchi\.com|licences\.nyuchi\.dev/;

function walkDir(dir) {
  const out = [];
  for (const name of readdirSync(new URL(dir, root))) {
    const p = `${dir}${name}`;
    if (statSync(new URL(p, root)).isDirectory()) out.push(...walkDir(`${p}/`));
    else out.push(p);
  }
  return out;
}

test("nothing that ships names the licence server, or lets a page connect in", () => {
  const shipped = [
    "manifest.json",
    "managed_schema.json",
    ...walkDir("src/page-world/"),
    ...walkDir("build/").filter((f) => /\.(js|html|css|json)$/.test(f)),
  ];
  assert.ok(shipped.includes("build/background.js"));
  for (const f of shipped) {
    const text = read(f);
    assert.doesNotMatch(text, LICENCE_SERVER, `${f} names the licence server`);
    assert.doesNotMatch(
      text,
      /externally_connectable|onMessageExternal/,
      `${f}: a way in from the web`,
    );
  }
  /* and nothing in src/ that is built into it */
  for (const f of APP)
    assert.doesNotMatch(
      read(f),
      LICENCE_SERVER,
      `${f} names the licence server`,
    );
  /* the school's policy has no licence key any more: modules only */
  const schema = JSON.parse(read("managed_schema.json"));
  assert.deepEqual(Object.keys(schema.properties), ["modules"]);
});

/* ------------------------------ the feedback form ------------------------------ */

/* The two outside destinations (Formspree: the feedback form, and the
   opt-in sign-up's own form), and the one file allowed to name them. */
const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
const SIGNUP_URL = "https://formspree.io/f/mwlognpj";
const FEEDBACK_FILE = "src/pages/menu/feedback.ts";

test("the two form URLs are written once each, exactly, and only in feedback.ts", () => {
  const files = [...SRC.map(pathOf), ...APP];
  assert.ok(files.includes(FEEDBACK_FILE));
  for (const f of files) {
    const code = read(f);
    if (f !== FEEDBACK_FILE) {
      /* The menu may say the word, telling people where feedback goes; no
         other file may hold an address there. */
      assert.doesNotMatch(
        code,
        /formspree\.|xdekjwvj|mwlognpj/i,
        `${f} names a Formspree address`,
      );
      continue;
    }
    const urls = code.match(/\bhttps?:\/\/[^\s"'`)<>]*formspree[^\s"'`)<>]*/gi);
    assert.deepEqual(
      urls,
      [FEEDBACK_URL, SIGNUP_URL],
      "exactly two Formspree URLs: feedback, then the sign-up",
    );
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
    assert.doesNotMatch(read(p), /formspree|xdekjwvj|mwlognpj/i, p);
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
  /* one request, in postForm, to one of the two forms only */
  assert.equal((code.match(/fetchImpl\(/g) || []).length, 1);
  assert.match(code, /await fetchImpl\(url, \{\n\s+method: "POST",/);
  assert.match(
    code,
    /url: typeof FEEDBACK_URL \| typeof SIGNUP_URL,/,
    "postForm takes one of the two forms, nothing else",
  );
  assert.match(
    code,
    /return postForm\(FEEDBACK_URL, feedbackBody\(f, version\), fetchImpl\);/,
  );
});

test("the sign-up sends only its own fields, and nothing without the consent", () => {
  const code = read(FEEDBACK_FILE);
  const body = code.slice(code.indexOf("export function signupBody"));
  const appended = [
    ...body
      .slice(0, body.indexOf("return body;"))
      .matchAll(/body\.append\(\s*"([^"]+)"/g),
  ].map((m) => m[1]);
  assert.deepEqual(appended, [
    "_subject",
    "email",
    "role",
    "topics",
    "consent",
    "version",
  ]);
  const send = code.slice(code.indexOf("export async function sendSignup"));
  assert.match(send, /if \(!f\.consent\)\n\s+return \{/);
  assert.match(
    send,
    /return postForm\(SIGNUP_URL, signupBody\(f, version\), fetchImpl\);/,
  );
});

/* src/: every address is a page a teacher reads (opened in a tab), Toddle's,
   or a Mzizi component's documentation label (data-portal, never fetched). */
const APP_URLS = [
  "https://learning.nyuchi.com/toddle-enhancement-extension",
  "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension",
  "https://learning.nyuchi.com/toddle-enhancement-extension/releases#v",
  /* the source code, under the Apache License 2.0 (src/pages/menu/links.ts
     SOURCE_URL, LICENSE_URL): a page a teacher opens */
  "https://github.com/nyuchi/toddle-enhancement-extension",
  FEEDBACK_URL,
  SIGNUP_URL,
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
          (CLASSROOM_FILES.includes(f) && CLASSROOM_URLS.includes(u)) ||
          (SHEETS_FILES.includes(f) && SHEETS_URLS.includes(u)) ||
          /^https:\/\/mzizi\.dev\/components\/[\w-]+$/.test(u) ||
          /* RFC 2606 reserved names, which never resolve, in the one file
             that documents them (src/lib/markdown-parse.ts: a credentials
             link it refuses). The host, after any `user@`, is .example, and no
             backslash can move it. */
          (f.endsWith("markdown-parse.ts") &&
            /^https?:\/\/[^/?#\\@]*@?[^/?#\\@]*\.example(?:[/?#]|$)/.test(u)) ||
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
            "fetchImpl?: typeof fetch,",
            "fetchImpl: typeof fetch = fetch,",
            "res = await fetchImpl(url, {",
          ]
        : /* a Toddle compatibility report: handed to the feedback
             form's own sendFeedback, which makes the one request */
          f === "src/pages/shared/compat.ts"
          ? ["fetchImpl?: typeof fetch,"]
          : /* Google Classroom's API, from the worker only: one fetch,
               to an address urlFor built on API */
            f === "src/background/classroom.ts"
            ? [
                "fetch(url: string, init: RequestInit): Promise<Response>;",
                "res = await deps.fetch(url, {",
                "fetch: (url, init) => fetch(url, init),",
              ]
            : /* attendance, to the class's Google Sheet: through the
                 same deps, to an address built on SHEETS_API */
              f === "src/background/attendance.ts"
              ? ["res = await deps.fetch(url, {"]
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
    Q.allowed("getAssignmentBasicDetails", Q.GRADEBOOK, {
      id: "123",
      uids: lg(),
    }),
    true,
  );
});

test("the gradebook query without grade colours is the same query, less `color`", () => {
  assert.equal(
    Q.allowed("getAssignmentBasicDetails", Q.GRADEBOOK_PLAIN, {
      id: "123",
      uids: lg(),
    }),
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
    Q.allowed("getStudentDetails", Q.studentRoster(), { id: "1" }),
    true,
  );
  assert.equal(
    Q.allowed("getCourseDetailsBatch", Q.classTeachers(2), {
      c0: "11",
      c1: "12",
    }),
    true,
  );
  assert.equal(
    Q.allowed("getCourseDetailsByIds", Q.classDetails(2), {
      c0: "11",
      c1: "12",
    }),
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
    ["getTimetableWidgetEnrolledPeriods", false],
    ["getStudentTabsAttendanceDetails", true],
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
    "query getTimetableWidgetEnrolledPeriods($id: ID!, $att: StudentAttendanceFilters, $daily: StudentAttendanceFilters, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id " +
      marks +
      "enrolledPeriodsV2(filters: $per) { " +
      common +
      "teachers { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } teachersV2 { staff { id firstName lastName email ... on Staff { designation { id title } displayRole } } type } } } } }",
  );
  assert.equal(
    Q.studentDay(true),
    "query getStudentTabsAttendanceDetails($id: ID!, $att: StudentAttendanceFilters, $daily: StudentAttendanceFilters, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id " +
      marks +
      "enrolledPeriodsV3(filters: $per) { " +
      common +
      "teachers { staff { id firstName lastName email profileImage ... on Staff { designation { id title } displayRole } } type } } } } }",
  );
});

test("the homeroom query: one student, one academic year, pinned", () => {
  assert.equal(
    Q.studentHomeroom(),
    "query getStudentHomeroomAdvisors($id: ID!, $ay: ID!) { node(id: $id, type: STUDENT) { ... on Student { id " +
      'staffRelation(filters: {academicYearIds: [$ay], archivalState: ALL, relation: "HOMEROOM"}) { totalCount edges { node { id ... on Staff { id firstName lastName email profileImage designation { id title } displayRole } } } } } } }',
  );
  assert.equal(
    Q.allowed("getStudentHomeroomAdvisors", Q.studentHomeroom(), {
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
      Q.allowed("getStudentHomeroomAdvisors", Q.studentHomeroom(), v),
      false,
      why,
    );
});

test("the flags query: one student, asked for only when shown; pinned", () => {
  assert.equal(
    Q.studentAlerts(),
    "query getStudentAlerts($id: ID!) { node(id: $id, type: STUDENT) { ... on Student { id " +
      "alerts(first: 50, filters: { status: ACTIVE }) { edges { node { id title description createdAt alertType { id name icon } } } } } } }",
  );
  assert.equal(
    Q.allowed("getStudentAlerts", Q.studentAlerts(), { id: "8001" }),
    true,
  );
  assert.equal(
    Q.allowed("getStudentAlerts", Q.studentAlerts(), { id: "x" }),
    false,
  );
  assert.equal(
    Q.allowed("getStudentAlerts", Q.studentAlerts(), {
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
    [
      "mutation",
      "getAssignmentBasicDetails",
      "mutation x { deleteEverything }",
      {},
    ],
    ["an unlisted query", "anything", "query anything { viewer { id } }", {}],
    [
      "a listed name with other text",
      "getAssignmentBasicDetails",
      Q.GRADEBOOK + " ",
      { id: "1", uids: lg() },
    ],
    [
      "an extra field",
      "getStudentDetails",
      Q.studentRoster().replace("email ", "email password "),
      { id: "1" },
    ],
    [
      "an extra variable",
      "getStudentDetails",
      Q.studentRoster(),
      { id: "1", x: "2" },
    ],
    ["a missing variable", "getStudentDetails", Q.studentRoster(), {}],
    [
      "an id that is not an id",
      "getStudentDetails",
      Q.studentRoster(),
      { id: "1 OR 1=1" },
    ],
    [
      "an object for an id",
      "getStudentDetails",
      Q.studentRoster(),
      { id: { $ne: 1 } },
    ],
    [
      "other field uids",
      "getAssignmentBasicDetails",
      Q.GRADEBOOK,
      { id: "1", uids: ["secrets"] },
    ],
    [
      "more classes than the text names",
      "getCourseDetailsBatch",
      Q.classTeachers(1),
      { c0: "1", c1: "2" },
    ],
    [
      "more classes than one batch",
      "getCourseDetailsBatch",
      Q.classTeachers(Q.MAX_CLASSES + 1),
      Object.fromEntries(
        Array.from({ length: Q.MAX_CLASSES + 1 }, (_, i) => [
          `c${i}`,
          String(i + 1),
        ]),
      ),
    ],
    ["no variables", "getCourseDetailsBatch", Q.classTeachers(1), null],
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
  assert.doesNotMatch(
    hook,
    /window\.TEEQueries\.(allowed|allowedWrite|isToddleGraphql)/,
  );
  /* the gradebook's writes (issue 208): the switch, then the write gate,
     then the endpoint again, then the request, in that order */
  const w = hook.indexOf("function runWrite(");
  const wOff = hook.indexOf("writing !== true", w);
  const wGate = hook.indexOf("Q.allowedWrite(d.opName", w);
  const wRecheck = hook.indexOf("Q.isToddleGraphql(S.endpoint)", w);
  const wSend = hook.indexOf("origFetch(S.endpoint", w);
  assert.ok(
    w > 0 && wOff > w && wGate > wOff && wRecheck > wGate && wSend > wRecheck,
    "a write: switch, gate, endpoint, then send",
  );
});

const weekVars = (over = {}) => ({
  id: "8001",
  per: {
    startDate: "2026-11-30",
    endDate: "2026-12-06",
    academicYearId: "9001",
    isAllDayPeriods: false,
    onlySelectedSlots: true,
    filterByViewerClassAccess: false,
    ...over.per,
  },
  ...over.top,
});

test("the week queries: one student, seven days at most, the day's slots and no marks", () => {
  for (const [op, v3] of [
    ["getStudentsTimetableSlots", false],
    ["getEnrolledPeriodsV3", true],
  ]) {
    assert.equal(Q.allowed(op, Q.studentWeek(v3), weekVars()), true, op);
    assert.equal(
      Q.allowed(op, Q.studentWeek(!v3), weekVars()),
      false,
      op + " text",
    );
    /* across a month, a year and a leap day */
    for (const [from, to] of [
      ["2026-12-28", "2027-01-03"],
      ["2028-02-26", "2028-03-03"],
      ["2026-12-02", "2026-12-02"],
    ])
      assert.equal(
        Q.allowed(
          op,
          Q.studentWeek(v3),
          weekVars({ per: { startDate: from, endDate: to } }),
        ),
        true,
        op + " " + from,
      );
    const refused = [
      ["eight days", weekVars({ per: { endDate: "2026-12-07" } })],
      ["a month", weekVars({ per: { endDate: "2026-12-31" } })],
      ["backwards", weekVars({ per: { startDate: "2026-12-07" } })],
      ["not a date", weekVars({ per: { startDate: "monday" } })],
      [
        "month 13",
        weekVars({ per: { startDate: "2026-13-01", endDate: "2026-13-02" } }),
      ],
      ["another year shape", weekVars({ per: { academicYearId: "1 OR 1" } })],
      ["every slot", weekVars({ per: { onlySelectedSlots: false } })],
      [
        "by the viewer's classes",
        weekVars({ per: { filterByViewerClassAccess: true } }),
      ],
      ["an extra filter", weekVars({ per: { userIds: ["1"] } })],
      ["an extra variable", weekVars({ top: { att: {} } })],
    ];
    for (const [why, vars] of refused)
      assert.equal(
        Q.allowed(op, Q.studentWeek(v3), vars),
        false,
        op + ": " + why,
      );
  }
  for (const v3 of [false, true]) {
    const q = Q.studentWeek(v3);
    assert.doesNotMatch(q, /\bmutation\b|attendanceV2/);
    /* the same slots as the day's, word for word */
    const day = Q.studentDay(v3);
    const slots = day.slice(day.indexOf("enrolledPeriods"));
    assert.ok(q.endsWith(slots), "week slots = day slots");
    assert.ok(
      q.startsWith(
        "query " +
          (v3 ? "getEnrolledPeriodsV3" : "getStudentsTimetableSlots") +
          "($id: ID!, $per: PeriodFilterOptions) { node(id: $id, type: STUDENT) { ... on Student { id enrolledPeriods",
      ),
    );
  }
});
