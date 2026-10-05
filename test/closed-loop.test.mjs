/**
 * The extension is a closed loop: it reads from Toddle, for the teacher at the
 * screen, and sends nothing anywhere else. The CSV export (a file the teacher
 * saves) is the only way Toddle data leaves the page.
 *
 * There are exactly two outside destinations: the feedback form in the
 * toolbar menu (popup.js), which posts to Nyuchi Learning's Formspree form
 * only when the person presses Send, carrying only what they typed plus the
 * version; and the background worker's daily GET of the signed revocation
 * list (background.js), which carries nothing.
 *
 * These tests hold every file to that, so a change that opens a door fails
 * here rather than in review:
 *
 *  - the manifest asks for nothing beyond storage and Toddle's own site;
 *  - no code can talk to the network except through Toddle's own requests or
 *    the one Toddle API call in hook.js;
 *  - every link and resource points at Toddle or Nyuchi's own pages, and the
 *    one feedback form URL appears only in popup.js;
 *  - the feedback form sends the form's own fields and the version, nothing
 *    more, and nothing that runs in a Toddle page refers to it;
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
  "chrome.runtime.id",
  "chrome.runtime.openOptionsPage",
  "chrome.storage.local.get",
  "chrome.storage.local.set",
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

test("background.js registers three listeners and nothing else", () => {
  assert.equal((BG_CODE.match(/addListener\s*\(/g) || []).length, 3);
  assert.match(BG_CODE, /chrome\.runtime\.onInstalled\.addListener\(/);
  assert.match(BG_CODE, /chrome\.runtime\.onMessage\.addListener\(/);
  assert.match(BG_CODE, /chrome\.runtime\.onStartup\.addListener\(/);
  for (const re of [
    /addEventListener/,
    /\bonmessage\b|\bonfetch\b|\bonpush\b/,
    /\bsetTimeout\b|\bsetInterval\b|\balarms\b/,
    /\blocalStorage\b|\bcaches\b|\bindexedDB\b/,
    /\bpostMessage\b|\bsendMessage\b|\bconnect\b|onMessageExternal|onConnect/,
    /sendResponse/,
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
      /^\{\s*url:\s*chrome\.runtime\.getURL\("src\/[\w-]+\.html"\)\s*\}\)?$/,
      "the URL must be chrome.runtime.getURL of one of the extension's pages",
    );
  const web = BG.match(/https?:\/\/[^\s"']+/g) || [];
  assert.deepEqual(web, [REVOCATIONS_URL], "no other web address");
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
      getURL: (p) => `chrome-extension://abc/${p}`,
      openOptionsPage: () => options++,
    },
    tabs: { create: (o) => opened.push(o.url) },
    storage: {
      local: {
        get: (keys, cb) => cb({}),
        set: () => {},
        ...(extra.storage || {}),
      },
    },
  };
  runInNewContext(BG, {
    chrome,
    fetch: extra.fetch || (() => Promise.reject()),
  });
  return { listeners, opened, options: () => options };
}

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

/* fetch: only pass-throughs of Toddle's own requests, hook.js's one call to
   Toddle's API, and the toolbar menu's feedback form. Each use is listed; a
   new one fails until reviewed. */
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
  "attendance-page.js": [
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
  "popup.js": ["return fetch(FEEDBACK_URL, {"],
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
  /* …and its one caller is the trusted-click gate, which every message
     button (a person's, or a class teacher group's) goes through. */
  assert.match(
    sidebar,
    /function chatFromClick\(e, user\) \{\s*if \(!e \|\| !e\.isTrusted\) return false;\s*return openToddleChat\(user\);/,
  );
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
    const urls = source(f).match(/\bhttps?:\/\/[^\s"'`)<>]+/g) || [];
    for (const u of urls)
      assert.ok(
        URL_ALLOWED.some((re) => re.test(u)) ||
          /^https:\/\/([a-z0-9-]+\.)*toddleapp\.com/.test(u) ||
          (f === FEEDBACK_FILE && u === FEEDBACK_URL) ||
          /* the menu's version opens this version's changelog: a page the
             teacher reads, not a request the extension makes */
          (f === "popup.js" &&
            u ===
              "https://github.com/nyuchi/toddle-enhancement-extension/releases/tag/v") ||
          /* the menu's Help opens the help centre's how-to collection */
          (f === "popup.js" &&
            u ===
              "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension") ||
          (f === "background.js" && u === REVOCATIONS_URL),
        `${f}: unexpected URL ${u}`,
      );
  });
}

/* ------------------------------ the revocation list ------------------------------ */

/* The second outside connection: the background worker's daily GET of the
   signed revocation list. Exactly this address, from background.js only. */
const REVOCATIONS_URL = "https://licences.nyuchi.dev/v1/revocations";

test("the revocation list address is written once, in background.js, and nothing in a Toddle page refers to it", () => {
  for (const f of SRC) {
    const n = (source(f).match(/licences\.nyuchi\.dev/g) || []).length;
    assert.equal(n, f === "background.js" ? 1 : 0, f);
  }
  const injected = manifest.content_scripts.flatMap((cs) => cs.js || []);
  assert.ok(!injected.includes("src/background.js"));
});

test("the revocation request carries nothing: a plain GET, no credentials, no query string", () => {
  const bg = source("background.js");
  assert.match(
    bg,
    /var REVOCATIONS_URL = "https:\/\/licences\.nyuchi\.dev\/v1\/revocations";/,
  );
  const call = bg.slice(bg.indexOf("fetch(REVOCATIONS_URL, {"));
  const opts = call.slice(0, call.indexOf("})") + 2);
  assert.match(opts, /method: "GET"/);
  assert.match(opts, /credentials: "omit"/);
  assert.match(opts, /referrerPolicy: "no-referrer"/);
  assert.doesNotMatch(opts, /body|headers/);
  assert.equal(bg.indexOf("licence.key", bg.indexOf("fetch(")), -1);
  /* the same public key as the licences */
  const key = (f) => source(f).match(/var LICENCE_PUBLIC_KEY = "([^"]+)";/)[1];
  assert.equal(key("background.js"), key("licence.js"));
});

/* ------------------------------ the feedback form ------------------------------ */

/* The one outside destination, and the one file allowed to name it. */
const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
const FEEDBACK_FILE = "popup.js";

test("the feedback form URL is written once, exactly, and only in popup.js", () => {
  for (const f of SRC) {
    const code = source(f);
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
    assert.notEqual(p, `src/${FEEDBACK_FILE}`, `${p} is injected into Toddle`);
    assert.doesNotMatch(read(p), /formspree|xdekjwvj/i, p);
  }
  assert.equal(manifest.web_accessible_resources, undefined);
});

/* popup.js run for real, against a stand-in of popup.html: every id the page
   has, and nothing else. The network, FormData and chrome are recorded. */
const POPUP_IDS = [...source("popup.html").matchAll(/\bid="([^"]+)"/g)].map(
  (m) => m[1],
);

function runPopup({ stored = {} } = {}) {
  const sent = [];
  const els = new Map();
  const doc = {
    activeElement: null,
    listeners: {},
    getElementById: (id) => els.get(id) || null,
    documentElement: { classList: { add() {}, remove() {}, toggle() {} } },
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    },
  };
  for (const id of POPUP_IDS) {
    const attrs = {};
    const listeners = {};
    els.set(id, {
      id,
      value: id === "fb-topic" ? "Toddle Enhancement Extension" : "",
      textContent: "",
      className: "",
      hidden: false,
      disabled: false,
      checked: false,
      classList: { toggle() {} },
      setAttribute: (k, v) => (attrs[k] = String(v)),
      removeAttribute: (k) => delete attrs[k],
      getAttribute: (k) => attrs[k] ?? null,
      addEventListener: (t, fn) => (listeners[t] ||= []).push(fn),
      fire: (t, ev) =>
        (listeners[t] || []).map((fn) => fn(ev || { preventDefault() {} })),
      focus() {
        doc.activeElement = this;
      },
      reset() {
        for (const x of ["fb-message", "fb-email"]) els.get(x).value = "";
      },
    });
  }
  class FormData {
    constructor(form) {
      assert.equal(form, undefined, "the body is built field by field");
      this.entries = [];
    }
    append(k, v) {
      this.entries.push([k, v]);
    }
  }
  const ctx = {
    document: doc,
    FormData,
    fetch: (url, init) => {
      sent.push({ url, init });
      return Promise.resolve({ ok: true, json: async () => ({ ok: true }) });
    },
    chrome: {
      runtime: {
        getManifest: () => ({ version: "9.9.9" }),
        openOptionsPage() {},
      },
      storage: {
        local: { get: (k, cb) => cb(stored), set() {} },
      },
      tabs: { create() {} },
    },
  };
  ctx.window = { close() {} };
  runInNewContext(source("settings.js"), ctx);
  ctx.window.TEELicence = undefined;
  runInNewContext(source("popup.js"), ctx);
  return { el: (id) => els.get(id), sent, doc };
}

async function submit(p, { message, email = "", topic } = {}) {
  p.el("feedback").fire("click");
  if (topic) p.el("fb-topic").value = topic;
  p.el("fb-message").value = message;
  p.el("fb-email").value = email;
  await Promise.all(p.el("fb-form").fire("submit"));
}

test("feedback sends only the form's own fields and the version", async () => {
  const p = runPopup({
    // Things the menu can see, none of which may leave with the feedback.
    stored: {
      gbxHideFlags: true,
      teeSettings: { sidebar: true, teacherNames: true },
      teeLicence: "TEE1.secret.key",
    },
  });
  assert.equal(p.sent.length, 0, "nothing is sent until Send is pressed");
  await submit(p, {
    topic: "An idea for the extension",
    message: "  A colour per assessment type, please.  ",
    email: "tari@school.example",
  });
  assert.equal(p.sent.length, 1);
  const [{ url, init }] = p.sent;
  assert.equal(url, FEEDBACK_URL);
  assert.equal(init.method, "POST");
  assert.deepEqual({ ...init.headers }, { Accept: "application/json" });
  assert.deepEqual(Object.keys(init).sort(), ["body", "headers", "method"]);
  assert.deepEqual(init.body.entries, [
    ["_subject", "Nyuchi Learning feedback"],
    ["topic", "An idea for the extension"],
    ["message", "A colour per assessment type, please."],
    ["email", "tari@school.example"],
    ["version", "9.9.9"],
  ]);
  assert.equal(p.el("fb-thanks").hidden, false, "the thank-you shows");
  assert.equal(p.doc.activeElement.id, "fb-thanks-title");
});

test("feedback without an email sends no email field", async () => {
  const p = runPopup();
  await submit(p, { message: "Works well." });
  assert.deepEqual(
    p.sent[0].init.body.entries.map(([k]) => k),
    ["_subject", "topic", "message", "version"],
  );
});

test("feedback is not sent until it is valid, and says why", async () => {
  const p = runPopup();
  await submit(p, { message: "   " });
  assert.equal(p.sent.length, 0);
  assert.equal(p.el("fb-message-error").hidden, false);
  assert.match(p.el("fb-message-error").textContent, /write your feedback/);
  assert.equal(p.el("fb-message").getAttribute("aria-invalid"), "true");
  assert.equal(p.doc.activeElement.id, "fb-message");

  await submit(p, { message: "Fine.", email: "not an email" });
  assert.equal(p.sent.length, 0);
  assert.equal(p.el("fb-email-error").hidden, false);
  assert.equal(p.doc.activeElement.id, "fb-email");
});

test("the feedback view takes focus, and gives it back", () => {
  const p = runPopup();
  p.el("feedback").fire("click");
  assert.equal(p.el("menu-view").hidden, true);
  assert.equal(p.el("feedback-view").hidden, false);
  assert.equal(p.doc.activeElement.id, "fb-title");
  p.el("back").fire("click");
  assert.equal(p.el("feedback-view").hidden, true);
  assert.equal(p.doc.activeElement.id, "feedback");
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
    ...(over.att || {}),
  },
  daily: {
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    academicYearIds: "9001",
    curriculumProgramIds: "1",
    isPeriodByAttendance: false,
    onlyHomeroomAttendance: true,
    ...(over.daily || {}),
  },
  per: {
    startDate: "2026-10-01",
    endDate: "2026-10-01",
    academicYearId: "9001",
    isAllDayPeriods: false,
    onlySelectedSlots: true,
    filterByViewerClassAccess: false,
    ...(over.per || {}),
  },
  ...(over.top || {}),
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
