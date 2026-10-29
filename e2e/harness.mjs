/**
 * End to end: the shared harness. The clock, check() and the record of
 * results, the test build of the extension (a throwaway licence key, open
 * shadow roots), Chromium with the stand-in Toddle (e2e/toddle.mjs) and
 * every request it makes, and the helpers the feature files share.
 *
 * e2e/run.mjs runs the feature files in order against one browser.
 */
import { chromium } from "playwright";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { API, ORIGIN, PAGES, answer } from "./toddle.mjs";
import { buildPages } from "../scripts/lib/pages.mjs";

/* The toolbar menu, built from src/pages/menu.html (scripts/lib/pages.mjs) */
const MENU = "build/src/pages/menu.html";
/* …and the welcome and licence pages, from src/pages/ the same way */
const WELCOME = "build/src/pages/welcome.html";
const OPTIONS = "build/src/pages/options.html";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = join(repo, "e2e", "artifacts");
mkdirSync(artifacts, { recursive: true });

/* ------------------------------ the clock ------------------------------ */

/* The stand-in timetable only has lessons on school days, and the sections
   that follow the clock freeze the browser's at a time of day inside one of
   its blocks. That day must be a weekday whenever the suite runs: today on a
   weekday, otherwise the Monday after (forward, never back, so licences and
   revocation lists signed now are already valid). */
const SCHOOL_DAY = (() => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
})();
const at = (h, m) => {
  const d = new Date(SCHOOL_DAY);
  d.setHours(h, m, 0, 0);
  return d;
};

/* ------------------------------ reporting ------------------------------ */

const results = [];
let section = "";
function check(name, ok, detail) {
  results.push({ section, name, ok: !!ok, detail });
  console.log(
    `${ok ? "  ✔" : "  ✖"} ${name}${!ok && detail !== undefined ? `\n      got: ${JSON.stringify(detail)}` : ""}`,
  );
}
function begin(name) {
  section = name;
  console.log(`\n${name}`);
}

/* ------------------------------ a test build ------------------------------ */

const b64u = (b) => Buffer.from(b).toString("base64url");
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const PUBLIC = b64u(
  publicKey.export({ type: "spki", format: "der" }).subarray(-32),
);
function mintKey(email, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(
    JSON.stringify({
      v: 1,
      sub: email,
      plan: "individual",
      iat: now,
      exp: now + 365 * 86400,
      ...extra,
    }),
  );
  return `TEE1.${body}.${b64u(sign(null, Buffer.from(body), privateKey))}`;
}

function buildExtension() {
  // The real path: Chrome names the extension after it (macOS tmp is a symlink).
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tee-e2e-ext-")));
  buildPages(repo);
  for (const p of [
    "manifest.json",
    "managed_schema.json",
    "src/page-world",
    "icons",
    "build",
  ])
    cpSync(join(repo, p), join(dir, p), { recursive: true });
  /* The rebuilt features' shadow roots are closed in what ships; this copy
     opens them, so the checks below can look inside (src/runtime/mount.tsx,
     test/security.test.mjs). Exactly one place to change, or nothing runs. */
  const toddleJs = join(dir, "build", "content", "toddle.js");
  const bundle = readFileSync(toddleJs, "utf8");
  if ((bundle.match(/`closed`/g) || []).length !== 1)
    throw new Error(
      "expected one closed shadow mode in build/content/toddle.js",
    );
  writeFileSync(toddleJs, bundle.replace("`closed`", "`open`"));
  /* the licence (src/lib/licence.ts) is built into build/content/start.js,
     the extension pages' assets and the background worker: the test public
     key goes in every copy of the real one */
  const realKey = readFileSync(
    join(repo, "src", "lib", "licence.ts"),
    "utf8",
  ).match(/export const LICENCE_PUBLIC_KEY =\s*"([^"]+)";/)?.[1];
  if (!realKey) throw new Error("src/lib/licence.ts declares no public key");
  let copies = 0;
  const patchKey = (d) => {
    for (const n of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, n.name);
      if (n.isDirectory()) patchKey(p);
      else if (n.name.endsWith(".js")) {
        const t = readFileSync(p, "utf8");
        if (!t.includes(realKey)) continue;
        copies++;
        writeFileSync(p, t.split(realKey).join(PUBLIC));
      }
    }
  };
  patchKey(join(dir, "build"));
  if (copies < 3)
    throw new Error(
      `the licence's public key is in ${copies} built file(s), not start.js, the pages and the worker`,
    );
  /* the revocation list is signed with the same key: the worker imports
     it from the licence module, so it was patched with the rest */
  const bg = join(dir, "build", "background.js");
  const bgPatched = readFileSync(bg, "utf8");
  if (!bgPatched.includes(PUBLIC))
    throw new Error("the test public key is not in build/background.js");
  /* Playwright cannot route an extension service worker's requests, so the
     test build reads the stand-in server's list from a file of its own
     (written by the test that needs it). What the real request carries is
     checked in test/background.test.mjs and test/closed-loop.test.mjs. */
  const bgTest = bgPatched.replace(
    'var REVOCATIONS_URL = "https://licenses.nyuchi.com/v1/revocations";',
    'var REVOCATIONS_URL = chrome.runtime.getURL("e2e-revocations.json");',
  );
  if (bgTest === bgPatched)
    throw new Error("could not point background.js at the stand-in list");
  /* Chrome cannot update an unpacked extension in a test browser (a reload
     disables it), so the test build hands its own install listener to the
     suite, which calls it as Chrome does on an update: the real code, the
     real storage. */
  const bgHooked = bgTest.replace(
    "chrome.runtime.onInstalled.addListener(onInstalled);",
    "chrome.runtime.onInstalled.addListener((self.__teeInstalled = onInstalled));",
  );
  if (bgHooked === bgTest)
    throw new Error("could not hand the install listener to the suite");
  writeFileSync(bg, bgHooked);
  writeFileSync(join(dir, "e2e-revocations.json"), JSON.stringify({}));
  return dir;
}

/* Chrome names an unpacked extension after a hash of its folder. */
function extensionId(dir) {
  return Array.from(createHash("sha256").update(dir).digest("hex").slice(0, 32))
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join("");
}

/* ------------------------------ the browser ------------------------------ */

const requests = [];

/* The outside destinations: the feedback form, posted from the toolbar
   menu; and the signed revocation list, fetched (GET) by the background
   worker. The same requests from anywhere else, or any other address, fail. */
const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
const REVOCATIONS_URL = "https://licenses.nyuchi.com/v1/revocations";
/* What the stand-in licence server answers; signed with the test key. */
let revoked = [];
/** The stand-in licence server's revocation list from now on. */
function setRevoked(list) {
  revoked = list;
}
const revocationRequests = [];
function revocationList() {
  const payload = b64u(
    JSON.stringify({
      typ: "tee-revocations",
      iat: Math.floor(Date.now() / 1000) - 60,
      revoked,
    }),
  );
  return { payload, sig: b64u(sign(null, Buffer.from(payload), privateKey)) };
}
/* `also`: other extension pages that may post to the feedback form (the
   licence page, for a Toddle compatibility report). */
function outsideToddle(list, popupUrl, also = []) {
  return [
    ...new Set(
      list
        .filter((r) => {
          const u = new URL(r.url);
          if (/^(chrome-extension|data|blob):$/.test(u.protocol)) return false;
          /* A mailto: a teacher clicked hands addresses to their own email
             app; nothing goes over the network. Only bare addresses: one
             carrying a subject, body or other header could carry data. */
          if (u.protocol === "mailto:" && !/[?#]/.test(r.url)) return false;
          if (
            u.hostname === "web.toddleapp.com" ||
            u.hostname.endsWith(".toddleapp.com")
          )
            return false;
          if (r.url === REVOCATIONS_URL && r.method === "GET") return false;
          return !(
            r.url === FEEDBACK_URL &&
            r.method === "POST" &&
            (r.from === popupUrl || also.includes(r.from))
          );
        })
        .map((r) => `${r.method} ${r.url} from ${r.from}`),
    ),
  ];
}
function frameOf(r) {
  try {
    return r.frame().url();
  } catch {
    return "(no frame)";
  }
}

async function launch(extDir) {
  const profile = mkdtempSync(join(tmpdir(), "tee-e2e-profile-"));
  /* CHROMIUM_PATH runs against a browser already on the machine, as the
     repo's other browser scripts do. Without it the pinned revision has to be
     downloaded, which a container with a different one cannot do — and an
     end-to-end suite nobody can run locally is one that only ever fails in
     CI. The channel is the default, so CI is unaffected. */
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  const ctx = await chromium.launchPersistentContext(profile, {
    ...(executablePath ? { executablePath } : { channel: "chromium" }),
    headless: !process.env.E2E_HEADED,
    viewport: { width: 1280, height: 800 },
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
    ],
  });
  ctx.on("request", (r) =>
    requests.push({ url: r.url(), method: r.method(), from: frameOf(r) }),
  );
  /* The checks query the page as a teacher sees it. The rebuilt features
     live in shadow roots (open in this build only), so a query that finds
     nothing in the page looks inside them too. Test-only. It patches the
     page world's Document, so the extension's page-world scripts (hook.js,
     student-sidebar.js…) see it in this run too; it only adds results where
     the page had none, and never ships. */
  await ctx.addInitScript(() => {
    /* the originals, taken off the prototype on purpose and only ever
       called with .call(this, …) */
    /* oxlint-disable typescript/unbound-method */
    const D = Document.prototype;
    const qs = D.querySelector,
      qsa = D.querySelectorAll,
      byId = D.getElementById;
    /* oxlint-enable typescript/unbound-method */
    const roots = () =>
      [...qsa.call(document, "[data-tee-feature]")]
        .map((h) => h.shadowRoot)
        .filter(Boolean);
    D.querySelector = function (sel) {
      const hit = qs.call(this, sel);
      if (hit || this !== document) return hit;
      for (const r of roots()) {
        const x = r.querySelector(sel);
        if (x) return x;
      }
      return null;
    };
    D.querySelectorAll = function (sel) {
      const hits = qsa.call(this, sel);
      if (hits.length || this !== document) return hits;
      return roots().flatMap((r) => [...r.querySelectorAll(sel)]);
    };
    D.getElementById = function (id) {
      return (
        byId.call(this, id) ||
        (this === document &&
          roots()
            .map((r) => r.getElementById(id))
            .find(Boolean)) ||
        null
      );
    };
    /* Focus inside a shadow root shows on `document` as its host: where it
       really is, for the checks that ask. */
    window.__deepActive = () => {
      let a = document.activeElement;
      while (a && a.shadowRoot && a.shadowRoot.activeElement)
        a = a.shadowRoot.activeElement;
      return a;
    };
  });
  /* E2E_ERRORS=1: every page's script errors, for debugging */
  if (process.env.E2E_ERRORS)
    ctx.on("page", (pg) =>
      pg.on("pageerror", (e) => console.log("  [page error]", e.message)),
    );
  await ctx.route(`${ORIGIN}/**`, (route) => {
    const page = PAGES[new URL(route.request().url()).pathname];
    if (page)
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: page,
      });
    return route.fulfill({ status: 404, body: "not in the stand-in" });
  });
  /* the licence server's public revocation list */
  await ctx.route(REVOCATIONS_URL, (route) => {
    const req = route.request();
    revocationRequests.push({
      method: req.method(),
      url: req.url(),
      cookie: req.headers().cookie || null,
      body: req.postData() || null,
    });
    return route.fulfill({
      status: 200,
      headers: {
        "access-control-allow-origin": "*",
        "content-type": "application/json",
      },
      body: JSON.stringify(revocationList()),
    });
  });
  await ctx.route(API, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors() });
    const body = JSON.parse(req.postData() || "null");
    const ops = Array.isArray(body) ? body : [body];
    /* the student's day, as a test wants it: slow, refused, or empty */
    const isDay = (o) =>
      String(o?.operationName || "").startsWith("teeStudentDay");
    const wait = Math.max(
      0,
      ...ops.filter(isDay).map((o) => dayTrouble.slow[o.variables?.id] || 0),
    );
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (ops.some((o) => o?.operationName === "getCoursesFeed")) {
      feedTrouble.asked++;
      if (feedTrouble.slow)
        await new Promise((r) => setTimeout(r, feedTrouble.slow));
    }
    const out = ops.map((o) =>
      isDay(o) && dayTrouble.refuse
        ? { errors: [{ message: "stand-in: the timetable is unavailable" }] }
        : isDay(o) && dayTrouble.empty.includes(o.variables?.id)
          ? emptied(answer(o))
          : o?.operationName === "teeClassDetails" && detailsTrouble.refuse
            ? /* as Toddle answers a field its schema does not have */
              {
                errors: [
                  {
                    message: 'Cannot query field "subjects" on type "Course".',
                  },
                ],
              }
            : answer(o),
    );
    for (const o of ops)
      if (o?.operationName === "teeClassDetails") detailsTrouble.asked++;
    return route.fulfill({
      status: 200,
      headers: { ...cors(), "content-type": "application/json" },
      body: JSON.stringify(Array.isArray(body) ? out : out[0]),
    });
  });
  // Anything else the page tries to reach is answered locally and recorded —
  // the closed-loop check below fails the run if it happened at all.
  await ctx.route(
    /^https?:\/\/(?!web\.toddleapp\.com|[a-z0-9-]+\.toddleapp\.com)/,
    (route) => route.fulfill({ status: 204, body: "" }),
  );
  return { ctx, profile };
}
/* What the stand-in's day answers do, for the tests that need it: Toddle
   refusing, a student's answer coming late, or a student with no periods
   (Toddle's answer for a student with no timetable, and for a day without
   classes: an empty list, nothing else). */
const dayTrouble = { refuse: false, slow: {}, empty: [] };
/* A school's Toddle refusing the class details' field names (not yet
   confirmed on Toddle's GraphQL), and how often they were asked. */
const detailsTrouble = { refuse: false, asked: 0 };
/* The home page's course list, as a test wants it: slow, and counted. */
const feedTrouble = { slow: 0, asked: 0 };
function emptied(res) {
  const n = res?.data?.node;
  if (n)
    for (const k of ["enrolledPeriodsV2", "enrolledPeriodsV3"])
      if (k in n) n[k] = [];
  return res;
}
const cors = () => ({
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-headers": "content-type, authorization",
  "access-control-allow-methods": "POST, OPTIONS",
});

/* The run's browser and the test build's extension id, for the helpers
   below that open a page of their own (setSetting, setFlagsConcealed).
   e2e/run.mjs sets them once it has launched. */
let ctx = null;
let id = "";
function useRun(runCtx, runId) {
  ctx = runCtx;
  id = runId;
}

async function open(ctx, path) {
  const page = await ctx.newPage();
  await page.goto(ORIGIN + path);
  return page;
}
/* Let transitions (a switch's knob, 150ms) finish, so a screenshot shows
   the state the check just confirmed rather than the middle of a move. */
const shot = async (page, name) => {
  await page.waitForTimeout(400);
  return page.screenshot({ path: join(artifacts, `${name}.png`) });
};

/* Flip one of the menu's switches, as the menu does: open Toddle tabs
   follow at once. */
async function setSetting(name, on) {
  const sp = await ctx.newPage();
  await sp.goto(`chrome-extension://${id}/${MENU}`);
  await sp.evaluate(
    ([name, on]) =>
      new Promise((r) =>
        chrome.storage.local.get("teeSettings", (x) =>
          chrome.storage.local.set(
            { teeSettings: { ...x.teeSettings, [name]: on } },
            r,
          ),
        ),
      ),
    [name, on],
  );
  await sp.close();
}

/* The sidebar's Classes have two tabs, Today first: a class from the full
   list is on All. */
const allTab = (page) => page.click(".tee-sb-tab[data-tab=all]");
/* Alex's age today (born 4 March 2010), as the sidebar works it out. */
const ALEX_AGE = (() => {
  const t = new Date();
  const m = t.getMonth() + 1;
  return (
    t.getFullYear() - 2010 - (m < 3 || (m === 3 && t.getDate() < 4) ? 1 : 0)
  );
})();
const ALEX_GRADE = `Grade 11 · Age ${ALEX_AGE} · Class of 2028`;

/* Student flags concealed everywhere or shown, as the menu's switch sets it
   (stored under its long-standing key: true is concealed). `where` is the
   browser context to set it in — the second, unlicensed one has its own
   storage, and the extension id is the same because both load the same
   unpacked directory. */
async function setFlagsConcealed(concealed, where) {
  const sp = await (where || ctx).newPage();
  await sp.goto(`chrome-extension://${id}/${MENU}`);
  await sp.evaluate(
    (concealed) =>
      new Promise((r) =>
        chrome.storage.local.set({ gbxHideFlags: concealed }, r),
      ),
    concealed,
  );
  await sp.close();
}

/* How a flag looks, read from its computed style: still on the page (never
   hidden), and either concealed (no colour: grayscale; nothing readable:
   blurred; faint: opacity at most 0.4; nothing to point at) or shown as
   Toddle draws it. `of`: the student its row is about, in the stand-in. */
const flagLook = (p, sel = ".StudentAlerts__container___t") =>
  p.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)].map((e) => {
        const cs = getComputedStyle(e);
        return {
          of: e.closest("tr")?.querySelector("[data-id]")?.dataset.id ?? null,
          visible:
            !!e.offsetParent &&
            cs.display !== "none" &&
            cs.visibility !== "hidden" &&
            e.getBoundingClientRect().width > 0,
          concealed:
            /grayscale\(1\)/.test(cs.filter) &&
            /blur\(\d/.test(cs.filter) &&
            parseFloat(cs.opacity) <= 0.4 &&
            cs.pointerEvents === "none",
          shown: cs.filter === "none" && cs.opacity === "1",
        };
      }),
    sel,
  );
/* Wait (up to `ms`) until the flags look as `ok` says; the last look. */
async function flagsUntil(p, ok, ms = 4000, sel) {
  const end = Date.now() + ms;
  let look = await flagLook(p, sel);
  while (!(look.length && ok(look)) && Date.now() < end) {
    await p.waitForTimeout(100);
    look = await flagLook(p, sel);
  }
  return { ok: look.length > 0 && ok(look), look };
}
const allConcealed = (l) => l.every((f) => f.visible && f.concealed);
const allShown = (l) => l.every((f) => f.visible && f.shown);

/* ------------------------------ the welcome page ------------------------------ */

/* background.js opens it on install; wait for it to appear. */
async function findWelcome(ctx) {
  const is = (p) => p.url().endsWith(`/${WELCOME}`);
  for (let i = 0; i < 100; i++) {
    const p = ctx.pages().find(is);
    if (p) {
      await p.waitForLoadState();
      return p;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

const prefs = (p) =>
  p.evaluate(() => {
    const sw = (id) => {
      const e = document.getElementById(id);
      const lock = document.getElementById(id + "-lock");
      return {
        checked: e.getAttribute("aria-checked") === "true",
        disabled: e.disabled,
        lock: lock && !lock.hidden ? lock.textContent.trim() : null,
      };
    };
    return {
      flags:
        document.getElementById("flags").getAttribute("aria-checked") ===
        "true",
      sidebar: sw("sidebar"),
      teacherNames: sw("teacherNames"),
      gradebook: sw("gradebook"),
      attendance: sw("attendance"),
    };
  });

const stored = (p) =>
  p.evaluate(
    () =>
      new Promise((r) =>
        chrome.storage.local.get(["gbxHideFlags", "teeSettings"], r),
      ),
  );

/* Tab through the page from the top. Every enabled control must be reached,
   and each must show a focus ring (an outline at least 2px wide). */
async function focusRings(p) {
  await p.evaluate(() => {
    // Move Tab's starting point back to the top of the page.
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute("tabindex");
    window.scrollTo(0, 0);
  });
  const stops = [];
  const noRing = [];
  for (let i = 0; i < 30; i++) {
    await p.keyboard.press("Tab");
    const s = await p.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      return {
        key: e.id || e.textContent.trim().slice(0, 40),
        ring: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2,
      };
    });
    if (!s || stops.includes(s.key)) break;
    stops.push(s.key);
    if (!s.ring) noRing.push(s.key);
  }
  const controls = await p.evaluate(() =>
    [
      ...document.querySelectorAll(
        "a[href], button, input, textarea, select, [tabindex]",
      ),
    ]
      .filter((e) => !e.disabled && !e.hidden && e.tabIndex >= 0)
      .map((e) => e.id || e.textContent.trim().slice(0, 40)),
  );
  const missed = controls.filter((c) => !stops.includes(c));
  return { ok: !noRing.length && !missed.length, stops, noRing, missed };
}

export {
  MENU,
  WELCOME,
  OPTIONS,
  artifacts,
  at,
  results,
  check,
  begin,
  mintKey,
  buildExtension,
  extensionId,
  requests,
  FEEDBACK_URL,
  revocationList,
  outsideToddle,
  launch,
  dayTrouble,
  detailsTrouble,
  feedTrouble,
  open,
  shot,
  setSetting,
  allTab,
  ALEX_GRADE,
  setFlagsConcealed,
  flagLook,
  flagsUntil,
  allConcealed,
  allShown,
  findWelcome,
  prefs,
  stored,
  focusRings,
  revoked,
  setRevoked,
  useRun,
};
