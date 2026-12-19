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
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { runInNewContext, createContext, runInContext } from "node:vm";

/* the roster is plain script, now in src/toddle/ (isolated world only) */
const read = (f) =>
  readFileSync(
    new URL(
      f === "roster.js" ? "../src/toddle/roster.js" : `../src/page-world/${f}`,
      import.meta.url,
    ),
    "utf8",
  );
const code = (f) =>
  read(f)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
const readApp = (f) =>
  readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const appCode = (f) =>
  readApp(f)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

/* Every page half's private channel is made in the isolated world at
   document_start, in build/content/start.js (src/content/channels.ts): its
   end goes to the page half (listed earlier in the manifest, in the MAIN
   world) in a synchronous event; this world's end is kept as an own
   read-only property. Nothing is posted on the window. */
function assertHandedOver(event, keep, pageFile) {
  const ch = appCode("content/channels.ts");
  assert.match(ch, new RegExp(`\\{ event: "${event}", keep: "${keep}" \\}`));
  assert.match(
    ch,
    /window\.dispatchEvent\(new MessageEvent\(event, \{ ports: \[channel\.port2\] \}\)\);/,
  );
  assert.match(
    ch,
    /Object\.defineProperty\(window, keep, \{ value: channel\.port1 \}\);/,
  );
  assert.doesNotMatch(ch, /postMessage|addEventListener/);
  assert.match(appCode("content/start.ts"), /handOverPorts\(\);/);
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  const where = (file) =>
    manifest.content_scripts.findIndex((cs) => cs.js.includes(file));
  const pageAt = manifest.content_scripts[where(pageFile)];
  const startAt = manifest.content_scripts[where("build/content/start.js")];
  assert.equal(pageAt.world, "MAIN");
  assert.equal(pageAt.run_at, "document_start");
  assert.equal(startAt.world, "ISOLATED");
  assert.equal(startAt.run_at, "document_start");
  assert.ok(where(pageFile) < where("build/content/start.js"));
}

/* ---------- 1. stored XSS in the gradebook (stripHtml) ---------- */

test("finding 1: no file writes markup it did not write itself (no innerHTML at all)", () => {
  /* The last innerHTML, the 0.8 sidebar's fixed SVG icons, went with the
     sidebar's move to React (src/features/student-sidebar): React creates
     every element itself. Nothing in src/ writes markup any more. */
  for (const f of [
    "hook.js",
    "gradebook-grid.js",
    "flags-page.js",
    "roster.js",
    "courses-page.js",
    "attendance-page.js",
    "student-sidebar.js",
  ])
    assert.doesNotMatch(
      code(f),
      /\binnerHTML\b|outerHTML|insertAdjacentHTML|document\.write/,
      f,
    );
});

/* The rebuild (src/): React renders text as text, so the allowlist there is
   empty. No markup from a string, no string run as code, anywhere in it. */
test("finding 1, src/: no markup from strings and no eval, anywhere", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const base = new URL("../src/", import.meta.url);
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
    /* One exemption: Mzizi's installed markdown-renderer names, in its doc
       comment, the sink it does not use. Only that file's doc-comment lines
       (" * …") are skipped; its code is still checked. */
    const raw = readFileSync(u, "utf8");
    const c = u.pathname.endsWith("/src/components/ui/markdown-renderer.tsx")
      ? raw.replace(/^\s*\*.*$/gm, "")
      : raw;
    assert.doesNotMatch(
      c,
      /dangerouslySetInnerHTML|\binnerHTML\b|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(|\bsetTimeout\(\s*["'`]|document\.cookie|indexedDB|chrome\.(cookies|history|webRequest|downloads|management|debugger)/,
      u.pathname,
    );
    /* the teacher's Google sign-in and Classroom's content script: the
       worker's two Classroom files alone */
    if (!/\/src\/background\/(classroom|lms-scripts)\.ts$/.test(u.pathname))
      assert.doesNotMatch(c, /chrome\.(scripting|identity)/, u.pathname);
  }
});

/* Everything the extension draws on a Toddle page sits in a shadow root a
   page script cannot open. The end-to-end build alone opens it, in its
   own copy (e2e/harness.mjs). */
test("src/: every shadow root on a Toddle page is closed", () => {
  const mount = readFileSync(
    new URL("../src/runtime/mount.tsx", import.meta.url),
    "utf8",
  );
  assert.match(mount, /const SHADOW_MODE: ShadowRootMode = "closed";/);
  assert.match(mount, /attachShadow\(\{ mode: SHADOW_MODE \}\)/);
  assert.equal((mount.match(/attachShadow\(/g) || []).length, 1);
});

/* The gradebook (src/features/gradebook since the rebuild): every rich
   text from Toddle goes through textFromHtml with the browser's DOMParser,
   an inert document. Its behaviour, script and handler included, is
   tested in src/features/gradebook/core.test.ts and parse.test.ts. */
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

/* What a cell becomes is tested in src/features/gradebook/core.test.ts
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

/* The Excel export (src/lib/xlsx.ts) cannot carry a formula at all: every
   text is an inline string, which Excel shows and never evaluates, and the
   writer has no way to write a formula element. What a cell holds is
   tested in src/lib/xlsx.test.ts and e2e; here, that the code says so. */
test("finding 2: an Excel cell is never a formula", () => {
  const w = appCode("lib/xlsx.ts");
  assert.doesNotMatch(w, /<f[ >]|<f\/>|sharedStrings/);
  assert.match(
    w,
    /t="inlineStr"><is><t xml:space="preserve">\$\{cellText\(String\(v\)\)\}<\/t><\/is>/,
  );
  /* a number cell only ever holds a finite number */
  assert.match(
    w,
    /typeof v === "number" && Number\.isFinite\(v\)\)\s*out \+= `<c r="\$\{at\}"\$\{sAttr\}><v>\$\{v\}<\/v><\/c>`/,
  );
  /* the gradebook's export goes through it, with no XML of its own */
  const wb = appCode("features/gradebook/workbook.ts");
  assert.match(wb, /from "@\/lib\/xlsx"/);
  assert.doesNotMatch(wb, /<c |<f|inlineStr/);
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
    Q.allowed("getStudentDetails", roster, { id: "1 OR 1=1" }),
    false,
  );
  assert.equal(
    Q.allowed("getStudentDetails", roster, { id: "1", x: "2" }),
    false,
  );
  assert.equal(Q.allowed("getStudentDetails", roster, { id: "1" }), true);
  assert.equal(
    Q.allowed("getCourseDetailsBatch", "query evil { everything }", {
      c0: "1",
    }),
    false,
  );
  assert.equal(
    Q.allowed("getCourseDetailsByIds", "query evil { everything }", {
      c0: "1",
    }),
    false,
  );
  assert.equal(
    Q.allowed("getCourseDetailsByIds", Q.classDetails(1), { c0: "1 OR 1=1" }),
    false,
  );
  assert.equal(
    Q.allowed("getCourseDetailsByIds", Q.classDetails(1), { c0: "1" }),
    true,
  );
  assert.equal(
    Q.allowed("getAssignmentBasicDetails", Q.GRADEBOOK, {
      id: "1",
      uids: ["secrets"],
    }),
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
  const dir = new URL("../src/features/student-sidebar/", import.meta.url);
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
  assert.match(code("gradebook-grid.js"), /type: "GBX_ANSWER",/);
});

/* ---------- 7. the roster's cache was writable from the page ---------- */

test("finding 7: the page cannot plant a class in the roster's cache", () => {
  const c = code("roster.js");
  const api = c.slice(c.indexOf("var api = Object.assign"));
  assert.doesNotMatch(api, /rememberClass/);
});

/* ---------- 8. features switched on from the page ---------- */

test("finding 8: the page cannot switch a feature on", () => {
  /* Since the trim, the page world holds no switch state at all: no
     TEE_FEATURES, no localStorage copy, no settings message and no nonce.
     Each page half is told what it needs on its own private channel, and
     every decision is made in the extension's world (shouldRun). So there
     is nothing a page script can write or post to turn anything on. */
  for (const f of readdirSync(
    new URL("../src/page-world/", import.meta.url),
  ).filter((n) => n.endsWith(".js"))) {
    const c = code(f);
    assert.doesNotMatch(
      c,
      /TEE_FEATURES|tee-settings|TEE_SETTINGS|data-tee-sn/,
      f,
    );
  }
  for (const part of ["content/start.ts", "content/channels.ts"])
    assert.doesNotMatch(
      appCode(part),
      /window\.postMessage|addEventListener\("message"|data-tee-sn|TEE_SETTINGS/,
      part,
    );
  /* the old copy is cleared, once, so nothing reads a stale one */
  assert.match(appCode("content/start.ts"), /removeItem\("tee-settings"\)/);
  /* who is signed in to Toddle is no longer asked at all: it was read
     only for the licence (up to 0.21), and the licence is gone */
  assert.ok(
    !existsSync(new URL("../src/page-world/viewer-page.js", import.meta.url)),
  );
  assert.doesNotMatch(appCode("content/channels.ts"), /tee-viewer-port/);
});

/* ---------- 9. the extension's pages, framed or probed from the web ---------- */

test("finding 9: the About and welcome pages refuse to be framed; nothing may connect in", () => {
  const app = (f) =>
    readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  assert.match(
    app("pages/shared/frame-guard.ts"),
    /if \(window\.top !== window\.self\) \{\s*document\.documentElement\.hidden = true;\s*return true;/,
  );
  for (const f of ["pages/options/main.tsx", "pages/welcome/main.tsx"])
    assert.match(app(f), /if \(!framed\(\)\)\s*createRoot\(/, f);
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.equal(manifest.externally_connectable, undefined);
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

/* src/page-world/flags-page.js in a page of its own: hook.js's private grid handle
   stood in, a window a page script can post to, and the private port
   build/content/start.js hands it at document_start. */
function flagsPage() {
  const listeners = { message: [], port: [] };
  const transforms = [];
  const window = {
    addEventListener: (type, fn) =>
      type === "message"
        ? listeners.message.push(fn)
        : type === "tee-flags-port" && listeners.port.push(fn),
    removeEventListener: () => {},
    postMessage: () => {},
    location: { origin: "https://web.toddleapp.com" },
    __GBX_PRIVATE__: {
      addTransform: (fn) => !transforms.includes(fn) && transforms.push(fn),
      removeTransform: (fn) =>
        transforms.includes(fn) && transforms.splice(transforms.indexOf(fn), 1),
      rerender: () => true,
    },
  };
  runInNewContext(read("flags-page.js"), {
    window,
    MessagePort,
    MessageEvent,
    setTimeout: () => 0,
  });
  const channel = new MessageChannel();
  listeners.port.forEach((fn) => fn({ ports: [channel.port2] }));
  /* never keep the test process alive for these ports */
  channel.port1.unref?.();
  channel.port2.unref?.();
  /* a page script, on the window */
  const send = (data) =>
    listeners.message.forEach((fn) =>
      fn({ source: window, origin: window.location.origin, data }),
    );
  /* the flags feature, on its port; resolved once the canvas half has
     heard it (its answer to a repaint asked for after it) */
  const tell = (data) =>
    new Promise((resolve) => {
      channel.port1.onmessage = (e) => e.data.seq === -7 && resolve();
      channel.port1.postMessage(data);
      channel.port1.postMessage({ t: "repaint", seq: -7 });
    });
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
  const close = () => channel.port1.close();
  return { send, tell, cell, close, listeners, window };
}

test("finding 11: a page script cannot show the concealed flags", async () => {
  /* Step 8 of the rebuild: the canvas half hears its private port only.
     There is no window listener for a page script to post to, and no
     secret on the page to read or replay. */
  const f = flagsPage();
  assert.equal(f.listeners.message.length, 0, "nothing listens on the window");
  assert.equal(f.cell("8001"), 0, "concealed from the start");
  f.send({ source: "GBX_FLAGS", type: "GBX_FLAGS_STATE", hidden: false });
  assert.equal(f.cell("8001"), 0, "a page script's message: still concealed");
  await f.tell({ t: "state", hidden: false, reveal: null });
  assert.equal(f.cell("8001"), 1, "the flags feature, on its port, can");
  await f.tell({ t: "state", hidden: true, reveal: null });
  assert.equal(f.cell("8001"), 0, "and conceal them again");
  f.close();
  /* the grid hooks are not on window */
  for (const file of ["hook.js", "gradebook-grid.js", "flags-page.js"]) {
    const c = code(file);
    assert.doesNotMatch(
      c,
      /window\.__GBX_CELL_TRANSFORMS|window\.__GBX_RERENDER/,
      file,
    );
  }
  assert.match(code("flags-page.js"), /delete window\.__GBX_PRIVATE__;/);
  assert.equal("__GBX_PRIVATE__" in f.window, false);
  /* no nonce, no window message, in either half */
  const fp = code("flags-page.js");
  assert.doesNotMatch(
    fp,
    /addEventListener\("message"|postMessage\(|data-tee-fn|NONCE/,
  );
  for (const part of [
    "features/flags/concealing.ts",
    "features/flags/index.tsx",
  ]) {
    assert.doesNotMatch(
      appCode(part),
      /window\.postMessage|__TEE_FLAGS_NONCE__/,
      part,
    );
  }
  assert.doesNotMatch(
    appCode("content/stored-flags.ts"),
    /data-tee-fn|__TEE_FLAGS_NONCE__/,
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
test("flags are concealed at document_start unless the page's copy says exactly shown", async () => {
  /* the canvas half fails closed: concealed until the flags feature says
     otherwise; build/content/start.js says what the page's copy says
     (src/toddle/flags/page-channel.test.ts) */
  const f = flagsPage();
  assert.equal(f.cell("8001"), 0, "before anything is said");
  for (const hidden of [undefined, null, "false", 0, true]) {
    await f.tell({ t: "state", hidden: false });
    await f.tell({ t: "state", hidden });
    assert.equal(f.cell("8001"), 0, `hidden: ${String(hidden)}`);
  }
  f.close();
  const start = appCode("content/start.ts");
  assert.match(
    start,
    /if \(concealedAtStart\(copy\)\)\s*document\.documentElement\?\.classList\.add\(HTML_CLASS\);/,
  );
  assert.match(appCode("toddle/flags/page-channel.ts"), /return copy !== "0";/);
});

test("a page script cannot reveal a student's concealed flags", async () => {
  /* the gradebook grid: a forged reveal on the window draws no icons */
  const f = flagsPage();
  assert.equal(f.cell("8001"), 0, "concealed from the first paint");
  f.send({
    source: "GBX_FLAGS",
    type: "GBX_FLAGS_STATE",
    hidden: true,
    reveal: "8001",
  });
  assert.equal(f.cell("8001"), 0, "no reveal from the window");
  /* the flags feature's own message: that student's row only */
  await f.tell({ t: "state", hidden: true, reveal: "8001" });
  assert.equal(f.cell("8001"), 1, "the sidebar's student: their icons");
  assert.equal(f.cell("8002"), 0, "anyone else: still none");
  /* a reveal ends with the next state */
  await f.tell({ t: "state", hidden: true, reveal: null });
  assert.equal(f.cell("8001"), 0, "ended: concealed again");
  f.close();
  /* only an id Toddle's own access point carries ties a row to a student */
  const fp = code("flags-page.js");
  assert.match(
    fp,
    /if \(reveal && cellStudent\(cell\) === reveal\) return cell;/,
  );
  assert.doesNotMatch(fp, /localStorage/);

  /* the sidebar's button acts on a person's click only */
  const flags = readFileSync(
    new URL("../src/features/student-sidebar/Flags.tsx", import.meta.url),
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
    readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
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
      new URL(`../src/features/student-sidebar/${f}`, import.meta.url),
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
    "query getCourseDetailsByIds($c0: ID!, $c1: ID!) { " +
      "c0: node(id: $c0, type: COURSE) { ... on Course { id subjects { id name } grades { id name } } } " +
      "c1: node(id: $c1, type: COURSE) { ... on Course { id subjects { id name } grades { id name } } } }",
  );
  assert.equal(
    Q.allowed("getCourseDetailsByIds", Q.classDetails(2), {
      c0: "11",
      c1: "12",
    }),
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
    assert.equal(Q.allowed("getCourseDetailsByIds", query, vars), false, why);
  /* and the teachers' query does not take its text either */
  assert.equal(
    Q.allowed("getCourseDetailsBatch", Q.classDetails(1), { c0: "1" }),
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
      new URL(`../src/features/student-sidebar/${f}`, import.meta.url),
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const f of [
    "StaffView.tsx",
    "TeacherGroup.tsx",
    "ClassLists.tsx",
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
      assert.doesNotMatch(src, /href=\{(?!mail \? mailLink)/, f);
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
      new URL(`../src/features/student-sidebar/${f}`, import.meta.url),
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

/* A flag's text is Mzizi's markdown-renderer (installed from api.mzizi.dev):
   Markdown read into a typed tree and drawn as elements. No HTML sink in
   FlagText, the renderer or its parser; links are https-only, and the parser
   refuses an https address with no host or with credentials. */
test("a flag's text: Mzizi markdown-renderer, https links only, no HTML sink", () => {
  const read = (f) =>
    readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  const SINK =
    /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|document\.write/;
  const text = read("features/student-sidebar/FlagText.tsx");
  assert.match(text, /<MarkdownRenderer\b/);
  assert.match(text, /links="https"/);
  assert.doesNotMatch(text, SINK);
  assert.doesNotMatch(text, /href=/);
  const renderer = read("components/ui/markdown-renderer.tsx");
  assert.doesNotMatch(renderer, /^\s*[^*\s/].*dangerouslySetInnerHTML/m);
  /* every href in the renderer is a parsed link's, already checked */
  const hrefs = renderer.match(/href=\{[^}]*\}/g) || [];
  assert.ok(hrefs.length >= 1);
  for (const h of hrefs) assert.equal(h, "href={x.href}");
  assert.match(renderer, /rel="noopener noreferrer"/);
  const parse = read("lib/markdown-parse.ts");
  assert.doesNotMatch(parse.replace(/^\s*(?:\*|\/\/).*$/gm, ""), SINK);
  /* https-only: the https policy refuses every scheme but https, and a
     web address needs a host and no credentials */
  assert.match(parse, /policy === "https"\s*\?\s*name !== "https"/);
  assert.match(
    parse,
    /if \(rest !== null && !webAuthorityOk\(rest\)\) return null;/,
  );
  /* the extension keeps no Markdown renderer of its own */
  assert.doesNotMatch(
    read("features/student-sidebar/logic.ts"),
    /flagTextBlocks|t: "link"/,
  );
});

/* Toddle's admin portal: the sidebar never runs there, decided in the
   extension's world for one address at a time; the page half takes nothing
   on any other address until told again. */
test("the admin portal is never the sidebar's, in either world", () => {
  /* Toddle's "teaching" pages are every page but the admin portal
     (src/lms/toddle.ts), and the sidebar runs on those alone */
  const toddle = readFileSync(
    new URL("../src/lms/toddle.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    toddle,
    /teaching: \/\^\\\/\(\?!\\\/\*platform\\\/\+school\(\?:\\\/\|\$\)\)\/i,/,
  );
  const registry = readFileSync(
    new URL("../src/features/registry.ts", import.meta.url),
    "utf8",
  );
  assert.match(registry, /id: "student-sidebar",[^}]*?pages: \["teaching"\],/s);
  const sb = code("student-sidebar.js");
  /* on only for the very address the extension decided for */
  assert.match(
    sb,
    /function sidebarOn\(\) \{\s*return ON && window\.location\.pathname === PATH;/,
  );
  /* every takeover asks sidebarOn first */
  for (const at of [
    /var target = e\.target && e\.target\.closest \? e\.target : null;\s*if \(!target \|\| !sidebarOn\(\)\) return;/,
    /if \(!sidebarOn\(\)\) return;\s*if \(LET_THROUGH && e\.target === LET_THROUGH\) return;/,
    /!\/\^\\d\{1,30\}\$\/\.test\(String\(id\)\) \|\| !sidebarOn\(\)/,
    /d\.t === "chat"\) \{\s*var ok =\s*sidebarOn\(\) &&/,
    /d\.t === "popover"\) \{\s*var shown =\s*sidebarOn\(\) &&/,
  ])
    assert.match(sb, at);
  const index = readFileSync(
    new URL("../src/features/student-sidebar/index.tsx", import.meta.url),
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
  assertHandedOver(
    "tee-sidebar-port",
    "__TEE_SIDEBAR_PORT__",
    "src/page-world/student-sidebar.js",
  );
  /* the page half takes the first port only, and stops listening */
  const sb = code("student-sidebar.js");
  assert.match(
    sb,
    /function takePort\(ev\) \{\s*window\.removeEventListener\("tee-sidebar-port", takePort, true\);/,
  );
  /* the extension's half listens on its port only: no window messages */
  const page = readFileSync(
    new URL("../src/features/student-sidebar/page.ts", import.meta.url),
    "utf8",
  );
  assert.match(page, /window\.__TEE_SIDEBAR_PORT__ instanceof MessagePort/);
  assert.doesNotMatch(page, /addEventListener\("message"|window\.postMessage/);
});

/* Whether the sidebar runs is decided in the extension's world: the
   registry's shouldRun, from chrome.storage. The page half
   only hears the answer, on the port; nothing on the page can turn it on. */
test("nothing on the page decides whether the sidebar is on", () => {
  const index = readFileSync(
    new URL("../src/features/student-sidebar/index.tsx", import.meta.url),
    "utf8",
  );
  assert.match(index, /shouldRun\(me, \{\s*settings,\s*path: pagePath\(/);
  assert.match(index, /!!settings &&/);
  const sb = code("student-sidebar.js");
  assert.doesNotMatch(sb, /TEE_FEATURES|tee-settings/);
  assert.match(
    sb,
    /if \(d\.t === "on"\) \{\s*ON = d\.on === true && typeof d\.path === "string";/,
  );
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
      "gradebook-grid.js",
      "student-sidebar.js",
    ].map((f) => read(f)),
    readFileSync(new URL("../src/content/toddle.tsx", import.meta.url), "utf8"),
    readFileSync(new URL("../src/content/start.ts", import.meta.url), "utf8"),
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
    new URL("../src/features/flags/index.tsx", import.meta.url),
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
  readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("the home page's channel is private: handed over before Toddle's own scripts run, nothing on the window", () => {
  const c = code("courses-page.js");
  const bridge = appCode("content/channels.ts");
  const half = app("toddle/home/page-half.ts");
  /* no secret on <html>, no connect message: the old hand-over is gone */
  for (const [f, src] of [
    ["courses-page.js", c],
    ["channels.ts", bridge],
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
  assertHandedOver(
    "tee-home-port",
    "__TEE_HOME_PORT__",
    "src/page-world/courses-page.js",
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
  /* the extension's world: the bridge's own property, a real port only
     (an element with that id cannot stand in for it) */
  assert.match(
    half,
    /Object\.getOwnPropertyDescriptor\(win, "__TEE_HOME_PORT__"\)\?\.value/,
  );
  assert.match(half, /return v instanceof MessagePort \? v : null;/);
  /* the course list service (start.js) hears the port, and reads what it
     hears for shape before anything else */
  const service = app("toddle/home/service.ts");
  assert.match(
    service,
    /port\.onmessage = \(ev: MessageEvent\) => \{\s*const b = readBefore\(ev\.data\);/,
  );
  assert.match(service, /const a = readAfter\(ev\.data\);/);
  assert.doesNotMatch(
    service,
    /window\.postMessage|addEventListener\("message"/,
  );
  assert.match(
    appCode("content/start.ts"),
    /startHomeService\(homePort\(\)\);/,
  );
});

test("what the home page half says is its own: postMessage captured, plain objects and text only, nothing drawn", () => {
  const c = code("courses-page.js");
  assert.match(
    c,
    /var portPost = uncurry\(MessagePort\.prototype\.postMessage\);/,
  );
  assert.match(c, /var dataOf = uncurry\(/);
  /* every post on the port goes through the captured method */
  assert.doesNotMatch(c, /PORT\.postMessage\(|port\.postMessage\(/);
  assert.match(c, /portPost\(PORT, msg\);/);
  /* Toddle's answer goes over as text, and comes back as text */
  assert.match(c, /text: text,/);
  assert.match(c, /typeof after\.text === "string"/);
  /* the teachers map has no prototype, in the extension's world */
  assert.match(
    app("toddle/home/feed.ts"),
    /const teachers = Object\.create\(null\) as Record<string, ClassTeachers>;/,
  );
  /* it draws nothing: no element made, no style, no markup */
  assert.doesNotMatch(c, /createElement|innerHTML|textContent\s*=|\.style\b/);
});

test("teacher names and My classes decide from the extension's own switches only, off until they are read", () => {
  const ctx = app("features/home/context.ts");
  /* no licence any more (0.22.0): nothing of one is read */
  assert.doesNotMatch(ctx, /TEELicence|licence/);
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
    /return settings !== null && shouldRun\(def, \{ settings, path \}\)\.run;/,
  );
  assert.match(ctx, /settings: null,\s*path:/);
  /* no src/lib/settings.ts: off, not every boolean as stored */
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
  const dir = new URL("../src/features/student-sidebar/", import.meta.url);
  for (const f of readdirSync(dir).filter((n) => /\.tsx?$/.test(n)))
    assert.doesNotMatch(
      readFileSync(new URL(f, dir), "utf8"),
      /addEventListener\("message"|window\.postMessage/,
      f,
    );
  const sb = code("student-sidebar.js");
  /* no window message at all: the gradebook's student column comes through
     gradebook-grid.js's private handle, taken and removed at once */
  assert.doesNotMatch(sb, /addEventListener\("message"/);
  assert.doesNotMatch(sb + code("gradebook-grid.js"), /TEE_OPEN_STUDENT/);
  assert.match(sb, /delete window\.__TEE_STUDENT_CLICKS__;/);
  /* taken before the run-once guard: nothing can leave it behind */
  assert.ok(
    sb.indexOf("delete window.__TEE_STUDENT_CLICKS__;") <
      sb.indexOf("window.__TEE_STUDENT_SIDEBAR__ === true"),
  );
  /* the grid offers it before the sidebar's page half runs: an earlier
     manifest entry, both in the page world at document_start */
  const manifest = JSON.parse(
    readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
  );
  const at = (f) =>
    manifest.content_scripts.findIndex((cs) => cs.js.includes(f));
  assert.ok(
    at("src/page-world/gradebook-grid.js") <
      at("src/page-world/student-sidebar.js"),
  );
  for (const f of [
    "src/page-world/gradebook-grid.js",
    "src/page-world/student-sidebar.js",
  ]) {
    assert.equal(manifest.content_scripts[at(f)].world, "MAIN");
    assert.equal(manifest.content_scripts[at(f)].run_at, "document_start");
  }
  assert.match(
    sb,
    /if \(!\/\^\\d\{1,30\}\$\/\.test\(String\(id\)\) \|\| !sidebarOn\(\)\) return;\s*openStudent\(/,
  );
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
    ...walk(new URL("../src/content/", import.meta.url)),
    ...walk(new URL("../src/features/", import.meta.url)),
    ...walk(new URL("../src/toddle/", import.meta.url)),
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

test("the gradebook asks Toddle from one place, and only while it is switched on", () => {
  const gate = appCode("features/gradebook/gate.ts");
  /* no licence gate left (0.22.0), and nothing that opened a licence page */
  assert.doesNotMatch(
    gate,
    /licensed|onLicenceChange|openLicencePage|TEELicence/,
  );
  const c = appCode("features/gradebook/index.tsx");
  assert.doesNotMatch(c, /licensed\(|openLicencePage|TEELicence/);
  // load() sends getAssignmentBasicDetails, and checks the gradebook is on first
  const load = c.slice(
    c.indexOf("function load("),
    c.indexOf("function setData("),
  );
  assert.match(load, /if \(!s\.on\) return;/);
  assert.ok(
    load.indexOf("if (!s.on) return;") <
      load.indexOf('ask("getAssignmentBasicDetails"'),
  );
  assert.equal((c.match(/ask\(/g) || []).length, 1, "one place asks Toddle");
  const calls = c.split("load(").length - 1;
  assert.ok(calls >= 5, "load's definition and callers were found");
});

/* The gradebook's UI is React in closed shadow roots, mounted by
   runtime/mount.tsx only; nothing in src/ makes a shadow root of its own,
   a script element, or an inline handler on Toddle's page. */
test("src/: no shadow root but mount.tsx's, no script element, no inline handler", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const walk = (u) =>
    readdirSync(u).flatMap((n) => {
      const c = new URL(n, u);
      return statSync(c).isDirectory() ? walk(new URL(`${n}/`, u)) : [c];
    });
  /* tests and their helpers (test-env.ts) open the shadow roots to look
     inside; they never ship */
  const files = walk(new URL("../src/", import.meta.url)).filter(
    (u) =>
      /\.tsx?$/.test(u.pathname) &&
      !/\.test\./.test(u.pathname) &&
      !u.pathname.endsWith("/test-env.ts"),
  );
  for (const u of files) {
    const c = readFileSync(u, "utf8");
    if (!u.pathname.endsWith("/src/runtime/mount.tsx"))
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
   src/content/channels.ts does. */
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
       if (typeof globalThis.__answer === "function")
         return globalThis.__answer(url, init);
       return Promise.resolve(
         new Response('{"data":{"node":{"id":"4001"}}}'),
       );
     };`,
    ctx,
  );
  runInContext(read("queries.js"), ctx);
  runInContext(read("hook.js"), ctx);
  runInContext(read("gradebook-grid.js"), ctx);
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
  opName: "getAssignmentBasicDetails",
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
  assertHandedOver(
    "tee-gradebook-port",
    "__TEE_GRADEBOOK_PORT__",
    "src/page-world/gradebook-grid.js",
  );
  const hook = code("gradebook-grid.js");
  /* the query channel itself has no port of the gradebook's: it is handed
     to gradebook-grid.js privately, and removed from window at once */
  assert.doesNotMatch(code("hook.js"), /tee-gradebook-port/);
  assert.match(hook, /delete window\.__TEE_QUERY_PRIVATE__;/);
  assert.match(
    hook,
    /function takeGradebookPort\(ev\) \{\s*window\.removeEventListener\("tee-gradebook-port", takeGradebookPort, true\);/,
  );
  assert.match(
    hook,
    /setTimeout\(function \(\) \{\s*window\.removeEventListener\("tee-gradebook-port", takeGradebookPort, true\);/,
  );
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

/* The split of hook.js: Toddle's own assessment list reaches the
   gradebook as it came, through gradebook-grid.js; an answer that holds no
   list (an error) changes nothing, and the query handle is gone from the
   page's window. */
test("the grid file hands the gradebook Toddle's list as it came, ignores an answer with none, and leaves no handle on window", async () => {
  const w = hookWorld();
  try {
    assert.equal("__TEE_QUERY_PRIVATE__" in w.ctx, false);
    /* Toddle's request for its list, answered with no list */
    await w.ctx.fetch("https://web.toddleapp.com/graphql", {
      method: "POST",
      headers: { authorization: "Bearer t" },
      body: '{"operationName":"getGradebookAssignments","variables":{}}',
    });
    await settle();
    assert.deepEqual(
      w.heard.filter((m) => m.type === "GBX_ASSIGNMENT_PAGES"),
      [],
    );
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
    assert.equal(body.operationName, "getAssignmentBasicDetails");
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

/* Finding 19 (0.21 and earlier): columns opened with a licence stayed open
   after it lapsed. From 0.22.0 there is no licence, so nothing can lapse;
   this holds the gradebook to having no half-removed licence state that
   could close or lock anything. */
test("finding 19: no licence state is left in the gradebook to lock or close it", () => {
  const c = appCode("features/gradebook/index.tsx");
  assert.doesNotMatch(c, /lockedOut|onLicenceChange|licence: s\.licence/);
  assert.doesNotMatch(
    appCode("features/gradebook/Toolbar.tsx"),
    /gbx-locked|gbx-licence|needs a licence/,
  );
  assert.doesNotMatch(appCode("features/gradebook/model.ts"), /licence/);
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
  /* it decides nothing: no switch or licence of its own, no block, day or
     class worked out; it is told whether it may answer, and anything but
     exactly true is no */
  assert.doesNotMatch(
    c,
    /TEE_FEATURES|tee-settings|currentBlock|parseTimeRange|blockIn|rowOf|planOf|localDay|toddleColor|markOf/,
  );
  assert.match(c, /var ANSWERS = false;/);
  assert.match(c, /ANSWERS = d\.answers === true;/);
  assert.match(c, /NOW = d\.now === true;/);
  assert.match(
    c,
    /if \(ANSWERS \|\| NOW\) \{\s*reply\.version = VERSION;\s*reply\.data = capturedFor\(d\.student\);/,
  );
  /* every key of a kept record declared where it is made */
  assert.match(c, /asked: \[\],\s*attendance: \[\],\s*enrolled: \[\],/);
  assert.match(c, /if \(ANSWERS\) reply\.avatars = avatars\(\);/);
  assert.match(c, /if \(ANSWERS\) \{\s*reply\.version = VERSION;/);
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
  assertHandedOver(
    "tee-attendance-port",
    "__TEE_ATTENDANCE_PORT__",
    "src/page-world/attendance-page.js",
  );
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
    new URL("../src/toddle/attendance/page-channel.ts", import.meta.url),
    "utf8",
  );
  assert.match(ch, /window\.__TEE_ATTENDANCE_PORT__ instanceof\s+MessagePort/);
  assert.doesNotMatch(ch, /addEventListener\("message"|window\.postMessage/);
});

/* A2. TEE_ATTENDANCE_NOW was a public function on window: any page script
   could ask it any student's block, class and attendance mark, whether or
   not a dashboard switch was on. Now a private handle, which the sidebar's
   page half takes and removes before any page script runs. */
test("A2: no page script can ask the dashboard about a student", () => {
  /* nothing on window but the run-once guard: no handle, no public
     function (the sidebar's "Now" is worked out in the extension's world,
     src/toddle/attendance/page-channel.ts nowFor) */
  const half = attendanceHalf();
  const stub = [
    "addEventListener",
    "removeEventListener",
    "postMessage",
    "location",
    "fetch",
  ];
  assert.deepEqual(
    Object.keys(half.props).filter((k) => !stub.includes(k)),
    ["__TEE_ATTENDANCE_PAGE__"],
  );
  for (const f of readdirSync(new URL("../src/page-world/", import.meta.url)))
    assert.doesNotMatch(
      read(f),
      /TEE_ATTENDANCE_NOW|__TEE_ATTENDANCE_PRIVATE__|TEE_BLOCKS/,
      f,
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
    {},
  );
  assert.equal(ctx.stolen, undefined);
  assert.equal(ctx.stolenPeriod, undefined);
  assert.equal(out.records[0].gradeName, "G12");
  assert.equal(out.records[0].enrolled[0].periodId, "7");
  /* a year group a page script put on every object is not Toddle's */
  runInContext(
    'Object.prototype.yearGroup = { name: "planted" }; Object.prototype.id = "9";',
    ctx,
  );
  assert.equal(api.yearGroupsIn({ data: { a: [{}] } }).length, 0);
  const state = code("attendance-page.js");
  assert.match(state, /var STUDENTS = Object\.create\(null\);/);
  assert.match(state, /var YEAR_GROUPS = Object\.create\(null\);/);
});

/* A4. The dashboard's rules (Toddle's line hidden, the current block's
   border) went on the page once, unless an element with their id was
   there already: one on Toddle's page (DOM clobbering, or a page script)
   kept them off. Now the extension keeps its own style element, and puts
   it back if it is taken off (src/toddle/attendance/dashboard.test.ts
   runs it). */
test("A4: an element of Toddle's page with the rules' id does not keep them off", () => {
  const d = readFileSync(
    new URL("../src/toddle/attendance/dashboard.ts", import.meta.url),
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
    /if \(init\.body\.indexOf\(OP\) === -1\) \{\s*if \(!onDashboard\(\)\) return origFetch\.apply\(this, arguments\);\s*return readOnly\(origFetch\.apply\(this, arguments\), init\.body\);\s*\}/,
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
  /* the page half's capture is shape-checked before anything is worked out
     from it, and what is worked out is checked again before it is drawn */
  const ch = app("toddle/attendance/page-channel.ts");
  assert.match(
    ch,
    /\{ t: "data\?", have: capture\?\.version \?\? -1 \},\s*parseCapture,/,
  );
  assert.match(ch, /\{ t: "rows\?" \}, parseAvatars, timeoutMs/);
  assert.match(ch, /return parseExcusals\(/);
  assert.match(ch, /return parseRows\(/);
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
  const f = appCode("toddle/home/feed.ts");
  /* set in one place only: the extension's refetch, after Toddle's own load */
  assert.equal([...f.matchAll(/serveUntil = now\(\) \+/g)].length, 1);
  assert.match(
    f,
    /if \(!Number\.isFinite\(since\) \|\| lastAsked >= since\) return false;\s*serveUntil = now\(\) \+ SERVE_WINDOW_MS;/,
  );
  /* spent on use, the same request only, and fresh only */
  assert.match(
    f,
    /kept\.key === facts\[0\]!\.key &&\s*now\(\) < serveUntil &&\s*now\(\) - kept\.at < FIRST_PAGE_FOR_MS\s*\) \{\s*serveUntil = 0;/,
  );
  assert.match(f, /export const FIRST_PAGE_FOR_MS = 120000;/);
  /* the page half keeps nothing: what it hands Toddle is told it, request
     by request */
  const c = code("courses-page.js");
  assert.doesNotMatch(c, /FIRST_PAGE|serve[A-Z]|localStorage/);
  const posts = [...c.matchAll(/type: "(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(posts.sort(), ["after", "before"]);
});

/* A value a page script put on Object.prototype is never read as a class
   id: the class queries' variables are their own keys only. */
test("the class queries never read a class id from Object.prototype", () => {
  const ctx = loadQueries();
  const Q = ctx.window.TEEQueries;
  runInContext('Object.prototype.c0 = "1";', ctx);
  try {
    assert.equal(
      Q.allowed("getCourseDetailsByIds", Q.classDetails(1), { x: { y: 1 } }),
      false,
    );
    assert.equal(
      Q.allowed("getCourseDetailsBatch", Q.classTeachers(1), { c0x: "zzz" }),
      false,
    );
    assert.equal(
      Q.allowed("getCourseDetailsByIds", Q.classDetails(1), { c0: "1" }),
      true,
    );
  } finally {
    runInContext("delete Object.prototype.c0;", ctx);
  }
});

/* The class lists' two queries: their text word for word, one id each,
   nothing more. */
test("the class lists' queries run only as written, with one id", () => {
  const ctx = { window: {}, URL };
  runInNewContext(read("queries.js"), ctx);
  const Q = ctx.window.TEEQueries;
  for (const [op, text] of [
    ["getStaffCourses", Q.staffClasses()],
    ["getCourseStudents", Q.classStudents()],
  ]) {
    assert.equal(Q.allowed(op, text, { id: "5004" }), true, op);
    for (const [why, query, vars] of [
      ["no variables", text, null],
      ["an id that is not an id", text, { id: "x" }],
      ["an object for an id", text, { id: { $ne: 1 } }],
      ["an extra variable", text, { id: "1", x: "2" }],
      [
        "another field",
        text
          .replace("id title", "id title description")
          .replace(" email", " email phoneNumber"),
        { id: "1" },
      ],
      [
        "the other query's text",
        op === "getStaffCourses" ? Q.classStudents() : Q.staffClasses(),
        { id: "1" },
      ],
    ])
      assert.equal(Q.allowed(op, query, vars), false, `${op}: ${why}`);
  }
  /* names and emails only: no contacts, flags, grades or results */
  assert.doesNotMatch(
    Q.classStudents(),
    /familyMembers|personalContacts|alerts|phone|grade|attendance|toolResponses/,
  );
});

/* A class's students are a connection on Toddle (StudentsCourseConnection):
   asked as a plain list, Toddle refuses the query and the class list is
   empty. Asked through its edges, as the parser reads them. */
test("a class's students are asked as Toddle's connection", () => {
  const ctx = { window: {}, URL };
  runInNewContext(read("queries.js"), ctx);
  const text = ctx.window.TEEQueries.classStudents();
  assert.match(
    text,
    /students\(first: 500\) \{ totalCount edges \{ node \{ id firstName lastName preferredName email \} \} \}/,
  );
});

/* A staff member's own record: its text word for word, one id, and no
   contact field beyond their school email. */
test("the staff record query runs only as written, with one id", () => {
  const ctx = { window: {}, URL };
  runInNewContext(read("queries.js"), ctx);
  const Q = ctx.window.TEEQueries;
  const text = Q.staffProfile();
  assert.equal(Q.allowed("getStaffBasicDetails", text, { id: "3101" }), true);
  assert.equal(Q.allowed("getStaffBasicDetails", text, { id: "x" }), false);
  assert.equal(
    Q.allowed("getStaffBasicDetails", text, { id: "1", x: "2" }),
    false,
  );
  assert.equal(
    Q.allowed("getStaffBasicDetails", text.replace(" email", " email phone"), {
      id: "1",
    }),
    false,
  );
  assert.equal(
    Q.allowed("getStaffBasicDetails", Q.staffClasses(), { id: "1" }),
    false,
  );
  assert.doesNotMatch(text, /phone|address|familyMembers|personalContacts/);
});

/* Toddle's gateway refusing the extension's requests (14 December 2026:
   operation names starting "tee" or "gbx" got no CORS headers, so fetch
   threw "Failed to fetch" and the sidebar could only say it could not
   load). A request that gets no answer is now told apart: Toddle answering
   a bare `{ __typename }` means the request was blocked; no answer at all
   means Toddle cannot be reached. The probe is read-only, unnamed, and
   goes only to Toddle's own endpoint. */
async function askThroughRoster(w, Q) {
  const ch = new MessageChannel();
  const got = [];
  ch.port1.onmessage = (ev) => got.push(ev.data);
  w.onWindow(
    {
      source: "GBX_CONTENT",
      type: "GBX_QUERY",
      id: "r1",
      opName: "getStudentAlerts",
      query: Q.studentAlerts(),
      variables: { id: "4001" },
    },
    [ch.port2],
  );
  await settle(80);
  ch.port1.close();
  return got;
}

test("a request Toddle refuses while still answering is reported as blocked, not as a network error", async () => {
  const w = hookWorld();
  try {
    await w.toddle();
    w.ctx.__answer = (url, init) =>
      JSON.parse(init.body).operationName
        ? Promise.reject(new w.ctx.TypeError("Failed to fetch"))
        : Promise.resolve(new Response('{"data":{"__typename":"Query"}}'));
    const got = await askThroughRoster(w, w.ctx.TEEQueries);
    assert.deepEqual(got, [{ id: "r1", error: "blocked" }]);
    const probe = w.fetched.at(-1);
    assert.equal(probe.url, "https://web.toddleapp.com/graphql");
    assert.deepEqual(JSON.parse(probe.init.body), {
      query: "query { __typename }",
    });
    assert.equal(probe.init.headers.authorization, "Bearer t");
  } finally {
    w.close();
  }
});

test("a request that fails while Toddle answers nothing is reported as offline", async () => {
  const w = hookWorld();
  try {
    await w.toddle();
    w.ctx.__answer = () =>
      Promise.reject(new w.ctx.TypeError("Failed to fetch"));
    const got = await askThroughRoster(w, w.ctx.TEEQueries);
    assert.deepEqual(got, [{ id: "r1", error: "offline" }]);
  } finally {
    w.close();
  }
});

/* ---------- the gradebook's writes (issue 208) ----------

   The extension may now save a grade, and nothing else: three mutations,
   word for word (queries.js allowedWrite), from the gradebook's private
   port only, while the teacher's "Edit grades" switch is on. */
const toolResponse = (over = {}) => ({
  parentId: "430139569330037817",
  parentType: "STUDENT_ASSIGNMENT",
  studentAssessmentEvaluationId: 123,
  rowId: "430139242228848515",
  columnId: "430139242254022653",
  subjectiveResponse: "",
  type: "RUBRIC",
  createdBy: "209361374705453805",
  creatorType: "STAFF",
  assessmentToolId: "430139242115602685",
  ...over,
});
const scoreRating = (over = {}) => ({
  studentId: "327903826445188989",
  parentId: "426114227846092323",
  parentType: "STUDENT_ASSIGNMENT",
  ibPYPElementType: "SCORE",
  isPublished: false,
  academicCriteriaSetId: "-9999",
  academicCriteriaValueId: "-9999",
  academicTermId: "391295635883655280",
  value: "7",
  createdBy: "209361374705453805",
  courseId: "409400013513408053",
  source: "GRADEBOOK",
  ...over,
});
const writeMsg = (Q, id, opName, query, variables) => ({
  source: "GBX_CONTENT",
  type: "GBX_WRITE",
  id,
  opName,
  query,
  variables,
});

test("writes: refused while the Edit grades switch is off, which is how the page starts", async () => {
  const w = hookWorld();
  try {
    await w.toddle();
    const Q = w.ctx.TEEQueries;
    const before = w.fetched.length;
    w.port.postMessage(
      writeMsg(
        Q,
        "w1",
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE,
        toolResponse(),
      ),
    );
    await settle();
    assert.equal(w.fetched.length, before, "nothing sent");
    const a = w.heard.find((m) => m.type === "GBX_ANSWER");
    assert.deepEqual(a.payload, { id: "w1", error: "writes-off" });
  } finally {
    w.close();
  }
});

test("writes: with the switch on, exactly the allowed write is sent, with Toddle's sign-in, to Toddle's API", async () => {
  const w = hookWorld();
  try {
    await w.toddle();
    const Q = w.ctx.TEEQueries;
    w.port.postMessage({
      source: "GBX_CONTENT",
      type: "GBX_WRITING",
      on: true,
    });
    w.port.postMessage(
      writeMsg(
        Q,
        "w2",
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE,
        toolResponse(),
      ),
    );
    w.port.postMessage(
      writeMsg(Q, "w3", "createIBPYPElementRatings", Q.WRITE_RATINGS, {
        elementRatings: [scoreRating(), scoreRating({ value: "" })],
      }),
    );
    await settle(80);
    const sent = w.fetched.slice(-2).map((f) => ({
      url: f.url,
      auth: f.init.headers.authorization,
      body: JSON.parse(f.init.body),
    }));
    assert.equal(sent[0].url, "https://web.toddleapp.com/graphql");
    assert.equal(sent[0].auth, "Bearer t");
    assert.equal(sent[0].body.operationName, "handleAssessmentToolResponse");
    assert.equal(sent[0].body.query, Q.WRITE_TOOL_RESPONSE);
    assert.deepEqual(sent[0].body.variables, toolResponse());
    assert.equal(sent[1].body.operationName, "createIBPYPElementRatings");
    const answers = w.heard.filter((m) => m.type === "GBX_ANSWER");
    assert.deepEqual(
      answers.map((a) => a.payload.id).sort((a, b) => a.localeCompare(b)),
      ["w2", "w3"],
    );
  } finally {
    w.close();
  }
});

test("writes: anything but the three, word for word with their exact variables, is refused", async () => {
  const w = hookWorld();
  try {
    await w.toddle();
    const Q = w.ctx.TEEQueries;
    w.port.postMessage({
      source: "GBX_CONTENT",
      type: "GBX_WRITING",
      on: true,
    });
    const before = w.fetched.length;
    const tries = [
      /* another mutation */
      [
        "deleteAssignment",
        "mutation deleteAssignment($id: ID!) { planner { deleteAssignment(id: $id) } }",
        { id: "1" },
      ],
      /* the right name, a changed text */
      [
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE.replace("{ id }", "{ id student { email } }"),
        toolResponse(),
      ],
      /* an extra variable */
      [
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE,
        { ...toolResponse(), extra: "1" },
      ],
      /* a tool type not listed */
      [
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE,
        toolResponse({ type: "COMMENT" }),
      ],
      /* free text where only "" is allowed */
      [
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE,
        toolResponse({ subjectiveResponse: "hello" }),
      ],
      /* a score that is not a number */
      [
        "createIBPYPElementRatings",
        Q.WRITE_RATINGS,
        { elementRatings: [scoreRating({ value: "1e9" })] },
      ],
      /* published to families */
      [
        "createIBPYPElementRatings",
        Q.WRITE_RATINGS,
        { elementRatings: [scoreRating({ isPublished: true })] },
      ],
      /* more than a class at once */
      [
        "createIBPYPElementRatings",
        Q.WRITE_RATINGS,
        {
          elementRatings: Array.from({ length: Q.MAX_WRITES + 1 }, () =>
            scoreRating(),
          ),
        },
      ],
      /* a read, sent as a write */
      [
        "getAssignmentBasicDetails",
        Q.GRADEBOOK,
        { id: "4001", uids: Q.LG_UIDS.slice() },
      ],
    ];
    tries.forEach(([op, q, v], i) =>
      w.port.postMessage(writeMsg(Q, "x" + i, op, q, v)),
    );
    await settle(80);
    assert.equal(w.fetched.length, before, "nothing sent");
    const errs = w.heard
      .filter((m) => m.type === "GBX_ANSWER")
      .map((m) => m.payload.error);
    assert.deepEqual(
      errs,
      tries.map(() => "not-allowed"),
    );
  } finally {
    w.close();
  }
});

test("writes: never through the window channel, and the switch cannot be turned on from the window", async () => {
  const w = hookWorld();
  try {
    await w.toddle();
    const Q = w.ctx.TEEQueries;
    /* a page script: turn writing on, then ask for a write on the window */
    w.onWindow({ source: "GBX_CONTENT", type: "GBX_WRITING", on: true });
    const ch = new MessageChannel();
    const got = [];
    ch.port1.onmessage = (ev) => got.push(ev.data);
    const before = w.fetched.length;
    w.onWindow(
      {
        source: "GBX_CONTENT",
        type: "GBX_QUERY",
        id: "r1",
        opName: "handleAssessmentToolResponse",
        query: Q.WRITE_TOOL_RESPONSE,
        variables: toolResponse(),
      },
      [ch.port2],
    );
    await settle();
    ch.port1.close();
    assert.deepEqual(got, [{ id: "r1", error: "mutations-blocked" }]);
    /* and the private port still finds writing off */
    w.port.postMessage(
      writeMsg(
        Q,
        "w4",
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE,
        toolResponse(),
      ),
    );
    await settle();
    assert.equal(w.fetched.length, before, "nothing sent");
    assert.deepEqual(w.heard.find((m) => m.type === "GBX_ANSWER").payload, {
      id: "w4",
      error: "writes-off",
    });
  } finally {
    w.close();
  }
});

test("writes: switched off again, nothing more is sent", async () => {
  const w = hookWorld();
  try {
    await w.toddle();
    const Q = w.ctx.TEEQueries;
    w.port.postMessage({
      source: "GBX_CONTENT",
      type: "GBX_WRITING",
      on: true,
    });
    w.port.postMessage({
      source: "GBX_CONTENT",
      type: "GBX_WRITING",
      on: false,
    });
    const before = w.fetched.length;
    w.port.postMessage(
      writeMsg(
        Q,
        "w5",
        "handleAssessmentToolResponse",
        Q.WRITE_TOOL_RESPONSE,
        toolResponse(),
      ),
    );
    await settle();
    assert.equal(w.fetched.length, before);
    assert.equal(
      w.heard.find((m) => m.type === "GBX_ANSWER").payload.error,
      "writes-off",
    );
  } finally {
    w.close();
  }
});
