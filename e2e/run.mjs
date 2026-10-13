#!/usr/bin/env node
/**
 * End-to-end: the built extension, loaded into Chromium, driven on the
 * stand-in Toddle (e2e/toddle.mjs). Every check is something a teacher would
 * see or do. Every network request the browser makes is recorded, and the
 * run fails if any goes anywhere but Toddle.
 *
 *   npm run e2e              # needs: npx playwright install chromium
 *   E2E_HEADED=1 npm run e2e # watch it
 *
 * Licensed features need a licence. The production signing key never comes
 * near a test: this builds a copy of the extension whose public key is a
 * throwaway one made here, and activates a key signed with its pair through
 * the real options page.
 *
 * A fresh profile is a fresh install, so a launch also opens the welcome
 * page (background.js); the first section checks it.
 *
 * Screenshots land in e2e/artifacts/.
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
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ADMIN_PATH, API, ORIGIN, PAGES, answer } from "./toddle.mjs";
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
function outsideToddle(list, popupUrl) {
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
            r.from === popupUrl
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

/* ------------------------------ the run ------------------------------ */

const ext = buildExtension();
const id = extensionId(ext);
const { ctx, profile } = await launch(ext);
let failedHard = null;

try {
  /* ---- the welcome page, on a fresh install ---- */
  begin("Welcome page (fresh install)");
  {
    const w = await launch(ext);
    try {
      const wp = await findWelcome(w.ctx);
      check(
        "a fresh install opens the welcome page by itself",
        !!wp && wp.url() === `chrome-extension://${id}/${WELCOME}`,
        wp && wp.url(),
      );
      await wp.waitForFunction(() =>
        /Not licensed/.test(document.getElementById("status").textContent),
      );
      const st = await prefs(wp);
      check(
        "student flags start shown (Show student flags on: concealing is the teacher's choice)",
        st.flags === true,
        st,
      );
      check(
        "without a licence the licensed switches are locked, with the reason in words",
        ["sidebar", "teacherNames", "gradebook", "attendance"].every(
          (k) =>
            st[k].disabled &&
            !st[k].checked &&
            /needs a licence/.test(st[k].lock),
        ),
        st,
      );
      const links = await wp.evaluate(() => ({
        toddle: [...document.querySelectorAll("a")].find(
          (a) => a.textContent.trim() === "Open Toddle",
        )?.href,
        licence: [...document.querySelectorAll("a")].find(
          (a) => a.textContent.trim() === "licence page",
        )?.href,
      }));
      check(
        "Open Toddle goes to Toddle; the licence page stays one link away",
        links.toddle === "https://web.toddleapp.com/" &&
          links.licence === `chrome-extension://${id}/${OPTIONS}`,
        links,
      );
      await wp.waitForTimeout(400);
      await wp.screenshot({
        path: join(artifacts, "welcome-unlicensed.png"),
        fullPage: true,
      });
      const before = await focusRings(wp);
      check(
        "keyboard: every control is reached by Tab, with a visible focus ring",
        before.ok,
        before,
      );

      // Flags, by keyboard, honoured on an open Toddle page at once.
      const alex = '[aria-label="Show profile details for Moyo, Alex"]';
      const a = await w.ctx.newPage();
      await a.goto(ORIGIN + "/platform/1/attendance");
      await a.waitForSelector(alex);
      await a.waitForTimeout(400);
      /* Flags are shown until a teacher conceals them; concealed, Toddle's
         own flags stay on the page. Both directions, against a live Toddle
         page. */
      check(
        "Toddle: flags shown before any change",
        allShown(await flagLook(a)),
        await flagLook(a),
      );
      await wp.focus("#flags");
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Saved\. Showing student flags switched off/.test(
          document.getElementById("saved").textContent,
        ),
      );
      check(
        "Show student flags off: stored as gbxHideFlags true (concealed), and says Saved",
        (await stored(wp)).gbxHideFlags === true,
        await stored(wp),
      );
      const hid = await flagsUntil(a, allConcealed);
      check(
        "…and the open Toddle page conceals its flags (no colour, nothing readable), every one still there",
        hid.ok,
        hid.look,
      );
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Saved\. Showing student flags switched on/.test(
          document.getElementById("saved").textContent,
        ),
      );
      const back = await flagsUntil(a, allShown);
      check(
        "Show student flags on: stored as gbxHideFlags false, and Toddle's flags are shown as Toddle draws them",
        (await stored(wp)).gbxHideFlags === false && back.ok,
        back.look,
      );

      // A licence, on this page; the switches unlock without a reload.
      await wp.fill("#key", mintKey("rudo.teacher@school.example"));
      await wp.click("#activate");
      await wp.waitForFunction(() =>
        /Licensed/.test(document.getElementById("status").textContent),
      );
      const lic = await prefs(wp);
      check(
        "activating here unlocks the sidebar and teacher-name switches, on",
        ["sidebar", "teacherNames", "gradebook", "attendance"].every(
          (k) => !lic[k].disabled && lic[k].checked && lic[k].lock === null,
        ),
        lic,
      );
      check(
        "…and says so",
        /Activated/.test(await wp.textContent("#message")),
        await wp.textContent("#message"),
      );
      await wp.waitForTimeout(400);
      await wp.screenshot({
        path: join(artifacts, "welcome-licensed.png"),
        fullPage: true,
      });
      await wp.emulateMedia({ colorScheme: "dark" });
      await wp.waitForTimeout(400);
      await wp.screenshot({
        path: join(artifacts, "welcome-licensed-dark.png"),
        fullPage: true,
      });
      await wp.emulateMedia({ colorScheme: "light" });
      const after = await focusRings(wp);
      check(
        "keyboard, licensed: every control, the unlocked switches too, has a focus ring",
        after.ok && after.stops.includes("sidebar"),
        after,
      );

      // Teacher names off, then on: the home page follows.
      const h = await w.ctx.newPage();
      await h.goto(ORIGIN + "/platform/1/courses");
      await h.waitForSelector(".tee-primary-teacher", { timeout: 8000 });
      await wp.focus("#teacherNames");
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Primary teacher names switched off/.test(
          document.getElementById("saved").textContent,
        ),
      );
      await h.reload();
      await h.waitForSelector('[data-test-id="course-feed-table-class-7001"]');
      await h.waitForTimeout(1200);
      const offNames = await stored(wp);
      check(
        "Primary teacher names off: stored, and the home page shows none",
        offNames.teeSettings?.teacherNames === false &&
          (await h.$$(".tee-primary-teacher")).length === 0,
        offNames,
      );
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Primary teacher names switched on/.test(
          document.getElementById("saved").textContent,
        ),
      );
      await h.reload();
      check(
        "Primary teacher names on again: the home page shows them",
        await h
          .waitForSelector(".tee-primary-teacher", { timeout: 8000 })
          .then(() => true)
          .catch(() => false),
      );

      // The sidebar off, then on.
      await wp.focus("#sidebar");
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Student sidebar switched off/.test(
          document.getElementById("saved").textContent,
        ),
      );
      await a.reload();
      await a.waitForSelector(alex);
      await a.waitForTimeout(600);
      await a.click(alex);
      await a.waitForTimeout(800);
      const offSidebar = await stored(wp);
      check(
        "Student sidebar off: stored, and a name click opens no sidebar",
        offSidebar.teeSettings?.sidebar === false &&
          !(await a.$(".tee-sb-details")),
        offSidebar,
      );
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Student sidebar switched on/.test(
          document.getElementById("saved").textContent,
        ),
      );
      await a.reload();
      await a.waitForSelector(alex);
      await a.waitForTimeout(600);
      await a.click(alex);
      check(
        "Student sidebar on again: a name click opens it",
        await a
          .waitForSelector(".tee-sb-details .tee-sb-section", {
            timeout: 5000,
          })
          .then(() => true)
          .catch(() => false),
      );
      await a.close();
      await h.close();
    } finally {
      await w.ctx.close();
      rmSync(w.profile, { recursive: true, force: true });
    }
  }

  /* ---- licence, through the real options page ---- */
  begin("Licence (options page)");
  {
    const p = await ctx.newPage();
    await p.goto(`chrome-extension://${id}/${OPTIONS}`);
    await p.fill("#key", mintKey("tari.teacher@school.example"));
    await p.click("#activate");
    await p.waitForFunction(() =>
      /Licensed/.test(document.getElementById("status").textContent),
    );
    check("a test key activates", true);
    await p.close();
  }

  /* ---- toolbar menu ---- */
  begin("Toolbar menu");
  {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 400, height: 600 });
    await p.goto(`chrome-extension://${id}/${MENU}`);
    await p.waitForFunction(
      () =>
        document.getElementById("licence-text").textContent !==
        "Checking your licence…",
    );
    const s = await p.evaluate(() => ({
      version: document.getElementById("version").textContent,
      licence: document.getElementById("licence-text").textContent,
      flagsShown:
        document.getElementById("flags").getAttribute("aria-checked") ===
        "true",
      flagsName:
        document.getElementById("flags-name")?.textContent ===
        "Show student flags",
      sidebar:
        document.getElementById("sidebar").getAttribute("aria-checked") ===
        "true",
      sidebarLocked: document.getElementById("sidebar").disabled,
      icon: document.querySelector(".app-icon")?.getAttribute("src"),
    }));
    check(
      "shows the version",
      /Version \d+\.\d+\.\d+/.test(s.version),
      s.version,
    );
    /* The version opens its own changelog section, at its own tag. The tab
       is caught before it opens: a page the teacher reads, not a request
       the extension makes (and not one the network audit should see). */
    const changelogTab = await p.evaluate(
      () =>
        new Promise((resolve) => {
          chrome.tabs.create = (o) => resolve(o.url);
          window.close = () => {};
          document.getElementById("version").click();
        }),
    );
    const v = s.version.replace("Version ", "");
    check(
      "the version opens that version's release notes",
      changelogTab ===
        `https://learning.nyuchi.com/toddle-enhancement-extension/releases#v${v}`,
      changelogTab,
    );
    const helpTab = await p.evaluate(
      () =>
        new Promise((resolve) => {
          chrome.tabs.create = (o) => resolve(o.url);
          window.close = () => {};
          document.getElementById("help").click();
        }),
    );
    check(
      "Help opens the help centre's how-to collection",
      helpTab ===
        "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension",
      helpTab,
    );
    check("shows the licence", /Individual licence/.test(s.licence), s.licence);
    check(
      "Show student flags: on by default (concealing them is the teacher's choice)",
      s.flagsShown === true && s.flagsName === true,
      s,
    );
    check(
      "licensed switches are on and unlocked",
      s.sidebar && !s.sidebarLocked,
      s,
    );
    check(
      "uses the extension's own icon",
      s.icon === "/icons/icon128.png",
      s.icon,
    );
    /* Chrome caps a popup at 600px and scrolls its window past that (the
       test window is that size). The menu is 400px, nothing in it is wider,
       and the sticky footer stays in view: at the top, and with a switch
       scrolled into view clear of it. Then a fresh page, so the keyboard
       checks below start from the top. */
    const size = await p.evaluate(() => {
      const b = document.body;
      const last = document.getElementById("attendance-row");
      const foot = document.querySelector("footer");
      const inView = () => foot.getBoundingClientRect().bottom <= 600;
      const top = inView();
      /* From the top, the first switch row the footer covers, brought into
         view the least distance (as focus does): it must land clear of the
         footer, not under it. Not the last row, which the page's end clears
         anyway. There must be one: the licensed menu is taller than 600px,
         and a menu that no longer is should say so here. */
      const rows = [
        ...document.querySelectorAll("[data-slot=menu-switch-row]"),
      ];
      const covered = rows.find(
        (r) =>
          r !== last &&
          r.getBoundingClientRect().bottom > foot.getBoundingClientRect().top,
      );
      covered?.scrollIntoView({ block: "nearest" });
      const out = {
        width: b.offsetWidth,
        sideways: b.scrollWidth - b.offsetWidth,
        footer: top && inView(),
        row: covered?.id,
        clear:
          !!covered &&
          covered.getBoundingClientRect().bottom <=
            foot.getBoundingClientRect().top,
      };
      return out;
    });
    check(
      "fits a toolbar menu (400px wide, nothing wider, footer in view in Chrome's 600px, a switch scrolled into view clear of it)",
      size.width === 400 && size.sideways === 0 && size.footer && size.clear,
      size,
    );
    await p.reload();
    await p.waitForFunction(
      () =>
        document.getElementById("licence-text").textContent !==
        "Checking your licence…",
    );
    await p.waitForTimeout(400);
    await p.screenshot({ path: join(artifacts, "popup.png"), fullPage: true });

    /* Keyboard: every control in order, each with a visible focus ring. */
    const tabThrough = async (n) => {
      const seen = [];
      for (let i = 0; i < n; i++) {
        await p.keyboard.press("Tab");
        seen.push(
          await p.evaluate(() => {
            const el = document.activeElement;
            const cs = getComputedStyle(el);
            return {
              id: el.id,
              ring:
                el.matches(":focus-visible") &&
                cs.outlineStyle !== "none" &&
                parseFloat(cs.outlineWidth) >= 2,
            };
          }),
        );
      }
      return seen;
    };
    /* Twelve stops with an individual licence (this run's): the licence,
       the upgrade to the school's, the master switch, the switches grouped
       by where they work on Toddle (across Toddle, home page, gradebook,
       attendance dashboard), then feedback, help and the version (its
       changelog). */
    const menuOrder = await tabThrough(12);
    check(
      "every menu control is reachable by Tab, in reading order",
      menuOrder.map((x) => x.id).join(",") ===
        "licence-link,upgrade-link,enabled,flags,sidebar,myClasses,teacherNames,gradebook,attendance,feedback,help,version",
      menuOrder,
    );
    check(
      "every menu control shows a focus ring",
      menuOrder.every((x) => x.ring),
      menuOrder,
    );
    const names = await p.evaluate(() =>
      [
        "enabled",
        "flags",
        "sidebar",
        "myClasses",
        "teacherNames",
        "gradebook",
        "attendance",
      ].map((id) => {
        const el = document.getElementById(id);
        return [
          el.getAttribute("role"),
          el.labels.length > 0 &&
            !!document.getElementById(el.getAttribute("aria-labelledby"))
              ?.textContent,
        ];
      }),
    );
    check(
      "every switch is a labelled role=switch",
      names.every(([role, named]) => role === "switch" && named),
      names,
    );

    /* The switches save at once, and the master switch decides for the
       rest: off, every other switch is inert, flags included. */
    const isOn = (sel) =>
      p.$eval(sel, (e) => e.getAttribute("aria-checked") === "true");
    await p.click("#myClasses");
    await p.waitForTimeout(100);
    const afterMine = await stored(p);
    await p.click("#flags");
    await p.waitForTimeout(100);
    const afterFlags = await stored(p);
    check(
      "a switch saves at once: My classes off, then flags concealed (Show student flags off)",
      afterMine.teeSettings?.myClasses === false &&
        afterFlags.gbxHideFlags === true &&
        !(await isOn("#myClasses")) &&
        !(await isOn("#flags")),
      { afterMine, afterFlags },
    );
    await p.click("#myClasses");
    await p.click("#flags");
    await p.click("#enabled");
    await p.waitForTimeout(100);
    const masterOff = {
      stored: await stored(p),
      inert: await p.evaluate(() =>
        [
          "flags",
          "myClasses",
          "sidebar",
          "teacherNames",
          "gradebook",
          "attendance",
        ].map((k) => document.getElementById(k).disabled),
      ),
    };
    check(
      "the master switch off: stored, and every other switch is inert",
      masterOff.stored.teeSettings?.enabled === false &&
        masterOff.inert.every(Boolean),
      masterOff,
    );
    await p.click("#enabled");
    await p.waitForTimeout(100);
    const back = await stored(p);
    check(
      "…and on again, every switch as it was",
      back.teeSettings?.enabled === true &&
        back.teeSettings?.myClasses === true &&
        back.gbxHideFlags === false &&
        (await isOn("#sidebar")) &&
        (await isOn("#flags")),
      back,
    );

    /* The feedback view: opens with focus on its heading, Back returns it. */
    await p.focus("#feedback");
    await p.keyboard.press("Enter");
    const opened = await p.evaluate(() => ({
      menu: document.getElementById("menu-view").hidden,
      form: !document.getElementById("feedback-view").hidden,
      focus: document.activeElement.id,
    }));
    check(
      "Send feedback opens the form in the menu, focus on its heading",
      opened.menu && opened.form && opened.focus === "fb-title",
      opened,
    );
    const formHeight = await p.evaluate(() =>
      Math.ceil(document.body.getBoundingClientRect().height),
    );
    check("the form fits under 600px", formHeight <= 600, formHeight);
    const formOrder = await tabThrough(4);
    await p.focus("#fb-title");
    await p.keyboard.press("Shift+Tab"); // Back sits above the heading
    formOrder.push(
      await p.evaluate(() => ({
        id: document.activeElement.id,
        ring:
          document.activeElement.matches(":focus-visible") &&
          getComputedStyle(document.activeElement).outlineStyle !== "none",
      })),
    );
    check(
      "every form control is reachable by keyboard, with a focus ring",
      formOrder.map((x) => x.id).join(",") ===
        "fb-topic,fb-message,fb-email,fb-send,back" &&
        formOrder.every((x) => x.ring),
      formOrder,
    );
    await p.keyboard.press("Enter"); // on Back
    check(
      "Back returns to the menu, focus on Send feedback",
      await p.evaluate(
        () =>
          !document.getElementById("menu-view").hidden &&
          document.activeElement.id === "feedback",
      ),
    );

    /* Sending: Formspree is answered here, and what was sent is recorded. */
    const posts = [];
    await ctx.route("https://formspree.io/**", (route) => {
      const r = route.request();
      posts.push({
        url: r.url(),
        method: r.method(),
        accept: r.headers()["accept"],
        body: r.postData() || "",
      });
      return route.fulfill({
        status: 200,
        headers: {
          "access-control-allow-origin": "*",
          "content-type": "application/json",
        },
        body: JSON.stringify({ next: "/thanks", ok: true }),
      });
    });
    await p.click("#feedback");
    await p.click("#fb-send");
    const invalid = await p.evaluate(() => ({
      error: document.getElementById("fb-message-error").textContent,
      shown: !document.getElementById("fb-message-error").hidden,
      focus: document.activeElement.id,
    }));
    check(
      "an empty message is not sent, and says why beside the field",
      invalid.shown && invalid.focus === "fb-message" && posts.length === 0,
      invalid,
    );
    await p.selectOption("#fb-topic", "An idea for the extension");
    await p.fill("#fb-message", "The sidebar saves me a lot of clicks.");
    check(
      "the error clears once the field is being fixed",
      await p.evaluate(
        () =>
          document.getElementById("fb-message-error").hidden &&
          !document.getElementById("fb-message").hasAttribute("aria-invalid"),
      ),
    );
    await p.waitForTimeout(400);
    await p.screenshot({
      path: join(artifacts, "popup-feedback.png"),
      fullPage: true,
    });
    await p.click("#fb-send");
    await p.waitForSelector("#fb-thanks:not([hidden])", { timeout: 5000 });
    const thanks = await p.evaluate(() => ({
      status: document.getElementById("fb-status").textContent,
      focus: document.activeElement.id,
    }));
    check(
      "a sent form shows the thank-you, announced, with focus on it",
      /Thank you/.test(thanks.status) && thanks.focus === "fb-thanks-title",
      thanks,
    );
    const fields = posts.map((x) =>
      Object.fromEntries(
        [...x.body.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n--/g)].map(
          (m) => [m[1], m[2]],
        ),
      ),
    );
    const version = s.version.replace("Version ", "");
    check(
      "one POST to the feedback form, asking for JSON",
      posts.length === 1 &&
        posts[0].url === FEEDBACK_URL &&
        posts[0].method === "POST" &&
        posts[0].accept === "application/json",
      posts.map((x) => ({ url: x.url, method: x.method, accept: x.accept })),
    );
    check(
      "it sent only what was typed, plus the version",
      JSON.stringify(fields[0]) ===
        JSON.stringify({
          _subject: "Nyuchi Learning feedback",
          topic: "An idea for the extension",
          message: "The sidebar saves me a lot of clicks.",
          version,
        }),
      fields,
    );
    await p.waitForTimeout(400);
    await p.screenshot({
      path: join(artifacts, "popup-feedback-sent.png"),
      fullPage: true,
    });
    await p.click("#fb-done");
    check(
      "Back to the menu after sending returns focus to Send feedback",
      await p.evaluate(() => document.activeElement.id === "feedback"),
    );
    await ctx.unroute("https://formspree.io/**");

    await p.emulateMedia({ colorScheme: "dark" });
    await p.waitForTimeout(400);
    await p.screenshot({
      path: join(artifacts, "popup-dark.png"),
      fullPage: true,
    });
    await p.click("#feedback");
    await p.waitForTimeout(400);
    await p.screenshot({
      path: join(artifacts, "popup-feedback-dark.png"),
      fullPage: true,
    });
    await p.close();
  }

  /* ---- the flags switch in Toddle's top bar (rebuilt: React, in a shadow root) ---- */
  begin("Flags switch in Toddle's top bar");
  {
    /* what is stored, read where chrome.storage is: an extension page */
    const storedNow = async () => {
      const sp = await ctx.newPage();
      await sp.goto(`chrome-extension://${id}/${MENU}`);
      const r = await stored(sp);
      await sp.close();
      return r;
    };
    const p = await ctx.newPage();
    await p.goto(ORIGIN + "/platform/1/attendance");
    await p.waitForSelector('[data-tee-feature="flags"]', { timeout: 8000 });
    await p.waitForSelector("#gbx-flags-toggle", { timeout: 8000 });
    const at = await p.evaluate(() => {
      const host = document.querySelector('[data-tee-feature="flags"]');
      const b = document.getElementById("gbx-flags-toggle");
      const r = b.getBoundingClientRect();
      const help = host.nextElementSibling;
      const hr = help.getBoundingClientRect();
      const g = b.querySelector("svg").getBoundingClientRect();
      const hg = help.querySelector("svg").getBoundingClientRect();
      return {
        before: help?.getAttribute("aria-label"),
        inShadow: b.getRootNode() !== document,
        size: `${Math.round(r.width)}x${Math.round(r.height)}`,
        toddleSize: `${Math.round(hr.width)}x${Math.round(hr.height)}`,
        glyph: Math.round(g.width),
        toddleGlyph: Math.round(hg.width),
        label: b.getAttribute("aria-label"),
        pressed: b.getAttribute("aria-pressed"),
        colour: getComputedStyle(b).color,
        toddles: getComputedStyle(help.querySelector("svg")).color,
        /* nothing of Toddle's sits over the switch: a click reaches it */
        onTop: (() => {
          const top = document.elementFromPoint(
            r.x + r.width / 2,
            r.y + r.height / 2,
          );
          return top === host;
        })(),
      };
    });
    check(
      "the switch sits just before Toddle's help button, in its own shadow root, the same size, icon size and colour as Toddle's own, with nothing over it",
      at.before === "Learn and inspire" &&
        at.inShadow &&
        at.size === at.toddleSize &&
        at.size === "40x40" &&
        at.glyph === at.toddleGlyph &&
        at.onTop &&
        at.label === "Show student flags" &&
        at.pressed === "true" &&
        /* in the colour Toddle draws its own header icons */
        at.colour === at.toddles,
      at,
    );
    await p.waitForSelector(".StudentAlerts__container___t");
    check(
      "flags shown to begin with, and nothing of ours on them: no style, no mark, no class, no eye",
      allShown(await flagLook(p)) &&
        (await p.evaluate(
          () =>
            !document.documentElement.classList.contains("tee-conceal-flags") &&
            !document.getElementById("tee-flags-conceal-style") &&
            !document.getElementById("tee-flags-reveal-style") &&
            !document.querySelector("[data-tee-flags]") &&
            !document.querySelector(".tee-sb-popover-eye") &&
            ![...document.styleSheets].some((s) => {
              try {
                return [...s.cssRules].some(
                  (r) =>
                    /StudentAlert/.test(r.selectorText || "") &&
                    r.style?.display === "none",
                );
              } catch {
                return false;
              }
            }),
        )),
      await flagLook(p),
    );
    await p.click("#gbx-flags-toggle");
    const hid = await flagsUntil(p, allConcealed);
    check(
      "a click conceals flags on the page at once (still there, nothing reflowed), says not pressed, and is stored",
      hid.ok &&
        (await p.getAttribute("#gbx-flags-toggle", "aria-pressed")) ===
          "false" &&
        (await storedNow()).gbxHideFlags === true,
      { look: hid.look, stored: await storedNow() },
    );
    /* No colour while concealed: the filter takes every hue out (grayscale,
       then contrast(0) flattens it to one grey), blurs it, and it is
       faint; no rule of ours hides or resizes it. */
    const style = await p.$eval(".StudentAlerts__container___t", (e) => {
      const cs = getComputedStyle(e);
      return {
        filter: cs.filter,
        opacity: cs.opacity,
        pointer: cs.pointerEvents,
        display: cs.display,
        size: e.getBoundingClientRect().width > 0,
      };
    });
    check(
      "🔍 concealed shows no colour: grayscale(1) contrast(0) blur(8px), opacity 0.35, nothing to point at",
      style.filter === "grayscale(1) contrast(0) blur(8px)" &&
        Number(style.opacity) === 0.35 &&
        style.pointer === "none" &&
        style.display !== "none" &&
        style.size,
      style,
    );
    /* nothing on the page brings a concealed flag back: a pointer resting
       on it, focus, or a click */
    await p.hover(".StudentAlerts__container___t", { force: true });
    await p.waitForTimeout(900);
    const rested = await flagLook(p);
    await p.mouse.click(
      ...(await p.$eval(".StudentAlerts__container___t", (e) => {
        const r = e.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })),
    );
    await p.mouse.move(640, 700);
    await p.waitForTimeout(300);
    const clicked = await flagLook(p);
    /* the keyboard: a concealed flag is inert, so it cannot be focused,
       tabbed to or pressed (Toddle's own detail on it never opens) */
    const keyboard = await p.$eval(".StudentAlerts__container___t", (e) => {
      e.tabIndex = 0;
      e.focus();
      return {
        inert: getComputedStyle(e).interactivity,
        focused: document.activeElement === e,
      };
    });
    await p.waitForTimeout(300);
    const focused = await flagLook(p);
    check(
      "🔍 concealed: no hover, focus or click reveal; every flag stays concealed",
      allConcealed(rested) && allConcealed(clicked) && allConcealed(focused),
      { rested, clicked, focused },
    );
    check(
      "🔍 concealed flags are inert: out of reach of Tab, Enter and Space",
      keyboard.inert === "inert" && !keyboard.focused,
      keyboard,
    );
    await p.focus("#gbx-flags-toggle");
    await p.keyboard.press("Enter");
    const shownAgain = await flagsUntil(p, allShown);
    const ring = await p.evaluate(() => {
      const b = document.getElementById("gbx-flags-toggle");
      const cs = getComputedStyle(b);
      return (
        b.matches(":focus-visible") &&
        cs.outlineStyle === "solid" &&
        parseFloat(cs.outlineWidth) >= 2
      );
    });
    check(
      "by keyboard too, with Toddle's focus ring: shown again, as Toddle draws them, and stored",
      shownAgain.ok &&
        ring &&
        !(await p.evaluate(() =>
          document.documentElement.classList.contains("tee-conceal-flags"),
        )) &&
        (await storedNow()).gbxHideFlags === false,
      { ring, look: shownAgain.look },
    );
    await setSetting("enabled", false);
    const gone = await p
      .waitForFunction(
        () => !document.querySelector('[data-tee-feature="flags"]'),
        null,
        { timeout: 4000 },
      )
      .then(() => true)
      .catch(() => false);
    check("the extension off: no switch in Toddle's header at all", gone);
    await setSetting("enabled", true);
    check(
      "on again: the switch returns",
      await p
        .waitForSelector("#gbx-flags-toggle", { timeout: 4000 })
        .then(() => true)
        .catch(() => false),
    );
    await p.waitForTimeout(300);
    await p.screenshot({
      path: join(artifacts, "flags-switch.png"),
      clip: { x: 0, y: 0, width: 1280, height: 48 },
    });
    await p.close();
  }

  /* ---- home page ---- */
  begin("Home page: teacher names and My classes");
  {
    /* DIAGNOSTIC (temporary): long tasks on the page's main thread (the
       extension's isolated world runs there too) and the feed requests */
    const p = await ctx.newPage();
    await p.addInitScript(() => {
      window.__diag = [];
      try {
        new PerformanceObserver((l) => {
          for (const e of l.getEntries())
            window.__diag.push(["long", e.startTime | 0, e.duration | 0]);
        }).observe({ type: "longtask", buffered: true });
        new PerformanceObserver((l) => {
          for (const e of l.getEntries())
            if (!/\.(js|css|png|svg)/.test(e.name))
              window.__diag.push([
                "res",
                e.startTime | 0,
                e.duration | 0,
                e.name.slice(-40),
              ]);
        }).observe({ type: "resource", buffered: true });
      } catch {
        /* diagnostics only */
      }
    });
    await p.goto(ORIGIN + "/platform/1/courses");
    await p.waitForSelector('[data-test-id="course-feed-table-class-7001"]');
    await p.waitForSelector(".tee-primary-teacher");
    const names = await p.evaluate(() =>
      Object.fromEntries(
        [
          ...document.querySelectorAll(
            '[data-test-id^="course-feed-table-class-"]',
          ),
        ].map((e) => [
          e.querySelector(".text-body").firstChild.textContent,
          /* in the extension's shadow root (open in this build only) */
          e
            .querySelector('[data-tee-feature="teacher-names"]')
            ?.shadowRoot?.querySelector(".tee-primary-teacher")?.textContent ||
            "",
        ]),
      ),
    );
    check(
      "Biology 1 shows its ticked primary (Sam Price), not the first listed (Ada Huang)",
      names["Biology 1"] === "Sam Price",
      names,
    );
    check(
      "a class with no primary set shows no name",
      names["Physics 1"] === "",
      names,
    );

    await p.click("#filterBtn");
    const ours = '[data-test-id="tee-courseView-MY_CLASSES-radio-button"]';
    await p.waitForSelector(ours);
    check(
      "the filter offers My classes after All courses and My courses",
      (
        await p.$$eval("[role=radiogroup] label", (l) =>
          l.map((x) => x.textContent.trim()),
        )
      ).join("|") === "All courses|My courses|My classes",
    );
    await p.click(ours);
    await p.waitForTimeout(100); // the extension sets the radios on the next tick
    const radios = await p.$$eval("[role=radiogroup] input", (l) =>
      l.map((i) => i.checked),
    );
    check(
      "choosing My classes shows only it selected",
      JSON.stringify(radios) === "[false,false,true]",
      radios,
    );
    await shot(p, "home-filter-my-classes");
    const before = await p.evaluate(() => window.__loads);
    await p.click("#apply");
    await p
      .waitForFunction((n) => window.__loads > n, before, { timeout: 5000 })
      .catch(() => {});
    await p.waitForTimeout(300);
    const shown = await p.$$eval(
      '[data-test-id^="course-feed-table-class-"] .text-body',
      (l) => l.map((x) => x.firstChild.textContent),
    );
    check(
      "My classes keeps only the classes you teach (any role, not only primary)",
      JSON.stringify(shown) === JSON.stringify(["Biology 2", "Chemistry 1"]),
      shown,
    );
    check(
      "a My classes tag sits by the heading",
      await p.isVisible(".tee-view-badge"),
    );
    await shot(p, "home-my-classes");

    // 🔍 back to Toddle's own options
    await p.click("#filterBtn");
    await p.click(
      '[data-test-id="learningCoursesList-FilterHeader-courseView-MY_COURSES-radio-button"]',
    );
    await p.click("#apply");
    await p.waitForTimeout(500);
    const mine = await p.$$eval(
      '[data-test-id^="course-feed-table-class-"] .text-body',
      (l) => l.map((x) => x.firstChild.textContent),
    );
    check(
      "🔍 Toddle's My courses still works, and turns My classes off",
      JSON.stringify(mine) === '["Chemistry 1"]' &&
        !(await p.isVisible(".tee-view-badge")),
      mine,
    );
    await p.click("#filterBtn");
    await p.click(
      '[data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"]',
    );
    const diagApply = Date.now();
    const diagApplyAt = await p.evaluate(() => performance.now() | 0);
    await p.click("#apply");
    await p.waitForTimeout(500);
    const diagRows = (await p.$$('[data-test-id^="course-feed-table-class-"]'))
      .length;
    check(
      "🔍 All courses shows all four classes again",
      diagRows === 4,
      diagRows,
    );
    {
      let n = diagRows;
      while (n !== 4 && Date.now() - diagApply < 8000) {
        await p.waitForTimeout(25);
        n = (await p.$$('[data-test-id^="course-feed-table-class-"]')).length;
      }
      console.log(
        `    DIAG all-courses rows ${diagRows} at 500ms; ${n} after ${Date.now() - diagApply}ms; loads ${await p.evaluate(() => window.__loads)}`,
      );
      console.log(
        `    DIAG apply at ${diagApplyAt}ms`,
        JSON.stringify(await p.evaluate(() => window.__diag)),
      );
    }
    // 🔍 choose My classes, then cancel: nothing changes
    await p.click("#filterBtn");
    await p.click(ours);
    await p.click("#cancel");
    await p.waitForTimeout(400);
    check(
      "🔍 My classes then Cancel changes nothing",
      (await p.$$('[data-test-id^="course-feed-table-class-"]')).length === 4 &&
        !(await p.isVisible(".tee-view-badge")),
    );
    /* Switching My classes on and off, on a slow Toddle: the first page
       Toddle sent moments ago is used again, so the list changes at once
       and Toddle is not asked again. */
    feedTrouble.slow = 4000;
    const askedBefore = feedTrouble.asked;
    const timeTo = async (n) => {
      const t0 = Date.now();
      await p
        .waitForFunction(
          (k) =>
            document.querySelectorAll(
              '[data-test-id^="course-feed-table-class-"]',
            ).length === k,
          n,
          { timeout: 6000 },
        )
        .catch(() => {});
      return Date.now() - t0;
    };
    await p.click("#filterBtn");
    await p.click(ours);
    await p.click("#apply");
    const onIn = await timeTo(2);
    await p.waitForSelector("#popup", { state: "hidden" });
    await p.click("#filterBtn");
    await p.click(
      '[data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"]',
    );
    await p.click("#apply");
    const offIn = await timeTo(4);
    await p.waitForSelector("#popup", { state: "hidden" });
    feedTrouble.slow = 0;
    check(
      "My classes on and off again takes effect at once on a slow Toddle, without asking Toddle again",
      onIn < 1500 && offIn < 1500 && feedTrouble.asked === askedBefore,
      { onIn, offIn, asked: feedTrouble.asked - askedBefore },
    );
    await p.waitForTimeout(300);
    check(
      "…and the tag goes once the list is back in full",
      !(await p.isVisible(".tee-view-badge")),
    );
    await shot(p, "home-teacher-names");

    // 🔍 every switch, in a row, takes effect on Apply: no reload, the
    // popup closes, one radio shown chosen.
    let navigations = 0;
    p.on("framenavigated", (f) => {
      if (f === p.mainFrame()) navigations++;
    });
    const listed = () =>
      p.$$eval('[data-test-id^="course-feed-table-class-"] .text-body', (l) =>
        l.map((x) => x.firstChild.textContent),
      );
    const RADIO = {
      all: '[data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"]',
      mine: '[data-test-id="learningCoursesList-FilterHeader-courseView-MY_COURSES-radio-button"]',
      classes: ours,
    };
    const WANT = {
      all: ["Biology 1", "Biology 2", "Physics 1", "Chemistry 1"],
      mine: ["Chemistry 1"],
      classes: ["Biology 2", "Chemistry 1"],
    };
    const steps = [];
    for (const step of ["all", "classes", "mine", "all", "classes"]) {
      await p.click("#filterBtn");
      await p.waitForSelector(ours);
      await p.click(RADIO[step]);
      await p.waitForTimeout(100);
      const checked = await p.$$eval("[role=radiogroup] input", (l) =>
        l.map((i) => i.checked),
      );
      await p.click("#apply");
      await p
        .waitForFunction(
          (want) =>
            JSON.stringify(
              [
                ...document.querySelectorAll(
                  '[data-test-id^="course-feed-table-class-"] .text-body',
                ),
              ].map((x) => x.firstChild.textContent),
            ) === JSON.stringify(want),
          WANT[step],
          { timeout: 3000 },
        )
        .catch(() => {});
      await p.waitForTimeout(400);
      steps.push({
        step,
        checked: checked.filter(Boolean).length,
        list: await listed(),
        popupClosed: !(await p.isVisible("#popup")),
        badge: await p.isVisible(".tee-view-badge"),
      });
    }
    check(
      "🔍 All → My classes → My courses → All → My classes: each Apply shows the right list, closes the popup, one radio chosen, the tag in step, no reload",
      steps.every(
        (s) =>
          s.checked === 1 &&
          JSON.stringify(s.list) === JSON.stringify(WANT[s.step]) &&
          s.popupClosed &&
          s.badge === (s.step === "classes"),
      ) && navigations === 0,
      { steps, navigations },
    );

    /* A page script's clicks are not a person's: a scripted click on
       Toddle's All courses, then on Apply, leaves My classes as it was. */
    await p.click("#filterBtn");
    await p.waitForSelector(ours);
    const loadsBefore = await p.evaluate(() => window.__loads);
    await p.evaluate(() => {
      document
        .querySelector(
          '[data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"]',
        )
        .click();
      document
        .querySelector(
          '[data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"] input',
        )
        .click();
    });
    await p.waitForTimeout(200);
    /* ours still shown chosen: the scripted clicks did not take it off */
    const oursChecked = await p.$eval(`${ours} input`, (i) => i.checked);
    const scripted = await p.evaluate(() => {
      document.getElementById("apply").click();
      return document.getElementById("popup").hidden;
    });
    await p.waitForTimeout(800);
    const afterScripted = {
      oursChecked,
      popupClosedByToddle: scripted,
      stored: await p.evaluate(() => localStorage.getItem("tee-course-view")),
      badge: await p.isVisible(".tee-view-badge"),
      list: await listed(),
      loads: (await p.evaluate(() => window.__loads)) - loadsBefore,
    };
    check(
      "🔍 a page script's clicks on Toddle's radio and on Apply change nothing of My classes: still chosen, tagged, the list as it was, not loaded again",
      afterScripted.oursChecked &&
        afterScripted.popupClosedByToddle &&
        afterScripted.stored === "MY_CLASSES" &&
        afterScripted.badge &&
        JSON.stringify(afterScripted.list) === JSON.stringify(WANT.classes) &&
        afterScripted.loads === 0,
      afterScripted,
    );

    /* What a page script can see of it: the extension's hosts, never what
       is in them (closed shadow roots in what ships); no secret left on
       the page; and no answer to a port it offers or a connection it
       forges. */
    const seen = await p.evaluate(() => ({
      hosts: [
        ...document.querySelectorAll(
          '[data-tee-feature="teacher-names"], [data-tee-feature="my-classes"]',
        ),
      ].length,
      rowText: [
        ...document.querySelectorAll(
          '[data-test-id^="course-feed-table-class-"]',
        ),
      ]
        .map((r) => r.textContent)
        .join("|"),
      headingText: document.querySelector("h6").textContent,
      secret: document.documentElement.getAttribute("data-tee-hn"),
    }));
    check(
      "🔍 the names and the tag are the extension's own: Toddle's rows and heading carry none of their text",
      seen.hosts >= 2 &&
        !/Sam Price|Ian Page/.test(seen.rowText) &&
        seen.headingText.trim() === "Courses and classes" &&
        seen.secret === null,
      seen,
    );
    const forged = await p.evaluate(
      () =>
        new Promise((res) => {
          const heard = [];
          /* a port of its own, offered the way the bridge offers one */
          const a = new MessageChannel();
          a.port1.onmessage = (e) => heard.push(e.data);
          window.dispatchEvent(
            new MessageEvent("tee-home-port", { ports: [a.port2] }),
          );
          /* and the old connect message, in case anything still answers */
          const b = new MessageChannel();
          b.port1.onmessage = (e) => heard.push(e.data);
          window.postMessage(
            { source: "TEE_HOME", type: "connect", nonce: "0".repeat(32) },
            location.origin,
            [b.port2],
          );
          setTimeout(() => res(heard), 1500);
        }),
    );
    check(
      "🔍 a page script that offers the home page half a port of its own, or forges the old connect message, is told nothing",
      Array.isArray(forged) && forged.length === 0,
      forged,
    );

    /* A page script listening on the window from early on: a message
       listener and a listener for the bridge's hand-over event, installed
       by an init script. `now`: at once, when Chromium runs init scripts,
       which is before the extension's document_start scripts (as a
       same-origin opener could be: the accepted limit, SECURITY.md "The
       honest limit"). Otherwise as soon as the parser is past <html>, as
       Toddle's own scripts and anything they load are: the first version
       of the rebuilt home page posted its port on the window at
       document_idle, where such a listener took it. */
    const listenEarly = async (now) => {
      const q = await ctx.newPage();
      await q.addInitScript((now) => {
        const early = { ports: 0, messages: [], heard: [] };
        window.__early = early;
        const take = (e) => {
          for (const port of e.ports || []) {
            early.ports++;
            port.onmessage = (m) => early.heard.push(m.data);
          }
        };
        const listen = () => {
          window.addEventListener(
            "message",
            (e) => {
              early.messages.push(e.data);
              take(e);
            },
            true,
          );
          window.addEventListener("tee-home-port", take, true);
        };
        if (now) return listen();
        const mo = new MutationObserver(() => {
          if (!document.head && !document.body) return;
          mo.disconnect();
          listen();
        });
        mo.observe(document, { childList: true, subtree: true });
      }, now);
      await q.goto(`${ORIGIN}/platform/1/courses`);
      await q.waitForSelector(".tee-primary-teacher");
      await q.waitForTimeout(800);
      const early = await q.evaluate(() => ({
        ports: window.__early.ports,
        heard: window.__early.heard.length,
        state: window.__early.messages.filter(
          (d) =>
            d &&
            typeof d === "object" &&
            (d.type === "state" || d.source === "TEE_HOME" || "teachers" in d),
        ).length,
      }));
      const drawn = await q.$$eval(
        '[data-test-id^="course-feed-table-class-"]',
        (l) =>
          l.map(
            (r) =>
              r
                .querySelector('[data-tee-feature="teacher-names"]')
                ?.shadowRoot?.querySelector(".tee-primary-teacher")
                ?.textContent || "",
          ),
      );
      await q.close();
      return { ...early, drawn };
    };
    const later = await listenEarly(false);
    check(
      "🔍 a page listener installed by an init script (message and hand-over listeners, from the page's first parse) is handed no port and hears no state, and the names still draw",
      later.ports === 0 &&
        later.heard === 0 &&
        later.state === 0 &&
        later.drawn.length >= 2 &&
        later.drawn.every(Boolean),
      later,
    );
    const first = await listenEarly(true);
    check(
      "🔍 the accepted limit, pinned: one installed before the extension's own document_start scripts is offered the port too, yet hears no state on the window, and the names still draw right",
      first.ports === 1 &&
        first.state === 0 &&
        JSON.stringify(first.drawn) === JSON.stringify(later.drawn),
      first,
    );

    /* Each switch answers for its own feature, the master for both, at once
       and without a reload. */
    const state = async () => {
      await p.waitForTimeout(500);
      const names = (await p.$$(".tee-primary-teacher")).length;
      await p.click("#filterBtn");
      await p.waitForTimeout(300);
      const option = !!(await p.$(ours));
      await p.click("#cancel");
      return { names, option, badge: await p.isVisible(".tee-view-badge") };
    };
    const on = await state();
    await setSetting("teacherNames", false);
    const noNames = await state();
    await setSetting("teacherNames", true);
    await setSetting("myClasses", false);
    const noMine = await state();
    await setSetting("myClasses", true);
    await setSetting("enabled", false);
    const off = await state();
    await setSetting("enabled", true);
    const back = await state();
    check(
      "teacher names off: the names go and My classes stays; My classes off: the option and tag go and the names stay; the master switch off: all of it; on: all back, no reload",
      on.names >= 2 &&
        on.option &&
        on.badge &&
        noNames.names === 0 &&
        noNames.option &&
        noNames.badge &&
        noMine.names === on.names &&
        !noMine.option &&
        !noMine.badge &&
        off.names === 0 &&
        !off.option &&
        !off.badge &&
        back.names === on.names &&
        back.option &&
        back.badge &&
        navigations === 0,
      { on, noNames, noMine, off, back, navigations },
    );
    await p.close();
  }

  /* ---- student sidebar: class attendance, where Toddle has a popover ---- */
  begin("Student sidebar");
  {
    const p = await open(ctx, "/platform/1/attendance");
    const alex = '[aria-label="Show profile details for Moyo, Alex"]';
    const bo = '[aria-label="Show profile details for Chen, Bo"]';
    await p.waitForSelector(alex);
    await p.waitForTimeout(500);
    check(
      "flags are shown in the list by default",
      allShown(await flagLook(p)),
      await flagLook(p),
    );
    /* The sidebar's "Show flags" exists only while flags are concealed
       everywhere (the teacher's choice): it shows one student's. Conceal
       them first (the switch this helper stands for), and the rest of this
       block tests the reveal from the state that has one. */
    await setFlagsConcealed(true);
    await p.waitForFunction(() =>
      document.documentElement.classList.contains("tee-conceal-flags"),
    );
    const concealedList = await flagsUntil(p, allConcealed);
    check(
      "concealing them is what gives the sidebar its Show flags; the list's flags stay, concealed",
      concealedList.ok,
      concealedList.look,
    );
    await p.hover(alex);
    await p.waitForTimeout(600);
    check(
      "hovering a name opens nothing: not ours, not Toddle's popover",
      !(await p.$("[class*=popupContainer]")) && !(await p.$(".tee-sb-panel")),
    );
    await p.click(alex);
    /* our panel at once; Toddle's popover at no moment in the first 3 s */
    const samples = [];
    for (let i = 0; i < 12; i++) {
      samples.push(
        await p.evaluate(() => ({
          ours: document.querySelectorAll(".tee-sb-panel").length,
          toddles: document.querySelectorAll("[class*=popupContainer]").length,
        })),
      );
      await p.waitForTimeout(250);
    }
    /* The panel is drawn in the extension's own world, one message after
       the click: there by the next sample, and Toddle's popover at none. */
    check(
      "a click opens our panel at once, and never Toddle's popover (sampled over 3 s)",
      samples.every((x) => x.toddles === 0) &&
        samples.slice(1).every((x) => x.ours === 1),
      samples,
    );
    await p.waitForSelector(".tee-sb-details .tee-sb-section", {
      timeout: 5000,
    });
    const sb = await p.evaluate(() => {
      const c = document.querySelector(".tee-sb-panel").getBoundingClientRect();
      return {
        dockedRight: Math.round(c.right) === innerWidth,
        fullHeight: Math.round(c.bottom) === innerHeight,
        navigated: window.__navigatedTo || null,
        name: document.querySelector(".tee-sb-head .tee-sb-name")?.textContent,
        sub: document.querySelector(".tee-sb-head .tee-sb-sub")?.textContent,
        /* the email lives under the name, once: not again in the rows */
        email: document
          .querySelector(".tee-sb-head .tee-sb-hmailto")
          ?.getAttribute("href"),
        emailRow: [...document.querySelectorAll(".tee-sb-row")].some(
          (r) => r.querySelector(".tee-sb-label")?.textContent === "Email",
        ),
        contacts: [...document.querySelectorAll(".tee-sb-contact")].map(
          (c) => ({
            name: c.querySelector(".tee-sb-contact-name").textContent,
            mail: c.querySelector(".tee-sb-mail")?.getAttribute("href") || null,
          }),
        ),
        classes: [...document.querySelectorAll(".tee-sb-class")].map(
          (c) =>
            c.querySelector(".tee-sb-class-title").textContent +
            "|" +
            (c.querySelector(".tee-sb-class-meta")?.textContent || ""),
        ),

        /* the top bar's buttons, in order */
        bar: [
          ...document.querySelectorAll(".tee-sb-bar .tee-sb-actions > *"),
        ].map((b) => b.getAttribute("aria-label")),
        profileLink: document
          .querySelector(".tee-sb-bar .tee-sb-profile")
          ?.getAttribute("href"),
        family: !!document.querySelector(
          '.tee-sb-heading .tee-sb-msg[aria-label="Message the family of Moyo, Alex"]',
        ),
      };
    });
    check(
      "it is docked right, full height, and the click no longer jumps to the profile page",
      sb.dockedRight && sb.fullHeight && sb.navigated === null,
      sb,
    );
    check(
      "the header: the name, and one grade line (the year group's, with the age)",
      sb.name === "Moyo, Alex" && sb.sub === "Student · " + ALEX_GRADE,
      sb,
    );
    check(
      "the student's email is under their name, with a mail link, and not repeated below",
      sb.email === "mailto:alex.moyo@school.example" && !sb.emailRow,
      sb,
    );
    check(
      "contacts: the email is a mail link; none is shown when there is none",
      JSON.stringify(sb.contacts) ===
        JSON.stringify([
          { name: "Tendai Moyo", mail: "mailto:tendai.moyo@home.example" },
          { name: "Farai T Moyo", mail: null },
          { name: "Rudo Moyo", mail: null },
        ]),
      sb.contacts,
    );
    check(
      "classes carry their primary teacher",
      JSON.stringify(sb.classes) ===
        JSON.stringify([
          "Biology 1|Sam Price · Biology",
          "Chemistry 1|Ian Page · Chemistry",
        ]),
      sb.classes,
    );
    check(
      "nothing of Toddle's popover is lost: the family channel's message button is there",
      sb.family,
      sb,
    );
    await p
      .waitForSelector(".tee-sb-flaglist .tee-sb-flag", { timeout: 5000 })
      .catch(() => {});
    const fl = await p.evaluate(() => {
      const list = document.querySelector(".tee-sb-flaglist");
      const flag = list?.querySelector(".tee-sb-flag");
      const cs = flag ? getComputedStyle(flag) : null;
      return {
        eye: document
          .querySelector(".tee-sb-flagsection .tee-sb-flags")
          ?.textContent.trim(),
        text: list?.textContent || "",
        filter: cs?.filter ?? null,
        opacity: cs?.opacity ?? null,
        toddle: document
          .querySelector(".tee-sb-flagsection .tee-sb-flags-toddle")
          ?.textContent.trim(),
      };
    });
    check(
      "the flags section: there and concealed (no colour), with Show flags and Open in Toddle",
      fl.eye === "Show flags" &&
        /allergy/i.test(fl.text) &&
        /grayscale\(1\)/.test(fl.filter) &&
        /blur\(/.test(fl.filter) &&
        Number(fl.opacity) <= 0.4 &&
        fl.toddle === "Open in Toddle",
      fl,
    );
    check(
      "the top bar: profile · message · ×, in that order",
      JSON.stringify(sb.bar) ===
        JSON.stringify([
          "Open full profile",
          "Message Moyo, Alex",
          "Close student sidebar",
        ]) &&
        (sb.profileLink || "").endsWith(
          "/student-profile/8001/overview?studentId=8001",
        ),
      sb,
    );
    const advisor = await p
      .waitForSelector(".tee-sb-advisor", { timeout: 5000 })
      .then(() =>
        p.evaluate(() => {
          const a = document.querySelector(".tee-sb-advisor");
          return {
            label: a.closest(".tee-sb-row").querySelector(".tee-sb-label")
              .textContent,
            name: a.querySelector(".tee-sb-advisor-name").textContent,
            mail: a.querySelector(".tee-sb-mail")?.getAttribute("href"),
            msg: a.querySelector(".tee-sb-msg")?.getAttribute("aria-label"),
          };
        }),
      )
      .catch(() => null);
    check(
      "the homeroom advisor: name, email and a message button",
      JSON.stringify(advisor) ===
        JSON.stringify({
          label: "Homeroom advisor",
          name: "Ada Huang",
          mail: "mailto:ada.huang@school.example",
          msg: "Message Ada Huang",
        }),
      advisor,
    );
    await shot(p, "sidebar");
    /* A page script's click on Show flags (this test build opens the
       shadow root; the real one is closed) reveals nothing, anywhere. */
    await p.evaluate(() =>
      document.querySelector(".tee-sb-flagsection .tee-sb-flags").click(),
    );
    await p.waitForTimeout(500);
    const scripted = {
      panel: await p.$eval(".tee-sb-flaglist", (e) =>
        e.classList.contains("tee-sb-concealed"),
      ),
      list: await flagLook(p),
      marked: await p.evaluate(
        () => document.querySelectorAll("[data-tee-flags]").length,
      ),
    };
    check(
      "🔍 a scripted click on Show flags reveals nothing: not in the panel, not on the page",
      scripted.panel && allConcealed(scripted.list) && scripted.marked === 0,
      scripted,
    );
    await p.click(".tee-sb-flagsection .tee-sb-flags");
    await p.mouse.move(640, 700);
    const revealed = await flagsUntil(
      p,
      (l) =>
        l.some((f) => f.of === "8001") &&
        l.filter((f) => f.of === "8001").every((f) => f.visible && f.shown),
    );
    check(
      "Show flags shows this student's flags in the panel…",
      /allergy/i.test(
        (await p.textContent(".tee-sb-flaglist").catch(() => "")) || "",
      ) &&
        (await p.$eval(".tee-sb-flaglist .tee-sb-flag", (e) => {
          const cs = getComputedStyle(e);
          return cs.filter === "none" && cs.opacity === "1";
        })) &&
        (await p.textContent(".tee-sb-flagsection .tee-sb-flags")) ===
          "Conceal flags",
    );
    check(
      "…and their flag in Toddle's list, for this student only: everyone else's stays concealed",
      revealed.ok &&
        revealed.look.some((f) => f.of === "8002") &&
        revealed.look
          .filter((f) => f.of !== "8001")
          .every((f) => f.visible && f.concealed),
      revealed.look,
    );
    await shot(p, "sidebar-flags-shown");

    // Tooltips: ours, quick on hover, at once on keyboard focus.
    await p.hover(".tee-sb-bar .tee-sb-close");
    const tipShown = await p
      .waitForSelector(".tee-sb-tip.tee-sb-tip-on", { timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    const tip = await p.evaluate(() => {
      const t = document.querySelector(".tee-sb-tip");
      const panel = document.querySelector(".tee-sb-panel");
      const close = panel.querySelector(".tee-sb-bar .tee-sb-close");
      const tr = t && t.getBoundingClientRect();
      const cr = close.getBoundingClientRect();
      return {
        text: t && t.getAttribute("data-tip"),
        ariaHidden: t && t.getAttribute("aria-hidden"),
        native: close.getAttribute("title"),
        inPanelText: panel.textContent.includes("Close (Esc)"),
        inWindow: !!tr && tr.left >= 7 && tr.right <= innerWidth - 7,
        beside: !!tr && (tr.bottom <= cr.top + 1 || tr.top >= cr.bottom - 1),
      };
    });
    check(
      "hovering an icon shows our tooltip: its words, beside it, inside the window, and no browser tooltip as well",
      tipShown &&
        tip.text === "Close (Esc)" &&
        tip.ariaHidden === "true" &&
        tip.native === null &&
        !tip.inPanelText &&
        tip.inWindow &&
        tip.beside,
      tip,
    );
    await p.mouse.move(10, 400);
    check(
      "…and it goes when the pointer leaves",
      await p
        .waitForFunction(
          () => !document.querySelector(".tee-sb-tip-on"),
          null,
          {
            timeout: 2000,
          },
        )
        .then(() => true)
        .catch(() => false),
    );
    await p.focus(".tee-sb-bar .tee-sb-profile");
    await p.keyboard.press("Tab");
    await p.keyboard.press("Shift+Tab");
    check(
      "keyboard focus on an icon shows its tooltip at once",
      (await p
        .waitForSelector(".tee-sb-tip.tee-sb-tip-on", { timeout: 500 })
        .then(() => true)
        .catch(() => false)) &&
        (await p.getAttribute(".tee-sb-tip", "data-tip")) ===
          "Open full profile",
    );

    // Toddle's own icons, drawn live from Toddle's icon module.
    const icons = await p.evaluate(() => {
      const icon = (sel) => {
        const svg = document.querySelector(sel + " svg");
        return (
          svg && {
            name: svg.getAttribute("data-tee-icon"),
            size: [svg.getAttribute("width"), svg.getAttribute("height")],
            tags: [...svg.querySelectorAll("*")].map((n) => n.localName),
          }
        );
      };
      return {
        close: icon(".tee-sb-bar .tee-sb-close"),
        profile: icon(".tee-sb-bar .tee-sb-profile"),
        message: icon(".tee-sb-advisor .tee-sb-msg"),
        otherModuleRan: !!window.__ranOtherModule,
      };
    });
    check(
      "the sidebar's icons are Toddle's own, at the sidebar's size",
      icons.close?.name === "toddle:CloseOutlined" &&
        icons.profile?.name === "toddle:ProfileOutlined" &&
        icons.message?.name === "toddle:ChatTextOutlined" &&
        JSON.stringify(icons.close.size) === '["20","20"]',
      icons,
    );
    check(
      "🔍 Toddle's icons are drawn as SVG paths only, and no other Toddle module is run",
      [icons.close, icons.profile, icons.message].every((i) =>
        i.tags.every((t) => t === "path"),
      ) && !icons.otherModuleRan,
      icons,
    );

    // The class teacher group: beside every class; tick, then email.
    await p.click(".tee-sb-tab[data-tab=all]");
    const chemGrp =
      '.tee-sb-allclasses .tee-sb-grpbtn[aria-label="Teachers of Chemistry 1"]';
    const openGrp = ".tee-sb-allclasses .tee-sb-grp:not([hidden])";
    check(
      "every class in the list has a teachers icon beside it, named for its class",
      (await p.$$eval(".tee-sb-allclasses .tee-sb-class", (li) =>
        li.every((l) => !!l.querySelector(".tee-sb-grpbtn")),
      )) && (await p.isVisible(chemGrp)),
    );
    await p.evaluate(() => (window.__dispatched.length = 0));
    await p.click(chemGrp);
    await p.waitForSelector(openGrp + " .tee-sb-grpitem", { timeout: 5000 });
    const grpState = () =>
      p.evaluate((sel) => {
        const box = document.querySelector(sel);
        return {
          expanded: document
            .querySelector(
              '.tee-sb-allclasses .tee-sb-grpbtn[aria-label="Teachers of Chemistry 1"]',
            )
            .getAttribute("aria-expanded"),
          names: [...box.querySelectorAll(".tee-sb-grpname")].map(
            (n) => n.textContent,
          ),
          primary: [...box.querySelectorAll(".tee-sb-grpitem")].map(
            (i) => !!i.querySelector(".tee-sb-badge"),
          ),
          ticked: [...box.querySelectorAll(".tee-sb-grpcheck")].map(
            (c) => c.checked,
          ),
          mailto: box.querySelector(".tee-sb-grp-mail").getAttribute("href"),
          actions: [...box.querySelectorAll(".tee-sb-grpact")].map((a) =>
            a.textContent.trim(),
          ),
          status: box.querySelector(".tee-sb-grpstatus").textContent,
        };
      }, openGrp);
    let gs = await grpState();
    check(
      "the icon opens the class's teachers in place, primary first and marked, every one ticked",
      gs.expanded === "true" &&
        JSON.stringify(gs.names) === '["Ian Page","Tari Teacher"]' &&
        JSON.stringify(gs.primary) === "[true,false]" &&
        gs.ticked.every(Boolean) &&
        gs.status === "2 teachers ticked",
      gs,
    );
    check(
      "Email writes one email to every ticked teacher",
      gs.mailto ===
        "mailto:ian.page@school.example,tari.teacher@school.example",
      gs,
    );
    check(
      "the group is email only: Email and Copy emails, no Message",
      JSON.stringify(gs.actions) === '["Email","Copy emails"]',
      gs,
    );
    check(
      "opening the group sends nothing to Toddle's messaging",
      (await p.evaluate(() => window.__dispatched.length)) === 0,
    );
    await p.click(openGrp + " .tee-sb-grpitem:nth-child(2) .tee-sb-grpcheck");
    gs = await grpState();
    check(
      "unticking a teacher takes them off the email",
      gs.mailto === "mailto:ian.page@school.example" &&
        gs.status === "1 teacher ticked",
      gs,
    );
    /* No email app is set up in this browser, as on many school
       Chromebooks: clicking Email does nothing by itself, so the panel
       copies the address and says so rather than leave a dead link. */
    await p.click(openGrp + " .tee-sb-grp-mail");
    check(
      "an Email link with no email app to open copies the address and says so, in the group's own status line",
      await p
        .waitForFunction(
          (sel) =>
            (
              document.querySelector(sel + " .tee-sb-grpstatus")?.textContent ||
              ""
            ).startsWith("No email app opened, so the address is copied"),
          openGrp,
          { timeout: 4000 },
        )
        .then(() => true)
        .catch(() => false),
      await p.evaluate(
        (sel) =>
          document.querySelector(sel + " .tee-sb-grpstatus")?.textContent,
        openGrp,
      ),
    );
    check(
      "🔍 nothing floats over the panel: the notice takes the status line's place",
      !(await p.$(".tee-sb-panel .tee-sb-mailnote")),
    );
    /* A single address: the notice sits just under its own row. */
    await p.click(".tee-sb-panel .tee-sb-row a.tee-sb-mail");
    const single = await p
      .waitForFunction(
        () => {
          const n = document.querySelector(".tee-sb-panel .tee-sb-mailnote");
          const link = document.querySelector(
            ".tee-sb-panel .tee-sb-row a.tee-sb-mail",
          );
          return (
            n &&
            n.previousElementSibling?.contains(link) &&
            getComputedStyle(n).position === "static" &&
            n.textContent.startsWith("No email app opened")
          );
        },
        null,
        { timeout: 4000 },
      )
      .then(() => true)
      .catch(() => false);
    check(
      "a single email link's notice sits just under the block it is in, in the flow, over nothing",
      single,
      await p.evaluate(() => {
        const n = document.querySelector(".tee-sb-mailnote");
        return (
          n && {
            text: n.textContent,
            after: n.previousElementSibling?.className,
          }
        );
      }),
    );
    check(
      "the group sends nothing to Toddle's messaging",
      (await p.evaluate(() => window.__dispatched.length)) === 0,
    );
    await p.click(openGrp + " .tee-sb-grp-copy");
    check(
      "Copy emails copies the ticked addresses, and says so",
      await p
        .waitForFunction(
          (sel) =>
            document.querySelector(sel + " .tee-sb-grpstatus").textContent ===
            "Copied 1 email address",
          openGrp,
          { timeout: 3000 },
        )
        .then(() => true)
        .catch(() => false),
      await grpState(),
    );
    await shot(p, "sidebar-teacher-group");
    await p.click(chemGrp);
    check(
      "the icon again closes the group",
      (await p.getAttribute(chemGrp, "aria-expanded")) === "false" &&
        !(await p.$(openGrp)),
    );
    await p.click(".tee-sb-tab[data-tab=today]");

    // 🔍 the pointer leaving the sidebar must not close it
    await p.hover(".tee-sb-details");
    await p.mouse.move(400, 600);
    await p.waitForTimeout(500);
    check(
      "🔍 moving the pointer out of the sidebar keeps it open",
      !!(await p.$(".tee-sb-panel")),
    );
    // 🔍 hover elsewhere while open; switch; same name again; Esc
    await p.hover(bo);
    await p.waitForTimeout(400);
    check(
      "🔍 hovering another name while open changes nothing, and no popover",
      (await p.textContent(".tee-sb-panel .tee-sb-name")) === "Moyo, Alex" &&
        !(await p.$("[class*=popupContainer]")),
    );
    await p.click(bo);
    await p.waitForFunction(
      () =>
        document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent ===
          "Chen, Bo" &&
        document.querySelector(".tee-sb-panel .tee-sb-class-title"),
      null,
      { timeout: 5000 },
    );
    const switched = await flagsUntil(p, allConcealed);
    check(
      "🔍 clicking another student switches to them: one panel, their classes, flags concealed again, in the panel and on the page",
      (await p.textContent(".tee-sb-class-title")).startsWith("Biology 2") &&
        (await p.$$(".tee-sb-panel")).length === 1 &&
        !!(await p.$(".tee-sb-flaglist.tee-sb-concealed")) &&
        switched.ok &&
        (await p.evaluate(
          () => document.querySelectorAll("[data-tee-flags]").length,
        )) === 0 &&
        !(await p.$("[class*=popupContainer]")),
      switched.look,
    );
    await p.click(bo);
    await p.waitForTimeout(400);
    check(
      "🔍 clicking the same name again closes it",
      !(await p.$(".tee-sb-panel")),
    );
    await p.click(alex);
    await p.waitForSelector(".tee-sb-panel");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    check("🔍 Esc closes it", !(await p.$(".tee-sb-panel")));
    // A modified click is Toddle's, as Toddle made it.
    await p.click(alex, { modifiers: ["Shift"] });
    await p.waitForTimeout(400);
    check(
      "🔍 a modified click goes to Toddle unchanged (its own link), and opens no panel",
      (await p.evaluate(() => window.__navigatedTo)) ===
        "/student-profile/8001" && !(await p.$(".tee-sb-panel")),
    );

    /* The panel is the extension's, in a shadow root of its own (closed in
       what ships), and its page half takes orders only on the private port
       it was handed before Toddle's own scripts ran. A page script trying the
       same: its own port, handed over the same way, is ignored, and nothing
       answers it. */
    await p.evaluate(() => (window.__dispatched.length = 0));
    const heard = await p.evaluate(
      () =>
        new Promise((res) => {
          const seen = [];
          const ch = new MessageChannel();
          ch.port1.onmessage = (e) => seen.push(e.data);
          window.addEventListener("message", (e) => {
            if (e.data && e.data.t) seen.push(e.data);
          });
          window.dispatchEvent(
            new MessageEvent("tee-sidebar-port", { ports: [ch.port2] }),
          );
          for (const m of [
            { t: "chat", seq: 1, id: "5004", family: false },
            { t: "context?", id: "8001" },
            { t: "icons?" },
            { t: "on", on: false },
          ])
            ch.port1.postMessage(m);
          window.postMessage(
            {
              t: "open",
              who: { type: "student", id: "8002" },
              name: "Chen, Bo",
            },
            location.origin,
          );
          setTimeout(() => res(seen.filter((m) => m.t !== "open")), 1000);
        }),
    );
    check(
      "🔍 a page script cannot drive the sidebar: a port of its own is ignored, its chat, context and switch requests go unanswered, and a forged open opens nothing",
      heard.length === 0 &&
        (await p.evaluate(() => window.__dispatched.length)) === 0 &&
        !(await p.$(".tee-sb-panel")),
      heard,
    );
    await p.click(alex);
    await p.waitForSelector(".tee-sb-panel .tee-sb-row .tee-sb-mail");
    check(
      "🔍 …and it still works for a person, in its own shadow root: none of the panel is in Toddle's page",
      await p.evaluate(() => {
        const panel = document.querySelector(".tee-sb-panel");
        const host = document.querySelector(
          '[data-tee-feature="student-sidebar"]',
        );
        return (
          panel.getRootNode() !== document &&
          panel.getRootNode().host === host &&
          !document.body.innerHTML.includes("tee-sb-panel") &&
          !document.body.textContent.includes("alex.moyo@school.example")
        );
      }),
    );
    await p.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      document
        .querySelector('[data-tee-feature="student-sidebar"]')
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await p.waitForTimeout(300);
    const stillOpen = !!(await p.$(".tee-sb-panel"));
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    check(
      "🔍 a script's Escape or click does not close it; a person's Escape does",
      stillOpen && !(await p.$(".tee-sb-panel")),
    );
    await p.close();
  }

  /* ---- student sidebar on the Attendance dashboard (no popover there) ---- */
  begin("Student sidebar: without Toddle's icons");
  {
    /* Where Toddle's icon module cannot be found, the sidebar keeps its own
       glyphs: nothing breaks, nothing is blank. */
    const p = await open(ctx, "/platform/1/attendance?noicons");
    const alex = '[aria-label="Show profile details for Moyo, Alex"]';
    await p.waitForSelector(alex);
    await p.click(alex);
    await p.waitForSelector(".tee-sb-panel .tee-sb-close svg", {
      timeout: 5000,
    });
    const own = await p.evaluate(() => {
      const svg = document.querySelector(".tee-sb-panel .tee-sb-close svg");
      return {
        name: svg.getAttribute("data-tee-icon"),
        parts: svg.children.length,
      };
    });
    check(
      "without Toddle's icon module the sidebar draws its own glyphs",
      own.name === null && own.parts > 0,
      own,
    );
    await p.close();
  }

  begin("Student sidebar: Attendance dashboard, Students tab");
  {
    const p = await ctx.newPage();
    const asked = [];
    p.on("request", (r) => {
      if (r.url() === API && r.method() === "POST")
        asked.push(r.postData() || "");
    });
    await p.goto(ORIGIN + "/platform/1/attendance-dashboard?tab=students");
    const avatar = (n) => `[aria-label="Show profile details for ${n}"]`;
    const nameOf = (n) =>
      `[class*=avatarWithSubtextContainer]:has(${avatar(n)}) .dash-name`;
    await p.waitForSelector(avatar("Moyo, Alex"));
    await p.waitForTimeout(500);
    const panel = () =>
      p.evaluate(() => {
        const s = document.querySelector(".tee-sb-panel");
        if (!s) return null;
        const r = s.getBoundingClientRect();
        return {
          role: s.getAttribute("role"),
          label: s.getAttribute("aria-label"),
          dockedRight: Math.round(r.right) === innerWidth,
          fullHeight: Math.round(r.bottom) === innerHeight && r.top <= 48,
          name: s.querySelector(".tee-sb-name")?.textContent,
          sub: s.querySelector(".tee-sb-sub")?.textContent,
          grade: null,
          contacts: [...s.querySelectorAll(".tee-sb-contact")].map((c) => ({
            name: c.querySelector(".tee-sb-contact-name").textContent,
            rel: c.querySelector(".tee-sb-relationship")?.textContent || null,
            phones: [...c.querySelectorAll("a.tee-sb-phone")].map((a) =>
              a.getAttribute("href"),
            ),
            mail: c.querySelector(".tee-sb-mail")?.getAttribute("href") || null,
          })),
          headings: [...s.querySelectorAll(".tee-sb-heading")].map(
            (h) => h.textContent,
          ),
          fields: Object.fromEntries(
            [...s.querySelectorAll(".tee-sb-row")].map((r) => [
              r.querySelector(".tee-sb-label").textContent,
              r.querySelector(".tee-sb-value").textContent,
            ]),
          ),
          /* each class: its title | its primary teacher · parent course */
          classes: [...s.querySelectorAll(".tee-sb-class")].map(
            (c) =>
              c.querySelector(".tee-sb-class-title").textContent +
              "|" +
              (c.querySelector(".tee-sb-class-meta")?.textContent || ""),
          ),
          profile: s.querySelector(".tee-sb-profile")?.getAttribute("href"),
          profileLabel: s
            .querySelector(".tee-sb-profile")
            ?.getAttribute("aria-label"),
          focusInside: s.contains(window.__deepActive()),
          /* Toddle's own popover flags never come into the panel; ours
             are concealed while the teacher conceals flags */
          toddleFlags: !!s.querySelector("[class*=StudentAlertsSection]"),
          flagsConcealed: !!s.querySelector(
            ".tee-sb-flaglist.tee-sb-concealed",
          ),
          navigated: window.__navigatedTo || null,
          popover: !!document.querySelector(
            "[class*=popupContainer], .ant-popover",
          ),
        };
      });

    await p.click(avatar("Moyo, Alex"));
    await p.waitForSelector(".tee-sb-panel .tee-sb-class-title", {
      state: "attached",
      timeout: 5000,
    });
    let s = await panel();
    check(
      "clicking the avatar opens the extension's own sidebar, docked right, full height",
      s && s.dockedRight && s.fullHeight && !s.popover,
      s,
    );
    check(
      "it is a labelled dialog, and focus moves into it",
      s.role === "dialog" && s.label === "Student details" && s.focusInside,
      s,
    );
    check(
      "the header: the student's name and their year group's grade",
      s.name === "Moyo, Alex" && s.sub === "Student · " + ALEX_GRADE,
      s,
    );
    check(
      "the details: grade, contacts with mail links, classes with primary teachers",
      s.contacts[0]?.mail === "mailto:tendai.moyo@home.example" &&
        JSON.stringify(s.classes) ===
          JSON.stringify([
            "Biology 1|Sam Price · Biology",
            "Chemistry 1|Ian Page · Chemistry",
          ]),
      s,
    );
    check(
      "contacts: name, relationship, phones as tel links, email; a family account no contact stands for, apart",
      JSON.stringify(s.contacts) ===
        JSON.stringify([
          {
            name: "Tendai Moyo",
            rel: "Mother",
            phones: ["tel:+263771234567"],
            mail: "mailto:tendai.moyo@home.example",
          },
          {
            name: "Farai T Moyo",
            rel: "Uncle",
            phones: ["tel:+263717654321", "tel:0242123456"],
            mail: null,
          },
          { name: "Rudo Moyo", rel: null, phones: [], mail: null },
        ]) && s.headings.includes("Family accounts (1)"),
      s.contacts,
    );
    check(
      "the school's Student Group and Room number, found by their labels; no other additional field",
      s.fields["Student Group"] === "Kudu" &&
        s.fields["Room number"] === "B12" &&
        !JSON.stringify(s.fields).includes("P-0001") &&
        !JSON.stringify(s.fields).includes("+263 77 000 0000"),
      s.fields,
    );
    check(
      "Open full profile links to this student",
      (s.profile || "").endsWith(
        "/platform/1/student-profile/8001/overview?studentId=8001",
      ) && s.profileLabel === "Open full profile",
      s.profile,
    );
    check(
      "its flags are its own, concealed while the teacher conceals them; nothing of Toddle's popover in it",
      !s.toddleFlags && s.flagsConcealed,
      s,
    );
    await shot(p, "dashboard-sidebar");

    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    check(
      "Esc closes it, and focus goes back to the student",
      !(await p.$(".tee-sb-panel")) &&
        (await p.evaluate(
          () =>
            !!document.activeElement?.closest(
              "[class*=avatarWithSubtextContainer]",
            ) || document.activeElement === document.body,
        )),
    );

    await p.click(nameOf("Moyo, Alex"));
    await p.waitForSelector(".tee-sb-panel .tee-sb-class-title", {
      state: "attached",
      timeout: 5000,
    });
    s = await panel();
    check(
      "clicking the name opens it too, and does not go to the profile",
      s && s.name === "Moyo, Alex" && s.navigated === null,
      s,
    );
    await p.click(nameOf("Chen, Bo"));
    await p.waitForFunction(
      () =>
        document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent ===
          "Chen, Bo" &&
        document.querySelector(".tee-sb-panel .tee-sb-class-title"),
    );
    s = await panel();
    check(
      "clicking another student switches to them",
      s.classes[0]?.startsWith("Biology 2") &&
        /\/student-profile\/8002\//.test(s.profile || "") &&
        (await p.$$(".tee-sb-panel")).length === 1,
      s,
    );
    await p.click(avatar("Chen, Bo"));
    await p.waitForTimeout(300);
    check(
      "clicking the same student again closes it",
      !(await p.$(".tee-sb-panel")),
    );
    await p.click(avatar("Chen, Bo"));
    await p.waitForSelector(".tee-sb-panel");
    await p.click(".tee-sb-panel .tee-sb-close");
    await p.waitForTimeout(200);
    check("× closes it", !(await p.$(".tee-sb-panel")));

    // 🔍 the rest of the row is untouched
    await p.click(`tr:has(${avatar("Moyo, Alex")}) .pick`);
    await p.click(`tr:has(${avatar("Chen, Bo")}) .code`);
    check(
      "🔍 the row's checkbox and attendance code still work, and open nothing",
      (await p.isChecked(`tr:has(${avatar("Moyo, Alex")}) .pick`)) &&
        (await p.evaluate(() => window.__codeClicked)) === "8002" &&
        !(await p.$(".tee-sb-panel")),
    );
    check(
      "🔍 the panel asked Toddle for the roster only: no flags, no popover data",
      asked.some((b) => /teeStudentRoster/.test(b)) &&
        !asked.some((b) =>
          /getStudentAlerts|getUserAccessPointDetails/.test(b),
        ),
      asked.map((b) => (b.match(/"operationName":"(\w+)"/) || [])[1]),
    );

    // Sidebar off: Toddle's own behaviour, the name goes to the profile.
    await setSetting("sidebar", false);
    await p.waitForTimeout(500);
    await p.click(nameOf("Moyo, Alex"));
    await p.waitForTimeout(500);
    check(
      "with the sidebar switched off, the name goes to the profile as Toddle does",
      !(await p.$(".tee-sb-panel")) &&
        (await p.evaluate(() => window.__navigatedTo)) ===
          "/student-profile/8001",
    );
    await setSetting("sidebar", true);
    await p.close();
  }

  /* ---- the dashboard's Students tab: year group, the class now, the block ---- */
  begin(
    "Attendance dashboard: the year group, the class now, the current block",
  );
  {
    /* A fixed clock, inside Block 3 (11:30 - 12:50 pm) today. */
    await ctx.clock.install({ time: at(12, 0) });
    const p = await open(ctx, "/platform/1/attendance-dashboard?tab=students");
    await p.waitForSelector(".tee-dash-sub", { timeout: 8000 });
    await p.waitForTimeout(800);
    const state = () =>
      p.evaluate(() => {
        const rows = [...document.querySelectorAll("#rows tr")];
        const marked = [...document.querySelectorAll(".tee-now-col")];
        const head = [...document.querySelectorAll("#head th")];
        const after = marked[0] && getComputedStyle(marked[0], "::after");
        /* each line is its own host, the words inside its shadow root
           (open in this build only) */
        const lines = (r) => [
          ...r.querySelectorAll('[data-tee-feature="attendance-now"]'),
        ];
        return {
          subs: rows.map((r) =>
            lines(r).map(
              (h) => h.shadowRoot?.querySelector("[data-slot]")?.textContent,
            ),
          ),
          /* what a script on Toddle's page reads of them: nothing */
          light: rows.map((r) =>
            lines(r)
              .map((h) => h.textContent)
              .join(""),
          ),
          slots: rows.map((r) =>
            lines(r).map(
              (h) => h.shadowRoot?.querySelector("[data-slot]")?.dataset.slot,
            ),
          ),
          theirsHidden: rows.map(
            (r) => getComputedStyle(r.querySelector(".dash-sub")).display,
          ),
          hover: rows.map(
            (r) => r.querySelector(".tee-dash-sub")?.title ?? null,
          ),
          columns: [
            ...new Set(
              marked.map((c) => [...c.parentElement.children].indexOf(c)),
            ),
          ].map((i) => head[i]?.textContent),
          marked: marked.length,
          border: after
            ? [
                after.borderLeftWidth,
                after.borderLeftColor,
                after.backgroundColor,
              ]
            : null,
          answer: (() => {
            const s = window.__dashAnswer?.data.node.students.edges[0].node;
            return (
              s && {
                gradeName: "name" in s.yearGroup.grade,
                periodLabel: "label" in s.enrolledPeriodsV2[0].period,
                attendanceLabel: s.attendanceV2.edges[0].node.period.label,
              }
            );
          })(),
        };
      });
    let s = await state();
    check(
      "under each name: the year group, then the class now with its primary teacher",
      JSON.stringify(s.subs) ===
        JSON.stringify([
          ["Grade 11 · Class of 2028", "Now: Chemistry 1 · Ian Page"],
          ["Now: Biology 2 · Tari Teacher"],
        ]),
      s.subs,
    );
    check(
      "Toddle's class list is hidden, never deleted, and still there on hover",
      s.theirsHidden.every((d) => d === "none") &&
        JSON.stringify(s.hover) === '["Biology 1+1 more","Biology 2+1 more"]',
      s,
    );
    check(
      "the current block's column, and only that one, has a teal border",
      JSON.stringify(s.columns) === '["Block 311:30 - 12:50 pm"]' &&
        s.marked === 3 &&
        s.border?.[0] === "2px" &&
        /* Toddle's teal (--interactive-secondary), its own fallback here */
        s.border?.[1] === "rgb(0, 131, 146)" &&
        s.border?.[2] === "rgba(0, 0, 0, 0)",
      s,
    );
    check(
      "each line in its own shadow root, on Mzizi's components: none of its words in Toddle's page",
      s.light.every((t) => t === "") &&
        JSON.stringify(s.slots) ===
          JSON.stringify([
            ["attendance-year-group", "attendance-now"],
            ["attendance-now"],
          ]),
      s,
    );
    check(
      "Toddle's own answer comes back in the shape it asked for",
      s.answer &&
        !s.answer.gradeName &&
        !s.answer.periodLabel &&
        s.answer.attendanceLabel === "Block 1",
      s.answer,
    );
    await shot(p, "dashboard-now");

    // Into Block 1, then between blocks: it follows the clock by itself.
    await ctx.clock.setSystemTime(at(9, 0));
    await ctx.clock.runFor(61000);
    await p.waitForTimeout(300);
    s = await state();
    check(
      "the clock moves into Block 1: its column, its class, its teacher; a student with no class in it, their next",
      JSON.stringify(s.columns) === '["Block 18:30 - 9:50 am"]' &&
        JSON.stringify(s.subs) ===
          JSON.stringify([
            ["Grade 11 · Class of 2028", "Now: Biology 1 · Sam Price"],
            ["Next: Biology 2 at 11:30 am"],
          ]),
      s,
    );
    check(
      "the day's line stands in for Toddle's line, muted",
      s.theirsHidden[1] === "none" && s.slots[1]?.[0] === "attendance-day",
      s,
    );
    await ctx.clock.setSystemTime(at(13, 10));
    await ctx.clock.runFor(61000);
    await p.waitForTimeout(300);
    s = await state();
    check(
      "between blocks, no class of theirs left: no border, no Now, the rest of the day",
      s.marked === 0 &&
        JSON.stringify(s.subs) ===
          JSON.stringify([
            [
              "Grade 11 · Class of 2028",
              "No more classes today · school day ends 2:50 pm",
            ],
            ["No more classes today · school day ends 2:50 pm"],
          ]),
      s,
    );
    /* After school, and before it: never nothing. */
    await ctx.clock.setSystemTime(at(16, 0));
    await ctx.clock.runFor(61000);
    await p.waitForTimeout(300);
    s = await state();
    check(
      "after the last block: after school, with the time the day ended",
      JSON.stringify(s.subs) ===
        JSON.stringify([
          [
            "Grade 11 · Class of 2028",
            "After school · school day ended 2:50 pm",
          ],
          ["After school · school day ended 2:50 pm"],
        ]),
      s,
    );
    await shot(p, "dashboard-after-school");
    await ctx.clock.setSystemTime(at(7, 30));
    await ctx.clock.runFor(61000);
    await p.waitForTimeout(300);
    s = await state();
    check(
      "before the first block: each student's first class and its time",
      JSON.stringify(s.subs) ===
        JSON.stringify([
          ["Grade 11 · Class of 2028", "Next: Biology 1 at 8:30 am"],
          ["Next: Biology 2 at 11:30 am"],
        ]),
      s,
    );

    // Another day on the dashboard: no Now, no border, even inside a block.
    await ctx.clock.setSystemTime(at(12, 0));
    await p.goto(
      ORIGIN + "/platform/1/attendance-dashboard?tab=students&date=2026-01-05",
    );
    await p.waitForSelector(".tee-dash-sub", { timeout: 8000 });
    await p.waitForTimeout(600);
    s = await state();
    check(
      "another date: no Now and no border, the year group stays",
      s.marked === 0 &&
        JSON.stringify(s.subs) ===
          JSON.stringify([["Grade 11 · Class of 2028"], []]),
      s,
    );

    /* The dashboard's details have their own switch since 0.8.4
       ("Attendance dashboard" in the menu). Off: Toddle's line, untouched;
       no border. */
    await p.goto(ORIGIN + "/platform/1/attendance-dashboard?tab=students");
    await p.waitForSelector(".tee-dash-sub", { timeout: 8000 });
    await setSetting("attendance", false);
    await p.waitForTimeout(600);
    s = await state();
    check(
      "the attendance switch off: Toddle's own line under each name, and no border",
      s.marked === 0 &&
        s.subs.every((x) => x.length === 0) &&
        s.theirsHidden.every((d) => d !== "none"),
      s,
    );
    await setSetting("attendance", true);
    await p.waitForSelector(".tee-dash-sub", { timeout: 8000 });
    /* …and teacher names no longer switch them off with them */
    await setSetting("teacherNames", false);
    await p.waitForTimeout(600);
    s = await state();
    check(
      "teacher names off leaves the dashboard's details on: their own switch",
      s.subs.some((x) => x.length > 0),
      s,
    );
    await setSetting("teacherNames", true);

    /* The master switch beats the dashboard's own. */
    await setSetting("enabled", false);
    await p.waitForTimeout(600);
    s = await state();
    check(
      "the master switch off: Toddle's own line, no border, nothing of ours",
      s.marked === 0 &&
        s.subs.every((x) => x.length === 0) &&
        s.theirsHidden.every((d) => d !== "none"),
      s,
    );
    await setSetting("enabled", true);
    await p.waitForSelector(".tee-dash-sub", { timeout: 8000 });
    await p.waitForTimeout(400);

    /* 🔍 A page script asks the page-world half, as one could before the
       review of 6 October 2026: on the window, with a port of its own. No
       answer now (the rows go on a private channel), and nothing on window
       will tell it about a student. */
    const asked = await p.evaluate(
      () =>
        new Promise((resolve) => {
          for (const data of [
            { source: "TEE_ATTENDANCE", type: "TEE_ATTENDANCE_ROWS", id: "x" },
            { t: "rows?", id: "x" },
          ]) {
            const ch = new MessageChannel();
            ch.port1.onmessage = (ev) => resolve({ answer: ev.data });
            window.postMessage(data, location.origin, [ch.port2]);
          }
          setTimeout(
            () =>
              resolve({
                answer: null,
                now: typeof window.TEE_ATTENDANCE_NOW,
                handle: typeof window.__TEE_ATTENDANCE_PRIVATE__,
              }),
            1500,
          );
        }),
    );
    check(
      "🔍 a page script cannot ask the page-world half about a student: no answer on the window, nothing on window to call",
      asked.answer === null &&
        asked.now === "undefined" &&
        asked.handle === "undefined",
      asked,
    );
    await p.waitForSelector(".tee-dash-now-btn", { timeout: 8000 });

    /* The Now line is a real button: the keyboard reaches it, and Enter
       opens the sidebar's class view as a click does. */
    await p.focus(
      '[class*=avatarWithSubtextContainer]:has([aria-label="Show profile details for Moyo, Alex"]) .tee-dash-now-btn',
    );
    await p.keyboard.press("Enter");
    const keyed = await p
      .waitForFunction(
        () =>
          document.querySelector(".tee-sb-view .tee-sb-view-title")
            ?.textContent,
        null,
        { timeout: 5000 },
      )
      .then((h) => h.jsonValue())
      .catch(() => null);
    check(
      "the Now line is a button the keyboard reaches: Enter opens that class",
      keyed === "Chemistry 1",
      keyed,
    );
    await p.keyboard.press("Escape");
    await p.close();
  }

  /* ---- the Excusals tab: name line, type line, Time out, every list ---- */
  begin(
    "Attendance dashboard: the Excusals tab (Toddle's captured markup, made-up data)",
  );
  {
    await ctx.clock.setSystemTime(at(12, 0));
    const p = await open(ctx, "/platform/1/attendance-dashboard?tab=students");
    await p.waitForSelector(".tee-dash-sub", { timeout: 8000 });
    /* to the Excusals tab, in place, as Toddle switches tabs */
    await p.click("#tab-excusals");
    await p.waitForSelector('[class*="StudentDetails__studentNametext"]');
    const lists = () =>
      p.evaluate(() => {
        const inside = (el) =>
          [...el.querySelectorAll('[data-tee-feature="attendance-excusals"]')]
            .map((h) => h.shadowRoot?.lastElementChild?.textContent ?? "")
            .join("");
        return [...document.querySelectorAll("#exc table")].map((t) => ({
          head: [...t.tHead.rows[0].cells].map((c) => c.textContent),
          rows: [...t.tBodies[0].rows].map((tr) => {
            const c = [...tr.cells];
            const course = tr.querySelector(
              '[class*="StudentDetails__studentCourseNameText"]',
            );
            const period = tr.querySelector(
              '[class*="DurationText__periodText"]',
            );
            return {
              name: tr.querySelector(
                '[class*="StudentDetails__studentNametext"]',
              ).textContent,
              line: inside(c[0]),
              courseHidden: course
                ? getComputedStyle(course).display === "none"
                : null,
              periodHidden: period
                ? getComputedStyle(period).display === "none"
                : null,
              type: inside(c[1]),
              timeOut: c[2].classList.contains("tee-ex-timeout-td")
                ? inside(c[2])
                : "(none)",
              cells: c.length,
              marked: tr.getAttribute("data-tee-ex"),
            };
          }),
        }));
      });
    const settle = async (ok) => {
      const end = Date.now() + 8000;
      let got = await lists();
      while (!ok(got) && Date.now() < end) {
        await p.waitForTimeout(150);
        got = await lists();
      }
      return got;
    };
    const HEAD = [
      "Student name",
      "Duration",
      "Time out",
      "Excusal",
      "Attendance",
    ];

    // New: the name line, the type line, Time out.
    let l = await settle((x) => x[0]?.rows.every((r) => r.marked === "1"));
    check(
      "New: under the name the year group (not the courses); under the date the type; Time out after Duration",
      JSON.stringify(l) ===
        JSON.stringify([
          {
            head: HEAD,
            rows: [
              {
                name: "Alex Moyo",
                line: "Grade 11 · Class of 2028",
                courseHidden: true,
                periodHidden: true,
                type: "Periods · P1, P2",
                timeOut: "8:30 – 11:20 am (2h 50m)",
                cells: 5,
                marked: "1",
              },
              {
                name: "Bo Chen",
                line: "Class of 2029",
                courseHidden: true,
                periodHidden: null,
                type: "Whole day",
                timeOut: "1 day",
                cells: 5,
                marked: "1",
              },
            ],
          },
        ]),
      l,
    );
    const toddles = await p.evaluate(() => {
      const flag = document.querySelector(".ex-flag");
      flag.click();
      const th = document.querySelector(".tee-ex-timeout-th");
      return {
        flagShown: getComputedStyle(flag).display !== "none",
        flagOpened: window.__flagOpened ?? null,
        thClass: th.className,
        hover: document.querySelector(".tee-dash-grade")?.title,
        /* the type line right under the date, on every row */
        typeUnderDate: [
          ...document.querySelectorAll(
            '[class*="DurationText__durationDateText"]',
          ),
        ].every(
          (b) =>
            /\d+ Oct 26/.test(b.children[0]?.textContent ?? "") &&
            b.children[1]?.getAttribute("data-tee-feature") ===
              "attendance-excusals",
        ),
      };
    });
    check(
      "Toddle's flags still there and still open; the course list on hover; the header with Duration's classes",
      toddles.flagShown &&
        toddles.flagOpened === "8001" &&
        toddles.hover === "Biology 1+1 more" &&
        toddles.typeUnderDate &&
        /Table__durationHeader___t9/.test(toddles.thClass),
      toddles,
    );
    await shot(p, "dashboard-excusals-new");
    /* the name line opens the student sidebar, as the name does */
    await p.click("#exc tbody tr:nth-child(2) .tee-dash-grade");
    const fromLine = await p
      .waitForFunction(
        () => document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent,
        null,
        { timeout: 5000 },
      )
      .then((h) => h.jsonValue())
      .catch(() => null);
    check(
      "the year-group line under a name opens that student's sidebar",
      fromLine === "Chen, Bo" &&
        (await p.evaluate(() => window.__navigatedTo ?? null)) === null,
      fromLine,
    );
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);

    // Upcoming & Ongoing: both tables.
    await p.click("#ex-upcoming-tab");
    l = await settle(
      (x) => x.length === 2 && x.every((t) => t.rows.every((r) => r.marked)),
    );
    check(
      "Upcoming & Ongoing: both tables; Fri to Mon is 2 school days; periods apart are two ranges, in timetable order",
      JSON.stringify(
        l.map((t) => [
          t.head,
          t.rows.map((r) => [r.line, r.type, r.timeOut, r.cells]),
        ]),
      ) ===
        JSON.stringify([
          [HEAD, [["Class of 2027", "Multi-day", "2 days", 5]]],
          [
            HEAD,
            [
              [
                "Grade 11 · Class of 2028",
                "Periods · P1, P4",
                "8:30 – 9:50 am, 1:30 – 2:50 pm (2h 40m)",
                5,
              ],
            ],
          ],
        ]),
      l,
    );
    await shot(p, "dashboard-excusals-upcoming");

    // Marked: page after page; rows added as they come.
    await p.click("#ex-marked");
    l = await settle(
      (x) => x[0]?.rows.length === 30 && x[0].rows.every((r) => r.marked),
    );
    await p.click("#ex-more");
    l = await settle(
      (x) => x[0]?.rows.length === 60 && x[0].rows.every((r) => r.marked),
    );
    check(
      "Marked: rows added later (scrolling) are read too, each once",
      l[0].rows.length === 60 &&
        l[0].rows.every(
          (r) =>
            r.marked === "1" &&
            r.timeOut === "1 day" &&
            r.type === "Whole day" &&
            r.line === "Grade 11 · Class of 2028" &&
            r.cells === 5,
        ) &&
        (await p.$$eval(".tee-ex-timeout-th", (x) => x.length)) === 1,
      l[0].rows.slice(0, 2),
    );

    // Rejected: no period line of Toddle's; built from the data.
    await p.click("#ex-rejected");
    l = await settle((x) => x[0]?.rows[0]?.marked === "1");
    await p.click(".ex-restore");
    check(
      "Rejected: the type and times from the data alone; the actions column still works",
      JSON.stringify(
        l[0].rows.map((r) => [r.type, r.timeOut, r.periodHidden, r.cells]),
      ) ===
        JSON.stringify([
          ["Periods · P3", "11:30 am – 12:50 pm (1h 20m)", null, 5],
        ]) &&
        l[0].head[2] === "Time out" &&
        (await p.evaluate(() => window.__restored)) === "ex-r1",
      l,
    );

    await shot(p, "dashboard-excusals-rejected");

    // Back and forth: nothing twice.
    await p.click("#ex-new");
    await settle(
      (x) => x[0]?.rows.length === 2 && x[0].rows.every((r) => r.marked),
    );
    await p.click("#ex-upcoming-tab");
    await settle(
      (x) => x.length === 2 && x.every((t) => t.rows.every((r) => r.marked)),
    );
    await p.click("#ex-new");
    l = await settle(
      (x) => x[0]?.rows.length === 2 && x[0].rows.every((r) => r.marked),
    );
    const counts = await p.evaluate(() => ({
      th: document.querySelectorAll(".tee-ex-timeout-th").length,
      td: document.querySelectorAll(".tee-ex-timeout-td").length,
      lines: document.querySelectorAll(".tee-dash-grade").length,
      now: document.querySelectorAll('[data-tee-feature="attendance-now"]')
        .length,
    }));
    check(
      "list to list and back: one header, one cell and one line per row; no Students-tab lines here",
      JSON.stringify(counts) ===
        JSON.stringify({ th: 1, td: 2, lines: 2, now: 0 }),
      counts,
    );

    // The dashboard's switch off: nothing of ours, Toddle's as it was.
    await setSetting("attendance", false);
    await p.waitForTimeout(600);
    const off = await p.evaluate(() => ({
      ours: document.querySelectorAll(
        '[data-tee-feature="attendance-excusals"], [data-tee-ex-cell], [data-tee-ex-hide], [data-tee-ex]',
      ).length,
      head: [...document.querySelectorAll("#exc thead th")].map(
        (c) => c.textContent,
      ),
    }));
    check(
      "the attendance switch off: nothing of ours on the tab, Toddle's columns as they were",
      off.ours === 0 &&
        JSON.stringify(off.head) ===
          JSON.stringify(["Student name", "Duration", "Excusal", "Attendance"]),
      off,
    );
    await setSetting("attendance", true);
    await p.close();

    /* Straight to the tab's own address: the Students tab never loaded,
       so no bell schedule and no grade names: the year group alone, and
       the excusal's own period times, marked ~. */
    const q = await open(ctx, "/platform/1/attendance-dashboard?tab=excusals");
    await q.waitForSelector(".tee-ex-timeout-td", { timeout: 8000 });
    await q.waitForTimeout(600);
    const direct = await q.evaluate(() => {
      const td = document.querySelector(".tee-ex-timeout-td");
      const span = td
        .querySelector('[data-tee-feature="attendance-excusals"]')
        ?.shadowRoot?.querySelector("span");
      return {
        line: document.querySelector(".tee-dash-grade")?.shadowRoot
          ?.lastElementChild?.textContent,
        time: td.querySelector('[data-tee-feature="attendance-excusals"]')
          ?.shadowRoot?.lastElementChild?.textContent,
        title: span?.title,
      };
    });
    check(
      "opened on its own: the year group its answer gives; the excusal's own times, marked ~ with why",
      direct.line === "Class of 2028" &&
        direct.time === "~7:00 – 8:00 am (1h)" &&
        direct.title === "from excusal, not the day's timetable",
      direct,
    );
    await q.close();

    /* The Students tab, untouched by any of it. */
    const r = await open(ctx, "/platform/1/attendance-dashboard?tab=students");
    await r.waitForSelector(".tee-dash-sub", { timeout: 8000 });
    await r.waitForTimeout(400);
    check(
      "the Students tab: no Time out column, nothing of the Excusals tab's",
      (await r.$$eval(
        '.tee-ex-timeout-th, [data-tee-feature="attendance-excusals"]',
        (x) => x.length,
      )) === 0,
    );
    await r.close();
  }

  /* ---- the class view: the class now, its teachers, their emails ---- */
  begin("Sidebar: the class now, on every dashboard tab and in the popover");
  {
    await ctx.clock.setSystemTime(at(12, 5));
    const view = (p) =>
      p.evaluate(() => {
        const box = document.querySelector(".tee-sb-view");
        if (!box) return null;
        const t = (q) =>
          [...box.querySelectorAll(q)].map((e) => e.textContent.trim());
        const rows = Object.fromEntries(
          [...box.querySelectorAll(".tee-sb-row")].map((r) => [
            r.querySelector(".tee-sb-label").textContent,
            r.querySelector(".tee-sb-value").textContent,
          ]),
        );
        const people = (sel) =>
          [...box.querySelectorAll(sel)].map((c) => ({
            name: c.querySelector(".tee-sb-person-name").firstChild.textContent,
            mail: c.querySelector(".tee-sb-mail")?.getAttribute("href") || null,
            msg: c.querySelector(".tee-sb-msg")?.getAttribute("aria-label"),
            msgHref: c.querySelector(".tee-sb-msg")?.getAttribute("href"),
            primary: !!c.querySelector(".tee-sb-badge"),
          }));
        return {
          title: box.querySelector(".tee-sb-view-title")?.textContent,
          now: box.querySelector(".tee-sb-now")?.textContent || null,
          back:
            document.querySelector(".tee-sb-panel .tee-sb-back")?.textContent ||
            null,
          focus: window.__deepActive()?.className || "",
          rows,
          /* the primary teacher: marked in the one list of teachers */
          primary: people(".tee-sb-teacher").filter((x) => x.primary),
          teachers: people(".tee-sb-teacher"),
          cards: box.querySelectorAll(".tee-sb-card").length,
          headings: t(".tee-sb-heading"),
          flags:
            /allergy/i.test(document.body.innerText) ||
            !!document.querySelector(".tee-sb-flags:not([hidden])")
              ?.offsetParent,
        };
      });

    // The dashboard's Students tab: the "Now:" line under a name.
    const p = await open(ctx, "/platform/1/attendance-dashboard?tab=students");
    await p.waitForSelector(".tee-dash-now-btn", { timeout: 8000 });
    await p.click(
      '[class*=avatarWithSubtextContainer]:has([aria-label="Show profile details for Moyo, Alex"]) .tee-dash-now-btn',
    );
    await p.waitForSelector(".tee-sb-panel .tee-sb-view .tee-sb-teacher", {
      timeout: 5000,
    });
    /* the room comes with today's timetable, the subjects and grades with
       their own request */
    await p
      .waitForFunction(
        () =>
          /Lab 2/.test(document.querySelector(".tee-sb-view")?.textContent) &&
          /Grade 12/.test(document.querySelector(".tee-sb-view")?.textContent),
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    let v = await view(p);
    check(
      "the Now line opens the sidebar on that class, in its block",
      v.title === "Chemistry 1" &&
        v.now === "Now · Block 3 · 11:30 - 12:50 pm" &&
        (await p.evaluate(() => window.__navigatedTo || null)) === null,
      v,
    );
    const titles = await p.evaluate(() =>
      [...document.querySelectorAll(".tee-sb-view .tee-sb-staff-title")].map(
        (e) => e.textContent,
      ),
    );
    check(
      "every teacher shows their Display Title under their name",
      JSON.stringify(titles) ===
        JSON.stringify(["Head of Science", "Grade 11 Coordinator"]),
      titles,
    );
    check(
      "the primary teacher first in the one list, marked Primary, with email and a message button; no separate card",
      JSON.stringify(v.primary) ===
        JSON.stringify([
          {
            name: "Ian Page",
            mail: "mailto:ian.page@school.example",
            msg: "Message Ian Page",
            msgHref: null,
            primary: true,
          },
        ]) &&
        v.teachers[0]?.name === "Ian Page" &&
        v.cards === 0,
      v,
    );
    check(
      "the Class section: the room, the course always, and the subjects and grades from their own request",
      JSON.stringify(v.rows) ===
        JSON.stringify({
          Room: "Lab 2",
          Course: "Chemistry",
          Subject: "Chemistry",
          Grades: "Grade 11, Grade 12",
        }),
      v.rows,
    );
    check(
      "every teacher on the class, primary first and marked, each with email and message",
      JSON.stringify(v.teachers.map((t) => [t.name, t.mail, t.msg])) ===
        JSON.stringify([
          ["Ian Page", "mailto:ian.page@school.example", "Message Ian Page"],
          [
            "Tari Teacher",
            "mailto:tari.teacher@school.example",
            "Message Tari Teacher",
          ],
        ]),
      v.teachers,
    );
    check(
      "focus moves to Back to the student; no flags in the view",
      v.back === "← Back to Moyo, Alex" &&
        /tee-sb-back/.test(v.focus) &&
        !v.flags,
      v,
    );
    await shot(p, "dashboard-class-view");
    check(
      "nothing is sent to Toddle's messaging until a message button is clicked",
      (await p.evaluate(() => window.__dispatched.length)) === 0,
    );
    await p.click('.tee-sb-teacher .tee-sb-msg[aria-label="Message Ian Page"]');
    /* the panel asks the page half, on their private channel: a moment */
    const dispatched = (n) =>
      p
        .waitForFunction((n) => window.__dispatched.length >= n, n, {
          timeout: 2000,
        })
        .catch(() => {});
    await dispatched(2);
    const sent = await p.evaluate(() => window.__dispatched);
    check(
      "the message button opens Toddle's own chat with that teacher: Toddle's two actions, nothing else",
      JSON.stringify(sent) ===
        JSON.stringify([
          {
            type: "SET_MESSAGING_USER_ID login",
            payload: { id: "5004", isFamilyChannel: false },
          },
          { type: "SET_GLOBAL_TRAY_RETRACTED_STATE login", payload: false },
        ]) && !!(await p.$(".tee-sb-view")),
      sent,
    );

    // A teacher's name opens them: student → class → staff, and Back the
    // way it came.
    await p.click('.tee-sb-teacher .tee-sb-stafflink[data-staff-id="5004"]');
    await p.waitForSelector(
      ".tee-sb-panel[data-tee-view=staff] .tee-sb-teaches",
      {
        timeout: 5000,
      },
    );
    await p
      .waitForSelector(".tee-sb-staffblocks .tee-sb-taught", { timeout: 5000 })
      .catch(() => {});
    const staff = await p.evaluate(() => {
      const box = document.querySelector(".tee-sb-staffview");
      const t = (q) =>
        [...box.querySelectorAll(q)].map((e) => e.textContent.trim());
      return {
        title: box.querySelector(".tee-sb-view-title")?.textContent,
        back: document.querySelector(".tee-sb-back")?.textContent,
        focus: window.__deepActive()?.className || "",
        email: box.querySelector(".tee-sb-hmail")?.textContent,
        mailto: box.querySelector(".tee-sb-hmailto")?.getAttribute("href"),
        message: box.querySelector(".tee-sb-msg")?.getAttribute("aria-label"),
        photo: !!box.querySelector("img"),
        rows: t(".tee-sb-row"),
        heading: box.querySelector(".tee-sb-teaches .tee-sb-heading")
          ?.textContent,
        classes: t(".tee-sb-taughtlist .tee-sb-taught-title"),
        today: t(".tee-sb-staffblocks .tee-sb-taught"),
        shown: [...document.querySelectorAll(".tee-sb-bar .tee-sb-actions > *")]
          .filter((b) => b.offsetParent)
          .map((b) => b.getAttribute("aria-label")),
        nested: document.querySelectorAll("button button, a button, button a")
          .length,
      };
    });
    check(
      "a teacher's name opens their view: name, email to copy or write, Message, title and role; Back to the class",
      staff.title === "Ian Page" &&
        staff.back === "← Back to Chemistry 1" &&
        /tee-sb-back/.test(staff.focus) &&
        staff.email === "ian.page@school.example" &&
        staff.mailto === "mailto:ian.page@school.example" &&
        staff.message === "Message Ian Page" &&
        !staff.photo &&
        JSON.stringify(staff.rows) ===
          JSON.stringify(["TitleHead of Science", "RoleTeacher"]) &&
        JSON.stringify(staff.shown) === '["Close student sidebar"]',
      staff,
    );
    check(
      "…what they teach the student: their classes (Primary marked) and today's blocks together",
      staff.heading === "Teaches Alex Moyo" &&
        JSON.stringify(staff.classes) === '["Chemistry 1Primary"]' &&
        JSON.stringify(staff.today) ===
          JSON.stringify([
            "Chemistry 1Now · Block 3 · 11:30 am – 12:50 pm · Lab 2",
          ]) &&
        staff.nested === 0,
      staff,
    );
    await shot(p, "sidebar-staff-view");
    await p.click('.tee-sb-taughtlist [data-class-id="7004"]');
    await p.waitForFunction(
      () =>
        document.querySelector(".tee-sb-panel")?.dataset.teeView === "class" &&
        document.querySelector(".tee-sb-back")?.textContent ===
          "← Back to Ian Page",
      null,
      { timeout: 5000 },
    );
    check(
      "one of their classes opens it, with Back to them",
      (await p.textContent(".tee-sb-view .tee-sb-view-title")) ===
        "Chemistry 1",
    );
    await p.click(".tee-sb-back");
    await p.waitForSelector(".tee-sb-panel[data-tee-view=staff]");
    await p.click(".tee-sb-back");
    await p.waitForFunction(
      () =>
        document.querySelector(".tee-sb-panel")?.dataset.teeView === "class",
    );
    check(
      "Back, Back: the class again, Back to the student, focus on the teacher's name",
      (await p.textContent(".tee-sb-back")) === "← Back to Moyo, Alex" &&
        (await p.evaluate(
          () => window.__deepActive()?.getAttribute("data-staff-id") === "5004",
        )),
    );
    await p.click(".tee-sb-back");
    await p.waitForSelector(".tee-sb-panel .tee-sb-details .tee-sb-classlink", {
      state: "attached",
    });
    check(
      "Back returns to the student, focus on that class",
      !(await p.$(".tee-sb-view")) &&
        (await p.evaluate(
          () => window.__deepActive()?.getAttribute("data-class-id") === "7004",
        )),
    );
    // The student, their advisor, their family channel, a family member.
    /* The advisor's row arrives from its own query. Without waiting for it
       the labels below are read mid-flight, and the check passes or fails on
       how fast the machine is — it was passing locally and failing in CI on
       the same commit. Wait for the row, then assert the whole list. */
    await p.waitForSelector(".tee-sb-advisor .tee-sb-msg", { timeout: 5000 });
    const labels = await p.evaluate(() =>
      [...document.querySelectorAll(".tee-sb-panel .tee-sb-msg")].map((b) =>
        b.getAttribute("aria-label"),
      ),
    );
    /* The homeroom advisor's button belongs here too — the advisor check
       above asserts the row carries one — but the list used to omit it and
       passed anyway, because the advisor query had not resolved by the time
       the labels were read. It is listed now, in DOM order, so the check
       stops depending on losing that race. */
    check(
      "message buttons for the student, their advisor, their family, and each family member",
      JSON.stringify(labels) ===
        JSON.stringify([
          "Message Moyo, Alex",
          "Message Ada Huang",
          "Message the family of Moyo, Alex",
          "Message Tendai Moyo",
          "Message Rudo Moyo",
        ]),
      labels,
    );
    await p.evaluate(() => (window.__dispatched.length = 0));
    await p.click('.tee-sb-bar .tee-sb-msg[aria-label="Message Moyo, Alex"]');
    await p.click(
      '.tee-sb-heading .tee-sb-msg[aria-label="Message the family of Moyo, Alex"]',
    );
    await p.click(
      '.tee-sb-contact .tee-sb-msg[aria-label="Message Tendai Moyo"]',
    );
    await dispatched(6);
    const chats = await p.evaluate(() => window.__dispatched);
    check(
      "…each opens its own chat: the student's, the family channel (the student's id), the parent's",
      JSON.stringify(
        chats
          .filter((a) => a.type === "SET_MESSAGING_USER_ID login")
          .map((a) => a.payload),
      ) ===
        JSON.stringify([
          { id: "8001", isFamilyChannel: false },
          { id: "8001", isFamilyChannel: true },
          { id: "9101", isFamilyChannel: false },
        ]) &&
        chats.length === 6 &&
        chats.every((a) =>
          /^SET_(MESSAGING_USER_ID|GLOBAL_TRAY_RETRACTED_STATE) login$/.test(
            a.type,
          ),
        ),
      chats,
    );

    // A class from the student's list: not the one now, so no block.
    await allTab(p);
    await p.click('.tee-sb-classlink[data-class-id="7001"]');
    await p.waitForSelector(".tee-sb-view .tee-sb-teacher");
    v = await view(p);
    check(
      "a class from the student's full list opens it too; not in its block now, so no block or room",
      v.title === "Biology 1" &&
        v.now === null &&
        !v.rows.Room &&
        !v.rows.Block &&
        v.primary[0]?.name === "Sam Price",
      v,
    );
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    check(
      "Esc in the class view goes back to the student, still open",
      !(await p.$(".tee-sb-view")) && !!(await p.$(".tee-sb-panel")),
    );
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    check("…and Esc again closes it", !(await p.$(".tee-sb-panel")));

    // The Periods tab: the teacher responsible.
    await p.goto(ORIGIN + "/platform/1/attendance-dashboard?tab=classes");
    await p.waitForSelector('[aria-label="Show profile details for Ian Page"]');
    await p.waitForTimeout(400);
    await p.click('[aria-label="Show profile details for Ian Page"]');
    await p.waitForSelector(".tee-sb-panel .tee-sb-view .tee-sb-teacher", {
      timeout: 5000,
    });
    v = await view(p);
    check(
      "Periods tab: the teacher responsible opens their row's class, in its block, no Back",
      v.title === "Chemistry 1" &&
        /* the dashboard's date is not known to be today: no Now */
        v.now === "Block 3 · 11:30 - 12:50 pm" &&
        v.back === null &&
        v.primary[0]?.name === "Ian Page",
      v,
    );
    await p.click('[aria-label="Show profile details for Tari Teacher"]');
    await p.waitForFunction(
      () =>
        document.querySelector(".tee-sb-view .tee-sb-view-title")
          ?.textContent === "Tari Teacher",
    );
    v = await view(p);
    const tari = await p.evaluate(() => ({
      email: document.querySelector(".tee-sb-staffview .tee-sb-hmail")
        ?.textContent,
      view: document.querySelector(".tee-sb-panel")?.dataset.teeView,
    }));
    check(
      "Periods tab: a teacher with no class in the row gets their own view: no Back, nothing about a student",
      v.title === "Tari Teacher" &&
        tari.view === "staff" &&
        v.back === null &&
        tari.email === "tari.teacher@school.example" &&
        JSON.stringify(v.rows) ===
          JSON.stringify({ Title: "Grade 11 Coordinator", Role: "Teacher" }) &&
        !v.headings.some((h) => h.startsWith("Teaches")),
      { v, tari },
    );
    await p.click(".tee-sb-panel .tee-sb-close");
    await p.waitForTimeout(200);
    check("× closes it", !(await p.$(".tee-sb-panel")));

    // The Excusals tab: a student's avatar.
    await p.goto(ORIGIN + "/platform/1/attendance-dashboard?tab=excusals");
    await p.waitForSelector('[aria-label="Show profile details for Chen, Bo"]');
    await p.waitForTimeout(400);
    await p.click('[aria-label="Show profile details for Chen, Bo"]');
    await p.waitForSelector(".tee-sb-panel .tee-sb-class-title", {
      state: "attached",
      timeout: 5000,
    });
    check(
      "Excusals tab: a student's avatar opens the student sidebar",
      (await p.textContent(".tee-sb-panel .tee-sb-name")) === "Chen, Bo" &&
        (await p.textContent(".tee-sb-panel .tee-sb-class-title")).startsWith(
          "Biology 2",
        ),
    );
    // 0.8.4: a long email never breaks mid-word; it is cut with an ellipsis
    // and the whole address is in its title.
    const longMail = await p
      .waitForSelector(".tee-sb-advisor .tee-sb-mail", { timeout: 5000 })
      .then(() =>
        p.evaluate(() => {
          const m = document.querySelector(".tee-sb-advisor .tee-sb-mail");
          const cs = getComputedStyle(m);
          const label = m.closest(".tee-sb-row").querySelector(".tee-sb-label");
          return {
            text: m.textContent,
            title: m.title,
            href: m.getAttribute("href"),
            lines: Math.round(
              m.getBoundingClientRect().height / parseFloat(cs.lineHeight),
            ),
            cut: m.scrollWidth > m.clientWidth,
            ellipsis:
              cs.textOverflow === "ellipsis" && cs.whiteSpace === "nowrap",
            inside:
              m.getBoundingClientRect().right <=
              document.querySelector(".tee-sb-panel").getBoundingClientRect()
                .right,
            labelWidth: Math.round(label.getBoundingClientRect().width),
          };
        }),
      )
      .catch((e) => ({ error: String(e) }));
    check(
      "a 40-character email stays on one line, cut with an ellipsis, the whole of it in its title; the label column stays 120px",
      longMail.text === "amara.duarte-whitfield@riverside.example" &&
        longMail.text.length === 40 &&
        longMail.title === longMail.text &&
        longMail.href === "mailto:" + longMail.text &&
        longMail.lines === 1 &&
        longMail.ellipsis &&
        longMail.inside &&
        longMail.labelWidth === 120,
      longMail,
    );
    // 0.8.4: a class whose two teachers both come back as primary (ELA on
    // live Toddle) shows one Primary pill at most, not two.
    await allTab(p);
    await p.click(".tee-sb-panel .tee-sb-classlink[data-class-id='7005']");
    await p.waitForSelector(".tee-sb-panel .tee-sb-view .tee-sb-teacher", {
      timeout: 5000,
    });
    const ela = await p.evaluate(() => ({
      teachers: document.querySelectorAll(".tee-sb-view .tee-sb-teacher")
        .length,
      pills: [
        ...document.querySelectorAll(".tee-sb-view .tee-sb-badge"),
      ].filter((b) => b.textContent === "Primary").length,
      meta: document.querySelector(
        ".tee-sb-class:has(.tee-sb-classlink[data-class-id='7005']) .tee-sb-class-meta",
      )?.textContent,
    }));
    check(
      "a class with two teachers both linked as primary: both listed, one or no Primary pill",
      ela.teachers === 2 && ela.pills <= 1,
      ela,
    );
    await p.close();

    // Class attendance (Toddle has a popover there): our panel, the class
    // view, Back in the top bar.
    const a = await open(ctx, "/platform/1/attendance");
    await a.waitForSelector(
      '[aria-label="Show profile details for Moyo, Alex"]',
    );
    await a.waitForTimeout(400);
    await a.click('[aria-label="Show profile details for Moyo, Alex"]');
    await a.waitForSelector(
      ".tee-sb-panel .tee-sb-classlink[data-class-id='7004']",
      { timeout: 5000, state: "attached" },
    );
    check(
      "one message button for the student (in the top bar), and the family's",
      (await a.$$('.tee-sb-msg[aria-label="Message Moyo, Alex"]')).length ===
        1 &&
        !!(await a.$(
          '.tee-sb-bar .tee-sb-msg[aria-label="Message Moyo, Alex"]',
        )) &&
        !!(await a.$(
          '.tee-sb-msg[aria-label="Message the family of Moyo, Alex"]',
        )),
    );
    await allTab(a);
    await a.click(".tee-sb-panel .tee-sb-classlink[data-class-id='7004']");
    await a.waitForSelector(".tee-sb-panel .tee-sb-view .tee-sb-teacher");
    v = await view(a);
    const bar = await a.evaluate(() => ({
      head: !!document.querySelector(".tee-sb-head")?.offsetParent,
      shown: [...document.querySelectorAll(".tee-sb-bar .tee-sb-actions > *")]
        .filter((b) => b.offsetParent)
        .map((b) => b.getAttribute("aria-label")),
      back: !!document.querySelector(
        ".tee-sb-bar .tee-sb-barleft .tee-sb-back",
      ),
      statusOneLine: (() => {
        const s = document.querySelector(".tee-sb-view .tee-sb-now");
        return (
          !!s &&
          s.getBoundingClientRect().height <=
            parseFloat(getComputedStyle(s).lineHeight) + 0.5
        );
      })(),
      popover: !!document.querySelector("[class*=popupContainer]"),
    }));
    check(
      "the class view: Back on the left of the top bar, only × on the right, the student's header set aside, the status on one line, no flags",
      v.title === "Chemistry 1" &&
        v.primary[0]?.name === "Ian Page" &&
        v.rows.Room === "Lab 2" &&
        v.now === "Now · Block 3 · 11:30 am – 12:50 pm" &&
        bar.back &&
        !bar.head &&
        JSON.stringify(bar.shown) === '["Close student sidebar"]' &&
        bar.statusOneLine &&
        !bar.popover &&
        !v.flags,
      { v, bar },
    );
    await a.locator(".tee-sb-panel").screenshot({
      path: join(artifacts, "header-class-view.png"),
    });
    await a.click(".tee-sb-back");
    await a.waitForTimeout(200);
    check(
      "…and Back brings the student back",
      !(await a.$(".tee-sb-view")) &&
        (await a.isVisible(".tee-sb-head .tee-sb-name")) &&
        !(await a.$(".tee-sb-back")),
    );
    await a.close();
  }

  /* ---- teachers as groups across a tab's classes, and by name ---- */
  begin("Sidebar: primary teachers of Today and All, and every teacher's name");
  {
    await ctx.clock.setSystemTime(at(12, 5));
    const g = await open(ctx, "/platform/1/attendance");
    const alex = '[aria-label="Show profile details for Moyo, Alex"]';
    await g.waitForSelector(alex);
    await g.waitForTimeout(400);
    await g.click(alex);
    await g.waitForSelector('.tee-sb-primarygrp[data-tee-primary="today"]', {
      timeout: 8000,
    });
    const group = (scope) =>
      g.evaluate((scope) => {
        const box = document.querySelector(
          `.tee-sb-primarygrp[data-tee-primary="${scope}"]`,
        );
        if (!box) return null;
        const grp = box.querySelector(".tee-sb-grp");
        return {
          inToday: !!box.closest(".tee-sb-todayslot"),
          atTop: box.parentElement.firstElementChild === box,
          label: box.querySelector(".tee-sb-primary-title")?.textContent,
          meta: box.querySelector(".tee-sb-primary-meta")?.textContent,
          expanded: box
            .querySelector(".tee-sb-primarybtn")
            .getAttribute("aria-expanded"),
          open: !grp.hidden,
          people: [...grp.querySelectorAll(".tee-sb-grpitem")].map((i) => [
            i.querySelector(".tee-sb-grpname").textContent,
            i.querySelector(".tee-sb-grpclasses")?.textContent || "",
          ]),
          ticked: [...grp.querySelectorAll(".tee-sb-grpcheck")].map(
            (c) => c.checked,
          ),
          mailto: grp.querySelector(".tee-sb-grp-mail")?.getAttribute("href"),
          actions: [...grp.querySelectorAll(".tee-sb-grpact")].map((a) =>
            a.textContent.trim(),
          ),
          msg: !!grp.querySelector(".tee-sb-msg"),
          status: grp.querySelector(".tee-sb-grpstatus")?.textContent,
        };
      }, scope);
    const todaySel = '.tee-sb-primarygrp[data-tee-primary="today"]';
    let today = await group("today");
    check(
      "Today: 'Primary teachers of today's classes' at the top of the tab, in today's timetable's slot, closed",
      today.inToday &&
        today.atTop &&
        today.label === "Primary teachers of today's classes" &&
        today.meta === "2 teachers" &&
        today.expanded === "false" &&
        !today.open,
      today,
    );
    await g.click(todaySel + " .tee-sb-primarybtn");
    today = await group("today");
    check(
      "…opened: each primary teacher once, with their class, all ticked, Email and Copy emails, no Message",
      today.open &&
        JSON.stringify(today.people) ===
          JSON.stringify([
            ["Ian Page", "Chemistry 1"],
            ["Sam Price", "Biology 1"],
          ]) &&
        JSON.stringify(today.ticked) === "[true,true]" &&
        today.mailto ===
          "mailto:ian.page@school.example,sam.price@school.example" &&
        JSON.stringify(today.actions) === '["Email","Copy emails"]' &&
        !today.msg &&
        today.status === "2 teachers ticked",
      today,
    );
    await g.click(todaySel + " .tee-sb-grpitem:nth-child(2) .tee-sb-grpcheck");
    await g.click(todaySel + " .tee-sb-grp-copy");
    check(
      "…unticking takes one off; Copy copies the ticked addresses and says so",
      await g
        .waitForFunction(
          (sel) =>
            document.querySelector(sel + " .tee-sb-grpstatus")?.textContent ===
              "Copied 1 email address" &&
            document
              .querySelector(sel + " .tee-sb-grp-mail")
              ?.getAttribute("href") === "mailto:ian.page@school.example",
          todaySel,
          { timeout: 3000 },
        )
        .then(() => true)
        .catch(() => false),
      await group("today"),
    );
    check(
      "…and nothing goes to Toddle's messaging",
      (await g.evaluate(() => window.__dispatched?.length || 0)) === 0,
    );
    await shot(g, "sidebar-primary-today");

    await allTab(g);
    const allSel = '.tee-sb-primarygrp[data-tee-primary="all"]';
    await g.click(allSel + " .tee-sb-primarybtn");
    const all = await group("all");
    check(
      "All: 'Primary teachers of all classes' at the top: every class's primary teacher once, all ticked",
      all.atTop &&
        !all.inToday &&
        all.label === "Primary teachers of all classes" &&
        JSON.stringify(all.people) ===
          JSON.stringify([
            ["Sam Price", "Biology 1"],
            ["Ian Page", "Chemistry 1"],
          ]) &&
        JSON.stringify(all.ticked) === "[true,true]" &&
        all.mailto ===
          "mailto:sam.price@school.example,ian.page@school.example" &&
        all.status === "2 teachers ticked",
      all,
    );
    await g.click(allSel + " .tee-sb-primarybtn");

    // Every teacher's name opens them: the primary teacher in All…
    await g.click('.tee-sb-class-meta .tee-sb-stafflink[data-staff-id="5003"]');
    await g.waitForSelector(".tee-sb-panel[data-tee-view=staff]");
    const sam = await g.evaluate(() => ({
      title: document.querySelector(".tee-sb-view-title")?.textContent,
      back: document.querySelector(".tee-sb-back")?.textContent,
      classes: [
        ...document.querySelectorAll(".tee-sb-taughtlist .tee-sb-taught-title"),
      ].map((e) => e.textContent),
    }));
    check(
      "the primary teacher's name in All opens them, Back to the student",
      sam.title === "Sam Price" &&
        sam.back === "← Back to Moyo, Alex" &&
        JSON.stringify(sam.classes) === '["Biology 1Primary"]',
      sam,
    );
    await g.click(".tee-sb-back");
    await g.waitForSelector(".tee-sb-details .tee-sb-classlink");
    check(
      "…and Back puts focus back on their name",
      await g.evaluate(
        () => window.__deepActive()?.getAttribute("data-staff-id") === "5003",
      ),
    );
    // …the homeroom advisor (on a class, but timetabled in none today)…
    await g.waitForSelector(".tee-sb-advisor .tee-sb-stafflink", {
      timeout: 5000,
    });
    await g.click(".tee-sb-advisor .tee-sb-stafflink");
    await g.waitForSelector(
      ".tee-sb-staffblocks, .tee-sb-staffdayslot .tee-sb-muted",
      {
        timeout: 5000,
      },
    );
    const ada = await g.evaluate(() => ({
      title: document.querySelector(".tee-sb-view-title")?.textContent,
      classes: [
        ...document.querySelectorAll(".tee-sb-taughtlist .tee-sb-taught-title"),
      ].map((e) => e.textContent),
      today: document.querySelector(".tee-sb-staffdayslot")?.textContent,
    }));
    check(
      "the homeroom advisor's name opens them: their class with the student, no blocks together today",
      ada.title === "Ada Huang" &&
        JSON.stringify(ada.classes) === '["Biology 1"]' &&
        ada.today === "No blocks together today",
      ada,
    );
    await g.click(".tee-sb-back");
    // …and a teacher on today's timetable, from the Today tab.
    await g.click(".tee-sb-tab[data-tab=today]");
    await g.click('.tee-sb-today .tee-sb-stafflink[data-staff-id="5004"]');
    await g.waitForSelector(".tee-sb-panel[data-tee-view=staff]");
    check(
      "a teacher's name on Today opens them, not their class",
      (await g.textContent(".tee-sb-view-title")) === "Ian Page" &&
        (await g.textContent(".tee-sb-back")) === "← Back to Moyo, Alex",
    );
    await g.click(".tee-sb-back");
    await g.waitForSelector(".tee-sb-head .tee-sb-name");
    check(
      "a row's class and a teacher's name are side by side, never one control inside another",
      (await g.evaluate(
        () =>
          document.querySelectorAll("button button, a button, button a").length,
      )) === 0,
    );
    await g.close();

    // A school's Toddle refusing the class details' field names: the class
    // and its teachers as ever, no Subject or Grade row, asked once only.
    detailsTrouble.refuse = true;
    detailsTrouble.asked = 0;
    const r = await open(ctx, "/platform/1/attendance");
    await r.waitForSelector(alex);
    await r.waitForTimeout(400);
    await r.click(alex);
    await r.waitForSelector(
      ".tee-sb-panel .tee-sb-classlink[data-class-id='7004']",
      {
        state: "attached",
        timeout: 5000,
      },
    );
    await allTab(r);
    await r.click(".tee-sb-classlink[data-class-id='7004']");
    await r.waitForSelector(".tee-sb-view .tee-sb-teacher", { timeout: 5000 });
    await r.waitForTimeout(500);
    const rows = () =>
      r.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll(".tee-sb-classinfo .tee-sb-row")].map(
            (x) => [
              x.querySelector(".tee-sb-label").textContent,
              x.querySelector(".tee-sb-value").textContent,
            ],
          ),
        ),
      );
    const refused = {
      rows: await rows(),
      teachers: (await r.$$(".tee-sb-view .tee-sb-teacher")).length,
      asked: detailsTrouble.asked,
    };
    check(
      "Toddle refusing the subjects and grades: the class and its teachers still show, only those rows are missing",
      refused.rows.Course === "Chemistry" &&
        !("Subject" in refused.rows) &&
        !("Grades" in refused.rows) &&
        refused.teachers === 2 &&
        refused.asked === 1,
      refused,
    );
    await r.click(".tee-sb-back");
    await allTab(r);
    await r.click(".tee-sb-classlink[data-class-id='7001']");
    await r.waitForSelector(".tee-sb-view .tee-sb-teacher", { timeout: 5000 });
    await r.waitForTimeout(500);
    const again = { rows: await rows(), asked: detailsTrouble.asked };
    check(
      "…and they are not asked again for another class on that page",
      again.rows.Course === "Biology" &&
        !("Subject" in again.rows) &&
        again.asked === 1,
      again,
    );
    detailsTrouble.refuse = false;
    await r.close();
  }

  /* ---- the student now: their mark, and where they are ---- */
  begin("Sidebar: the student's attendance now, and where they are");
  {
    const card = (p) =>
      p.evaluate(() => {
        const c = document.querySelector(".tee-sb-nowcard");
        if (!c) return null;
        const code = c.querySelector(".tee-sb-nowchip .tee-sb-code");
        const chip =
          code && !code.classList.contains("tee-sb-code-none") ? code : null;
        const cs = chip && getComputedStyle(chip);
        return {
          /* not marked: the words shown beside Toddle's empty circle */
          status: chip
            ? chip.textContent
            : c.querySelector(".tee-sb-nowchip .tee-sb-unmarked-text")
                ?.textContent,
          color: cs ? cs.backgroundColor : null,
          /* Toddle's chip: a 24px circle, white text, the code's name in its label */
          round: cs
            ? [cs.width, cs.height, cs.borderRadius, cs.color].join(" ")
            : null,
          name: chip ? chip.getAttribute("aria-label") : null,
          text: c.innerText,
          where: [...c.querySelectorAll(".tee-sb-where > div")].map(
            (d) => d.textContent,
          ),
          /* full width, right under the photo and name */
          beside: !!c
            .closest(".tee-sb-nowslot")
            ?.previousElementSibling?.matches(".tee-sb-head"),
        };
      });
    const tick = async (h, m) => {
      await ctx.clock.setSystemTime(at(h, m));
      await ctx.clock.runFor(31000);
    };

    await ctx.clock.setSystemTime(at(9, 0));
    const a = await open(ctx, "/platform/1/attendance");
    const alex = '[aria-label="Show profile details for Moyo, Alex"]';
    await a.waitForSelector(alex);
    await a.waitForTimeout(400);
    await a.click(alex);
    await a.waitForSelector(".tee-sb-nowcard .tee-sb-muted", { timeout: 8000 });
    let c = await card(a);
    check(
      "inside a marked block: the mark, in its colour, and where (block, class, room, teacher)",
      c.status === "P" &&
        c.color === "rgb(34, 197, 94)" &&
        c.round === "24px 24px 50% rgb(255, 255, 255)" &&
        c.name === "Attendance for this block: Present" &&
        !/Present/.test(c.text) &&
        JSON.stringify(c.where) ===
          JSON.stringify([
            "Block 1 · 8:30 am – 9:50 am",
            "Biology 1",
            "Room 4 · Sam Price · Biology Teacher",
          ]) &&
        c.beside,
      c,
    );
    await shot(a, "sidebar-now");
    await a.click(".tee-sb-where");
    await a.waitForSelector(".tee-sb-view .tee-sb-teacher");
    check(
      "clicking where they are opens that class, in its block",
      (await a.textContent(".tee-sb-view .tee-sb-view-title")) ===
        "Biology 1" &&
        (await a.textContent(".tee-sb-view .tee-sb-now")) ===
          "Now · Block 1 · 8:30 am – 9:50 am",
    );
    await a.keyboard.press("Escape");
    await a.waitForSelector(".tee-sb-nowcard");

    // Before the first block, and between blocks: what is next.
    const nowText = () =>
      a.evaluate(() =>
        document
          .querySelector(".tee-sb-nowcard")
          ?.innerText.replace(/\s+/g, " ")
          .trim(),
      );
    await tick(7, 0);
    await a
      .waitForFunction(
        () => document.querySelector(".tee-sb-nowhead")?.textContent === "Next",
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    let nt = await nowText();
    check(
      "before the first block: Next, with its time, class and room",
      (nt || "").startsWith(
        "NEXT Block 1 · 8:30 am – 9:50 am Biology 1 Room 4",
      ),
      nt,
    );
    await tick(10, 0);
    await a
      .waitForFunction(
        () =>
          /Block 3/.test(
            document.querySelector(".tee-sb-nowcard")?.textContent || "",
          ),
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    nt = await nowText();
    check(
      "between blocks: Next, and today's marks so far",
      nt === "NEXT Block 3 · 11:30 am – 12:50 pm Chemistry 1 Lab 2 P ×1",
      nt,
    );

    await tick(12, 5);
    await a
      .waitForFunction(
        () =>
          document.querySelector(".tee-sb-nowcard .tee-sb-where-class")
            ?.textContent === "Chemistry 1",
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    c = await card(a);
    check(
      "inside a block with no mark yet: 'Not marked yet', and the class there",
      c?.status === "Not marked yet" &&
        JSON.stringify(c.where) ===
          JSON.stringify([
            "Block 3 · 11:30 am – 12:50 pm",
            "Chemistry 1",
            "Lab 2 · Ian Page · Head of Science",
          ]),
      c,
    );
    await tick(18, 0);
    await a.waitForTimeout(300);
    nt = await nowText();
    check(
      "after the last block: the day is over, with today's marks counted",
      nt === "SCHOOL DAY OVER P ×1" && !/Present/.test(nt || ""),
      nt,
    );

    // Each thing once: name, grade, email, student ID, contacts, classes.
    const once = await a.evaluate(() => {
      const text = document.querySelector(".tee-sb-panel").innerText;
      const count = (s) => text.split(s).length - 1;
      return Object.fromEntries(
        [
          "Moyo, Alex",
          "Grade 11",
          "alex.moyo@school.example",
          "S-1001",
          "Tendai Moyo",
          "Farai T Moyo",
          "Rudo Moyo",
          "Biology 1",
          "Chemistry 1",
        ].map((k) => [k, count(k)]),
      );
    });
    check(
      "each of name, grade, email, student ID, every contact and every class appears exactly once",
      Object.values(once).every((n) => n === 1) &&
        (await a.$$(".tee-sb-avatar")).length === 1,
      once,
    );
    await a.close();

    // Today and All, as tabs: in time order, by mouse and by keyboard.
    await ctx.clock.setSystemTime(at(9, 0));
    const t = await open(ctx, "/platform/1/attendance");
    await t.waitForSelector(alex);
    await t.waitForTimeout(400);
    await t.click(alex);
    await t.waitForSelector(".tee-sb-today .tee-sb-slot", { timeout: 8000 });
    const tabs = () =>
      t.evaluate(() => ({
        selected: [...document.querySelectorAll(".tee-sb-tab")].map(
          (b) =>
            b.getAttribute("data-tab") + ":" + b.getAttribute("aria-selected"),
        ),
        shown: [...document.querySelectorAll(".tee-sb-tabpanel")]
          .filter((p) => !p.hidden)
          .map((p) => p.getAttribute("data-tab")),
        focus: window.__deepActive()?.getAttribute("data-tab") || null,
        today: [...document.querySelectorAll(".tee-sb-today .tee-sb-slot")].map(
          (li) => ({
            when: li.className.replace(/.*tee-sb-slot-/, ""),
            text: li.innerText.replace(/\s+/g, " ").trim(),
            current: li.getAttribute("aria-current"),
          }),
        ),
        roles:
          document.querySelector(".tee-sb-tabs")?.getAttribute("role") ===
            "tablist" &&
          [...document.querySelectorAll(".tee-sb-tabpanel")].every(
            (p) =>
              p.getAttribute("role") === "tabpanel" &&
              document.getElementById(p.getAttribute("aria-labelledby")),
          ),
      }));
    let tb = await tabs();
    const todayV2 = tb.today;
    check(
      "Classes: the Today tab first, today's classes in time order, the one now marked",
      JSON.stringify(tb.selected) === '["today:true","all:false"]' &&
        JSON.stringify(tb.shown) === '["today"]' &&
        tb.roles &&
        JSON.stringify(tb.today) ===
          JSON.stringify([
            {
              when: "now",
              text: "Block 1 · 8:30 am – 9:50 am Biology 1 Room 4 · Sam Price · Biology Teacher P",
              current: "time",
            },
            {
              when: "later",
              text: "Block 3 · 11:30 am – 12:50 pm Chemistry 1 Lab 2 · Ian Page · Head of Science",
              current: null,
            },
          ]),
      tb,
    );
    // Attendance codes: the day's in the header, each period's on its row.
    const codes = await t.evaluate(() => {
      const c = (el) =>
        el && {
          text: el.textContent,
          name: el.getAttribute("aria-label"),
          bg: getComputedStyle(el).backgroundColor,
          right:
            Math.round(el.getBoundingClientRect().right) >=
            Math.round(
              el
                .closest(".tee-sb-slotbtn, .tee-sb-dailyslot")
                .getBoundingClientRect().right,
            ) -
              12,
        };
      return {
        daily: c(document.querySelector(".tee-sb-dailyslot .tee-sb-code")),
        rows: [
          ...document.querySelectorAll(".tee-sb-today .tee-sb-slotbtn"),
        ].map((b) => c(b.querySelector(".tee-sb-code")) || null),
      };
    });
    check(
      "the day's attendance code in the header: its short form on its colour, its name for screen readers",
      codes.daily?.text === "P" &&
        codes.daily.name === "Daily attendance: Present" &&
        codes.daily.bg === "rgb(34, 197, 94)",
      codes.daily,
    );
    check(
      "each class in Today: its period's code at the far right; nothing for one still to come",
      codes.rows[0]?.text === "P" &&
        codes.rows[0].name === "Attendance: Present" &&
        codes.rows[0].bg === "rgb(34, 197, 94)" &&
        codes.rows[0].right &&
        codes.rows[1] === null,
      codes.rows,
    );

    // Block 1 over: it goes to the bottom, by itself.
    await ctx.clock.setSystemTime(at(10, 0));
    await ctx.clock.runFor(31000);
    await t.waitForTimeout(300);
    const reordered = (await tabs()).today.map(
      (x) => x.when + ":" + x.text.split(" ")[1],
    );
    check(
      "Today re-orders as blocks end: what is to come first, what is over at the bottom",
      JSON.stringify(reordered) === '["later:3","past:1"]',
      reordered,
    );
    await ctx.clock.setSystemTime(at(13, 0));
    await ctx.clock.runFor(31000);
    await t.waitForTimeout(300);
    const dash = await t.evaluate(() =>
      [...document.querySelectorAll(".tee-sb-today .tee-sb-slotbtn")].map(
        (b) => {
          const c = b.querySelector(".tee-sb-code");
          return c && [c.textContent, c.getAttribute("aria-label")];
        },
      ),
    );
    check(
      "a period over with no mark shows a muted –",
      JSON.stringify(dash) ===
        JSON.stringify([
          ["P", "Attendance: Present"],
          ["–", "Attendance: not marked"],
        ]),
      dash,
    );
    // A student with no daily mark: no daily code at all.
    await t.click('[aria-label="Show profile details for Chen, Bo"]');
    await t.waitForFunction(
      () =>
        document
          .querySelector(".tee-sb-panel .tee-sb-name")
          ?.textContent.startsWith("Chen") &&
        document.querySelector(".tee-sb-today .tee-sb-slot"),
      null,
      { timeout: 8000 },
    );
    await t.waitForTimeout(400);
    check(
      "no daily mark (the school keeps none): no daily code",
      !(await t.$(".tee-sb-dailyslot .tee-sb-code")),
    );
    await t.click('[aria-label="Show profile details for Moyo, Alex"]');
    await t.waitForSelector(".tee-sb-today .tee-sb-slot", { timeout: 8000 });
    await ctx.clock.setSystemTime(at(9, 0));
    await ctx.clock.runFor(31000);
    await t.waitForTimeout(300);
    await allTab(t);
    tb = await tabs();
    check(
      "a click on All shows every class",
      JSON.stringify(tb.selected) === '["today:false","all:true"]' &&
        JSON.stringify(tb.shown) === '["all"]' &&
        (await t.isVisible('.tee-sb-classlink[data-class-id="7001"]')),
      tb,
    );
    await t.focus(".tee-sb-tab[data-tab=all]");
    await t.keyboard.press("ArrowLeft");
    tb = await tabs();
    check(
      "arrow keys move between the tabs, focus with them",
      JSON.stringify(tb.shown) === '["today"]' && tb.focus === "today",
      tb,
    );
    await t.keyboard.press("End");
    tb = await tabs();
    check(
      "…End goes to All",
      JSON.stringify(tb.shown) === '["all"]' && tb.focus === "all",
      tb,
    );
    await t.keyboard.press("Home");
    await t.click('.tee-sb-today .tee-sb-slotopen[data-class-id="7004"]');
    await t.waitForSelector(".tee-sb-view .tee-sb-teacher");
    check(
      "a class later in Today opens it, labelled Next with its block (not Now), its room from the timetable",
      (await t.textContent(".tee-sb-view .tee-sb-now")) ===
        "Next · Block 3 · 11:30 am – 12:50 pm" &&
        (await t.evaluate(() =>
          [...document.querySelectorAll(".tee-sb-view .tee-sb-row")]
            .filter(
              (r) => r.querySelector(".tee-sb-label").textContent === "Room",
            )
            .map((r) => r.querySelector(".tee-sb-value").textContent)
            .join(),
        )) === "Lab 2",
    );
    await t.close();

    // A school on Toddle's newer timetable: the same Today.
    const v3 = await ctx.newPage();
    const asked3 = [];
    v3.on("request", (r) => {
      if (r.url() === API && r.method() === "POST")
        asked3.push(r.postData() || "");
    });
    await v3.goto(ORIGIN + "/platform/1/attendance?tt3=1");
    await v3.waitForSelector(alex);
    await v3.waitForTimeout(400);
    await v3.click(alex);
    await v3.waitForSelector(".tee-sb-today .tee-sb-slot", { timeout: 8000 });
    const today3 = await v3.evaluate(() =>
      [...document.querySelectorAll(".tee-sb-today .tee-sb-slot")].map(
        (li) => ({
          when: li.className.replace(/.*tee-sb-slot-/, ""),
          text: li.innerText.replace(/\s+/g, " ").trim(),
          current: li.getAttribute("aria-current"),
        }),
      ),
    );
    check(
      "the newer timetable (V3): its own query, the same Today",
      JSON.stringify(today3) === JSON.stringify(todayV2) &&
        asked3.some((b) => /teeStudentDayV3/.test(b)) &&
        !asked3.some((b) => /"teeStudentDay"/.test(b)),
      today3,
    );
    await v3.close();

    // No school today: the tab stays, and says so.
    const sat = new Date(at(10, 0));
    sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7));
    await ctx.clock.setSystemTime(sat);
    const w = await open(ctx, "/platform/1/attendance");
    await w.waitForSelector(alex);
    await w.waitForTimeout(400);
    await w.click(alex);
    await w.waitForSelector(".tee-sb-todayslot .tee-sb-muted", {
      timeout: 8000,
    });
    await w
      .waitForFunction(
        () =>
          document.querySelector(".tee-sb-todayslot")?.textContent ===
          "No classes today",
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    check(
      "a day with no classes: 'No classes today' on the Now card and in the Today tab, which stays",
      (await w.textContent(".tee-sb-todayslot")) === "No classes today" &&
        !!(await w.$(".tee-sb-tab[data-tab=today]")) &&
        (await w.textContent(".tee-sb-nowcard .tee-sb-nowline")) ===
          "No classes today",
    );
    await w.close();

    // On the dashboard: from what the Students tab already loaded.
    await ctx.clock.setSystemTime(at(9, 0));
    const d = await ctx.newPage();
    const asked = [];
    d.on("request", (r) => {
      if (r.url() === API && r.method() === "POST")
        asked.push(r.postData() || "");
    });
    await d.goto(ORIGIN + "/platform/1/attendance-dashboard?tab=students");
    await d.waitForSelector(alex);
    await d.waitForTimeout(400);
    await d.click(alex);
    await d.waitForSelector(".tee-sb-panel .tee-sb-nowcard .tee-sb-where", {
      timeout: 8000,
    });
    c = await card(d);
    check(
      "on the dashboard: the same card, the room and teacher from the timetable (one request for the student)",
      c.status === "P" &&
        JSON.stringify(c.where) ===
          JSON.stringify([
            "Block 1 · 8:30 am – 9:50 am",
            "Biology 1",
            "Room 4 · Sam Price · Biology Teacher",
          ]) &&
        asked.filter((b) => /teeStudentDay/.test(b)).length === 1,
      {
        c,
        asked: asked.map((b) => (b.match(/"operationName":"(\w+)"/) || [])[1]),
      },
    );
    await d.close();
  }

  /* ---- flags in our own panel, and the one reveal ---- */
  begin("Sidebar: flags shown or concealed, and Show flags for one student");
  {
    const p = await ctx.newPage();
    const asked = [];
    p.on("request", (r) => {
      if (r.url() === API && r.method() === "POST")
        asked.push(r.postData() || "");
    });
    await p.goto(ORIGIN + "/platform/1/attendance-dashboard?tab=students");
    const alex = '[aria-label="Show profile details for Moyo, Alex"]';
    const bo = '[aria-label="Show profile details for Chen, Bo"]';
    await p.waitForSelector(alex);
    await p.waitForTimeout(400);
    await p.click(alex);
    await p.waitForSelector(".tee-sb-flaglist .tee-sb-flag", {
      timeout: 8000,
    });
    const alertsAsked = () =>
      asked.filter((b) => /teeStudentAlerts/.test(b)).length;
    const look = () =>
      p.evaluate(() => {
        const list = document.querySelector(".tee-sb-flaglist");
        const flag = list?.querySelector(".tee-sb-flag");
        const cs = flag ? getComputedStyle(flag) : null;
        return {
          text: list?.textContent || "",
          concealed:
            !!cs &&
            /grayscale\(1\)/.test(cs.filter) &&
            /blur\(/.test(cs.filter) &&
            parseFloat(cs.opacity) <= 0.4,
          shown: !!cs && cs.filter === "none" && cs.opacity === "1",
          eye:
            document
              .querySelector(".tee-sb-flagsection .tee-sb-flags")
              ?.textContent.trim() || null,
          links: document.querySelectorAll(".tee-sb-flag-link").length,
        };
      });
    await p.mouse.move(10, 700);
    let f = await look();
    check(
      "concealed: the flags are there (type, title, description), concealed with no colour, with Show flags",
      /Medical\s*Medical: test allergy\s*Carries an inhaler/.test(f.text) &&
        f.concealed &&
        f.eye === "Show flags" &&
        alertsAsked() === 1,
      f,
    );
    // a pointer resting on a flag in the panel shows nothing
    await p.hover(".tee-sb-flaglist .tee-sb-flag", { force: true });
    await p.waitForTimeout(900);
    const rested = await look();
    check(
      "🔍 concealed: a pointer resting on a flag in the panel does not show it",
      rested.concealed,
      rested,
    );
    await p.click(".tee-sb-flagsection .tee-sb-flags");
    await p.mouse.move(10, 700);
    f = await look();
    check(
      "Show flags shows them here; the button says Conceal flags",
      f.shown && f.eye === "Conceal flags",
      f,
    );
    await p.keyboard.press("Escape");
    await p.click(alex);
    await p.waitForSelector(".tee-sb-flaglist .tee-sb-flag", {
      timeout: 8000,
    });
    await p.mouse.move(10, 700);
    f = await look();
    check(
      "closed and opened again: concealed again (the reveal is never kept), asked afresh",
      f.concealed && f.eye === "Show flags" && alertsAsked() === 2,
      f,
    );
    await p.keyboard.press("Escape");
    await setFlagsConcealed(false);
    await p.waitForTimeout(500);
    await p.click(alex);
    await p
      .waitForSelector(".tee-sb-flaglist .tee-sb-flag", { timeout: 5000 })
      .catch(() => {});
    f = await look();
    check(
      "flags shown: shown on open, as Toddle gives them, no Show flags",
      /test allergy/.test(f.text) && f.shown && f.eye === null,
      f,
    );
    await p.close();

    /* Open in Toddle: Toddle's own popover for the student, with its flags,
       shown or concealed; never hidden. */
    const section =
      "[class*=popupContainer] [class*=StudentAlertsSection__studentAlertsSection]";
    const popLook = (a) =>
      a.evaluate((sel) => {
        const s = document.querySelector(sel);
        const cs = s ? getComputedStyle(s) : null;
        return {
          for:
            document.querySelector("[class*=BasicAccessPoint__name]")
              ?.textContent || null,
          text: s?.textContent || "",
          display: cs?.display ?? null,
          concealed:
            !!cs &&
            /grayscale\(1\)/.test(cs.filter) &&
            /blur\(/.test(cs.filter) &&
            parseFloat(cs.opacity) <= 0.4,
          shown: !!cs && cs.filter === "none" && cs.opacity === "1",
          panel: !!document.querySelector(".tee-sb-panel"),
          eye: !!document.querySelector(".tee-sb-popover-eye"),
        };
      }, section);
    const openInToddle = async (a) => {
      await a.waitForSelector(".tee-sb-flags-toddle", { timeout: 8000 });
      await a.mouse.move(700, 700);
      await a.click(".tee-sb-flags-toddle");
      const there = await a
        .waitForSelector(section, { state: "visible", timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      /* rest the pointer on Toddle's popover, as a teacher reading it does:
         it stays open, and a pointer on it reveals nothing */
      await a.hover("[class*=popupContainer]");
      return there;
    };
    /* After a click in the sidebar the pointer has left Toddle's popover,
       which closes 150ms later (as Toddle's does): back on it if it is
       still there, else open it again as a teacher would, with Open in
       Toddle. (Hovering one already gone waited 30 seconds, and failed the
       run now and then.) */
    const backToPopover = async (a) => {
      const pop = await a.$("[class*=popupContainer]");
      if (
        pop &&
        (await pop.hover({ timeout: 1000 }).then(
          () => true,
          () => false,
        ))
      )
        return;
      await openInToddle(a);
    };
    for (const concealed of [false, true]) {
      await setFlagsConcealed(concealed);
      const a = await open(ctx, "/platform/1/attendance");
      await a.waitForSelector(alex);
      await a.waitForTimeout(400);
      await a.click(alex);
      const there = await openInToddle(a);
      await a.waitForTimeout(600);
      const pop = await popLook(a);
      const icons = await flagLook(a);
      check(
        `Open in Toddle brings up Toddle's own popover with its flags, never hidden (${concealed ? "concealed: no colour, no hover reveal, no eye of ours" : "shown: untouched"}); Toddle's flag icons stay too`,
        there &&
          /test allergy/.test(pop.text) &&
          pop.display !== "none" &&
          !pop.eye &&
          (concealed ? pop.concealed : pop.shown) &&
          pop.panel &&
          icons.length > 1 &&
          (concealed ? allConcealed(icons) : allShown(icons)),
        { pop, icons },
      );
      if (!concealed) {
        await a.close();
        continue;
      }

      /* Concealed: the sidebar's Show flags shows this student's flags in
         the panel, in their popover and on their row, and no one else's. */
      await a.click(".tee-sb-flagsection .tee-sb-flags");
      await backToPopover(a);
      const alexOnly = (l) =>
        l.filter((x) => x.of === "8001").every((x) => x.visible && x.shown) &&
        l
          .filter((x) => x.of === "8002")
          .every((x) => x.visible && x.concealed) &&
        l.some((x) => x.of === "8002");
      const r = await flagsUntil(a, alexOnly);
      const rp = await popLook(a);
      check(
        "Show flags (concealed): this student's flags in their own Toddle popover and on their row; every other student's stay concealed",
        r.ok && rp.for === "Moyo, Alex" && rp.shown,
        { look: r.look, pop: rp },
      );
      await shot(a, "flags-reveal-one-student");

      /* another student opens: the reveal ends everywhere */
      await a.mouse.move(700, 700);
      await a.click(bo);
      await a.waitForFunction(
        () =>
          document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent ===
          "Chen, Bo",
        null,
        { timeout: 5000 },
      );
      const ended = await flagsUntil(a, allConcealed);
      /* the new student's panel draws its flags a moment after their name */
      const endedPanel = await a
        .waitForFunction(
          () => document.querySelectorAll("[data-tee-flags]").length === 0,
          null,
          { timeout: 4000 },
        )
        .then(() =>
          a.waitForSelector(".tee-sb-flaglist.tee-sb-concealed", {
            timeout: 4000,
          }),
        )
        .then(
          () => true,
          () => false,
        );
      check(
        "🔍 another student opens: the first student's flags are concealed again, on the page and in the panel",
        ended.ok && endedPanel,
        ended.look,
      );
      /* their own popover and Show flags: theirs only */
      const boThere = await openInToddle(a);
      await a.waitForTimeout(400);
      const boPop = await popLook(a);
      check(
        "the new student's popover comes concealed, until Show flags",
        boThere && boPop.for === "Chen, Bo" && boPop.concealed,
        boPop,
      );
      await a.click(".tee-sb-flagsection .tee-sb-flags");
      await backToPopover(a);
      const boOnly = (l) =>
        l.filter((x) => x.of === "8002").every((x) => x.visible && x.shown) &&
        l
          .filter((x) => x.of === "8001")
          .every((x) => x.visible && x.concealed) &&
        l.some((x) => x.of === "8002");
      const rb = await flagsUntil(a, boOnly);
      const rbPop = await popLook(a);
      check(
        "Show flags for them: their popover and row only",
        rb.ok && rbPop.for === "Chen, Bo" && rbPop.shown,
        { look: rb.look, pop: rbPop },
      );

      /* a page script cannot reveal: not by marking a flag, not by a
         forged flags message, not by clicking our button */
      await a.mouse.move(700, 700);
      await a.click(".tee-sb-flagsection .tee-sb-flags"); // conceal again
      const forged = await a.evaluate(async () => {
        const flags = [
          ...document.querySelectorAll(
            ".StudentAlerts__container___t, [class*=StudentAlertsSection]",
          ),
        ];
        const token = [...document.querySelectorAll("[data-tee-flags]")]
          .map((e) => e.getAttribute("data-tee-flags"))
          .find(Boolean);
        flags.forEach((e) =>
          e.setAttribute("data-tee-flags", token || "0".repeat(32)),
        );
        window.postMessage(
          {
            source: "GBX_FLAGS",
            type: "GBX_FLAGS_STATE",
            hidden: true,
            reveal: "8001",
            nonce: "",
          },
          location.origin,
        );
        document.querySelector(".tee-sb-flagsection .tee-sb-flags")?.click();
        await new Promise((r) => setTimeout(r, 600));
        return [
          ...document.querySelectorAll(".StudentAlerts__container___t"),
        ].map((e) => {
          const cs = getComputedStyle(e);
          return cs.filter !== "none" && parseFloat(cs.opacity) <= 0.4;
        });
      });
      check(
        "🔍 a page script reveals nothing: a forged mark, a forged message, a scripted click on Show flags",
        forged.length > 1 &&
          forged.every(Boolean) &&
          (await popLook(a).then((x) => !x.text || x.concealed)) &&
          (await a.textContent(".tee-sb-flagsection .tee-sb-flags")) ===
            "Show flags",
        forged,
      );

      /* the sidebar closes: the reveal ends */
      await a.click(".tee-sb-flagsection .tee-sb-flags");
      await flagsUntil(a, (l) => l.some((x) => x.of === "8002" && x.shown));
      await a.keyboard.press("Escape");
      const closed = await flagsUntil(a, allConcealed);
      check(
        "🔍 the sidebar closes: every flag is concealed again, nothing marked",
        closed.ok &&
          (await a.evaluate(
            () => document.querySelectorAll("[data-tee-flags]").length,
          )) === 0,
        closed.look,
      );

      /* the teacher conceals again (shown, then concealed): the reveal ends */
      await a.click(alex);
      await a.waitForSelector(".tee-sb-flagsection .tee-sb-flags", {
        timeout: 8000,
      });
      await a.click(".tee-sb-flagsection .tee-sb-flags");
      await flagsUntil(a, (l) => l.some((x) => x.of === "8001" && x.shown));
      await setFlagsConcealed(false);
      await flagsUntil(a, allShown);
      await setFlagsConcealed(true);
      const again = await flagsUntil(a, allConcealed);
      check(
        "🔍 shown and concealed again: everything concealed, the reveal does not come back",
        again.ok &&
          (await a.$eval(".tee-sb-flaglist", (e) =>
            e.classList.contains("tee-sb-concealed"),
          )),
        again.look,
      );
      await a.close();
    }

    /* The gradebook grid (a canvas): concealed, no row draws its flag
       icons; Show flags draws that student's row's icons again, no one
       else's, told on the canvas half's private channel (step 8). */
    const gg = await open(ctx, "/platform/1/gradebook/grid");
    await gg.waitForSelector(".cell.student");
    const icons = () =>
      gg.evaluate(() =>
        [0, 1].map(
          (r) =>
            window.__gridProps?.getCellContent([0, r])?.data?.alertIcons
              ?.length ?? -1,
        ),
      );
    const iconsUntil = async (want) => {
      const end = Date.now() + 5000;
      let got = await icons();
      while (JSON.stringify(got) !== JSON.stringify(want) && Date.now() < end) {
        await gg.waitForTimeout(150);
        got = await icons();
      }
      return got;
    };
    let gi = await iconsUntil([0, 0]);
    check(
      "gradebook grid, concealed: no row draws its flag icons",
      JSON.stringify(gi) === "[0,0]",
      gi,
    );
    /* 🔍 a page script cannot show them: the old window message, with or
       without a guessed secret, and no secret on <html> to read */
    const forgedGrid = await gg.evaluate(async () => {
      for (const nonce of [undefined, "", "0".repeat(32)])
        window.postMessage(
          {
            source: "GBX_FLAGS",
            type: "GBX_FLAGS_STATE",
            hidden: false,
            reveal: null,
            nonce,
          },
          location.origin,
        );
      await new Promise((r) => setTimeout(r, 600));
      return {
        attrs: ["data-tee-fn", "data-tee-sn"].filter((a) =>
          document.documentElement.hasAttribute(a),
        ),
        port: "__TEE_FLAGS_PORT__" in window || "__GBX_PRIVATE__" in window,
      };
    });
    gi = await icons();
    check(
      "🔍 gradebook grid: a page script's message shows no flag icons, and the page holds no flags secret or handle",
      JSON.stringify(gi) === "[0,0]" &&
        !forgedGrid.attrs.includes("data-tee-fn") &&
        !forgedGrid.port,
      { gi, forgedGrid },
    );
    /* shown: the open grid draws every row's icons again, at once; and a
       fresh load starts from the page's copy, shown, with nothing of ours
       in the grid */
    await setFlagsConcealed(false);
    gi = await iconsUntil([1, 1]);
    check(
      "gradebook grid: flags shown, every row draws its icons again without a reload",
      JSON.stringify(gi) === "[1,1]",
      gi,
    );
    await gg.reload();
    await gg.waitForSelector(".cell.student");
    gi = await iconsUntil([1, 1]);
    check(
      "gradebook grid: shown on a fresh load too",
      JSON.stringify(gi) === "[1,1]",
      gi,
    );
    await setFlagsConcealed(true);
    gi = await iconsUntil([0, 0]);
    check(
      "gradebook grid: concealed again, at once",
      JSON.stringify(gi) === "[0,0]",
      gi,
    );
    await gg.click('.cell.student[data-row="0"]');
    await gg.waitForSelector(".tee-sb-flagsection .tee-sb-flags", {
      timeout: 8000,
    });
    await gg.click(".tee-sb-flagsection .tee-sb-flags");
    gi = await iconsUntil([1, 0]);
    check(
      "gradebook grid: Show flags draws that student's row icons again, and no one else's",
      JSON.stringify(gi) === "[1,0]",
      gi,
    );
    await gg.keyboard.press("Escape");
    gi = await iconsUntil([0, 0]);
    check(
      "gradebook grid: the sidebar closes, the row's icons go again",
      JSON.stringify(gi) === "[0,0]",
      gi,
    );
    await gg.close();

    /* where the student's photo is not on the page, it says so */
    const s = await open(ctx, "/platform/1/students");
    await s.waitForSelector(".name-link");
    await s.waitForTimeout(400);
    await s.click(".name-link");
    await s.waitForSelector(".tee-sb-flags-toddle", { timeout: 8000 });
    await s.click(".tee-sb-flags-toddle");
    const note = await s
      .waitForSelector(".tee-sb-flagsection .tee-sb-mailnote", {
        timeout: 4000,
      })
      .then((e) => e.textContent())
      .catch(() => null);
    check(
      "Open in Toddle where the photo is not on the page: it says so, nothing else happens",
      note ===
        "Toddle's own flags open from this student's photo, which isn't on this page." &&
        !(await s.$("[class*=popupContainer]")),
      note,
    );
    await s.close();
  }

  /* ---- today's timetable: its own component, never the shell's ---- */
  begin("Sidebar: today's timetable on its own, and the shell without it");
  {
    await ctx.clock.setSystemTime(at(9, 0)); // Alex in Block 1, Bo before Block 3
    const alex = '[aria-label="Show profile details for Moyo, Alex"]';
    const bo = '[aria-label="Show profile details for Chen, Bo"]';
    const shell = (p) =>
      p.evaluate(() => {
        const panel = document.querySelector(".tee-sb-panel");
        return {
          view: panel?.getAttribute("data-tee-view") ?? null,
          icons: [
            ...document.querySelectorAll(".tee-sb-bar .tee-sb-actions > *"),
          ]
            .filter((b) => b.offsetParent)
            .map((b) => b.getAttribute("aria-label")),
          name: document.querySelector(".tee-sb-head .tee-sb-name")
            ?.textContent,
          contacts: document.querySelectorAll(".tee-sb-contact").length,
          now: document
            .querySelector(".tee-sb-nowcard .tee-sb-nowmain")
            ?.textContent.trim(),
          today: document
            .querySelector(".tee-sb-todayslot")
            ?.textContent.trim(),
          flags: !!document.querySelector(".tee-sb-flagsection"),
          generic: /not available/i.test(panel?.textContent || ""),
        };
      });
    const ICONS = JSON.stringify([
      "Open full profile",
      "Message Moyo, Alex",
      "Close student sidebar",
    ]);

    // A student with no timetable: Toddle's answer is an empty list.
    dayTrouble.empty = ["8001"];
    let p = await open(ctx, "/platform/1/attendance");
    await p.waitForSelector(alex);
    await p.waitForTimeout(400);
    await p.click(alex);
    await p
      .waitForFunction(
        () =>
          document.querySelector(".tee-sb-nowcard .tee-sb-nowline")
            ?.textContent,
        null,
        { timeout: 8000 },
      )
      .catch(() => {});
    let s = await shell(p);
    check(
      "a student with no timetable: the icons all there, and the Now card and Today tab say so in their own place",
      JSON.stringify(s.icons) === ICONS &&
        s.view === null &&
        s.now === "No classes today" &&
        s.today === "No classes today" &&
        s.contacts > 0 &&
        !s.generic,
      s,
    );
    await p.close();
    dayTrouble.empty = [];

    // Toddle refuses the day: the component's own error and Retry.
    dayTrouble.refuse = true;
    p = await open(ctx, "/platform/1/attendance");
    await p.waitForSelector(alex);
    await p.waitForTimeout(400);
    const logged = [];
    p.on("console", (m) => {
      if (/Couldn't load today's timetable/.test(m.text()))
        logged.push(m.type());
    });
    await p.click(alex);
    await p
      .waitForSelector(".tee-sb-nowcard .tee-sb-tt-error", { timeout: 8000 })
      .catch(() => {});
    s = await shell(p);
    check(
      "couldn't load: 'Couldn't load timetable' and Retry in the Now card and the Today tab, a console note, the rest of the sidebar as ever",
      s.now === "Couldn't load timetableRetry" &&
        s.today === "Couldn't load timetableRetry" &&
        JSON.stringify(s.icons) === ICONS &&
        s.view === null &&
        s.name === "Moyo, Alex" &&
        s.contacts > 0 &&
        s.flags &&
        logged.length > 0 &&
        !s.generic,
      { s, logged },
    );
    await shot(p, "sidebar-timetable-error");
    dayTrouble.refuse = false;
    await p.click(".tee-sb-nowcard .tee-sb-retry");
    const retried = await p
      .waitForSelector(".tee-sb-today .tee-sb-slot", { timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    s = await shell(p);
    check(
      "Retry asks again, and today's periods come",
      retried && /Biology 1/.test(s.now || "") && /Chemistry 1/.test(s.today),
      s,
    );
    await p.close();

    // Switching students fast: Alex's day comes late, after Bo's.
    dayTrouble.slow = { 8001: 2500 };
    p = await open(ctx, "/platform/1/attendance");
    await p.waitForSelector(alex);
    await p.waitForTimeout(400);
    await p.click(alex);
    await p.waitForTimeout(150);
    await p.mouse.move(10, 700);
    await p.click(bo);
    const seen = [];
    for (let i = 0; i < 16; i++) {
      seen.push(
        await p.evaluate(() => ({
          name: document.querySelector(".tee-sb-head .tee-sb-name")
            ?.textContent,
          now: document
            .querySelector(".tee-sb-nowcard .tee-sb-nowmain")
            ?.textContent.trim(),
          today: document.querySelector(".tee-sb-todayslot")?.textContent,
        })),
      );
      await p.waitForTimeout(250);
    }
    const last = seen[seen.length - 1];
    const bos = seen.filter((x) => x.name === "Chen, Bo");
    check(
      "switching students fast: a slow answer for the first is never shown for the second",
      bos.length >= 10 &&
        bos.every(
          (x) => !/Biology 1|Chemistry 1/.test((x.now || "") + (x.today || "")),
        ) &&
        /Biology 2/.test(last.now || "") &&
        /Biology 2/.test(last.today || ""),
      { first: seen[0], last },
    );
    dayTrouble.slow = {};
    await p.close();

    // The header's email: copy, and write.
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: ORIGIN,
    });
    p = await open(ctx, "/platform/1/attendance");
    await p.waitForSelector(alex);
    await p.waitForTimeout(400);
    await p.click(alex);
    await p.waitForSelector(".tee-sb-head .tee-sb-hmail", { timeout: 8000 });
    const head = await p.evaluate(() => {
      const who = document.querySelector(".tee-sb-who");
      const mail = document.querySelector(".tee-sb-hmail");
      const cs = getComputedStyle(mail);
      return {
        order: [...who.children].map((c) => c.className.split(" ")[0]),
        text: mail.textContent,
        title: mail.title,
        oneLine: cs.whiteSpace === "nowrap" && cs.textOverflow === "ellipsis",
        href: document.querySelector(".tee-sb-hmailto")?.getAttribute("href"),
      };
    });
    check(
      "the header: the email on its own line under the name, one line with an ellipsis, the whole address on hover, an envelope to write",
      JSON.stringify(head.order) ===
        JSON.stringify([
          "tee-sb-name",
          "tee-sb-hemail",
          "tee-sb-sub",
          "tee-sb-dailyslot",
        ]) &&
        head.text === "alex.moyo@school.example" &&
        head.title === "alex.moyo@school.example" &&
        head.oneLine &&
        head.href === "mailto:alex.moyo@school.example",
      head,
    );
    await p.click(".tee-sb-hmail");
    const copied = await p
      .waitForSelector(".tee-sb-copied", { timeout: 3000 })
      .then((e) => e.textContent())
      .catch(() => null);
    const clip = await p
      .evaluate(() => navigator.clipboard.readText())
      .catch(() => null);
    check(
      "a click on the email copies it, and says Copied",
      copied === "Copied" && clip === "alex.moyo@school.example",
      { copied, clip },
    );
    await p.click(".tee-sb-hmailto");
    const wrote = await p
      .waitForFunction(
        () =>
          (
            document.querySelector(".tee-sb-copied")?.textContent || ""
          ).startsWith("No email app opened"),
        null,
        { timeout: 5000 },
      )
      .then(() => true)
      .catch(() => false);
    check(
      "the envelope opens a mailto: (no email app here: it copies and says so)",
      wrote,
      await p.evaluate(
        () => document.querySelector(".tee-sb-copied")?.textContent,
      ),
    );
    await p.locator(".tee-sb-panel").screenshot({
      path: join(artifacts, "sidebar-header-email.png"),
    });
    await p.close();
  }

  /* ---- the sidebar from anywhere: profile links, avatars, the gradebook ---- */
  begin(
    "Sidebar from anywhere: name links, avatars that navigate, the gradebook",
  );
  {
    const p = await open(ctx, "/platform/1/students");
    await p.waitForSelector(".name-link");
    await p.waitForTimeout(400);
    const state = () =>
      p.evaluate(() => ({
        panels: document.querySelectorAll(".tee-sb-panel").length,
        name: document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent,
        nav: window.__navigatedTo || null,
      }));
    await p.click(".name-link");
    await p.waitForSelector(".tee-sb-panel .tee-sb-details", { timeout: 5000 });
    let s = await state();
    check(
      "a plain click on a student's name link opens the sidebar for them, and does not go to the profile",
      s.panels === 1 && s.name === "Chen, Bo" && s.nav === null,
      s,
    );
    await p.click(".name-link");
    await p.waitForTimeout(200);
    check("the same name again closes it", (await state()).panels === 0);
    await p.click(".name-link", { modifiers: ["Meta"] });
    await p.click(".name-link", { modifiers: ["Control"] });
    await p.waitForTimeout(200);
    s = await state();
    check(
      "a Cmd/Ctrl click keeps Toddle's own link (the profile), no sidebar",
      s.panels === 0 && /student-profile\/8002/.test(s.nav || ""),
      s,
    );
    await p.evaluate(() => (window.__navigatedTo = null));
    const t0 = Date.now();
    await p.click(".av");
    await p.waitForSelector(".tee-sb-panel", { timeout: 2000 });
    const took = Date.now() - t0;
    s = await state();
    check(
      "an avatar inside a profile link opens our panel at once, no waiting for a popover",
      s.panels === 1 && s.name === "Moyo, Alex" && s.nav === null && took < 700,
      { s, took },
    );
    await p.click("tr:nth-child(1) .pick");
    await p.click("tr:nth-child(1) .menu");
    await p.waitForTimeout(200);
    s = await state();
    check(
      "🔍 the row's checkbox and menu button work as Toddle's, and change nothing in the sidebar",
      (await p.isChecked("tr:nth-child(1) .pick")) &&
        (await p.evaluate(() => window.__menu)) === 1 &&
        s.panels === 1 &&
        s.name === "Moyo, Alex",
      s,
    );
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    check("Esc closes it", (await state()).panels === 0);
    await p.close();

    // The class portfolio: the list's avatars open the sidebar; rows filter.
    const jr = await open(ctx, "/platform/1/class/7001/journal");
    await jr.waitForSelector(".jr-photo");
    await jr.waitForTimeout(400);
    const jrState = () =>
      jr.evaluate(() => ({
        panels: document.querySelectorAll(".tee-sb-panel").length,
        name:
          document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent ||
          null,
        filtered: window.__filteredBy || null,
      }));
    /* Bo has initials, not a photo */
    await jr.click('.jr-row[data-id="8002"] .jr-photo');
    await jr
      .waitForSelector(".tee-sb-panel .tee-sb-details", { timeout: 5000 })
      .catch(() => {});
    let js = await jrState();
    check(
      "class portfolio: a student's avatar opens the sidebar for them (from the list's props), and does not filter",
      js.panels === 1 && js.name === "Chen, Bo" && js.filtered === null,
      js,
    );
    await jr.keyboard.press("Escape");
    await jr.click('.jr-row[data-id="8001"] .jr-name');
    await jr.waitForTimeout(300);
    js = await jrState();
    check(
      "class portfolio: the name or row keeps Toddle's filtering, no sidebar",
      js.panels === 0 && js.filtered === "8001",
      js,
    );
    await jr.evaluate(() => (window.__filteredBy = null));
    await jr.click('.jr-row[data-id="8001"] img.jr-photo');
    await jr
      .waitForSelector(".tee-sb-panel .tee-sb-details", { timeout: 5000 })
      .catch(() => {});
    js = await jrState();
    check(
      "class portfolio: a photo opens the sidebar too",
      js.panels === 1 && js.name === "Moyo, Alex" && js.filtered === null,
      js,
    );
    await jr.keyboard.press("Escape");
    await jr.click('.jr-row[data-id="8001"] .jr-count');
    await jr.waitForTimeout(300);
    js = await jrState();
    check(
      "class portfolio: the post count is Toddle's (filters), not ours",
      js.filtered === "8001",
      js,
    );
    await jr.close();

    // The gradebook's canvas grid, with Toddle's real student cell.
    const gg = await open(ctx, "/platform/1/gradebook/grid");
    await gg.waitForSelector(".cell.student");
    /* gradebook-grid.js patches the grid once it is there */
    await gg
      .waitForFunction(
        () =>
          window.__gridProps &&
          window.__gridProps.onCellClicked &&
          !/__toddleClicks/.test(String(window.__gridProps.onCellClicked)),
        null,
        { timeout: 10000 },
      )
      .catch(() => {});
    const gridState = () =>
      gg.evaluate(() => ({
        panels: document.querySelectorAll(".tee-sb-panel").length,
        name:
          document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent ||
          null,
        toddlePopover: !document.getElementById("toddle-popover").hidden,
        toddleClicks: (window.__toddleClicks || []).map((c) => c.join(",")),
      }));
    await gg.hover('.cell.student[data-row="0"]');
    await gg.waitForTimeout(300);
    let gs = await gridState();
    check(
      "gradebook grid: hovering a student opens nothing (no small Toddle popover)",
      gs.panels === 0 && !gs.toddlePopover,
      gs,
    );
    await gg.click('.cell.student[data-row="0"]');
    await gg
      .waitForSelector(".tee-sb-panel .tee-sb-details", { timeout: 5000 })
      .catch(() => {});
    gs = await gridState();
    check(
      "gradebook grid: a click on a student opens the sidebar for them (id from Toddle's own cell), and not Toddle's popover",
      gs.panels === 1 &&
        gs.name === "Alex Moyo" &&
        !gs.toddlePopover &&
        gs.toddleClicks.length === 0,
      gs,
    );
    await gg.click('.cell.student[data-row="1"]');
    await gg
      .waitForFunction(
        () =>
          document.querySelector(".tee-sb-panel .tee-sb-name")?.textContent ===
          "Bo Chen",
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    gs = await gridState();
    check(
      "gradebook grid: a second student switches the sidebar to them, every time; one panel",
      gs.panels === 1 && gs.name === "Bo Chen" && !gs.toddlePopover,
      gs,
    );
    await gg.click(".cell.other");
    await gg.waitForTimeout(200);
    gs = await gridState();
    check(
      "gradebook grid: any other cell still goes to Toddle as before",
      gs.toddleClicks.join("|") === "1,0",
      gs,
    );
    await gg.close();

    // The gradebook's student column: gradebook-grid.js tells the sidebar's
    // page half privately; the old window message opens nothing any more.
    const g = await open(ctx, "/platform/1/gradebook/assessments");
    await g.waitForSelector(".gbx-arrow", { timeout: 8000 });
    await g.evaluate(() =>
      window.postMessage(
        {
          source: "GBX_PAGE",
          type: "TEE_OPEN_STUDENT",
          payload: { id: "8001", name: "Alex Moyo" },
        },
        location.origin,
      ),
    );
    await g.waitForTimeout(500);
    const none = !(await g.$(".tee-sb-panel"));
    const handles = await g.evaluate(() =>
      [
        "__TEE_STUDENT_CLICKS__",
        "__TEE_QUERY_PRIVATE__",
        "__GBX_PRIVATE__",
      ].filter((k) => k in window),
    );
    check(
      "🔍 a page script's old open message opens no sidebar, and no private handle is left on the page's window",
      none && handles.length === 0,
      { none, handles },
    );
    await g.close();
  }

  /* ---- one sidebar on every page, the same header, Toddle's rhythm ---- */
  begin("One sidebar everywhere");
  {
    await ctx.clock.setSystemTime(at(9, 0)); // inside Block 1
    const ALEX = '[aria-label="Show profile details for Moyo, Alex"]';
    const PAGES_UNDER_TEST = [
      ["dashboard", "/platform/1/attendance-dashboard?tab=students", ALEX],
      ["class attendance", "/platform/1/attendance", ALEX],
      ["class settings", "/platform/1/class-settings/7001/students", ALEX],
      [
        "gradebook",
        "/platform/1/gradebook/grid",
        '.cell.student[data-row="0"]',
      ],
      ["homeroom", "/platform/1/homeroom/9101/students", ALEX],
      [
        "portfolio",
        "/platform/1/class/7001/journal",
        '.jr-row[data-id="8001"] img.jr-photo',
      ],
    ];
    /* the header's shape: our classes, nested; no text */
    const shape = (page) =>
      page.evaluate(() => {
        const sig = (n) =>
          [...n.classList]
            .filter((c) => c.startsWith("tee-sb-"))
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
            .join(".") +
          (n.children.length
            ? "(" + [...n.children].map(sig).join(",") + ")"
            : "");
        return [".tee-sb-bar", ".tee-sb-head", ".tee-sb-nowslot"]
          .map((q) => {
            const n = document.querySelector(".tee-sb-panel " + q);
            return n ? sig(n) : "missing " + q;
          })
          .join(" ");
      });
    /* Toddle's spacing scale (its --space-* tokens); Toddle's own tag
       padding (2px 6px) on pills is its own. */
    const SCALE = [0, 4, 8, 12, 16, 20, 24];
    const geometry = (page) =>
      page.evaluate((SCALE) => {
        const panel = document.querySelector(".tee-sb-panel");
        const r = (el) => el.getBoundingClientRect();
        const mid = (el) => r(el).top + r(el).height / 2;
        const head = panel.querySelector(".tee-sb-head");
        const photo = head.querySelector(".tee-sb-avatar");
        const who = head.querySelector(".tee-sb-who");
        const barBtns = [
          ...panel.querySelectorAll(".tee-sb-bar .tee-sb-iconbtn"),
        ];
        const iconBtns = [...panel.querySelectorAll(".tee-sb-iconbtn")].filter(
          (b) => b.offsetParent,
        );
        const glyphs = iconBtns.map((b) => {
          const s = b.querySelector("svg");
          return s
            ? Math.round(r(s).width) + "x" + Math.round(r(s).height)
            : "none";
        });
        const when = panel.querySelector(".tee-sb-nowcard .tee-sb-where-block");
        const lh = (el) => parseFloat(getComputedStyle(el).lineHeight);
        const daily = panel.querySelector(".tee-sb-dailyslot .tee-sb-code");
        const nowChip = panel.querySelector(".tee-sb-nowchip .tee-sb-code");
        const size = (el) =>
          el && Math.round(r(el).width) + "x" + Math.round(r(el).height);
        const off = [];
        for (const el of [panel, ...panel.querySelectorAll("*")]) {
          if (el.closest("svg") && el.tagName !== "svg") continue;
          if (el.classList.contains("tee-sb-badge")) continue;
          const cs = getComputedStyle(el);
          for (const side of ["Top", "Right", "Bottom", "Left"])
            for (const kind of ["margin", "padding"]) {
              const v = Math.abs(parseFloat(cs[kind + side]));
              if (!SCALE.includes(v))
                off.push(
                  (el.className.baseVal ?? el.className) +
                    " " +
                    kind +
                    side +
                    "=" +
                    cs[kind + side],
                );
            }
        }
        const labels = [...panel.querySelectorAll(".tee-sb-label")].filter(
          (l) => l.offsetParent,
        );
        const sel = panel.querySelector(".tee-sb-tab[aria-selected=true]");
        let wide = 0;
        const pr = r(panel);
        for (const el of panel.querySelectorAll("*"))
          if (el.offsetParent && r(el).right > pr.right + 0.5) wide++;
        const sections = [...panel.querySelectorAll(".tee-sb-section")].filter(
          (s) => s.offsetParent,
        );
        return {
          width: Math.round(pr.width),
          photoVsText: Math.abs(mid(photo) - mid(who)),
          photo: size(photo),
          barSizes: [...new Set(barBtns.map(size))],
          barMids: [...new Set(barBtns.map((b) => Math.round(mid(b))))],
          barHeight: Math.round(r(panel.querySelector(".tee-sb-bar")).height),
          iconSizes: [...new Set(iconBtns.map(size))],
          glyphs: [...new Set(glyphs)],
          // the border is the page's own --border-secondary, resolved here
          borderToken: (() => {
            const probe = document.createElement("i");
            probe.style.color = "var(--border-secondary, #e6e6e6)";
            panel.appendChild(probe);
            const c = getComputedStyle(probe).color;
            probe.remove();
            return c;
          })(),
          frames: [
            ...new Set(
              iconBtns.map((b) => {
                const c = getComputedStyle(b);
                return [
                  c.borderTopWidth,
                  c.borderTopStyle,
                  c.borderTopColor,
                  c.borderTopLeftRadius,
                ].join(" ");
              }),
            ),
          ],
          whenOneLine: when
            ? r(when).height <= lh(when) + 0.5 &&
              when.scrollWidth <= when.clientWidth
            : null,
          chips: [size(daily), size(nowChip)],
          off: off.slice(0, 12),
          offCount: off.length,
          labelsWrap: labels
            .filter(
              (l) => r(l).height > lh(l) + 0.5 || l.scrollWidth > l.clientWidth,
            )
            .map((l) => l.textContent),
          labelWidths: [...new Set(labels.map((l) => Math.round(r(l).width)))],
          underline: sel && getComputedStyle(sel).borderBottomWidth,
          overflow:
            panel.scrollWidth > panel.clientWidth ||
            panel.querySelector(".tee-sb-scroll").scrollWidth >
              panel.querySelector(".tee-sb-scroll").clientWidth ||
            wide > 0,
          headingGap: sections.map((s) => {
            const h = s.querySelector(".tee-sb-heading");
            const next = h.nextElementSibling;
            const first =
              next && getComputedStyle(next).display === "contents"
                ? next.firstElementChild
                : next;
            /* from the divider (the section's top border) to the heading */
            const border = parseFloat(getComputedStyle(s).borderTopWidth);
            return [
              Math.round(r(h).top - r(s).top - border),
              first ? Math.round(r(first).top - r(h).bottom) : null,
            ].join("/");
          }),
          token: getComputedStyle(panel.querySelector(".tee-sb-sub")).color,
          font: getComputedStyle(panel).fontFamily,
        };
      }, SCALE);

    const shapes = {};
    for (const [name, path, target] of PAGES_UNDER_TEST) {
      const pg = await open(ctx, path);
      await pg.waitForSelector(target, { timeout: 8000 });
      if (name === "gradebook")
        await pg
          .waitForFunction(
            () =>
              window.__gridProps &&
              !/__toddleClicks/.test(String(window.__gridProps.onCellClicked)),
            null,
            { timeout: 10000 },
          )
          .catch(() => {});
      await pg.waitForTimeout(500);
      await pg.click(target);
      const seen = [];
      for (let i = 0; i < 12; i++) {
        seen.push(
          await pg.evaluate(
            () => document.querySelectorAll("[class*=popupContainer]").length,
          ),
        );
        await pg.waitForTimeout(250);
      }
      await pg
        .waitForSelector(".tee-sb-panel .tee-sb-advisor", { timeout: 8000 })
        .catch(() => {});
      await pg
        .waitForSelector(".tee-sb-panel .tee-sb-nowchip .tee-sb-code", {
          timeout: 8000,
        })
        .catch(() => {});
      await pg.waitForTimeout(400);
      check(
        `${name}: a click opens our panel, and no Toddle popover at any time in the first 3 s`,
        (await pg.$$(".tee-sb-panel")).length === 1 &&
          seen.every((n) => n === 0),
        seen,
      );
      shapes[name] = await shape(pg);
      const g = await geometry(pg);
      check(
        `${name}: the header lines up (photo and text centred, 28px bar buttons on one line, one-line time, same-size chips, 400px, no overflow)`,
        g.width === 400 &&
          g.barHeight === 48 &&
          g.photo === "64x64" &&
          g.photoVsText <= 2 &&
          JSON.stringify(g.barSizes) === '["28x28"]' &&
          g.barMids.length === 1 &&
          g.whenOneLine === true &&
          g.chips[0] === "24x24" &&
          g.chips[0] === g.chips[1] &&
          !g.overflow,
        g,
      );
      check(
        `${name}: Toddle's look: every icon button a 28×28 box with a thin border and 4px corners (Toddle's student popover), 16px glyphs, the tab's underline 4px, Toddle's tokens and font`,
        JSON.stringify(g.iconSizes) === '["28x28"]' &&
          JSON.stringify(g.glyphs) === '["16x16"]' &&
          JSON.stringify(g.frames) ===
            JSON.stringify([`1px solid ${g.borderToken} 4px`]) &&
          g.underline === "4px" &&
          g.token === "rgb(111, 111, 111)" &&
          /ToddleSans/.test(g.font),
        g,
      );
      check(
        `${name}: every margin and padding is on Toddle's spacing scale; sections 24px then 16px; no label wraps, all 120px`,
        g.offCount === 0 &&
          g.headingGap.every((x) => x === "24/16") &&
          g.labelsWrap.length === 0 &&
          JSON.stringify(g.labelWidths) === "[120]",
        g,
      );
      if (["dashboard", "class settings", "gradebook"].includes(name))
        await pg.locator(".tee-sb-panel").screenshot({
          path: join(artifacts, `header-${name.replace(" ", "-")}.png`),
        });
      if (name === "gradebook") {
        /* a long name: one line, cut with an ellipsis, the full name on hover */
        const long = "Alexandria Featherstonehaugh-Wolstenholme Moyo";
        await pg.keyboard.press("Escape");
        /* a link to the student's profile with that name: the sidebar
           takes a plain click on it, as on any page */
        await pg.evaluate((long) => {
          const a = document.createElement("a");
          a.href = "/platform/1/student-profile/8001/overview";
          a.className = "tee-test-long";
          a.textContent = long;
          document.body.appendChild(a);
        }, long);
        await pg.click("a.tee-test-long");
        await pg.waitForSelector(".tee-sb-panel .tee-sb-name");
        const n = await pg.evaluate(() => {
          const el = document.querySelector(".tee-sb-panel .tee-sb-name");
          const cs = getComputedStyle(el);
          return {
            title: el.title,
            ellipsis:
              cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth,
            oneLine:
              el.getBoundingClientRect().height <=
              parseFloat(cs.lineHeight) + 0.5,
          };
        });
        check(
          "a name of 40+ characters stays on one line, ends in an ellipsis, and shows in full on hover",
          n.title === long && n.ellipsis && n.oneLine,
          n,
        );
      }
      await pg.close();
    }
    const first = shapes.dashboard;
    check(
      "the header is built the same on all six pages (dashboard, class attendance, class settings, gradebook, homeroom, portfolio)",
      Object.keys(shapes).length === 6 &&
        Object.values(shapes).every((s) => s === first && !/missing/.test(s)),
      shapes,
    );
  }

  /* ---- Toddle's admin portal: the sidebar does not run there ---- */
  begin("Admin portal (School setup): Toddle's own, no sidebar");
  {
    const ALEX = '[aria-label="Show profile details for Moyo, Alex"]';
    const p = await open(ctx, ADMIN_PATH);
    await p.waitForSelector(ALEX, { timeout: 8000 });
    await p.waitForTimeout(600);
    await p.click(ALEX);
    await p.waitForTimeout(800);
    const admin = await p.evaluate(() => ({
      panel: !!document.querySelector(".tee-sb-panel"),
      host: !!document.querySelector('[data-tee-feature="student-sidebar"]'),
      toddle: window.__toddleClicked || 0,
      popover: !!document.querySelector("[class*=popupContainer]"),
    }));
    check(
      "in School setup a click on a student is Toddle's own: its popover opens, our panel never does",
      !admin.panel && !admin.host && admin.toddle === 1 && admin.popover,
      admin,
    );
    await p.mouse.move(1, 700);
    await p.waitForTimeout(400);
    await p.click(".spa-name >> nth=1");
    await p.waitForTimeout(400);
    check(
      "…and a name link goes where Toddle sends it, not into our panel",
      (await p.evaluate(() => window.__navigatedTo)) ===
        "/platform/1/student-profile/8002/overview" &&
        !(await p.$(".tee-sb-panel")),
    );
    /* to a class page, without a reload: the sidebar is back */
    await p.evaluate(() => (window.__sameDocument = true));
    await p.mouse.move(1, 700);
    await p.waitForTimeout(400);
    await p.click("#nav-class");
    await p.waitForTimeout(800);
    await p.click(ALEX);
    const back = await p
      .waitForSelector(".tee-sb-panel .tee-sb-name", { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    check(
      "moving to a class page (no reload): a click opens our panel again",
      back &&
        (await p.evaluate(() => window.__sameDocument === true)) &&
        (await p.textContent(".tee-sb-panel .tee-sb-name")) === "Moyo, Alex",
    );
    /* back to School setup, the panel open: taken down at once */
    await p.click("#nav-admin");
    const torn = await p
      .waitForFunction(
        () =>
          !document.querySelector(".tee-sb-panel") &&
          !document.querySelector('[data-tee-feature="student-sidebar"]'),
        null,
        { timeout: 4000 },
      )
      .then(() => true)
      .catch(() => false);
    const clicks = await p.evaluate(() => window.__toddleClicked || 0);
    await p.mouse.move(1, 700);
    await p.waitForTimeout(400);
    await p.click(ALEX);
    await p.waitForTimeout(800);
    check(
      "moving to School setup with the panel open takes it down, and Toddle's click is Toddle's again",
      torn &&
        !(await p.$(".tee-sb-panel")) &&
        (await p.evaluate(() => window.__toddleClicked || 0)) === clicks + 1 &&
        (await p.evaluate(() => window.__sameDocument === true)),
      { torn, clicks },
    );
    await p.close();
  }

  /* ---- student profile ---- */
  begin("Student profile");
  {
    const p = await open(ctx, "/platform/1/student-profile/8001/overview");
    await p
      .waitForFunction(
        /* the names are inside the extension's hosts' shadow roots (open
           in this build only): look in each */
        () =>
          [
            ...document.querySelectorAll('[data-tee-feature="teacher-names"]'),
          ].filter((h) => h.shadowRoot?.querySelector(".tee-primary-teacher"))
            .length === 2,
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    /* the title's own text, then the name in the extension's shadow root
       inside it (open in this build only) */
    const rows = await p.$$eval(".Classes__classContainer___t", (l) =>
      l.map((r) => {
        const t = r.querySelector("[class*=titleLabel___]");
        return (
          t.textContent +
          [...t.querySelectorAll("[data-tee-feature]")]
            .map((h) => h.shadowRoot?.textContent ?? "")
            .join("")
        );
      }),
    );
    check(
      "each class shows its primary teacher, inline",
      JSON.stringify(rows) ===
        JSON.stringify(["Biology 1Sam Price", "Chemistry 1Ian Page"]),
      rows,
    );
    check(
      "including a class you cannot open",
      rows[1] === "Chemistry 1Ian Page",
      rows,
    );
    check(
      "🔍 the remove-from-class buttons were never touched",
      !(await p.evaluate(() => window.__removed)),
    );
    await p.close();
  }

  /* ---- gradebook ---- */
  begin("Gradebook: one tool at a time");
  {
    const p = await open(ctx, "/platform/1/gradebook/assessments");
    await p.waitForSelector(".gbx-arrow", { timeout: 8000 });
    await p.waitForTimeout(500);
    /* Each toggle is in its own shadow root (open in this build), whose
       host sits in Toddle's header cell: the cell is the host's. */
    const map = await p.evaluate(() =>
      [...document.querySelectorAll(".gbx-arrow")].map((b) => ({
        cell: b
          .getRootNode()
          .host.closest("th")
          .textContent.replace(/[›»‹«]/g, "")
          .trim(),
        kind: b.getAttribute("data-gbx-kind"),
      })),
    );
    const tools = map.filter((m) => m.kind === "tool").map((m) => m.cell);
    const alls = map.filter((m) => m.kind === "all").map((m) => m.cell);
    check(
      "a toggle on every expandable tool's own header",
      JSON.stringify(tools) ===
        JSON.stringify([
          "STANDARD_BASED_RUBRIC",
          "CHECKLIST",
          "Learning goals",
          "SCORE",
          "CHECKLIST",
          "SCORE",
        ]),
      tools,
    );
    check(
      "an all-tools toggle only on the assignment with several tools",
      JSON.stringify(alls) === '["Essay"]',
      alls,
    );
    const fit = await p.evaluate(() =>
      [...document.querySelectorAll(".gbx-arrow")].map((b) => {
        const r = b.getBoundingClientRect();
        const host = b.getRootNode().host;
        const c = host.closest("th").getBoundingClientRect();
        const l = host.parentElement
          .querySelector(".gbx-test-label")
          .getBoundingClientRect();
        /* Toddle's column menu (⋮) appears on a tool cell's right edge. */
        let menu = true;
        if (b.getAttribute("data-gbx-kind") === "tool") {
          const m = host.parentElement.querySelector(".header-filter");
          m.style.display = "block";
          const mr = m.getBoundingClientRect();
          m.style.display = "";
          menu = r.right <= mr.left || r.left >= mr.right;
        }
        return {
          menu,
          inside:
            r.top >= c.top &&
            r.bottom <= c.bottom &&
            r.left >= c.left &&
            r.right <= c.right,
          clear: r.left >= l.right || r.right <= l.left,
          small: r.width <= 18 && r.height <= 14,
        };
      }),
    );
    check(
      "every toggle sits inside its own cell, clear of the label and of Toddle's column menu",
      fit.length && fit.every((f) => f.inside && f.clear && f.small && f.menu),
      fit,
    );
    check(
      "no toggle on the Semester total (not an assignment)",
      !map.some((m) => /Semester|Letter/.test(m.cell)),
      map,
    );

    const groups = () =>
      p.$$eval("th.gbx-group", (l) => l.map((x) => x.textContent));
    const essayTool = (type) =>
      `th[data-gbx-col^="4001__evaluationStatus__"]:has-text("${type}") .gbx-arrow`;
    /* A page script listening on the window from here on (security
       review, finding 17): the gradebook and the hook talk on a channel of
       their own, so it hears none of what they say. */
    await p.evaluate(() => {
      const ours =
        /^GBX_(PING|SET_GRID|ASSIGNMENTS|COLUMNS|GRID_STATUS|GRID_APPLIED|HEADER_LABELS|HOVER|ANSWER)$/;
      window.__heardGradebook = [];
      window.addEventListener("message", (e) => {
        const d = e.data || {};
        if (
          ours.test(String(d.type)) ||
          (d.type === "GBX_QUERY" && d.opName === "gbxAssessment")
        )
          window.__heardGradebook.push(d.type);
      });
    });
    await p.click(essayTool("CHECKLIST"));
    await p.waitForTimeout(600);
    let g = await groups();
    check(
      "the Essay's checklist toggle opens the checklist only",
      g.length === 1 && /Essay · Checklist/.test(g[0]),
      g,
    );
    const heardGradebook = await p.evaluate(() => window.__heardGradebook);
    check(
      "🔍 a page script listening on the window hears none of it: not the gradebook's query, its answer, nor the columns it draws",
      Array.isArray(heardGradebook) && heardGradebook.length === 0,
      heardGradebook,
    );
    await shot(p, "gradebook-one-tool");
    await p.click('th[data-gbx-aid="4001"] .gbx-arrow');
    await p.waitForTimeout(600);
    g = await groups();
    check(
      "the Essay's all-tools toggle opens its rubric, checklist and learning goals",
      g.length === 3 && g.every((x) => x.startsWith("Essay")),
      g,
    );
    const badges = await p.$$eval(".gbx-chip .gbx-badge", (l) =>
      l.map((b) => ({
        text: b.textContent,
        bg: getComputedStyle(b).backgroundColor,
        ink: getComputedStyle(b).color,
        cell: getComputedStyle(b.closest(".gbx-chip")).backgroundColor,
      })),
    );
    check(
      "a level sits in a badge of its grade scale colour from Toddle; the cell keeps the submission status",
      JSON.stringify(badges) ===
        JSON.stringify([
          {
            text: "L3",
            bg: "rgb(27, 94, 32)",
            ink: "rgb(255, 255, 255)",
            cell: "rgb(255, 255, 255)",
          },
        ]),
      badges,
    );
    /* Found in review: the master switch did not reach the gradebook. Off
       means off: no toolbar, no toggles, no columns of ours. */
    await setSetting("enabled", false);
    const offGone = await p
      .waitForFunction(
        () =>
          !document.querySelector(".gbx-bar") &&
          !document.querySelector(".gbx-arrow") &&
          !document.querySelector(".gbx-th") &&
          !document.querySelector(".gbx-table"),
        null,
        { timeout: 4000 },
      )
      .then(() => true)
      .catch(() => false);
    await p.waitForTimeout(600); // a re-render must not bring it back
    check(
      "with the extension switched off, the gradebook is Toddle's own: no toolbar, toggles or columns",
      offGone && !(await p.$(".gbx-bar")) && !(await p.$(".gbx-arrow")),
    );
    await setSetting("enabled", true);
    check(
      "switched back on, the toolbar and toggles return",
      await p
        .waitForSelector(".gbx-bar .gbx-btn, .gbx-arrow", { timeout: 5000 })
        .then(() => true)
        .catch(() => false),
    );
    /* The gradebook's own switch ("Gradebook tools", since 0.8.4): the
       same off, with the rest of the extension still on. */
    await setSetting("gradebook", false);
    const toolsGone = await p
      .waitForFunction(
        () =>
          !document.querySelector(".gbx-bar") &&
          !document.querySelector(".gbx-arrow") &&
          !document.querySelector(".gbx-th"),
        null,
        { timeout: 4000 },
      )
      .then(() => true)
      .catch(() => false);
    await p.waitForTimeout(600);
    check(
      "the gradebook switch off: no toolbar, toggles or columns, the rest of the extension on",
      toolsGone && !(await p.$(".gbx-bar")) && !(await p.$(".gbx-arrow")),
    );
    await setSetting("gradebook", true);
    check(
      "the gradebook switch on again: the toolbar and toggles return",
      await p
        .waitForSelector(".gbx-bar .gbx-btn, .gbx-arrow", { timeout: 5000 })
        .then(() => true)
        .catch(() => false),
    );
    await p.waitForSelector(".gbx-arrow", { timeout: 5000 });
    await p.click(
      'th[data-gbx-col="4002__evaluationStatus__73_SCORE"] .gbx-arrow',
    );
    await p.waitForTimeout(600);
    g = await groups();
    check(
      "🔍 opening the worksheet's tool leaves the Essay's open, opens nothing else",
      g.length === 4 &&
        g.filter((x) => x.startsWith("Lab worksheet")).length === 1,
      g,
    );
    await p.click('th[data-gbx-aid="4001"] .gbx-arrow');
    await p.waitForTimeout(600);
    g = await groups();
    check(
      "🔍 the all-tools toggle again closes just the Essay's",
      g.length === 1 && g[0].startsWith("Lab worksheet"),
      g,
    );

    const rows = await p.$$eval(".gbx-chip-row", (l) =>
      l.map((r) => [...r.children].map((c) => c.textContent.trim())),
    );
    check(
      "the filter: task types, then Summative / Formative for assessments",
      JSON.stringify(rows) ===
        JSON.stringify([
          ["Task type", "Assessment", "Learning experience", "Worksheet"],
          ["Assessments", "Summative", "Formative"],
        ]),
      rows,
    );
    const opts = () =>
      p.$$eval(".gbx-select option", (l) => l.map((o) => o.textContent));
    check(
      "each task is labelled as Toddle labels it",
      (await opts()).join("|") ===
        "All assessments|Essay · Summative assessment|Lab worksheet · Worksheet|Field trip · Learning experience|Quiz · Formative assessment",
      await opts(),
    );
    // 🔍 the filter hides what is expanded: open the quiz, then Formative off
    await p.click(
      'th[data-gbx-col="4004__evaluationStatus__75_SCORE"] .gbx-arrow',
    );
    await p.waitForTimeout(600);
    const withQuiz = await groups();
    await p.click('.gbx-chip-row >> text="Formative"');
    await p.waitForTimeout(600);
    const noQuiz = await groups();
    check(
      "🔍 Formative off hides the quiz's open columns and nothing else",
      withQuiz.some((x) => x.startsWith("Quiz")) &&
        !noQuiz.some((x) => x.startsWith("Quiz")) &&
        noQuiz.some((x) => x.startsWith("Lab worksheet")),
      { withQuiz, noQuiz },
    );
    await p.click('.gbx-chip-row >> text="Assessment"');
    await p.waitForTimeout(300);
    check(
      "🔍 Assessment off greys out Summative/Formative",
      await p.$eval('.gbx-chip-row >> text="Summative"', (b) => b.disabled),
    );
    await shot(p, "gradebook-filter");
    await p.close();
  }

  begin("Gradebook: table view, tooltip and CSV");
  {
    const p = await open(ctx, "/platform/1/gradebook/assessments");
    await p.waitForSelector(".gbx-arrow", { timeout: 8000 });
    const view = p.locator('.gbx-bar .gbx-btn:has-text("View:")');
    check(
      "while Toddle's grid cannot take the columns, the view button says table and cannot be pressed",
      (await view.textContent()) === "View: table" && (await view.isDisabled()),
    );
    await p.click('th[data-gbx-aid="4001"] .gbx-arrow');
    await p.waitForSelector(".gbx-chip .gbx-badge", { timeout: 5000 });
    check(
      "the table stands in for Toddle's grid while it shows",
      await p.evaluate(
        () =>
          getComputedStyle(
            document.querySelector(
              '[class*="AssessmentGradebookDataGrid__container"]',
            ),
          ).display === "none",
      ),
    );
    await p.hover(".gbx-chip .gbx-badge");
    const tipText = await p
      .waitForSelector(".gbx-tip", { timeout: 3000 })
      .then((t) => t.textContent())
      .catch(() => null);
    check(
      "hovering a level shows its name, the tool and the criterion, all from Toddle",
      !!tipText &&
        tipText.startsWith("Level 3\n") &&
        tipText.endsWith("Standards-based rubric · (ARG.1) Argument 1"),
      tipText,
    );
    const dl = p.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await p.click('.gbx-bar .gbx-btn:has-text("Export CSV")');
    const file = await dl;
    const csv = file ? readFileSync(await file.path(), "utf8") : "";
    const lines = csv.replace(/^﻿/, "").split("\r\n");
    check(
      "Export CSV saves gradebook-expanded.csv: a row per student and open item, the level as Toddle names it",
      !!file &&
        file.suggestedFilename() === "gradebook-expanded.csv" &&
        lines[0] ===
          '"Student","Email","Student ID","Assessment","Type","Tool","Item/criterion","Value","Value label","Submission status"' &&
        lines.includes(
          '"Moyo, Alex","alex.moyo@school.example","S-1001","Essay","Summative assessment","Standards-based rubric","ARG.1 — (ARG.1) Argument 1","L3","Level 3","PENDING"',
        ) &&
        lines.length === 1 + 2 * 5,
      lines,
    );
    await p.close();
  }

  /* ---- the closed loop, at runtime ---- */
  begin("Closed loop");
  {
    const p = await open(ctx, "/platform/1/courses");
    await p.waitForSelector(".tee-primary-teacher");
    /* A page script, with its own channel, asking for anything else: told
       no, on its own channel. */
    const reply = await p.evaluate(
      () =>
        new Promise((res) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = (e) => res(e.data);
          window.postMessage(
            {
              source: "GBX_CONTENT",
              type: "GBX_QUERY",
              id: "evil-1",
              opName: "x",
              query: "query x { viewer { email } }",
              variables: {},
            },
            location.origin,
            [ch.port2],
          );
          setTimeout(() => res("no reply"), 3000);
        }),
    );
    check(
      "🔍 a page script asking the hook for any other query is refused",
      reply && reply.error === "not-allowed",
      reply,
    );
    /* The extension's own answers are never broadcast: a page script
       listening on window while the sidebar loads a student hears none.
       (The roster is the extension's own, in its isolated world: there is
       none in Toddle's page to call.) */
    const sb = await open(ctx, "/platform/1/attendance");
    const ALEX_AVATAR = '[aria-label="Show profile details for Moyo, Alex"]';
    await sb.waitForSelector(ALEX_AVATAR);
    await sb.evaluate(() => {
      window.__overheard = 0;
      window.addEventListener("message", (e) => {
        if (e.data && /RESULT|ANSWER/.test(String(e.data.type)))
          window.__overheard++;
      });
    });
    await sb.click(ALEX_AVATAR);
    await sb
      .waitForSelector(".tee-sb-panel", { timeout: 8000 })
      .catch(() => {});
    await sb.waitForTimeout(2000);
    const overheard = await sb.evaluate(() => ({
      heard: window.__overheard,
      roster: typeof window.TEE_ROSTER,
    }));
    await sb.close();
    check(
      "🔍 a page script hears none of the extension's query answers, and there is no roster in Toddle's page to call",
      overheard.heard === 0 && overheard.roster === "undefined",
      overheard,
    );
    const roster = await p.evaluate(
      () =>
        new Promise((res) => {
          window.addEventListener("message", (e) => {
            if (e.data && e.data.source === "TEE_ROSTER_RESULT")
              res("answered");
          });
          window.postMessage(
            {
              source: "TEE_ROSTER",
              type: "studentRoster",
              id: "evil-2",
              args: ["8001"],
            },
            location.origin,
          );
          setTimeout(() => res("silent"), 1500);
        }),
    );
    check("🔍 the roster answers no messages", roster === "silent", roster);
    const popupUrl = `chrome-extension://${id}/${MENU}`;
    const outside = outsideToddle(requests, popupUrl);
    const feedbackPosts = requests.filter((r) => r.url === FEEDBACK_URL);
    check(
      `every request (${requests.length}) went to Toddle, but the one feedback post from the menu`,
      outside.length === 0 && feedbackPosts.length === 1,
      { outside, feedbackPosts },
    );
    /* The check above must still catch what it exists to catch. */
    const caught = outsideToddle(
      [
        { url: "https://evil.example/x", method: "GET", from: popupUrl },
        { url: "https://formspree.io/f/other", method: "POST", from: popupUrl },
        { url: FEEDBACK_URL, method: "POST", from: ORIGIN + "/platform/1" },
        { url: FEEDBACK_URL, method: "GET", from: popupUrl },
        { url: "https://web.toddleapp.com/x", method: "GET", from: popupUrl },
        { url: FEEDBACK_URL, method: "POST", from: popupUrl },
        {
          url: "mailto:a@school.example?body=grades",
          method: "GET",
          from: ORIGIN + "/platform/1",
        },
        { url: "mailto:a@school.example", method: "GET", from: ORIGIN },
      ],
      popupUrl,
    );
    check(
      "🔍 an unexpected host, another Formspree form, the form posted from a Toddle page, or a mailto: carrying a body would fail the run",
      caught.length === 5,
      caught,
    );
    await p.close();
  }

  /* ---- without a licence: the free parts work, the paid parts stay off ---- */
  begin("Licences: for a person or a school, and revoked keys");
  {
    const lb = await launch(ext);
    try {
      /* the stand-in server will say this key is revoked */
      const revokedKey = mintKey("revoked@school.example");
      revoked = [createHash("sha256").update(revokedKey).digest("hex")];
      writeFileSync(
        join(ext, "e2e-revocations.json"),
        JSON.stringify(revocationList()),
      );
      const opt = await lb.ctx.newPage();
      await opt.goto(`chrome-extension://${id}/${OPTIONS}`);
      const status = () =>
        opt.evaluate(() =>
          document
            .getElementById("status")
            .innerText.replace(/\s+/g, " ")
            .trim(),
        );
      const activate = async (key) => {
        await opt.fill("#key", key);
        await opt.click("#activate");
        await opt.waitForTimeout(600);
        return status();
      };
      const sidebarWorks = async () => {
        const a = await lb.ctx.newPage();
        await a.goto(ORIGIN + "/platform/1/attendance");
        const alex = '[aria-label="Show profile details for Moyo, Alex"]';
        await a.waitForSelector(alex);
        await a.waitForTimeout(2500); // the page tells the extension who is signed in
        await a.click(alex);
        const ok = await a
          .waitForSelector(".tee-sb-details .tee-sb-section", { timeout: 3000 })
          .then(() => true)
          .catch(() => false);
        await a.close();
        return ok;
      };

      // A revoked key (the first entered here: its check is not waiting
      // out the 5-minute limit on rechecks).
      await opt.fill("#key", revokedKey);
      await opt.click("#activate");
      await opt
        .waitForFunction(
          /* "has been revoked": the key's own email has "revoked" in it */
          () =>
            /has been revoked/.test(
              document.getElementById("status").innerText,
            ),
          null,
          { timeout: 8000 },
        )
        .catch(() => {});
      let s = await status();
      check(
        "a revoked key: not licensed, says so, with a way to contact support",
        s.startsWith("Not licensed") &&
          /This licence has been revoked/.test(s) &&
          (await opt.getAttribute("#status a", "href")) ===
            "mailto:support@nyuchi.com?subject=Revoked%20licence",
        s,
      );
      const kept = await opt.evaluate(
        () => new Promise((r) => chrome.storage.local.get(null, r)),
      );
      check(
        "only the check's result is stored ({revoked, iat, checkedAt, sha}: sha the key's own hash), never the list",
        kept.licenceCheck &&
          kept.licenceCheck.revoked === true &&
          typeof kept.licenceCheck.iat === "number" &&
          typeof kept.licenceCheck.checkedAt === "number" &&
          kept.licenceCheck.sha === revoked[0] &&
          Object.keys(kept.licenceCheck).length === 4 &&
          !("revocations" in kept) &&
          !JSON.stringify({
            ...kept,
            licenceCheck: { ...kept.licenceCheck, sha: "" },
          }).includes(revoked[0]),
        kept,
      );

      // An individual key for the teacher signed in to Toddle.
      s = await activate(
        mintKey("tari.teacher@school.example", {
          bind: { email: "Tari.Teacher@school.example" },
        }),
      );
      check(
        "before any Toddle page: valid, but not yet checked against the Toddle account",
        s.startsWith("Licensed") &&
          /Not yet checked against your Toddle account/.test(s),
        s,
      );
      check(
        "an individual key for the account signed in to Toddle works",
        await sidebarWorks(),
      );
      s = await status();
      check(
        "…and is then confirmed",
        s.startsWith("Licensed") && !/Not yet checked/.test(s),
        s,
      );

      // An individual key for someone else.
      s = await activate(
        mintKey("sam@school.example", {
          bind: { email: "sam@school.example" },
        }),
      );
      check(
        "an individual key for another account: not licensed, and says for whom, masked",
        s.startsWith("Not licensed") &&
          s.includes(
            "This licence is for s…@school.example; you're signed in to Toddle as another account.",
          ),
        s,
      );
      check("…and the sidebar stays off", !(await sidebarWorks()));
      const pop = await lb.ctx.newPage();
      await pop.goto(`chrome-extension://${id}/${MENU}`);
      await pop.waitForTimeout(500);
      const popText = await pop.textContent("#licence-text");
      check(
        "…the toolbar menu says the same, in words",
        popText.includes("This licence is for s…@school.example"),
        popText,
      );
      await pop.close();

      // Organisation keys come from the school's IT admin (Chrome policy),
      // never typed: refused, with why, and stored nowhere.
      const typedOrg = mintKey("office@school.example", {
        plan: "org",
        bind: { domains: ["School.Example"] },
      });
      const before = await status();
      await opt.fill("#key", typedOrg);
      await opt.click("#activate");
      await opt.waitForTimeout(600);
      const message = await opt.textContent("#message");
      const afterOrg = await opt.evaluate(
        () =>
          new Promise((r) =>
            chrome.storage.local.get(null, (local) =>
              chrome.storage.sync.get(null, (sync) => r({ local, sync })),
            ),
          ),
      );
      check(
        "an organisation key typed in: refused, saying the school's IT admin sets it up",
        message ===
          "This is a school licence. Your school's IT admin sets it up in Google Admin, so it can't be entered here.",
        message,
      );
      check(
        "…stored nowhere, and the licence as it was",
        !JSON.stringify(afterOrg).includes(typedOrg) &&
          (await status()) === before,
        { afterOrg, before },
      );

      await opt.close();
    } finally {
      revoked = [];
      await lb.ctx.close();
      rmSync(lb.profile, { recursive: true, force: true });
    }
  }

  /* ---- the school's key, set by Chrome policy (chrome.storage.managed) ---- */
  /* Chromium reads policy only from a system directory, so this part runs
     where that directory can be written (CI makes it writable; see
     .github/workflows/ci.yml), and says it was skipped anywhere else. The
     policy names this build's extension id only, and is removed after. */
  begin("Licences: provided by the school (Chrome policy)");
  {
    /* Chromium and Chrome for Testing read policy from different system
       directories; the policy goes in each of them that can be written. */
    const dirs = process.env.E2E_POLICY_DIR
      ? [process.env.E2E_POLICY_DIR]
      : [
          "/etc/chromium/policies/managed",
          "/etc/opt/chrome_for_testing/policies/managed",
          "/etc/opt/chrome/policies/managed",
        ];
    const written = [];
    const setPolicy = (licenceKey) => {
      for (const dir of dirs)
        try {
          mkdirSync(dir, { recursive: true });
          const file = join(dir, "tee-e2e-licence.json");
          writeFileSync(
            file,
            JSON.stringify({
              "3rdparty": { extensions: { [id]: { licenceKey } } },
            }),
          );
          if (!written.includes(file)) written.push(file);
        } catch {
          /* not this one */
        }
    };
    setPolicy("");
    if (!written.length)
      console.log(
        `  – skipped: none of ${dirs.join(", ")} can be written here (set E2E_POLICY_DIR, or run as CI does)`,
      );
    else
      try {
        const schoolKey = mintKey("office@school.example", {
          plan: "org",
          bind: { domains: ["School.Example"] },
        });
        setPolicy(schoolKey);
        const mb = await launch(ext);
        try {
          const opt = await mb.ctx.newPage();
          await opt.goto(`chrome-extension://${id}/${OPTIONS}`);
          await opt
            .waitForFunction(
              () =>
                (document.getElementById("status")?.innerText || "").startsWith(
                  "Licensed",
                ),
              null,
              { timeout: 8000 },
            )
            .catch(() => {});
          const reached = await opt.evaluate(() =>
            chrome.storage.managed
              .get(["licenceKey"])
              .then((g) => typeof g.licenceKey === "string" && !!g.licenceKey),
          );
          check(
            "the policy reaches the extension (chrome.storage.managed holds the key)",
            reached,
            written,
          );
          const page = await opt.evaluate(() => ({
            status: document
              .getElementById("status")
              .innerText.replace(/\s+/g, " ")
              .trim(),
            text: document.body.innerText,
            html: document.documentElement.outerHTML,
            key: !!document.getElementById("key"),
            remove: !!document.getElementById("remove"),
            school: !!document.getElementById("school-provided"),
          }));
          check(
            "the school's key: licensed, provided by your school, with the plan and who it is for",
            page.status.startsWith("Licensed") &&
              page.status.includes(
                "Provided by your school. Organisation licence for office@school.example",
              ),
            page.status,
          );
          check(
            "…the key is never shown, and there is nothing to paste over it or remove",
            !page.html.includes(schoolKey) &&
              !page.html.includes(schoolKey.split(".")[1]) &&
              !page.key &&
              !page.remove &&
              page.school,
            page,
          );
          const stored = await opt.evaluate(
            () =>
              new Promise((r) =>
                chrome.storage.local.get(null, (local) =>
                  chrome.storage.sync.get(null, (sync) => r({ local, sync })),
                ),
              ),
          );
          check(
            "…and it is not copied into the browser's own or synced storage",
            !JSON.stringify(stored).includes(schoolKey),
            stored,
          );
          const a = await mb.ctx.newPage();
          await a.goto(ORIGIN + "/platform/1/attendance");
          const alex = '[aria-label="Show profile details for Moyo, Alex"]';
          await a.waitForSelector(alex);
          await a.waitForTimeout(2500);
          await a.click(alex);
          check(
            "…and the licensed features work on Toddle, for the school's domain",
            await a
              .waitForSelector(".tee-sb-details .tee-sb-section", {
                timeout: 3000,
              })
              .then(() => true)
              .catch(() => false),
          );
          await a.close();
          const pop = await mb.ctx.newPage();
          await pop.goto(`chrome-extension://${id}/${MENU}`);
          await pop.waitForTimeout(500);
          const line = await pop.textContent("#licence-text");
          check(
            "…the toolbar menu says it is the school's",
            line.startsWith("Organisation licence from your school"),
            line,
          );
          await pop.close();
          await opt.close();
        } finally {
          await mb.ctx.close();
          rmSync(mb.profile, { recursive: true, force: true });
        }

        // The school's key, revoked: the revocation list covers it too.
        const revokedSchool = mintKey("old-office@school.example", {
          plan: "org",
          bind: { domains: ["school.example"] },
        });
        revoked = [createHash("sha256").update(revokedSchool).digest("hex")];
        writeFileSync(
          join(ext, "e2e-revocations.json"),
          JSON.stringify(revocationList()),
        );
        setPolicy(revokedSchool);
        const rb = await launch(ext);
        try {
          const opt = await rb.ctx.newPage();
          await opt.goto(`chrome-extension://${id}/${OPTIONS}`);
          await opt
            .waitForFunction(
              () =>
                /has been revoked/.test(
                  document.getElementById("status")?.innerText || "",
                ),
              null,
              { timeout: 10000 },
            )
            .catch(() => {});
          const s = await opt.evaluate(() =>
            document
              .getElementById("status")
              .innerText.replace(/\s+/g, " ")
              .trim(),
          );
          check(
            "the school's key, revoked: not licensed, and says so",
            s.startsWith("Not licensed") &&
              s.includes("Provided by your school.") &&
              /This licence has been revoked/.test(s),
            s,
          );
          await opt.close();
        } finally {
          await rb.ctx.close();
          rmSync(rb.profile, { recursive: true, force: true });
        }
      } finally {
        revoked = [];
        for (const file of written) rmSync(file, { force: true });
      }
  }

  begin("Without a licence");
  {
    const free = await launch(ext);
    try {
      const h = await free.ctx.newPage();
      await h.goto(ORIGIN + "/platform/1/courses");
      await h.waitForSelector('[data-test-id="course-feed-table-class-7001"]');
      await h.waitForTimeout(800);
      check(
        "no teacher names (licensed)",
        (await h.$$(".tee-primary-teacher")).length === 0,
      );
      await h.click("#filterBtn");
      check(
        "My classes is there (free)",
        !!(await h.waitForSelector(
          '[data-test-id="tee-courseView-MY_CLASSES-radio-button"]',
        )),
      );
      await h.close();

      const a = await free.ctx.newPage();
      await a.goto(ORIGIN + "/platform/1/attendance");
      const alex = '[aria-label="Show profile details for Moyo, Alex"]';
      await a.waitForSelector(alex);
      await a.waitForTimeout(400);
      await a.hover(alex);
      await a.waitForSelector("[class*=popupContainer]", { timeout: 4000 });
      const pop = await a.evaluate(() => ({
        docked:
          Math.round(
            document
              .querySelector("[class*=popupContainer]")
              .getBoundingClientRect().right,
          ) === innerWidth,
        details: !!document.querySelector(".tee-sb-details"),
      }));
      check(
        "hover opens Toddle's own popover, not the sidebar (licensed)",
        !pop.docked && !pop.details,
        pop,
      );
      check(
        "flags shown: Toddle's popover shows its flags as Toddle draws them, untouched (free)",
        (await a.isVisible("[class*=StudentAlertsSection]")) &&
          (await a.$eval("[class*=StudentAlertsSection]", (e) => {
            const cs = getComputedStyle(e);
            return cs.filter === "none" && cs.opacity === "1";
          })) &&
          !(await a.$(".tee-sb-popover-eye")),
      );
      /* Concealed, with no sidebar (no licence): nothing on the page shows
         a flag again, not a pointer on Toddle's popover, and no eye of
         ours in it. */
      await setFlagsConcealed(true, free.ctx);
      await a.reload();
      await a.waitForSelector(alex);
      await a.hover(alex);
      await a.waitForSelector("[class*=popupContainer]", { timeout: 4000 });
      await a.hover("[class*=StudentAlertsSection]", { force: true });
      await a.waitForTimeout(900);
      const popFlags = await a.$eval("[class*=StudentAlertsSection]", (e) => {
        const cs = getComputedStyle(e);
        return {
          filter: cs.filter,
          opacity: cs.opacity,
          display: cs.display,
          visible: e.getBoundingClientRect().height > 0,
        };
      });
      check(
        "concealed: the popover's flags are there, concealed with no colour, never hidden, and a pointer on them shows nothing (free)",
        /grayscale\(1\)/.test(popFlags.filter) &&
          /blur\(/.test(popFlags.filter) &&
          Number(popFlags.opacity) <= 0.4 &&
          popFlags.display !== "none" &&
          popFlags.visible,
        popFlags,
      );
      check(
        "🔍 no Show flags eye in Toddle's popover: only the sidebar reveals (free)",
        !(await a.$(".tee-sb-popover-eye")) &&
          !(await a.$("[class*=popupContainer] .tee-sb-flags")),
      );
      await a.close();

      // 🔍 A page script forging the licensed features, and showing flags.
      const forged = {
        settings: { sidebar: true, teacherNames: true },
        features: { sidebar: true, teacherNames: true },
      };
      const f = await free.ctx.newPage();
      await f.goto(ORIGIN + "/platform/1/attendance");
      await f.waitForSelector(alex);
      await f.evaluate(
        (s) => localStorage.setItem("tee-settings", JSON.stringify(s)),
        forged,
      );
      await f.reload();
      await f.waitForSelector(alex);
      await f.evaluate((s) => {
        window.postMessage(
          { source: "TEE_SETTINGS", state: s },
          location.origin,
        );
        window.postMessage(
          { source: "GBX_FLAGS", type: "GBX_FLAGS_STATE", hidden: false },
          location.origin,
        );
      }, forged);
      await f.waitForTimeout(500);
      await f.click(alex);
      await f.waitForTimeout(1200);
      const after = await f.evaluate(() => ({
        sidebar: !!document.querySelector(".tee-sb-details, .tee-sb-panel"),
        flagsHidden:
          document.documentElement.classList.contains("tee-conceal-flags"),
        navigated: window.__navigatedTo || null,
      }));
      check(
        "🔍 a page script that was not listening cannot switch on a licensed feature (forged mirror and message), nor show the concealed flags",
        !after.sidebar && after.flagsHidden && after.navigated !== null,
        after,
      );
      await f.close();

      // The Attendance dashboard's details are licensed: Toddle's own line.
      const d = await free.ctx.newPage();
      await d.goto(ORIGIN + "/platform/1/attendance-dashboard?tab=students");
      await d.waitForSelector(alex);
      await d.waitForTimeout(1200);
      const dash = await d.evaluate(() => ({
        ours: document.querySelectorAll('[data-tee-feature="attendance-now"]')
          .length,
        border: document.querySelectorAll(".tee-now-col").length,
        theirs: [...document.querySelectorAll(".dash-sub")].map(
          (e) => getComputedStyle(e).display,
        ),
      }));
      check(
        "the Attendance dashboard keeps Toddle's own line, with no border (licensed)",
        dash.ours === 0 &&
          dash.border === 0 &&
          dash.theirs.length === 2 &&
          dash.theirs.every((x) => x !== "none"),
        dash,
      );
      await d.close();

      const g = await free.ctx.newPage();
      await g.goto(ORIGIN + "/platform/1/gradebook/assessments");
      await g.waitForSelector(".gbx-arrow", { timeout: 8000 });
      const opened = free.ctx
        .waitForEvent("page", { timeout: 4000 })
        .catch(() => null);
      await g.click(
        'th[data-gbx-col="4002__evaluationStatus__73_SCORE"] .gbx-arrow',
      );
      const lic = await opened;
      check(
        "a gradebook toggle opens the licence page instead (licensed)",
        !!lic && /options\.html/.test(lic.url()),
        lic && lic.url(),
      );
      check("…and opens no columns", (await g.$$("th.gbx-group")).length === 0);
      if (lic) await lic.close();

      // 🔍 picking one assessment in the toolbar's list is licensed too
      const gAsked = [];
      g.on("request", (r) => {
        if (r.url() === API && r.method() === "POST")
          gAsked.push(r.postData() || "");
      });
      const pick = await g.$$eval(".gbx-select option", (l) =>
        l.map((o) => o.value).find(Boolean),
      );
      const gNames = () =>
        gAsked.map((b) => (b.match(/"operationName":"(\w+)"/) || [])[1]);
      // a script's change event (selectOption is not a person's): no tab
      const scripted = free.ctx
        .waitForEvent("page", { timeout: 1500 })
        .catch(() => null);
      await g.selectOption(".gbx-select select", pick);
      const lic2 = await scripted;
      check(
        "🔍 a script picking one assessment loads nothing, opens no columns and opens no tab (licensed)",
        !lic2 &&
          !gAsked.some((b) => /gbxAssessment/.test(b)) &&
          (await g.$$("th.gbx-group")).length === 0 &&
          (await g.$eval(".gbx-select select", (s) => s.value)) === "",
        { tab: lic2 && lic2.url(), asked: gNames() },
      );
      if (lic2) await lic2.close();
      // a person choosing with the keyboard: the licence page, and still nothing asked
      const chosen = free.ctx
        .waitForEvent("page", { timeout: 4000 })
        .catch(() => null);
      await g.focus(".gbx-select select");
      await g.keyboard.press("ArrowDown");
      const lic3 = await chosen;
      await g.waitForTimeout(500);
      check(
        "🔍 a person picking one assessment gets the licence page instead, and Toddle is asked for nothing (licensed)",
        !!lic3 &&
          /options\.html/.test(lic3.url()) &&
          !gAsked.some((b) => /gbxAssessment/.test(b)) &&
          (await g.$$("th.gbx-group")).length === 0 &&
          (await g.$eval(".gbx-select select", (s) => s.value)) === "",
        { url: lic3 && lic3.url(), asked: gNames() },
      );
      if (lic3) await lic3.close();
      // 🔍 the CSV is licensed too: the licence page, and no file
      const csvTab = free.ctx
        .waitForEvent("page", { timeout: 4000 })
        .catch(() => null);
      const noFile = g
        .waitForEvent("download", { timeout: 1500 })
        .catch(() => null);
      await g.click('.gbx-bar .gbx-btn:has-text("Export CSV")');
      const lic4 = await csvTab;
      check(
        "🔍 Export CSV opens the licence page instead, and saves no file (licensed)",
        !!lic4 && /options\.html/.test(lic4.url()) && !(await noFile),
        lic4 && lic4.url(),
      );
      if (lic4) await lic4.close();

      const m = await free.ctx.newPage();
      await m.setViewportSize({ width: 400, height: 600 });
      await m.goto(`chrome-extension://${id}/${MENU}`);
      await m.waitForFunction(
        () =>
          document.getElementById("licence-text").textContent ===
          "Not licensed",
      );
      const locked = await m.evaluate(() => {
        const needs = document.getElementById("needs");
        return ["sidebar", "teacherNames", "gradebook", "attendance"].map(
          (k) => {
            const sw = document.getElementById(k);
            const row = document.getElementById(`${k}-row`);
            return {
              k,
              disabled: sw.disabled,
              badge: /Licence/.test(row.textContent),
              /* the switch is described by the notice that says why */
              describedBy: (sw.getAttribute("aria-describedby") || "")
                .split(" ")
                .includes("needs"),
              notice: !!needs.offsetParent && needs.textContent,
            };
          },
        );
      });
      check(
        "the menu's licensed switches are locked, marked Licence, and say why in words",
        locked.every(
          (x) =>
            x.disabled &&
            x.badge &&
            x.describedBy &&
            /Licence features are locked\. See plans/.test(x.notice),
        ),
        locked,
      );
      const lockedSize = await m.evaluate(() => ({
        sideways: document.body.scrollWidth - document.body.offsetWidth,
        footer:
          document.querySelector("footer").getBoundingClientRect().bottom <=
          600,
      }));
      check(
        "without a licence the menu still fits (nothing wider than 400px, footer in view in Chrome's 600px)",
        lockedSize.sideways === 0 && lockedSize.footer,
        lockedSize,
      );
      await m.waitForTimeout(400);
      await m.screenshot({
        path: join(artifacts, "popup-unlicensed.png"),
        fullPage: true,
      });
      await m.close();
    } finally {
      await free.ctx.close();
      rmSync(free.profile, { recursive: true, force: true });
    }
  }
  /* ---- the update: a teacher's "hide" or "blur" carries over as "conceal" ---- */
  begin("The update: hidden or blurred flags come back concealed");
  {
    /* As a teacher who hid flags, then had them blurred: the choice in the
       extension's storage, and Toddle's own copies of it in its
       localStorage (the oldest, gbx-hide-flags; the blur's, tee-blur-flags,
       which keeps its name). Then the extension is updated: its install listener is
       called as Chrome calls it on an update (the test build hands the
       suite that listener; a test browser cannot update an unpacked
       extension). */
    const t = await open(ctx, "/platform/1/attendance");
    await t.waitForSelector(".StudentAlerts__container___t");
    await t.evaluate(() => {
      localStorage.setItem("gbx-hide-flags", "1");
      localStorage.setItem("tee-blur-flags", "1");
    });
    await t.close();
    const m = await ctx.newPage();
    await m.goto(`chrome-extension://${id}/${MENU}`);
    await m.evaluate(
      () =>
        new Promise((r) => chrome.storage.local.set({ gbxHideFlags: true }, r)),
    );
    const asleep = !ctx.serviceWorkers().some((w) => w.url().includes(id));
    const woken = asleep
      ? ctx.waitForEvent("serviceworker", { timeout: 8000 })
      : null;
    /* a message the worker ignores wakes it, if it was asleep */
    if (asleep)
      await m.evaluate(() =>
        chrome.runtime.sendMessage({ type: "TEE_E2E_WAKE" }).catch(() => {}),
      );
    const worker =
      ctx.serviceWorkers().find((w) => w.url().includes(id)) || (await woken);
    await worker.evaluate(() =>
      self.__teeInstalled({ reason: "update", previousVersion: "0.8.5" }),
    );
    await m.waitForTimeout(500);
    const after = await m.evaluate(
      () => new Promise((r) => chrome.storage.local.get(["gbxHideFlags"], r)),
    );
    check(
      "on the update, a teacher's 'hide' or 'blur' choice is kept: it now conceals",
      after.gbxHideFlags === true,
      after,
    );
    const p = await open(ctx, "/platform/1/attendance");
    await p.waitForSelector(".StudentAlerts__container___t");
    const gone = await p
      .waitForFunction(
        () => localStorage.getItem("gbx-hide-flags") === null,
        null,
        { timeout: 8000 },
      )
      .then(() => true)
      .catch(() => false);
    await p.mouse.move(640, 700);
    await p.waitForTimeout(500);
    check(
      "…and on Toddle, the old hide is gone, and the flags are there, concealed (no colour), never hidden",
      gone &&
        (await p.evaluate(
          () =>
            document.documentElement.classList.contains("tee-conceal-flags") &&
            localStorage.getItem("tee-blur-flags") === "1",
        )) &&
        allConcealed(await flagLook(p)),
      await flagLook(p),
    );
    await p.close();

    /* 0.8.2 and earlier hid flags by default: a teacher who never touched
       the switch had nothing stored. Their update conceals flags; an
       update from a later version, where nothing stored means shown,
       leaves it alone. (A fresh install starts shown: the first section.) */
    const updateFrom = async (previousVersion) => {
      await m.evaluate(
        () =>
          new Promise((r) => chrome.storage.local.remove("gbxHideFlags", r)),
      );
      await worker.evaluate(
        (v) => self.__teeInstalled({ reason: "update", previousVersion: v }),
        previousVersion,
      );
      await m.waitForTimeout(400);
      return m.evaluate(
        () =>
          new Promise((r) =>
            chrome.storage.local.get(["gbxHideFlags"], (x) =>
              r(x.gbxHideFlags ?? "absent"),
            ),
          ),
      );
    };
    const from082 = await updateFrom("0.8.2");
    const from090 = await updateFrom("0.9.0");
    check(
      "the update from 0.8.2 (flags hidden by default) conceals flags for a teacher who never touched the switch; from a later version, nothing changes",
      from082 === true && from090 === "absent",
      { from082, from090 },
    );
    await m.evaluate(
      () =>
        new Promise((r) =>
          chrome.storage.local.set({ gbxHideFlags: false }, r),
        ),
    );
    await m.close();
  }
} catch (e) {
  failedHard = e;
  console.error("\n✖ the run stopped:", e.message);
} finally {
  await ctx.close();
  rmSync(profile, { recursive: true, force: true });
  rmSync(ext, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok);
console.log(
  `\n${results.length - failed.length} of ${results.length} checks passed${failedHard ? " (run stopped early)" : ""}. Screenshots: e2e/artifacts/`,
);
/* In CI, each failure as an annotation on the run, so it can be read
   without the job's log. */
if (process.env.GITHUB_ACTIONS === "true") {
  const one = (t) =>
    String(t)
      .replace(/[\r\n%]/g, " ")
      .slice(0, 900);
  for (const r of failed)
    console.log(
      `::error title=e2e::${one(`${r.section}: ${r.name}${r.detail !== undefined ? ` (got ${JSON.stringify(r.detail)})` : ""}`)}`,
    );
  if (failedHard)
    console.log(`::error title=e2e stopped::${one(failedHard.message)}`);
}
if (failed.length || failedHard) process.exit(1);
