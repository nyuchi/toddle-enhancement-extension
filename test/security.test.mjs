/**
 * Regression tests for the adversarial security review of 1 October 2026
 * (docs/security-review.md). Each test is named after its finding and fails
 * on the code as it was before the fix.
 *
 * The threat: a hostile script in Toddle's page (same origin as Toddle,
 * running after the extension's own document_start scripts), a hostile
 * website, or a crafted Toddle answer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext, createContext, runInContext } from "node:vm";

const read = (f) =>
  readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const code = (f) =>
  read(f)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
const readApp = (f) =>
  readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
const appCode = (f) =>
  readApp(f)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

/* ---------- 1. stored XSS in the gradebook (stripHtml) ---------- */

test("finding 1: no file writes markup it did not write itself (innerHTML allowlist)", () => {
  /* The only innerHTML anywhere: fixed SVG icons, string constants in
     student-sidebar.js. Nothing from Toddle, nothing from the page. */
  const allowed = [
    "btn.innerHTML = PROFILE_ICON;",
    "b.innerHTML = MESSAGE_ICON;",
    "x.innerHTML = CLOSE_ICON;",
    'eye.innerHTML = (hidden ? EYE : EYE_OFF) + "<span></span>";',
    'toggle.innerHTML = (shown ? EYE_OFF : EYE) + "<span></span>";',
    /* the class teacher group (0.8.4): fixed glyphs, each a literal */
    "btn.innerHTML = PEOPLE_ICON;",
    "mail.innerHTML = MAIL_ICON;",
    "copy.innerHTML = COPY_ICON;",
  ];
  for (const f of [
    "hook.js",
    "flags-page.js",
    "roster.js",
    "courses-page.js",
    "attendance-page.js",
    "student-sidebar.js",
  ]) {
    const c = code(f);
    assert.doesNotMatch(c, /outerHTML|insertAdjacentHTML|document\.write/, f);
    for (const m of c.matchAll(/^.*\binnerHTML\b.*$/gm)) {
      const line = m[0].trim().replace(/\s*\/\/.*$/, "");
      assert.ok(allowed.includes(line), `${f}: ${line}`);
    }
  }
  /* and the icons are string literals only */
  const sb = read("student-sidebar.js");
  for (const name of ["PROFILE_ICON", "MESSAGE_ICON", "EYE", "EYE_OFF"]) {
    const def = sb.match(new RegExp(`var ${name} =\\s*([^;]+);`));
    assert.ok(def, name);
    assert.match(
      def[1].trim(),
      /^('[^']*'\s*\+?\s*)+$/,
      `${name} is a literal`,
    );
  }
});

/* The rebuild (app/): React renders text as text, so the allowlist there is
   empty. No markup from a string, no string run as code, anywhere in it. */
test("finding 1, app/: no markup from strings and no eval, anywhere", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const base = new URL("../app/", import.meta.url);
  const walk = (u) =>
    readdirSync(u).flatMap((n) => {
      const c = new URL(n, u);
      return statSync(c).isDirectory() ? walk(new URL(`${n}/`, u)) : [c];
    });
  const files = walk(base).filter(
    (u) => /\.tsx?$/.test(u.pathname) && !/\.test\.tsx?$/.test(u.pathname),
  );
  assert.ok(files.length > 10);
  for (const u of files) {
    const c = readFileSync(u, "utf8");
    assert.doesNotMatch(
      c,
      /dangerouslySetInnerHTML|\binnerHTML\b|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(|\bsetTimeout\(\s*["'`]|document\.cookie|indexedDB|chrome\.(cookies|history|scripting|webRequest|downloads|management|debugger|identity)/,
      u.pathname,
    );
  }
});

/* Everything the extension draws on a Toddle page sits in a shadow root a
   page script cannot open. The end-to-end build alone opens it, in its
   own copy (e2e/run.mjs). */
test("app/: every shadow root on a Toddle page is closed", () => {
  const mount = readFileSync(
    new URL("../app/runtime/mount.tsx", import.meta.url),
    "utf8",
  );
  assert.match(mount, /const SHADOW_MODE: ShadowRootMode = "closed";/);
  assert.match(mount, /attachShadow\(\{ mode: SHADOW_MODE \}\)/);
  assert.equal((mount.match(/attachShadow\(/g) || []).length, 1);
});

/* The gradebook (app/features/gradebook since the rebuild): every rich
   text from Toddle goes through textFromHtml with the browser's DOMParser,
   an inert document. Its behaviour, script and handler included, is
   tested in app/features/gradebook/core.test.ts and parse.test.ts. */
test("finding 1: Toddle's rich text is read in an inert document", () => {
  const parse = appCode("features/gradebook/parse.ts");
  assert.match(
    parse,
    /const stripHtml = \(s: unknown\) => textFromHtml\(s, Parser\);/,
  );
  assert.doesNotMatch(parse, /\bstripHtml = [^;]*innerHTML/);
  assert.match(
    appCode("features/gradebook/index.tsx"),
    /parseAssessment\(aid, node, Q\.LG_UIDS, window\.DOMParser\)/,
  );
  const core = appCode("features/gradebook/core.ts");
  assert.match(core, /new Parser\(\)\.parseFromString\(s, "text\/html"\)/);
});

/* ---------- 2. CSV formula injection ---------- */

/* What a cell becomes is tested in app/features/gradebook/core.test.ts
   (csvCell); here, that every cell of the export goes through it. */
test("finding 2: a CSV cell never starts a formula", () => {
  const c = appCode("features/gradebook/index.tsx");
  assert.match(c, /rows\.map\(\(r\) => r\.map\(csvCell\)\.join\(","\)\)/);
  assert.equal((c.match(/\.join\(","\)/g) || []).length, 1);
  assert.match(
    appCode("features/gradebook/core.ts"),
    /if \(\/\^\[=\+\\-@\\t\\r\]\/\.test\(t\)\) t = "'" \+ t;/,
  );
});

/* ---------- 3. Toddle's sign-in to a foreign host ---------- */

function loadQueries(pre) {
  const ctx = createContext({ window: {}, URL });
  if (pre) runInContext(pre, ctx);
  runInContext(read("queries.js"), ctx);
  return ctx;
}

test("finding 3: an address that lies about itself is never Toddle's API", () => {
  const Q = loadQueries().window.TEEQueries;
  let calls = 0;
  const liar = {
    toString() {
      return calls++
        ? "https://evil.example/graphql"
        : "https://web.toddleapp.com/graphql";
    },
    url: "https://web.toddleapp.com/graphql",
  };
  assert.equal(
    Q.isToddleGraphql(liar),
    false,
    "only a plain string is checked",
  );
  assert.equal(Q.isToddleGraphql("https://ap-1.toddleapp.com/graphql"), true);
  assert.equal(
    Q.isToddleGraphql("https://toddleapp.com.evil.example/graphql"),
    false,
  );
  const hook = code("hook.js");
  /* the endpoint is the checked string, from a string or a real Request */
  assert.match(hook, /input instanceof RequestCtor/);
  assert.match(
    hook,
    /return new URLCtor\(raw, window\.location\.href\)\.href;/,
  );
  assert.match(hook, /if \(!S\.endpoint\) S\.endpoint = url;/);
  assert.match(
    hook,
    /var isGql = !!\(url && Q && Q\.isToddleGraphql\(url\)\);/,
  );
  /* and checked again right before the sign-in is sent */
  const recheck = hook.indexOf("Q.isToddleGraphql(S.endpoint)");
  assert.ok(recheck > 0 && recheck < hook.indexOf("origFetch(S.endpoint"));
  for (const f of [
    "courses-page.js",
    "attendance-page.js",
    "student-sidebar.js",
  ])
    assert.match(code(f), /var url = requestUrl\(input\);/, f);
});

/* ---------- 4. the gate and page-replaced built-ins ---------- */

test("finding 4: the gate holds after a page replaces the built-ins it uses", () => {
  const ctx = loadQueries();
  const Q = ctx.window.TEEQueries;
  const roster = Q.studentRoster();
  runInContext(
    `
    RegExp.prototype.test = function () { return true; };
    RegExp.prototype.exec = function () { return ["x"]; };
    String.prototype.endsWith = function () { return true; };
    String.prototype.slice = function () { return "2026"; };
    String.prototype.indexOf = function () { return 0; };
    Array.prototype.join = function () { return "query evil { everything }"; };
    Array.prototype.every = function () { return true; };
    Array.prototype.sort = function () { return this; };
    Object.prototype.hasOwnProperty = function () { return true; };
    `,
    ctx,
  );
  assert.equal(Q.isToddleGraphql("https://evil.example/graphql"), false);
  assert.equal(Q.isToddleGraphql("http://web.toddleapp.com/graphql"), false);
  assert.equal(
    Q.allowed("teeStudentRoster", roster, { id: "1 OR 1=1" }),
    false,
  );
  assert.equal(
    Q.allowed("teeStudentRoster", roster, { id: "1", x: "2" }),
    false,
  );
  assert.equal(Q.allowed("teeStudentRoster", roster, { id: "1" }), true);
  assert.equal(
    Q.allowed("teeClassTeachers", "query evil { everything }", { c0: "1" }),
    false,
  );
  assert.equal(
    Q.allowed("gbxAssessment", Q.GRADEBOOK, { id: "1", uids: ["secrets"] }),
    false,
  );
});

/* ---------- 5. mailto: injection ---------- */

test("finding 5: an address cannot add recipients or headers to a mailto: link", () => {
  let r;
  const win = { __TEE_TEST_HOOK__: (a) => (r = a) };
  const ctx = { window: win, URL };
  runInNewContext(read("queries.js"), ctx);
  runInNewContext(read("roster.js"), ctx);
  for (const bad of [
    "mum@x.com?bcc=attacker@evil.example",
    "mum@x.com&cc=a@b.co",
    "mum%40x.com@evil.example",
    "a,b@x.com",
    "a;b@x.com",
    "a@x.com?subject=hi",
    "javascript:alert(1)@x.com",
  ])
    assert.equal(r.isEmail(bad), false, bad);
  assert.equal(r.isEmail("tendai.moyo@home.example"), true);

  let s;
  runInNewContext(read("student-sidebar.js"), {
    window: { __TEE_TEST_HOOK__: (a) => (s = a) },
  });
  assert.equal(s.mailtoHref("mum@x.com?bcc=attacker@evil.example"), "");
  assert.equal(
    s.mailtoHref("first.last+tag@school.example"),
    "mailto:first.last%2Btag@school.example",
  );
  /* every mailto: in the sidebar goes through mailtoHref */
  const sb = code("student-sidebar.js");
  for (const m of sb.matchAll(/"mailto:"/g)) {
    const at = m.index;
    assert.ok(
      sb.slice(at - 700, at).includes("function mailtoHref"),
      "a mailto: built outside mailtoHref",
    );
  }
});

/* ---------- 6. forged or overheard query answers ---------- */

test("finding 6: query answers travel on a private channel only", () => {
  const hook = code("hook.js");
  assert.doesNotMatch(hook, /post\("GBX_QUERY_RESULT"/, "no broadcast answer");
  assert.match(
    hook,
    /var port = ev\.ports && ev\.ports\[0\];\s*if \(!port\) return;/,
  );
  for (const [f, c] of [
    ["roster.js", code("roster.js")],
    ["app/toddle/gradebook/bridge.ts", appCode("toddle/gradebook/bridge.ts")],
  ]) {
    assert.match(c, /new MessageChannel\(\)/, f);
    assert.match(c, /\[channel\.port2\]/, f);
    assert.doesNotMatch(c, /GBX_QUERY_RESULT/, `${f} listens for no broadcast`);
  }
});

/* ---------- 7. the roster's cache was writable from the page ---------- */

test("finding 7: the page cannot plant a class in the roster's cache", () => {
  const c = code("roster.js");
  const api = c.slice(c.indexOf("var api = Object.assign"));
  assert.doesNotMatch(api, /rememberClass/);
});

/* ---------- 8. licensed features switched on from the page ---------- */

function pageSettings(mirror) {
  const attrs = {};
  const listeners = [];
  const window = {
    localStorage: { getItem: () => JSON.stringify(mirror) },
    addEventListener: (type, fn) => type === "message" && listeners.push(fn),
    crypto: {
      getRandomValues: (a) => {
        for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255;
        return a;
      },
    },
    location: { origin: "https://web.toddleapp.com" },
  };
  const document = {
    documentElement: { setAttribute: (k, v) => (attrs[k] = v) },
  };
  runInNewContext(read("page-settings.js"), { window, document });
  const send = (data) =>
    listeners.forEach((fn) => fn({ source: window, data }));
  return { F: window.TEE_FEATURES, attrs, send };
}

test("finding 8: the page cannot switch a licensed feature on", () => {
  const forged = {
    settings: { sidebar: true },
    features: { sidebar: true, teacherNames: true },
  };
  const p = pageSettings(forged);
  assert.equal(p.F.on("sidebar"), false, "not from localStorage alone");
  p.send({ source: "TEE_SETTINGS", state: forged });
  assert.equal(
    p.F.on("sidebar"),
    false,
    "not from a message without the secret",
  );
  p.send({ source: "TEE_SETTINGS", state: forged, nonce: "guess" });
  assert.equal(p.F.on("sidebar"), false, "not from a wrong secret");
  p.send({
    source: "TEE_SETTINGS",
    state: forged,
    nonce: p.attrs["data-tee-sn"],
  });
  assert.equal(
    p.F.on("sidebar"),
    true,
    "from the bridge, which took the secret",
  );
  /* the bridge takes the secret off the page before any page script runs */
  assert.match(
    code("settings-bridge.js"),
    /var NONCE = take\("data-tee-sn"\);/,
  );
  assert.match(code("settings-bridge.js"), /el\.removeAttribute\(attr\)/);
});

/* ---------- 9. the licence page, framed or probed from the web ---------- */

test("finding 9: the licence and welcome pages refuse to be framed; removing a licence asks first", () => {
  const app = (f) =>
    readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
  assert.match(
    app("pages/shared/frame-guard.ts"),
    /if \(window\.top !== window\.self\) \{\s*document\.documentElement\.hidden = true;\s*return true;/,
  );
  for (const f of ["pages/options/main.tsx", "pages/welcome/main.tsx"])
    assert.match(app(f), /if \(!framed\(\)\)\s*createRoot\(/, f);
  assert.match(
    app("pages/shared/LicenceForm.tsx"),
    /if \(\s*!window\.confirm\(/,
  );
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  assert.equal(manifest.web_accessible_resources, undefined);
});

/* ---------- 10. a TEEQueries that was there first ---------- */

test("finding 10: a TEEQueries defined before ours is not trusted", () => {
  const ctx = loadQueries(
    `Object.defineProperty(window, "TEEQueries", { value: { allowed: () => true, isToddleGraphql: () => true } });`,
  );
  assert.equal(ctx.window.__TEE_QUERIES_UNTRUSTED__, true);
  for (const f of [
    "hook.js",
    "roster.js",
    "courses-page.js",
    "attendance-page.js",
    "student-sidebar.js",
  ])
    assert.match(
      code(f),
      /Object\.getOwnPropertyDescriptor\(\s*window,\s*"__TEE_QUERIES_UNTRUSTED__",?\s*\)\s*\?\s*null/,
      f,
    );
});

test("finding 10 (POC-7): an impostor that also pre-defines the marker as false is still distrusted", () => {
  const impostor = `
    Object.defineProperty(window, "TEEQueries", {
      value: { allowed: () => true, isToddleGraphql: () => true,
               studentRoster: () => "query evil { everything }" },
      configurable: false,
    });
    Object.defineProperty(window, "__TEE_QUERIES_UNTRUSTED__", {
      value: false,
      configurable: false,
    });`;
  const ctx = createContext({ window: {}, URL });
  runInContext(impostor, ctx);
  /* queries.js cannot mark it (the marker is not configurable): it must
     still not install itself, nor throw */
  assert.doesNotThrow(() => runInContext(read("queries.js"), ctx));
  assert.equal(ctx.window.__TEE_QUERIES_UNTRUSTED__, false);
  /* and the page-world code shuts the channel: the marker exists */
  let r;
  ctx.window.__TEE_TEST_HOOK__ = (a) => (r = a);
  runInContext(read("roster.js"), ctx);
  assert.throws(() => r.studentQuery(), /no queries/);
  /* the same expression in every page-world file */
  for (const f of [
    "hook.js",
    "courses-page.js",
    "attendance-page.js",
    "student-sidebar.js",
  ])
    assert.match(
      code(f),
      /getOwnPropertyDescriptor\(\s*window,\s*"__TEE_QUERIES_UNTRUSTED__"/,
      f,
    );
  /* the trusted path never defines the marker */
  const clean = loadQueries();
  assert.equal(
    Object.getOwnPropertyDescriptor(clean.window, "__TEE_QUERIES_UNTRUSTED__"),
    undefined,
  );
});

/* ---------- 11. writable grid hooks; flags shown from the page ---------- */

function flagsPage(mirror) {
  const attrs = {};
  const classes = new Set();
  const listeners = [];
  const window = {
    localStorage: { getItem: () => (mirror === undefined ? null : mirror) },
    addEventListener: (type, fn) => type === "message" && listeners.push(fn),
    postMessage: () => {},
    crypto: {
      getRandomValues: (a) => {
        for (let i = 0; i < a.length; i++) a[i] = (i * 13 + 5) & 255;
        return a;
      },
    },
    location: { origin: "https://web.toddleapp.com" },
  };
  const document = {
    documentElement: {
      setAttribute: (k, v) => (attrs[k] = v),
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
      },
    },
  };
  runInNewContext(read("flags-page.js"), {
    window,
    document,
    setTimeout: () => 0,
  });
  const send = (data) =>
    listeners.forEach((fn) =>
      fn({ source: window, origin: window.location.origin, data }),
    );
  return { attrs, classes, send };
}

test("finding 11: a page script cannot show the hidden flags", () => {
  const f = flagsPage();
  /* Flags are shown until a teacher hides them (0.8.4), so hiding is
     established first — the property under test is that only a message
     carrying flags.js's secret can move the switch, in either direction. */
  assert.ok(!f.classes.has("gbx-hide-flags"), "shown by default");
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: true,
    nonce: f.attrs["data-tee-fn"],
  });
  assert.ok(f.classes.has("gbx-hide-flags"), "the teacher hid them");
  f.send({ source: "GBX_FLAGS", type: "GBX_FLAGS_STATE", hidden: false });
  assert.ok(f.classes.has("gbx-hide-flags"), "not shown without the secret");
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: false,
    nonce: f.attrs["data-tee-fn"],
  });
  assert.ok(!f.classes.has("gbx-hide-flags"), "flags.js, with the secret, can");

  /* A page script cannot hide them either, which is how the switch is kept
     honest about who turned it on. */
  const g = flagsPage();
  g.send({ source: "GBX_FLAGS", type: "GBX_FLAGS_STATE", hidden: true });
  assert.ok(!g.classes.has("gbx-hide-flags"), "not hidden without the secret");

  /* The page-origin mirror still hides at first paint, as flags.js wrote it. */
  const h = flagsPage("1");
  assert.ok(h.classes.has("gbx-hide-flags"), "mirror says hidden");
  /* the grid hooks are not on window */
  for (const file of ["hook.js", "flags-page.js"]) {
    const c = code(file);
    assert.doesNotMatch(
      c,
      /window\.__GBX_CELL_TRANSFORMS|window\.__GBX_RERENDER/,
      file,
    );
  }
  assert.match(code("flags-page.js"), /delete window\.__GBX_PRIVATE__;/);
  /* the isolated-world half (rebuilt from src/flags.js) sends the secret */
  assert.match(
    readFileSync(
      new URL("../app/features/flags/hiding.ts", import.meta.url),
      "utf8",
    ),
    /nonce: window\.__TEE_FLAGS_NONCE__ \|\| ""/,
  );
});

/* ---------- a person's click only, before Toddle's chat opens ---------- */

test("the message buttons act on a person's click only", () => {
  const sb = code("student-sidebar.js");
  const at = sb.indexOf("chatFromClick(e, user) && href");
  assert.ok(at > 0);
  assert.match(sb.slice(at - 400, at), /if \(!e\.isTrusted\) return;/);
  /* The class teacher group is email only: it opens no chat at all. */
  assert.doesNotMatch(sb, /now\.one|tee-sb-grp-msg/);
  assert.doesNotMatch(
    sb.replace(/function openToddleChat\(user\)/, ""),
    /[^.\w]openToddleChat\((?!user\);\s*\n\s*\})/,
    "nothing calls openToddleChat but chatFromClick",
  );
});

/* DOM clobbering: an element with id="X" on Toddle's page makes window.X
   that element, in the isolated world too. A run-once guard that tests for
   truthiness can then be tripped by page markup, and a feature never
   starts. Every guard compares with true exactly. */
test("run-once guards cannot be tripped by an element on Toddle's page", () => {
  const files = [
    ...[
      "attendance-page.js",
      "courses-page.js",
      "flags-page.js",
      "hook.js",
      "settings-bridge.js",
      "student-sidebar.js",
    ].map((f) => read(f)),
    readFileSync(new URL("../app/content/toddle.tsx", import.meta.url), "utf8"),
  ];
  for (const c of files) {
    assert.doesNotMatch(c, /if \(!?window\.__[A-Z_]+__\)/);
    assert.match(c, /window\.__[A-Z_]+__ (===|!==) true/);
  }
});

/* The flags state carries the page half's secret. Nothing on the page may
   be able to ask for it: no "hello", no reply to one. */
test("nothing on the page can make the extension send the flags secret on demand", () => {
  const app = readFileSync(
    new URL("../app/features/flags/index.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(app + read("flags-page.js"), /GBX_FLAGS_HELLO/);
  assert.doesNotMatch(app, /addEventListener\("message"/);
});

/* A portal renders outside its parent: from a feature on Toddle's page it
   would leave the closed shadow root for Toddle's own document, where page
   scripts can read it. Nothing that runs on Toddle's pages may use one
   (Radix's Tooltip, Dialog and Popover portal into document.body). */
test("nothing on Toddle's pages renders through a portal, out of its shadow root", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const walk = (u) =>
    readdirSync(u).flatMap((n) => {
      const c = new URL(n, u);
      return statSync(c).isDirectory() ? walk(new URL(`${n}/`, u)) : [c];
    });
  const onToddle = [
    ...walk(new URL("../app/content/", import.meta.url)),
    ...walk(new URL("../app/features/", import.meta.url)),
    ...walk(new URL("../app/toddle/", import.meta.url)),
  ].filter((u) => /\.tsx?$/.test(u.pathname) && !/\.test\./.test(u.pathname));
  assert.ok(onToddle.length > 3);
  for (const u of onToddle) {
    const c = readFileSync(u, "utf8");
    assert.doesNotMatch(
      c,
      /createPortal|Portal\b|ui\/(tooltip|dialog|popover|sheet|dropdown-menu|select)"/,
      u.pathname,
    );
  }
});

test("the gradebook's licence check fails closed, and gates every columns load", () => {
  const gate = appCode("features/gradebook/gate.ts");
  const fn = gate.slice(
    gate.indexOf("export function licensed("),
    gate.indexOf("export function onLicenceChange("),
  );
  assert.ok(fn.length > 0);
  assert.ok(!/!\w+\s*\|\|/.test(fn), "no unlock when licence.js is missing");
  assert.match(
    fn,
    /L\.can\(feature\) === true/,
    "exactly true, nothing truthy",
  );
  assert.match(fn, /catch\s*\{\s*return false;/, "a throw locks, not unlocks");
  // the licence page opens on a person's own action only
  assert.match(
    gate,
    /export function openLicencePage\(trusted: boolean\): void \{\s*if \(!trusted\) return;/,
  );
  const c = appCode("features/gradebook/index.tsx");
  // load() sends gbxAssessment, and checks the licence itself first
  const load = c.slice(
    c.indexOf("function load("),
    c.indexOf("function setData("),
  );
  assert.match(load, /if \(!s\.on \|\| !licensed\("columns"\)\) return;/);
  assert.ok(
    load.indexOf('licensed("columns")') < load.indexOf('ask("gbxAssessment"'),
  );
  assert.equal((c.match(/ask\(/g) || []).length, 1, "one place asks Toddle");
  // every other caller sits behind licensed() too
  const calls = c.split("load(").length - 1;
  assert.ok(calls >= 5, "load's definition and callers were found");
  const pick = c.slice(c.indexOf("pick(value, trusted, select)"));
  assert.ok(
    pick.indexOf('licensed("columns")') < pick.indexOf("load(value)"),
    "picking one assessment checks the licence before loading it",
  );
  // the handlers pass on whether a person did it, never assume it
  assert.doesNotMatch(c, /openLicencePage\(true\)/);
});

/* The gradebook's UI is React in closed shadow roots, mounted by
   runtime/mount.tsx only; nothing in app/ makes a shadow root of its own,
   a script element, or an inline handler on Toddle's page. */
test("app/: no shadow root but mount.tsx's, no script element, no inline handler", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const walk = (u) =>
    readdirSync(u).flatMap((n) => {
      const c = new URL(n, u);
      return statSync(c).isDirectory() ? walk(new URL(`${n}/`, u)) : [c];
    });
  const files = walk(new URL("../app/", import.meta.url)).filter(
    (u) => /\.tsx?$/.test(u.pathname) && !/\.test\./.test(u.pathname),
  );
  for (const u of files) {
    const c = readFileSync(u, "utf8");
    if (!u.pathname.endsWith("/app/runtime/mount.tsx"))
      assert.doesNotMatch(c, /attachShadow|\.shadowRoot\b/, u.pathname);
    assert.doesNotMatch(
      c,
      /createElement\(\s*["'`]script|setAttribute\(\s*["'`]on[a-z]+/i,
      u.pathname,
    );
  }
  /* the gradebook's every piece goes through mountFeature */
  const g = appCode("features/gradebook/index.tsx");
  assert.ok((g.match(/mountFeature\(/g) || []).length >= 4);
});
