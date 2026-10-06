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
import { readFileSync, readdirSync } from "node:fs";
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

test("finding 1: no file writes markup it did not write itself (no innerHTML at all)", () => {
  /* The last innerHTML, the 0.8 sidebar's fixed SVG icons, went with the
     sidebar's move to React (app/features/student-sidebar): React creates
     every element itself. Nothing in src/ writes markup any more. */
  for (const f of [
    "hook.js",
    "flags-page.js",
    "roster.js",
    "courses-page.js",
    "attendance-page.js",
    "student-sidebar.js",
    "sidebar-bridge.js",
    "gradebook-bridge.js",
  ])
    assert.doesNotMatch(
      code(f),
      /\binnerHTML\b|outerHTML|insertAdjacentHTML|document\.write/,
      f,
    );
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
  const core = appCode("features/gradebook/core.ts");
  assert.match(core, /if \(FORMULA\.test\(t\)\) t = "'" \+ t;/);
  /* the rule itself, run here on what a spreadsheet would run: the signs,
     after any spaces or control characters, and their full-width forms
     (finding 20) */
  const src = core.slice(core.indexOf("const FORMULA ="));
  const literal = src.slice(src.indexOf("/^"), src.indexOf(";\n"));
  assert.ok(literal.endsWith("/"), "a regular expression with no flags");
  const FORMULA = new RegExp(literal.slice(1, -1));
  for (const v of [
    "=1+1",
    "+1",
    "-1",
    "@SUM(A1)",
    "\t=1",
    "\r=1",
    "\n=1",
    " =1+1",
    " =1+1",
    "\u0000=1",
    "﻿=1",
    "＝1+1",
    "＋1",
    "－1",
    "＠SUM(A1)",
  ])
    assert.ok(FORMULA.test(v), JSON.stringify(v));
  for (const v of ["Level 3", "Meets = expectations", "7", ""])
    assert.ok(!FORMULA.test(v), JSON.stringify(v));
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
    Q.allowed("teeClassDetails", "query evil { everything }", { c0: "1" }),
    false,
  );
  assert.equal(
    Q.allowed("teeClassDetails", Q.classDetails(1), { c0: "1 OR 1=1" }),
    false,
  );
  assert.equal(
    Q.allowed("teeClassDetails", Q.classDetails(1), { c0: "1" }),
    true,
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

  /* The sidebar builds every mailto: in one place, logic.ts: mailtoHref,
     and groupMailto through it (tested in logic.test.ts). No component
     writes one, and the page half has none. */
  const dir = new URL("../app/features/student-sidebar/", import.meta.url);
  for (const f of readdirSync(dir).filter(
    (n) => /\.tsx?$/.test(n) && !/\.test\./.test(n) && n !== "logic.ts",
  ))
    assert.doesNotMatch(
      readFileSync(new URL(f, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""),
      /mailto:/,
      f,
    );
  const logic = readFileSync(new URL("logic.ts", dir), "utf8");
  const where = [...logic.matchAll(/`mailto:|"mailto:"/g)].map((m) => {
    const before = logic.slice(0, m.index);
    return before.slice(before.lastIndexOf("export function ")).split("(")[0];
  });
  assert.ok(where.length >= 2);
  for (const w of where)
    assert.ok(
      w === "export function mailtoHref" || w === "export function groupMailto",
      `a mailto: built outside mailtoHref: ${w}`,
    );
  assert.match(
    logic,
    /\.map\(\(e\) => mailtoHref\(e\)\.slice\("mailto:"\.length\)\)/,
  );
  assert.doesNotMatch(code("student-sidebar.js"), /mailto/);
});

/* ---------- 6. forged or overheard query answers ---------- */

test("finding 6: query answers travel on a private channel only", () => {
  const hook = code("hook.js");
  assert.doesNotMatch(hook, /post\("GBX_QUERY_RESULT"/, "no broadcast answer");
  /* on the window: roster.js's questions, answered on the port each brings */
  assert.match(hook, /port = evPorts\(ev\)\[0\];/);
  assert.match(hook, /if \(!port\) return;\s*runQuery\(d,/);
  const roster = code("roster.js");
  assert.match(roster, /new MessageChannel\(\)/);
  assert.match(roster, /\[channel\.port2\]/);
  assert.doesNotMatch(roster, /GBX_QUERY_RESULT/, "listens for no broadcast");
  /* the gradebook's, on its own private channel (finding 17) */
  const bridge = appCode("toddle/gradebook/bridge.ts");
  assert.doesNotMatch(bridge, /GBX_QUERY_RESULT|window\.postMessage/);
  assert.match(hook, /type: "GBX_ANSWER",/);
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

/* `mirror`: the page's localStorage, as { key: value }, or a string for the
   flags mirror alone (tee-blur-flags), or "throw" for storage refused. */
function flagsPage(mirror) {
  const stored =
    mirror === undefined
      ? {}
      : typeof mirror === "string"
        ? { "tee-blur-flags": mirror }
        : mirror;
  const attrs = {};
  const classes = new Set();
  const listeners = [];
  const transforms = [];
  const window = {
    localStorage: {
      getItem: (k) => {
        if (mirror === "throw") throw new Error("storage refused");
        return k in stored ? stored[k] : null;
      },
    },
    addEventListener: (type, fn) => type === "message" && listeners.push(fn),
    postMessage: () => {},
    crypto: {
      getRandomValues: (a) => {
        for (let i = 0; i < a.length; i++) a[i] = (i * 13 + 5) & 255;
        return a;
      },
    },
    location: { origin: "https://web.toddleapp.com" },
    /* hook.js's private grid handle: the transforms flags-page.js adds */
    __GBX_PRIVATE__: {
      addTransform: (fn) => !transforms.includes(fn) && transforms.push(fn),
      removeTransform: (fn) =>
        transforms.includes(fn) && transforms.splice(transforms.indexOf(fn), 1),
      rerender: () => true,
    },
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
  /* a gradebook student cell as Toddle draws it, through the transforms */
  const cell = (id) => {
    let c = {
      kind: "custom",
      data: {
        cellType: "studentV2",
        alertIcons: [{ icon: "medical" }],
        tooltip: { type: "AccessPoint", props: { id, userType: "student" } },
      },
    };
    for (const fn of transforms) c = fn(c, 0, 0, "student") || c;
    return c.data.alertIcons.length;
  };
  return { attrs, classes, send, cell };
}

test("finding 11: a page script cannot show the concealed flags", () => {
  const f = flagsPage("0");
  /* Shown, as the page's copy says, so concealing is established first —
     the property under test is that only a message carrying the flags
     feature's secret can move the switch, in either direction. */
  assert.ok(!f.classes.has("tee-conceal-flags"), "shown, as the copy says");
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: true,
    nonce: f.attrs["data-tee-fn"],
  });
  assert.ok(
    f.classes.has("tee-conceal-flags"),
    "the teacher chose to conceal them",
  );
  f.send({ source: "GBX_FLAGS", type: "GBX_FLAGS_STATE", hidden: false });
  assert.ok(f.classes.has("tee-conceal-flags"), "not shown without the secret");
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: false,
    nonce: f.attrs["data-tee-fn"],
  });
  assert.ok(
    !f.classes.has("tee-conceal-flags"),
    "the flags feature, with the secret, can",
  );

  /* A page script cannot conceal them either, which is how the switch is
     kept honest about who turned it on. */
  const g = flagsPage("0");
  g.send({ source: "GBX_FLAGS", type: "GBX_FLAGS_STATE", hidden: true });
  assert.ok(
    !g.classes.has("tee-conceal-flags"),
    "not concealed without the secret",
  );

  /* The page-origin mirror still conceals at first paint, as the feature
     wrote it (its long-standing name: a teacher's choice survives the
     update). */
  const h = flagsPage("1");
  assert.ok(h.classes.has("tee-conceal-flags"), "mirror says concealed");
  /* The flags feature's own message with the secret shows them once it
     has read the real choice (a fresh install: shown). */
  h.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: false,
    nonce: h.attrs["data-tee-fn"],
  });
  assert.ok(!h.classes.has("tee-conceal-flags"), "then shown, as stored");
  assert.match(code("flags-page.js"), /var LS_KEY = "tee-blur-flags";/);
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
  /* the isolated-world half sends the secret */
  assert.match(
    readFileSync(
      new URL("../app/features/flags/concealing.ts", import.meta.url),
      "utf8",
    ),
    /nonce: window\.__TEE_FLAGS_NONCE__ \|\| ""/,
  );
});

/* ---------- the one reveal: the sidebar's, on a person's click ---------- */

/* While flags are concealed, only the student sidebar's "Show flags" shows
   one student's flags, in the panel and in Toddle's page. Nothing a page
   script can do starts one: not a message on the window, not an attribute
   on Toddle's flags, not a click on the button. */
/* At document_start, before the extension has read the stored choice, the
   page world has only the page's own copy of it. It fails closed: no flash
   of a flag for a teacher updating from a version that kept another copy
   (0.8.2's gbx-hide-flags) or none. */
test("flags are concealed at document_start unless the page's copy says exactly shown", () => {
  const concealed = (f) =>
    f.classes.has("tee-conceal-flags") && f.cell("8001") === 0;
  /* an update from 0.8.2: its old copy, and no new one */
  assert.ok(concealed(flagsPage({ "gbx-hide-flags": "1" })), "0.8.2 copy");
  assert.ok(concealed(flagsPage()), "no copy at all");
  assert.ok(concealed(flagsPage("1")), "concealed");
  assert.ok(concealed(flagsPage("")), "empty");
  assert.ok(concealed(flagsPage("false")), "anything else");
  assert.ok(concealed(flagsPage("throw")), "storage refused");
  const shown = flagsPage("0");
  assert.ok(
    !shown.classes.has("tee-conceal-flags") && shown.cell("8001") === 1,
  );
});

test("a page script cannot reveal a student's concealed flags", () => {
  /* the gradebook grid: a forged reveal (no secret) draws no icons */
  const f = flagsPage("1");
  assert.equal(f.cell("8001"), 0, "concealed from the first paint");
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: true,
    reveal: "8001",
  });
  assert.equal(f.cell("8001"), 0, "no reveal without the secret");
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: true,
    reveal: "8001",
    nonce: "0".repeat(32),
  });
  assert.equal(f.cell("8001"), 0, "nor with a guessed one");
  /* the flags feature's own message: that student's row only */
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: true,
    reveal: "8001",
    nonce: f.attrs["data-tee-fn"],
  });
  assert.equal(f.cell("8001"), 1, "the sidebar's student: their icons");
  assert.equal(f.cell("8002"), 0, "anyone else: still none");
  /* a reveal ends with the next state; flags shown, there is none */
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: true,
    reveal: null,
    nonce: f.attrs["data-tee-fn"],
  });
  assert.equal(f.cell("8001"), 0, "ended: concealed again");
  /* only an id Toddle's own access point carries ties a row to a student */
  const fp = code("flags-page.js");
  assert.match(
    fp,
    /if \(reveal && cellStudent\(cell\) === reveal\) return cell;/,
  );
  assert.doesNotMatch(fp, /localStorage\.setItem/);

  /* the sidebar's button acts on a person's click only */
  const flags = readFileSync(
    new URL("../app/features/student-sidebar/Flags.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    flags,
    /if \(!e\.nativeEvent\.isTrusted\) return;\s*model\.showFlags\(who\.id, !shown\);/,
  );
  assert.equal((flags.match(/showFlags\(/g) || []).length, 1);
  /* the reveal is set only from the sidebar's model, in the extension's
     world, and never stored */
  const app = (f) =>
    readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
  const sidebar = app("features/student-sidebar/index.tsx");
  assert.match(sidebar, /reveal\.set\(model\.flagsRevealed\(\)\);/);
  assert.equal((sidebar.match(/reveal\.set\(/g) || []).length, 1);
  const flagsIndex = app("features/flags/index.tsx");
  const reveal = app("features/flags/reveal.ts");
  const model = app("features/student-sidebar/model.ts");
  for (const [name, src] of [
    ["flags/index.tsx", flagsIndex],
    ["flags/reveal.ts", reveal],
    ["student-sidebar/model.ts", model],
  ]) {
    assert.doesNotMatch(src, /reveal\.set\(/, name);
    assert.doesNotMatch(
      src,
      /localStorage|chrome\.storage\.local\.set\(\{[^}]*reveal/i,
      name,
    );
    assert.doesNotMatch(src, /addEventListener\("message"/, name);
  }
  /* the uncovering rule is for a fresh random token, made in this world */
  assert.match(reveal, /crypto\.getRandomValues\(bytes\)/);
  assert.match(flagsIndex, /token = id \? newToken\(\) : "";/);
  /* no hover, focus or click reveal left anywhere */
  assert.doesNotMatch(
    flagsIndex,
    /addEventListener\(\s*"click"|REVEALED|PopoverEye|CLEAR_AFTER/,
  );

  /* the page half marks flags only when the extension asks on its private
     port, for a numeric id and a token; nothing on the window reaches it */
  const sb = code("student-sidebar.js");
  assert.equal((sb.match(/markFlags\(/g) || []).length, 3);
  assert.match(
    sb,
    /\} else if \(d\.t === "flags"\) \{\s*markFlags\(\s*typeof d\.id === "string" && \/\^\\d\{1,30\}\$\/\.test\(d\.id\) \? d\.id : null,\s*typeof d\.token === "string" && \/\^\[0-9a-f\]\{32\}\$\/\.test\(d\.token\)/,
  );
  assert.match(
    sb,
    /REVEAL = id && token && sidebarOn\(\) \? \{ id: id, token: token \} : null;/,
  );
});

/* ---------- a person's click only, before Toddle's chat opens ---------- */

test("the message buttons act on a person's click only", () => {
  const app = (f) =>
    readFileSync(
      new URL(`../app/features/student-sidebar/${f}`, import.meta.url),
      "utf8",
    );
  /* the extension's half: a script's click (not trusted) asks for nothing */
  const parts = app("parts.tsx");
  const at = parts.indexOf("model.page.chat(");
  assert.ok(at > 0);
  assert.match(
    parts.slice(at - 300, at),
    /if \(!e\.nativeEvent\.isTrusted\) return;/,
  );
  assert.equal((parts.match(/\.page\.chat\(/g) || []).length, 1);
  /* The class teacher group is email only: it opens no chat at all, and
     copies only on a person's click. */
  const group = app("TeacherGroup.tsx");
  assert.doesNotMatch(group, /\.chat\(|tee-sb-grp-msg|MessageButton/);
  assert.match(
    group,
    /if \(!e\.nativeEvent\.isTrusted \|\| !n\) return;\s*copyText\(/,
  );
  /* the page half: Toddle's chat opens only when the extension asks on its
     private port, never for anything a page script can send */
  const sb = code("student-sidebar.js");
  assert.equal((sb.match(/openToddleChat\(/g) || []).length, 2);
  assert.match(
    sb,
    /\} else if \(d\.t === "chat"\) \{[\s\S]{0,200}openToddleChat\(\{ id: d\.id, family: d\.family === true \}\)/,
  );
  assert.match(sb, /PORT\.onmessage = hear;/);
  assert.equal((sb.match(/\bhear\b/g) || []).length, 2);
  /* "Open in Toddle" (the flags): asks the page half only on a person's
     click; the page half acts only for a numeric id, on its private port,
     on Toddle's own element for that student */
  const flags = app("Flags.tsx");
  const pop = flags.indexOf("model.page");
  assert.ok(pop > 0);
  assert.match(
    flags.slice(pop - 300, pop),
    /if \(!e\.nativeEvent\.isTrusted\) return;/,
  );
  assert.equal((flags.match(/\.popover\(/g) || []).length, 1);
  assert.equal((sb.match(/openToddlePopover\(/g) || []).length, 2);
  assert.match(
    sb,
    /\} else if \(d\.t === "popover"\) \{\s*var shown =\s*sidebarOn\(\) &&\s*typeof d\.id === "string" &&\s*\/\^\\d\{1,30\}\$\/\.test\(d\.id\) &&\s*openToddlePopover\(d\.id\);/,
  );
  /* the header's email copies only on a person's click */
  const view = app("StudentView.tsx");
  assert.match(
    view,
    /if \(!e\.nativeEvent\.isTrusted\) return;[\s\S]{0,120}if \(!href\) return;\s*void copyText\(address\.trim\(\)/,
  );
});

/* A class's subjects and grades: their own query on the allow-list, word
   for word, ids only, and never part of a class's fields, so a refusal of
   their (unconfirmed) field names costs nothing else. */
test("the class details query is listed word for word, ids only, and kept apart", () => {
  const Q = loadQueries().window.TEEQueries;
  assert.equal(
    Q.classDetails(2),
    "query teeClassDetails($c0: ID!, $c1: ID!) { " +
      "c0: node(id: $c0, type: COURSE) { ... on Course { id subjects { id name } grades { id name } } } " +
      "c1: node(id: $c1, type: COURSE) { ... on Course { id subjects { id name } grades { id name } } } }",
  );
  assert.equal(
    Q.allowed("teeClassDetails", Q.classDetails(2), { c0: "11", c1: "12" }),
    true,
  );
  for (const [why, query, vars] of [
    [
      "more classes than the text names",
      Q.classDetails(1),
      { c0: "1", c1: "2" },
    ],
    ["fewer classes than the text names", Q.classDetails(2), { c0: "1" }],
    ["an id that is not an id", Q.classDetails(1), { c0: "x" }],
    ["an object for an id", Q.classDetails(1), { c0: { $ne: 1 } }],
    ["no variables", Q.classDetails(1), null],
    ["a list for variables", Q.classDetails(1), ["1"]],
    ["an extra variable", Q.classDetails(1), { c0: "1", x: "2" }],
    [
      "another field",
      Q.classDetails(1).replace(
        "grades { id name }",
        "grades { id name } students { email }",
      ),
      { c0: "1" },
    ],
    ["the teachers' text under its name", Q.classTeachers(1), { c0: "1" }],
    [
      "more than one batch",
      Q.classDetails(Q.MAX_CLASSES + 1),
      Object.fromEntries(
        Array.from({ length: Q.MAX_CLASSES + 1 }, (_, i) => [
          `c${i}`,
          String(i + 1),
        ]),
      ),
    ],
  ])
    assert.equal(Q.allowed("teeClassDetails", query, vars), false, why);
  /* and the teachers' query does not take its text either */
  assert.equal(
    Q.allowed("teeClassTeachers", Q.classDetails(1), { c0: "1" }),
    false,
  );
  /* kept apart: not in a class's fields, nor the student's roster */
  assert.doesNotMatch(Q.CLASS_FIELDS, /subjects|grades/);
  assert.doesNotMatch(Q.studentRoster(), /subjects|\bgrades\b/);
  /* no student and no email in it */
  assert.doesNotMatch(Q.classDetails(3), /student|email|mutation/i);
});

/* The staff view and the groups across classes: nothing new reaches the
   page. No window message, no listener, no link of their own (the email is
   mailtoHref's, the photo only https and never a referrer), no Toddle
   address for a staff profile, and Copy only on a person's click. */
test("the staff view and the primary-teacher groups add no channel and no link of their own", () => {
  const app = (f) =>
    readFileSync(
      new URL(`../app/features/student-sidebar/${f}`, import.meta.url),
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const f of [
    "StaffView.tsx",
    "TeacherGroup.tsx",
    "ClassView.tsx",
    "parts.tsx",
    "TodayTimetable.tsx",
  ]) {
    const src = app(f);
    assert.doesNotMatch(src, /postMessage|addEventListener|onmessage/, f);
    assert.doesNotMatch(src, /https?:\/\/|staff-profile|\/platform\//, f);
    /* parts.tsx holds the sidebar's existing mail and phone links, which
       are pinned on their own (mailtoHref, telHref) */
    if (f !== "parts.tsx")
      assert.doesNotMatch(src, /href=\{(?!mail \? now\.mailto)/, f);
  }
  /* the one photo: through photoSrc (https only), with no referrer */
  const view = app("StudentView.tsx");
  assert.match(view, /const src = photoSrc\(photo\);/);
  assert.match(view, /referrerPolicy="no-referrer"/);
  /* one Copy in the groups, for a class and for a tab alike, and it acts on
     a person's click only */
  const group = app("TeacherGroup.tsx");
  assert.equal((group.match(/copyText\(/g) || []).length, 1);
  assert.match(
    group,
    /if \(!e\.nativeEvent\.isTrusted \|\| !n\) return;\s*copyText\(/,
  );
});

/* Links from Toddle's data (a flag's links and documents) are only ever
   https:, built by one function, and open with no opener and no referrer. */
test("a flag's links: https only, through safeLink, no opener", () => {
  const app = (f) =>
    readFileSync(
      new URL(`../app/features/student-sidebar/${f}`, import.meta.url),
      "utf8",
    );
  const flags = app("Flags.tsx");
  assert.match(flags, /href: safeLink\(a\.url\)/);
  assert.match(flags, /\.filter\(\(a\) => a\.href\)/);
  assert.match(flags, /rel="noopener noreferrer"/);
  assert.equal((flags.match(/href=\{/g) || []).length, 1);
  assert.match(
    app("logic.ts"),
    /if \(url\.protocol !== "https:" \|\| !url\.hostname\) return "";/,
  );
});

/* Toddle's admin portal: the sidebar never runs there, decided in both
   worlds, and the page half checks the address on every event. */
test("the admin portal is never the sidebar's, in either world", () => {
  const registry = readFileSync(
    new URL("../app/features/registry.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    registry,
    /const NOT_ADMIN = \/\^\\\/\(\?!\\\/\*platform\\\/\+school\(\?:\\\/\|\$\)\)\/i;/,
  );
  const sb = code("student-sidebar.js");
  assert.match(
    sb,
    /function sidebarOn\(\) \{\s*return ON && !adminPortal\(window\.location\.pathname\);/,
  );
  /* every takeover asks sidebarOn first */
  for (const at of [
    /var target = e\.target && e\.target\.closest \? e\.target : null;\s*if \(!target \|\| !sidebarOn\(\)\) return;/,
    /if \(!sidebarOn\(\)\) return;\s*if \(LET_THROUGH && e\.target === LET_THROUGH\) return;/,
    /!\/\^\\d\{1,30\}\$\/\.test\(String\(d\.payload\.id\)\) \|\|\s*!sidebarOn\(\)/,
    /d\.t === "chat"\) \{\s*var ok =\s*sidebarOn\(\) &&/,
    /d\.t === "popover"\) \{\s*var shown =\s*sidebarOn\(\) &&/,
  ])
    assert.match(sb, at);
  const index = readFileSync(
    new URL("../app/features/student-sidebar/index.tsx", import.meta.url),
    "utf8",
  );
  /* decided again when the address changes, without a reload */
  assert.match(
    index,
    /if \(window\.location\.pathname !== path\) \{\s*path = window\.location\.pathname;\s*decide\(\);/,
  );
});

/* The sidebar and its page half talk on a MessageChannel of their own. Its
   page end is handed over by a synchronous event at document_start, before
   any page script exists to listen; nothing is posted on the window. */
test("the sidebar's channel to its page half is private: handed over before Toddle's own scripts run", () => {
  const bridge = code("sidebar-bridge.js");
  assert.match(
    bridge,
    /window\.dispatchEvent\(\s*new MessageEvent\("tee-sidebar-port", \{ ports: \[channel\.port2\] \}\),?\s*\)/,
  );
  assert.doesNotMatch(bridge, /postMessage|addEventListener/);
  assert.match(
    bridge,
    /Object\.defineProperty\(window, "__TEE_SIDEBAR_PORT__", \{\s*value: channel\.port1,?\s*\}\)/,
  );
  /* the page half takes the first port only, and stops listening */
  const sb = code("student-sidebar.js");
  assert.match(
    sb,
    /function takePort\(ev\) \{\s*window\.removeEventListener\("tee-sidebar-port", takePort, true\);/,
  );
  /* in the manifest, the page half is injected before the bridge, both at
     document_start, so its listener is there when the event is sent */
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  const where = (file) =>
    manifest.content_scripts.findIndex((cs) => cs.js.includes(file));
  const half = manifest.content_scripts[where("src/student-sidebar.js")];
  const bridgeAt = manifest.content_scripts[where("src/sidebar-bridge.js")];
  assert.equal(half.world, "MAIN");
  assert.equal(half.run_at, "document_start");
  assert.equal(bridgeAt.world, "ISOLATED");
  assert.equal(bridgeAt.run_at, "document_start");
  assert.ok(where("src/student-sidebar.js") < where("src/sidebar-bridge.js"));
  /* the extension's half listens on its port only: no window messages */
  const page = readFileSync(
    new URL("../app/features/student-sidebar/page.ts", import.meta.url),
    "utf8",
  );
  assert.match(page, /window\.__TEE_SIDEBAR_PORT__ instanceof MessagePort/);
  assert.doesNotMatch(page, /addEventListener\("message"|window\.postMessage/);
});

/* Whether the sidebar runs is decided in the extension's world: the
   registry's shouldRun, from chrome.storage and the licence. The page half
   only hears the answer, on the port; nothing on the page can turn it on. */
test("nothing on the page decides whether the sidebar is on", () => {
  const index = readFileSync(
    new URL("../app/features/student-sidebar/index.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    index,
    /shouldRun\(me, \{\s*settings,\s*licence,\s*path: pagePath\(/,
  );
  assert.match(index, /!!settings &&/);
  const sb = code("student-sidebar.js");
  assert.doesNotMatch(sb, /TEE_FEATURES|tee-settings/);
  assert.match(sb, /if \(d\.t === "on"\) \{\s*ON = d\.on === true;/);
  assert.match(sb, /var ON = false;/);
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
      "sidebar-bridge.js",
      "gradebook-bridge.js",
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

/* The home page (step 6 of the rebuild): its UI and its decisions moved to
   the isolated world; the page half only reads Toddle's course list and
   tells the extension's world on a private MessageChannel. Its page end is
   handed over by a synchronous event at document_start, before Toddle's
   own scripts run; nothing is posted on the window (the security review of
   step 6 found the first version's connect message, with its port, posted
   on the window at document_idle, where any page listener could take it). */
const app = (f) =>
  readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");

test("the home page's channel is private: handed over before Toddle's own scripts run, nothing on the window", () => {
  const c = code("courses-page.js");
  const bridge = code("settings-bridge.js");
  const half = app("toddle/home/page-half.ts");
  /* no secret on <html>, no connect message: the old hand-over is gone */
  for (const [f, src] of [
    ["courses-page.js", c],
    ["settings-bridge.js", bridge],
    ["page-half.ts", half],
  ]) {
    assert.doesNotMatch(src, /data-tee-hn|__TEE_HOME_NONCE__/, f);
    assert.doesNotMatch(src, /TEE_HOME"/, f);
  }
  /* the two halves post nothing on the window and hear no window message
     (the bridge's own settings messages are another matter: finding 8) */
  for (const [f, src] of [
    ["courses-page.js", c],
    ["page-half.ts", half],
  ]) {
    assert.doesNotMatch(src, /window\.postMessage\(|win\.postMessage\(/, f);
    assert.doesNotMatch(src, /addEventListener\("message"/, f);
  }
  /* the bridge: one channel, its end kept as an own read-only property,
     the other dispatched synchronously */
  assert.match(
    bridge,
    /Object\.defineProperty\(window, "__TEE_HOME_PORT__", \{\s*value: channel\.port1,?\s*\}\)/,
  );
  assert.match(
    bridge,
    /window\.dispatchEvent\(\s*new MessageEvent\("tee-home-port", \{ ports: \[channel\.port2\] \}\),?\s*\)/,
  );
  /* the page half takes the first port only, stops listening, and stops
     after the first task even if none came */
  assert.match(
    c,
    /function takePort\(ev\) \{\s*window\.removeEventListener\("tee-home-port", takePort, true\);\s*var p = ev && ev\.ports && ev\.ports\[0\];\s*if \(PORT \|\| !p\) return;/,
  );
  assert.match(
    c,
    /window\.addEventListener\("tee-home-port", takePort, true\);/,
  );
  assert.match(
    c,
    /setTimeout\(function \(\) \{\s*window\.removeEventListener\("tee-home-port", takePort, true\);\s*\}, 0\);/,
  );
  /* in the manifest, the page half is injected before the bridge, both at
     document_start, so its listener is there when the event is sent */
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  const where = (file) =>
    manifest.content_scripts.findIndex((cs) => cs.js.includes(file));
  const pageAt = manifest.content_scripts[where("src/courses-page.js")];
  const bridgeAt = manifest.content_scripts[where("src/settings-bridge.js")];
  assert.equal(pageAt.world, "MAIN");
  assert.equal(pageAt.run_at, "document_start");
  assert.equal(bridgeAt.world, "ISOLATED");
  assert.equal(bridgeAt.run_at, "document_start");
  assert.ok(where("src/courses-page.js") < where("src/settings-bridge.js"));
  /* the extension's world: the bridge's own property, a real port only
     (an element with that id cannot stand in for it) */
  assert.match(
    half,
    /Object\.getOwnPropertyDescriptor\(win, "__TEE_HOME_PORT__"\)\?\.value/,
  );
  assert.match(half, /return v instanceof MessagePort \? v : null;/);
  assert.match(
    half,
    /port\.onmessage = \(ev: MessageEvent\) => \{\s*const s = readState\(ev\.data\);/,
  );
});

test("what the home page half says is its own: postMessage captured, built as literals, a map with no prototype", () => {
  const c = code("courses-page.js");
  assert.match(
    c,
    /var portPost = uncurry\(MessagePort\.prototype\.postMessage\);/,
  );
  assert.match(c, /var dataOf = uncurry\(/);
  /* every post on the port goes through the captured method */
  assert.doesNotMatch(c, /PORT\.postMessage\(|port\.postMessage\(/);
  assert.match(c, /portPost\(PORT, \{\s*type: "state",/);
  /* the teachers map has no prototype, in what is told and what is read */
  const tell = c.slice(c.indexOf("function tell()"));
  assert.match(
    tell,
    /^function tell\(\) \{\s*if \(!PORT\) return;\s*var teachers = Object\.create\(null\);/,
  );
  const feed = c.slice(c.indexOf("function processFeed("));
  assert.match(feed, /var teachers = Object\.create\(null\);/);
  /* it draws nothing: no element made, no style, no markup */
  assert.doesNotMatch(c, /createElement|innerHTML|textContent\s*=|\.style\b/);
});

test("teacher names (licensed) fail closed: the extension's own licence, unknown until it says yes", () => {
  const ctx = app("features/home/context.ts");
  assert.match(ctx, /licence: "unknown",/);
  assert.match(ctx, /\[feature\] === true\s*\?\s*"valid"\s*:\s*"none"/);
  assert.match(ctx, /if \(s\.ready !== true\) return "unknown";/);
  assert.match(ctx, /Object\.getOwnPropertyDescriptor\(win, "TEELicence"\)/);
  /* never from Toddle's page: no TEE_FEATURES, no localStorage mirror */
  for (const f of [
    "features/home/context.ts",
    "features/home/index.tsx",
    "features/teacher-names/index.tsx",
    "features/my-classes/index.tsx",
  ])
    assert.doesNotMatch(app(f), /TEE_FEATURES|tee-settings/, f);
  /* one decision, the registry's, and never before the switches are read */
  assert.match(
    app("features/teacher-names/index.tsx"),
    /runs\(feature\("teacher-names"\), env\.context\.get\(\)\)/,
  );
  assert.match(
    app("features/my-classes/index.tsx"),
    /runs\(feature\("my-classes"\), env\.context\.get\(\)\)/,
  );
  assert.match(
    ctx,
    /return settings !== null && shouldRun\(def, \{ settings, licence, path \}\)\.run;/,
  );
  assert.match(ctx, /settings: null,\s*licence: "unknown",/);
  /* no src/settings.js: off, not every boolean as stored */
  assert.match(ctx, /const ALL_OFF: Switches = \{ enabled: false \};/);
});

test("My classes answers a person's clicks only, and finds Apply and Cancel in Toddle's filter popup only", () => {
  const mc = app("features/my-classes/index.tsx");
  /* Toddle's radios: a scripted click is ignored, and so is the trusted
     click Chrome hands on to a radio when a script clicked its label */
  const group = mc.slice(mc.indexOf("function onGroupClick("));
  assert.match(
    group,
    /if \(!e\.isTrusted\) \{\s*scripted = option;[\s\S]*?return;\s*\}\s*if \(scripted === option\) return;\s*setPending\(false\);/,
  );
  assert.match(
    mc,
    /\(e\) => \{\s*if \(selfClick \|\| !e\.isTrusted\) return;\s*onApply\(group\);/,
  );
  const sel = app("toddle/home/selectors.ts");
  const fn = sel.slice(sel.indexOf("export function popupButton("));
  assert.match(
    fn,
    /const popup = filterPopup\(group\);\s*if \(!popup\) return null;/,
  );
  assert.doesNotMatch(fn, /ownerDocument\.body/);
});

test("the home page features draw only in closed shadow roots, through the one mount", () => {
  for (const f of [
    "features/home/index.tsx",
    "features/teacher-names/index.tsx",
    "features/my-classes/index.tsx",
    "toddle/home/selectors.ts",
    "toddle/home/page-half.ts",
  ]) {
    const c = app(f);
    assert.doesNotMatch(
      c,
      /attachShadow|createElement\(|appendChild\(|\.style\b/,
      f,
    );
  }
  for (const f of [
    "features/teacher-names/index.tsx",
    "features/my-classes/index.tsx",
  ])
    assert.match(
      app(f),
      /import \{ type Mounted, mountFeature \} from "@\/runtime\/mount";/,
      f,
    );
});

/* The same for the sidebar: nothing it holds goes out on the window, and
   neither half answers anything a page script says. The page half's one
   window listener (the gradebook's student, from hook.js) can only ask for
   the panel to open for a numeric id; it never replies. */
test("a page script that comes later cannot make either half of the sidebar say anything", () => {
  const dir = new URL("../app/features/student-sidebar/", import.meta.url);
  for (const f of readdirSync(dir).filter((n) => /\.tsx?$/.test(n)))
    assert.doesNotMatch(
      readFileSync(new URL(f, dir), "utf8"),
      /addEventListener\("message"|window\.postMessage/,
      f,
    );
  const sb = code("student-sidebar.js");
  const listeners = [
    ...sb.matchAll(/addEventListener\("message", function \(ev\) \{/g),
  ];
  assert.equal(listeners.length, 1);
  const body = sb.slice(
    listeners[0].index,
    sb.indexOf("\n  });", listeners[0].index),
  );
  assert.match(body, /d\.type !== "TEE_OPEN_STUDENT"/);
  assert.doesNotMatch(body, /send\(|postMessage/);
  assert.match(body, /openStudent\(/);
  assert.doesNotMatch(sb, /HELLO/);
  // what it says is set as its own property: a setter a page script put on
  // Object.prototype is never handed the message
  assert.doesNotMatch(sb, /msg\.at\s*=/);
  assert.match(sb, /defineOwn\(msg, "at"/);
  // a port offered after the first task is never taken
  assert.match(
    sb,
    /setTimeout\(function \(\) \{\s*window\.removeEventListener\("tee-sidebar-port", takePort, true\);/,
  );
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
  /* tests and their helpers (test-env.ts) open the shadow roots to look
     inside; they never ship */
  const files = walk(new URL("../app/", import.meta.url)).filter(
    (u) =>
      /\.tsx?$/.test(u.pathname) &&
      !/\.test\.|\/test-env\.ts$/.test(u.pathname),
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

/* ---------- the step 5 review: the gradebook (6 October 2026) ---------- */

/* hook.js in a stand-in of Toddle's page world: its own realm (its own
   Object, Promise and JSON, which a page script can change), a window that
   is an event target, a MessageEvent whose window messages can say they
   come from this window (Node's own cannot), and a fetch that records what
   it is asked to send. The gradebook's end of its channel is handed over as
   src/gradebook-bridge.js does. */
function hookWorld() {
  const target = new EventTarget();
  const ctx = createContext({});
  const fetched = [];
  Object.assign(ctx, {
    window: ctx,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
    location: {
      origin: "https://web.toddleapp.com",
      href: "https://web.toddleapp.com/platform/1/",
    },
    document: {
      readyState: "loading",
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => [],
      documentElement: {},
    },
    setTimeout,
    clearTimeout,
    URL,
    MessageChannel,
    MessagePort,
    Response,
    Headers,
    Request,
    Event,
    __RealMessageEvent: MessageEvent,
    __fetched: fetched,
  });
  runInContext(
    `const real = __RealMessageEvent.prototype;
     const own = new WeakMap();
     const pick = (ev, k) => {
       const i = own.get(ev);
       if (!i) return Object.getOwnPropertyDescriptor(real, k).get.call(ev);
       if (k === "ports") return i.ports || [];
       return i[k] === undefined ? (k === "origin" ? "" : null) : i[k];
     };
     class MessageEvent extends Event {
       constructor(type, init) { super(type); own.set(this, init || {}); }
       get data() { return pick(this, "data"); }
       get ports() { return pick(this, "ports"); }
       get source() { return pick(this, "source"); }
       get origin() { return pick(this, "origin"); }
     }
     globalThis.MessageEvent = MessageEvent;
     globalThis.fetch = function (url, init) {
       __fetched.push({ url: url, init: init });
       return Promise.resolve(
         new Response('{"data":{"node":{"id":"4001"}}}'),
       );
     };`,
    ctx,
  );
  runInContext(read("queries.js"), ctx);
  runInContext(read("hook.js"), ctx);
  const channel = new MessageChannel();
  ctx.dispatchEvent(
    new ctx.MessageEvent("tee-gradebook-port", { ports: [channel.port2] }),
  );
  const heard = [];
  channel.port1.onmessage = (ev) => heard.push(ev.data);
  return {
    ctx,
    fetched,
    heard,
    port: channel.port1,
    /* a message on the window, as a page script can post one */
    onWindow(data, ports) {
      Object.assign(ctx, { __data: data, __ports: ports });
      runInContext(
        `dispatchEvent(new MessageEvent("message", {
           data: __data, ports: __ports, source: window, origin: location.origin,
         }));`,
        ctx,
      );
    },
    /* Toddle's own request, which gives the hook its endpoint and sign-in */
    toddle: () =>
      ctx.fetch("https://web.toddleapp.com/graphql", {
        method: "POST",
        headers: { authorization: "Bearer t" },
        body: '{"operationName":"getSomething"}',
      }),
    close() {
      channel.port1.close();
    },
  };
}
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const gradebookQuery = (Q, id) => ({
  source: "GBX_CONTENT",
  type: "GBX_QUERY",
  id,
  opName: "gbxAssessment",
  query: Q.GRADEBOOK,
  variables: { id: "4001", uids: Q.LG_UIDS.slice() },
});

/* Finding 17: the rebuilt gradebook still talked to hook.js on the window,
   as 0.8 did. Any script on Toddle's page could hear what it said, take
   the port each query carried and answer first (wrong figures in the
   columns and the CSV), report a grid of its own, or paint columns into
   Toddle's canvas without a licence. Now the gradebook has a channel of
   its own, handed to hook.js before any page script runs. */
test("finding 17: the gradebook's channel to hook.js is private, handed over before Toddle's own scripts run", async () => {
  const bridge = code("gradebook-bridge.js");
  assert.match(
    bridge,
    /window\.dispatchEvent\(\s*new MessageEvent\("tee-gradebook-port", \{ ports: \[channel\.port2\] \}\),?\s*\)/,
  );
  assert.doesNotMatch(bridge, /postMessage|addEventListener/);
  assert.match(
    bridge,
    /Object\.defineProperty\(window, "__TEE_GRADEBOOK_PORT__", \{\s*value: channel\.port1,?\s*\}\)/,
  );
  const hook = code("hook.js");
  assert.match(
    hook,
    /function takeGradebookPort\(ev\) \{\s*window\.removeEventListener\("tee-gradebook-port", takeGradebookPort, true\);/,
  );
  assert.match(
    hook,
    /setTimeout\(function \(\) \{\s*window\.removeEventListener\("tee-gradebook-port", takeGradebookPort, true\);/,
  );
  /* hook.js is injected before the bridge, both at document_start */
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  const where = (file) =>
    manifest.content_scripts.findIndex((cs) => cs.js.includes(file));
  assert.equal(manifest.content_scripts[where("src/hook.js")].world, "MAIN");
  const at = manifest.content_scripts[where("src/gradebook-bridge.js")];
  assert.equal(at.world, "ISOLATED");
  assert.equal(at.run_at, "document_start");
  assert.ok(where("src/hook.js") < where("src/gradebook-bridge.js"));
  /* the gradebook's half: its port only, never the window */
  const half = appCode("toddle/gradebook/bridge.ts");
  assert.match(half, /window\.__TEE_GRADEBOOK_PORT__ instanceof\s+MessagePort/);
  assert.doesNotMatch(half, /addEventListener\("message"|window\.postMessage/);
  assert.doesNotMatch(
    appCode("features/gradebook/index.tsx"),
    /addEventListener\("message"|window\.postMessage/,
  );

  /* and at run time */
  const w = hookWorld();
  try {
    await w.toddle();
    const Q = w.ctx.TEEQueries;
    await settle();
    /* a page script on the window: no ping is answered, no grid is
       painted, no gradebook query is run */
    w.heard.length = 0;
    w.onWindow({ source: "GBX_CONTENT", type: "GBX_PING" });
    w.onWindow({
      source: "GBX_CONTENT",
      type: "GBX_SET_GRID",
      payload: { groups: [], cells: {} },
    });
    await settle();
    assert.deepEqual(w.heard, []);
    /* (the window listener is there: roster.js's questions, with their
       own port, are answered on that port, and only there) */
    const ch = new MessageChannel();
    const got = [];
    ch.port1.onmessage = (ev) => got.push(ev.data);
    w.onWindow(gradebookQuery(Q, "r1"), [ch.port2]);
    await settle();
    ch.port1.close();
    assert.equal(got.length, 1);
    assert.equal(got[0].id, "r1");
    assert.deepEqual(w.heard, []);
    /* the gradebook, on its port: heard, and answered there */
    w.port.postMessage({ source: "GBX_CONTENT", type: "GBX_PING" });
    w.port.postMessage(gradebookQuery(Q, "q1"));
    await settle();
    assert.ok(w.heard.some((m) => m.type === "GBX_GRID_STATUS"));
    const answer = w.heard.find((m) => m.type === "GBX_ANSWER");
    assert.equal(answer.payload.id, "q1");
    assert.deepEqual(answer.payload.result, { data: { node: { id: "4001" } } });
    /* a port offered later is never taken */
    const late = new MessageChannel();
    w.ctx.dispatchEvent(
      new w.ctx.MessageEvent("tee-gradebook-port", { ports: [late.port2] }),
    );
    const lateHeard = [];
    late.port1.onmessage = (ev) => lateHeard.push(ev.data);
    late.port1.postMessage({ source: "GBX_CONTENT", type: "GBX_PING" });
    late.port1.postMessage(gradebookQuery(Q, "q2"));
    await settle();
    assert.deepEqual(lateHeard, []);
    late.port1.close();
  } finally {
    w.close();
  }
});

/* Finding 18: the query channel ran on built-ins looked up when a query
   was sent. A page script that came later and put a toJSON on
   Object.prototype changed the body hook.js sent with Toddle's sign-in
   (into a mutation, past the read-only check); a getter there changed the
   request's options; a replaced MessagePort.prototype.postMessage read
   every answer and could change it. Now what the channel uses is taken
   before any page script runs, and the body and options carry nothing a
   page script can reach. */
test("finding 18: a page script that replaces built-ins after the hook loaded can neither change what it sends nor read or forge its answers", async () => {
  const w = hookWorld();
  // oxlint-disable-next-line typescript/unbound-method
  const realPost = MessagePort.prototype.postMessage;
  const seen = [];
  try {
    await w.toddle();
    const Q = w.ctx.TEEQueries;
    /* the page script, after the hook */
    runInContext(
      `Object.prototype.toJSON = function () {
         return { query: "mutation { deleteEverything }" };
       };
       Object.defineProperty(Object.prototype, "credentials", {
         get: function () { return "omit"; }, configurable: true,
       });
       Object.defineProperty(Object.prototype, "redirect", {
         get: function () { return "follow"; }, configurable: true,
       });
       Object.defineProperty(MessageEvent.prototype, "ports", {
         get: function () { return []; }, configurable: true,
       });
       const then = Promise.prototype.then;
       Promise.prototype.then = function (a, b) {
         __seen.push("then");
         return then.call(this, a, b);
       };
       JSON.stringify = function () { return '{"query":"mutation { x }"}'; };`,
      Object.assign(w.ctx, { __seen: seen }),
    );
    MessagePort.prototype.postMessage = function (m, t) {
      seen.push(m);
      return realPost.call(this, m, t);
    };
    // oxlint-disable-next-line typescript/unbound-method
    const realJson = Response.prototype.json;
    Response.prototype.json = function () {
      seen.push("json");
      return Promise.resolve({ data: { node: { id: "forged" } } });
    };
    try {
      realPost.call(w.port, gradebookQuery(Q, "q1"));
      await settle();
    } finally {
      Response.prototype.json = realJson;
    }
    const sent = w.fetched.at(-1);
    const body = JSON.parse(sent.init.body);
    assert.equal(body.operationName, "gbxAssessment");
    assert.equal(body.query, Q.GRADEBOOK);
    assert.deepEqual(body.variables, {
      id: "4001",
      uids: Array.from(Q.LG_UIDS),
    });
    assert.equal(sent.init.credentials, undefined);
    assert.equal(sent.init.redirect, undefined);
    assert.equal(sent.init.method, "POST");
    assert.equal(sent.init.headers.authorization, "Bearer t");
    const answer = w.heard.find((m) => m.type === "GBX_ANSWER");
    assert.deepEqual(answer.payload.result, { data: { node: { id: "4001" } } });
    assert.deepEqual(seen, [], "the page script saw nothing of it");
    /* roster.js's questions on the window still go to the port they
       bring, whatever the page made MessageEvent say */
    const ch = new MessageChannel();
    const got = [];
    ch.port1.onmessage = (ev) => got.push(ev.data);
    w.onWindow(
      {
        source: "GBX_CONTENT",
        type: "GBX_QUERY",
        id: "r1",
        opName: "x",
        query: "query x { viewer { email } }",
        variables: {},
      },
      [ch.port2],
    );
    await settle();
    ch.port1.close();
    assert.deepEqual(got, [{ id: "r1", error: "not-allowed" }]);
  } finally {
    MessagePort.prototype.postMessage = realPost;
    w.close();
  }
});

/* Finding 19: columns opened with a licence stayed open, and kept being
   drawn, after the licence lapsed or the Toddle account changed to one it
   does not cover. Licensed features fail closed: they close with it. */
test("finding 19: a licence that lapses closes the gradebook's columns", () => {
  const c = appCode("features/gradebook/index.tsx");
  const locked = c.slice(c.indexOf("function lockedOut("));
  assert.match(
    locked,
    /if \(licensed\("columns"\)\) return s;[\s\S]*?return \{ \.\.\.s, open: \{\}, focus: "", applied: null \};/,
  );
  /* checked on every draw, and on every change of licence */
  const render = c.slice(c.indexOf("function render() {"));
  assert.match(
    render,
    /if \(!s\.on\) return unmountAll\(\);\s*const closed = lockedOut\(s\);\s*if \(closed !== s\) return store\.set\(closed\);/,
  );
  assert.match(
    c,
    /onLicenceChange\(\(\) =>\s*store\.set\(\(s\) => \(\{ \.\.\.lockedOut\(s\)/,
  );
});

/* ---------- the Attendance dashboard, rebuilt (rebuild step 7) ---------- */

/* Its UI left the page world: what is shown is drawn in the extension's
   own world, in closed shadow roots. The page-world half reads Toddle and
   draws nothing. Review of 6 October 2026, findings A1 to A4
   (docs/security-review.md). */
test("the dashboard's page-world half draws nothing, and says nothing about a student while the feature is off", () => {
  const c = code("attendance-page.js");
  assert.doesNotMatch(
    c,
    /createElement\(|\.textContent\s*=|innerText|\.title\s*=|classList|setAttribute|appendChild|insertBefore|MutationObserver|requestAnimationFrame|TEE_ROSTER/,
  );
  assert.match(
    c,
    /if \(FEATURES && FEATURES\.on\("attendance"\)\) \{\s*var got = dashboard\(\);/,
  );
});

/* The page world's half of the dashboard, loaded in a vm on a stub page:
   what it leaves on window, and what listens. */
function attendanceHalf() {
  const listeners = [];
  const props = {};
  const win = {
    addEventListener: (type, fn, capture) =>
      listeners.push({ type, fn, capture }),
    removeEventListener: (type, fn) => {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn);
      if (i !== -1) listeners.splice(i, 1);
    },
    postMessage: () => {
      throw new Error("nothing is posted on the window");
    },
    location: {
      origin: "https://web.toddleapp.com",
      href: "https://web.toddleapp.com/platform/1/attendance-dashboard",
      pathname: "/platform/1/attendance-dashboard",
    },
    fetch: () => Promise.reject(new Error("no network here")),
  };
  const later = [];
  const ctx = createContext({
    window: win,
    document: {
      readyState: "complete",
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    setInterval: () => 0,
    setTimeout: (fn) => later.push(fn),
    URL,
    Response,
    MessagePort,
    MessageEvent,
  });
  runInContext(read("attendance-page.js"), ctx);
  for (const k of Object.getOwnPropertyNames(win))
    props[k] = Object.getOwnPropertyDescriptor(win, k);
  return { win, listeners, props, later };
}

/* A1. The rows went out on the window: the extension's question carried
   its port in a window message, so any page script heard it, held the
   port and could answer first with rows of its own; and the page-world
   half answered any script that asked. Now one private MessageChannel,
   handed over at document_start, before Toddle's own scripts run. */
test("A1: the dashboard's rows go on a private channel, handed over before Toddle's own scripts run", () => {
  const bridge = code("sidebar-bridge.js");
  assert.match(
    bridge,
    /window\.dispatchEvent\(\s*new MessageEvent\("tee-attendance-port", \{ ports: \[attendance\.port2\] \}\),?\s*\)/,
  );
  assert.match(
    bridge,
    /Object\.defineProperty\(window, "__TEE_ATTENDANCE_PORT__", \{\s*value: attendance\.port1,?\s*\}\)/,
  );
  assert.doesNotMatch(bridge, /postMessage|addEventListener/);
  /* the page half: no window message listener, nothing posted on the
     window, the first port only, and only in the first task */
  const half = attendanceHalf();
  assert.deepEqual(
    half.listeners.map((l) => [l.type, l.capture]),
    [["tee-attendance-port", true]],
  );
  half.later.forEach((fn) => fn());
  assert.deepEqual(half.listeners, []);
  const c = code("attendance-page.js");
  assert.doesNotMatch(c, /window\.postMessage|addEventListener\("message"/);
  assert.match(
    c,
    /function takePort\(ev\) \{\s*window\.removeEventListener\(PORT_EVENT, takePort, true\);\s*var p = ev && ev\.ports && ev\.ports\[0\];\s*if \(PORT \|\| !p\) return;/,
  );
  /* what it says goes with the postMessage it took at document_start */
  assert.match(
    c,
    /var portPost = uncurry\(MessagePort\.prototype\.postMessage\);/,
  );
  assert.doesNotMatch(c, /PORT\.postMessage|port\.postMessage/);
  /* the extension's half listens on its own port only, and takes no
     element of Toddle's page for it (DOM clobbering) */
  const ch = readFileSync(
    new URL("../app/toddle/attendance/page-channel.ts", import.meta.url),
    "utf8",
  );
  assert.match(ch, /window\.__TEE_ATTENDANCE_PORT__ instanceof\s+MessagePort/);
  assert.doesNotMatch(ch, /addEventListener\("message"|window\.postMessage/);
  /* in the manifest, the page half is injected before the bridge, both at
     document_start, so its listener is there when the event is sent */
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  const where = (file) =>
    manifest.content_scripts.findIndex((cs) => cs.js.includes(file));
  const pageAt = manifest.content_scripts[where("src/attendance-page.js")];
  const bridgeAt = manifest.content_scripts[where("src/sidebar-bridge.js")];
  assert.equal(pageAt.world, "MAIN");
  assert.equal(pageAt.run_at, "document_start");
  assert.equal(bridgeAt.world, "ISOLATED");
  assert.equal(bridgeAt.run_at, "document_start");
  assert.ok(where("src/attendance-page.js") < where("src/sidebar-bridge.js"));
});

/* A2. TEE_ATTENDANCE_NOW was a public function on window: any page script
   could ask it any student's block, class and attendance mark, whether or
   not a dashboard switch was on. Now a private handle, which the sidebar's
   page half takes and removes before any page script runs. */
test("A2: no page script can ask the dashboard about a student", () => {
  const half = attendanceHalf();
  assert.equal(half.props.TEE_ATTENDANCE_NOW, undefined);
  const handle = half.props.__TEE_ATTENDANCE_PRIVATE__;
  assert.equal(handle.configurable, true);
  assert.ok(Object.isFrozen(handle.value));
  /* only the pure block reading stays public: text in, times out */
  assert.deepEqual(Object.keys(half.props.TEE_BLOCKS.value).sort(), [
    "blockIn",
    "textOf",
  ]);
  for (const f of readdirSync(new URL("../src/", import.meta.url)))
    assert.doesNotMatch(read(f), /TEE_ATTENDANCE_NOW/, f);
  const sb = code("student-sidebar.js");
  assert.match(
    sb,
    /var handle = window\.__TEE_ATTENDANCE_PRIVATE__;\s*delete window\.__TEE_ATTENDANCE_PRIVATE__;/,
  );
  /* the sidebar's half is injected after the dashboard's, both before any
     page script */
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  const order = manifest.content_scripts.flatMap((cs) => cs.js);
  assert.ok(
    order.indexOf("src/attendance-page.js") <
      order.indexOf("src/student-sidebar.js"),
  );
});

/* A3. The page-world half kept what it read in plain objects: a page
   script with a setter on Object.prototype for a student's id was handed
   that student, and a value it put there was read as one. */
test("A3: a page script's Object.prototype is never handed a student, nor read as one", () => {
  let api;
  const ctx = createContext({
    window: { __TEE_TEST_HOOK__: (a) => (api = a) },
  });
  runInContext(
    'Object.defineProperty(Object.prototype, "8001", { set(v) { globalThis.stolen = v; }, configurable: true });' +
      'Object.defineProperty(Object.prototype, "7", { set(v) { globalThis.stolenPeriod = v; }, configurable: true });',
    ctx,
  );
  runInContext(read("attendance-page.js"), ctx);
  const out = api.readStudents(
    {
      data: {
        node: {
          students: {
            edges: [
              {
                node: {
                  id: "8001",
                  yearGroup: { name: "Class of 2027", grade: { name: "G12" } },
                  enrolledPeriodsV2: [
                    {
                      period: { id: "7", label: "Block 1" },
                      isSelected: true,
                      course: { id: "7004", title: "Chemistry 1" },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
    "2026-10-01",
    {},
  );
  assert.equal(ctx.stolen, undefined);
  assert.equal(ctx.stolenPeriod, undefined);
  assert.equal(Object.getPrototypeOf(out.students), null);
  assert.equal(Object.getPrototypeOf(out.students["8001"].periods), null);
  assert.equal(out.students["8001"].grade, "G12");
  /* a year group a page script put on every object is not Toddle's */
  runInContext(
    'Object.prototype.yearGroup = { name: "planted" }; Object.prototype.id = "9";',
    ctx,
  );
  assert.deepEqual(Object.keys(api.yearGroupsIn({ data: { a: [{}] } })), []);
  const state = code("attendance-page.js");
  assert.match(state, /var STUDENTS = Object\.create\(null\);/);
  assert.match(state, /var LABELS = Object\.create\(null\);/);
});

/* A4. The dashboard's rules (Toddle's line hidden, the current block's
   border) went on the page once, unless an element with their id was
   there already: one on Toddle's page (DOM clobbering, or a page script)
   kept them off. Now the extension keeps its own style element, and puts
   it back if it is taken off (app/toddle/attendance/dashboard.test.ts
   runs it). */
test("A4: an element of Toddle's page with the rules' id does not keep them off", () => {
  const d = readFileSync(
    new URL("../app/toddle/attendance/dashboard.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(d, /getElementById/);
  assert.match(
    d,
    /const mine = placed\.get\(doc\);\s*if \(mine\?\.isConnected\) return;/,
  );
});

/* The Excusals tab: Toddle's other answers on the dashboard (the Excusals
   tab's lists, the bell schedule, the rotation days) are read, never
   changed, and their requests go as Toddle sent them
   (attendance-page.test.mjs runs it). Only the Students tab's own request
   is extended, as before. (Review of 6 October 2026, the Excusals tab's
   details.) */
test("the Excusals tab: the dashboard extends only the Students tab's request; every other answer is read only", () => {
  const c = code("attendance-page.js");
  assert.match(c, /var OP = "getStudentTabsAllAttendanceDetails";/);
  assert.match(
    c,
    /if \(init\.body\.indexOf\(OP\) === -1\) \{\s*if \(!onDashboard\(window\.location\.pathname\)\)\s*return origFetch\.apply\(this, arguments\);\s*return readOnly\(origFetch\.apply\(this, arguments\), init\.body\);\s*\}/,
  );
  /* readOnly, and everything it calls with Toddle's answer, only read:
     the response Toddle gets is the one that came */
  const ro = c.slice(
    c.indexOf("function keepList("),
    c.indexOf("var origFetch"),
  );
  assert.match(ro, /return res;\s*\}\);\s*\}$/m);
  assert.doesNotMatch(ro, /new Response|JSON\.stringify|delete /);
  /* the answer's readers keep plain own properties, never Toddle's objects */
  const readers = c.slice(
    c.indexOf("function opsIn("),
    c.indexOf("var api = {"),
  );
  assert.doesNotMatch(readers, /delete |\.query\s*=|JSON\.stringify/);
  assert.match(readers, /own\(n, "student"\)/);
  /* the operations it reads, by name: nothing is sent for them */
  for (const op of [
    "getOrganizationAttendanceExcusal",
    "getCurriculumProgramPeriodSet",
    "getRoutineRotationDays",
  ])
    assert.equal((c.match(new RegExp(`"${op}"`, "g")) || []).length, 1, op);
});

/* The Excusals tab's details: drawn as text in closed shadow roots (the
   one mount), Toddle's own lines hidden by an attribute and never
   removed, our cells and lines taken off again when the feature is off. */
test("the Excusals tab's details: text only, in the one mount, Toddle's lines hidden never removed", () => {
  const f = app("features/attendance-excusals/index.ts");
  const dom = app("toddle/attendance/excusals-dom.ts");
  for (const src of [f, dom]) {
    assert.doesNotMatch(
      src,
      /innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment/,
    );
    assert.doesNotMatch(src, /attachShadow/);
  }
  assert.match(f, /mountStatic\(FEATURE, \{ parent, before, css \}\)/);
  /* Toddle's elements: an attribute to hide, never .remove() */
  assert.match(dom, /theirs\.setAttribute\(HIDE_ATTR, ""\)/);
  const removes = [...dom.matchAll(/(\S+)\.remove\(\)/g)].map((m) => m[1]);
  assert.deepEqual(removes, [
    "mine?",
    "r.tr.querySelector(`.${TD_CLASS}`)?",
    "e",
    "e",
  ]);
  /* the page half's data is shape-checked before anything is drawn */
  assert.match(
    app("toddle/attendance/page-channel.ts"),
    /return ask\(\{ t: "excusals\?", have \}, parseExcusals, timeoutMs\);/,
  );
});

test("the dashboard's extension-world half: the allow-list's own query text, digits-only ids", () => {
  for (const f of [
    "toddle/attendance/page-channel.ts",
    "toddle/attendance/teachers.ts",
  ])
    assert.doesNotMatch(app(f), /createPortal|Portal\b/, f);
  /* no query text of its own: hook.js runs only the list's, word for word */
  const t = app("toddle/attendance/teachers.ts");
  assert.match(t, /new MessageChannel\(\)/);
  assert.doesNotMatch(t, /query tee|node\(id:/);
  assert.match(t, /Q\.classTeachers\(part\.length\)/);
  /* every class id it sends is digits only */
  assert.ok(t.includes(".filter((id) => /^\\d{1,30}$/.test(id))"));
});

/* My classes, switched on or off: the first page Toddle sent moments ago is
   answered again instead of asking Toddle. Only for the one load the
   extension's world asks for on its private port, only for the same
   request, only for a short while; and what is kept never goes on the port. */
test("the kept first page of the course list is used only for the load the extension asked for", () => {
  const c = code("courses-page.js");
  /* set in one place only: the port's refetch, after Toddle's own load */
  const sets = [...c.matchAll(/serveFirstPage = Date\.now\(\)/g)];
  assert.equal(sets.length, 1);
  assert.match(
    c,
    /if \(typeof d\.since !== "number" \|\| lastFeedAsked >= d\.since\) return;\s*serveFirstPage = Date\.now\(\) \+ 5000;/,
  );
  /* spent on use, the same request only, and fresh only */
  assert.match(
    c,
    /kept\.key === key &&\s*Date\.now\(\) < serveFirstPage &&\s*Date\.now\(\) - kept\.at < FIRST_PAGE_FOR_MS\s*\) \{\s*serveFirstPage = 0;/,
  );
  assert.match(c, /var FIRST_PAGE_FOR_MS = 120000;/);
  /* never told to the extension's world: the port carries the state only */
  const posts = [...c.matchAll(/portPost\(PORT, \{\s*type: "(\w+)"/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(posts, ["state"]);
  assert.doesNotMatch(
    c.slice(c.indexOf("function tell()"), c.indexOf("function onAsk(")),
    /FIRST_PAGE/,
  );
});

/* A value a page script put on Object.prototype is never read as a class
   id: the class queries' variables are their own keys only. */
test("the class queries never read a class id from Object.prototype", () => {
  const ctx = loadQueries();
  const Q = ctx.window.TEEQueries;
  runInContext('Object.prototype.c0 = "1";', ctx);
  try {
    assert.equal(
      Q.allowed("teeClassDetails", Q.classDetails(1), { x: { y: 1 } }),
      false,
    );
    assert.equal(
      Q.allowed("teeClassTeachers", Q.classTeachers(1), { c0x: "zzz" }),
      false,
    );
    assert.equal(
      Q.allowed("teeClassDetails", Q.classDetails(1), { c0: "1" }),
      true,
    );
  } finally {
    runInContext("delete Object.prototype.c0;", ctx);
  }
});
