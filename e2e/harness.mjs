/**
 * End to end: the shared harness. The clock, check() and the record of
 * results, the test build of the extension (open shadow roots), Chromium with the stand-in Toddle (e2e/toddle.mjs) and
 * every request it makes, and the helpers the feature files share.
 *
 * e2e/run.mjs runs the feature files in order against one browser.
 */
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { API, ORIGIN, PAGES, answer } from "./toddle.mjs";
import {
  ORIGIN as CLASSROOM_ORIGIN,
  workerStandIn,
} from "./classroom-standin.mjs";
import { buildPages } from "../scripts/lib/pages.mjs";

/* The toolbar menu, built from src/pages/menu.html (scripts/lib/pages.mjs) */
const MENU = "build/src/pages/menu.html";
/* …and the welcome and About pages, from src/pages/ the same way */
const WELCOME = "build/src/pages/welcome.html";
const OPTIONS = "build/src/pages/options.html";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = join(repo, "e2e", "artifacts");
mkdirSync(artifacts, { recursive: true });

/* ------------------------------ the clock ------------------------------ */

/* The stand-in timetable only has lessons on school days, and the sections
   that follow the clock freeze the browser's at a time of day inside one of
   its blocks. That day must be a weekday whenever the suite runs: today on a
   weekday, otherwise the Monday after (forward, never back). */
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
  const bg = join(dir, "build", "background.js");
  const bgTest = readFileSync(bg, "utf8");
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
  /* Google Classroom (e2e/classroom.mjs). A test browser cannot sign in to
     Google, answer Chrome's permission prompt, or have its worker's own
     requests routed, so in this copy only: Classroom's host is granted on
     install (a school's policy does the same), a stand-in sign-in client is
     named, and the worker's sign-in and fetch are the stand-in's
     (e2e/classroom-standin.mjs). Each swap must take, or nothing runs. */
  const swaps = [
    [
      "return (await chrome.identity.getAuthToken({",
      "return (await self.__teeE2eToken({",
    ],
    [
      "fetch: (url, init) => fetch(url, init)",
      "fetch: (url, init) => self.__teeE2eFetch(url, init)",
    ],
  ];
  let bgClassroom = bgHooked;
  for (const [from, to] of swaps) {
    if (bgClassroom.split(from).length !== 2)
      throw new Error(`expected exactly one "${from}" in build/background.js`);
    bgClassroom = bgClassroom.replace(from, to);
  }
  writeFileSync(bg, workerStandIn() + bgClassroom);
  const classroomJs = join(dir, "build", "content", "classroom.js");
  const classroomBundle = readFileSync(classroomJs, "utf8");
  if ((classroomBundle.match(/`closed`/g) || []).length !== 1)
    throw new Error(
      "expected one closed shadow mode in build/content/classroom.js",
    );
  writeFileSync(classroomJs, classroomBundle.replace("`closed`", "`open`"));
  const manifestPath = join(dir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const classroomHost = `${CLASSROOM_ORIGIN}/*`;
  if (!(manifest.optional_host_permissions || []).includes(classroomHost))
    throw new Error("expected Classroom's host among the optional hosts");
  manifest.optional_host_permissions =
    manifest.optional_host_permissions.filter((h) => h !== classroomHost);
  manifest.host_permissions = [...manifest.host_permissions, classroomHost];
  manifest.oauth2 = {
    client_id: "e2e-stand-in.apps.googleusercontent.com",
    scopes: ["https://www.googleapis.com/auth/classroom.courses.readonly"],
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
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

/* The one outside destination: the feedback form, posted from the
   toolbar menu. The same request from anywhere else, or any other address,
   fails. From 0.22.0 the background worker fetches nothing (there is no
   revocation list), so it has no exception here. */
const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
/* The opt-in sign-up's own form: posted only from the extension's welcome
   and settings pages (src/pages/shared/StayInTouch.tsx). */
const SIGNUP_URL = "https://formspree.io/f/mwlognpj";
const SIGNUP_PAGES =
  /^chrome-extension:\/\/[a-p]{32}\/build\/src\/pages\/(welcome|options)\.html(#.*)?$/;
/* `also`: other extension pages that may post to the feedback form (the
   About page, for a Toddle compatibility report). */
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
          if (
            r.url === SIGNUP_URL &&
            r.method === "POST" &&
            SIGNUP_PAGES.test(r.from)
          )
            return false;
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
  await ctx.route(API, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors() });
    const body = JSON.parse(req.postData() || "null");
    const ops = Array.isArray(body) ? body : [body];
    /* Toddle's gateway (14 December 2026): a request named "tee…" or
       "gbx…" is refused with no CORS headers, so the page's fetch throws.
       gatewayTrouble.refuseOurs does the same to the extension's own
       queries under Toddle's names, for the compatibility tests. */
    const named = ops.map((o) => String(o?.operationName || ""));
    if (
      named.some((n) => /^(tee|gbx)/.test(n)) ||
      (gatewayTrouble.refuseOurs && named.some((n) => OURS.has(n)))
    ) {
      gatewayTrouble.refused++;
      /* the browser drops an answer with no CORS headers: the page's
         fetch throws "Failed to fetch", as an aborted request does */
      return route.abort("failed");
    }
    /* hook.js's probe: an unnamed { __typename } */
    if (ops.length === 1 && !named[0] && /__typename/.test(ops[0]?.query))
      return route.fulfill({
        status: 200,
        headers: { ...cors(), "content-type": "application/json" },
        body: '{"data":{"__typename":"Query"}}',
      });
    /* the student's day, as a test wants it: slow, refused, or empty */
    const isDay = (o) =>
      o?.operationName === "getTimetableWidgetEnrolledPeriods" ||
      o?.operationName === "getStudentTabsAttendanceDetails";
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
          : o?.operationName === "getCourseDetailsByIds" &&
              detailsTrouble.refuse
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
      if (o?.operationName === "getCourseDetailsByIds") detailsTrouble.asked++;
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
/* Toddle refusing the extension's own queries (all of them, under
   Toddle's names), and how many requests were refused. */
const gatewayTrouble = { refuseOurs: false, refused: 0 };
/* The extension's queries, by the names Toddle's own app uses
   (src/page-world/queries.js). */
const OURS = new Set([
  "getStudentDetails",
  "getStudentAlerts",
  "getStudentHomeroomAdvisors",
  "getTimetableWidgetEnrolledPeriods",
  "getStudentTabsAttendanceDetails",
  "getStudentsTimetableSlots",
  "getEnrolledPeriodsV3",
  "getStaffCourses",
  "getStaffBasicDetails",
  "getCourseStudents",
  "getCourseDetailsBatch",
  "getCourseDetailsByIds",
  "getAssignmentBasicDetails",
]);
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
  /* every screenshot is also measured (e2e/spacing.mjs) */
  await (await import("./spacing.mjs")).audit(page, name);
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
/* The student view's tabs (Details, Classes, Contacts) and the staff
   view's (Teaches this student, Class lists): click one by its id. */
const sbTab = (page, id) =>
  page.click(`.tee-sb-viewtabs > [role=tablist] [role=tab][data-tab=${id}]`);
const allTab = (page) => sbTab(page, "teachers");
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
   browser context to set it in — a second one has its own storage, and the
   extension id is the same because both load the same unpacked
   directory. */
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
      /* what is on screen: not in a closed tab or a hidden panel; a tab
         list itself hands focus to its chosen tab */
      .filter(
        (e) =>
          !e.disabled &&
          !e.hidden &&
          e.tabIndex >= 0 &&
          e.getClientRects().length > 0 &&
          e.getAttribute("role") !== "tablist" &&
          /* a radio group is one Tab stop: its chosen option (arrow keys
             move between the options) */
          !(
            e.type === "radio" &&
            !e.checked &&
            [...document.getElementsByName(e.name)].some((r) => r.checked)
          ),
      )
      .map((e) => e.id || e.textContent.trim().slice(0, 40)),
  );
  const missed = controls.filter((c) => !stops.includes(c));
  return { ok: !noRing.length && !missed.length, stops, noRing, missed };
}

export {
  sbTab,
  MENU,
  WELCOME,
  OPTIONS,
  artifacts,
  at,
  results,
  check,
  begin,
  buildExtension,
  extensionId,
  requests,
  FEEDBACK_URL,
  SIGNUP_URL,
  outsideToddle,
  launch,
  dayTrouble,
  detailsTrouble,
  feedTrouble,
  gatewayTrouble,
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
  useRun,
};
