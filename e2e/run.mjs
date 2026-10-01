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
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { API, ORIGIN, PAGES, answer } from "./toddle.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = join(repo, "e2e", "artifacts");
mkdirSync(artifacts, { recursive: true });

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
function mintKey(email) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(
    JSON.stringify({
      v: 1,
      sub: email,
      plan: "individual",
      iat: now,
      exp: now + 365 * 86400,
    }),
  );
  return `TEE1.${body}.${b64u(sign(null, Buffer.from(body), privateKey))}`;
}

function buildExtension() {
  // The real path: Chrome names the extension after it (macOS tmp is a symlink).
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tee-e2e-ext-")));
  for (const p of ["manifest.json", "src", "icons"])
    cpSync(join(repo, p), join(dir, p), { recursive: true });
  const lic = join(dir, "src", "licence.js");
  const src = readFileSync(lic, "utf8");
  const patched = src.replace(
    /var LICENCE_PUBLIC_KEY = "[^"]+";/,
    `var LICENCE_PUBLIC_KEY = "${PUBLIC}";`,
  );
  if (patched === src)
    throw new Error("could not set the test public key in licence.js");
  writeFileSync(lic, patched);
  return dir;
}

/* Chrome names an unpacked extension after a hash of its folder. */
function extensionId(dir) {
  return [...createHash("sha256").update(dir).digest("hex").slice(0, 32)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join("");
}

/* ------------------------------ the browser ------------------------------ */

const requests = [];

/* The one outside destination: the feedback form, posted from the toolbar
   menu. The same request from anywhere else, or to any other address, fails. */
const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
function outsideToddle(list, popupUrl) {
  return [
    ...new Set(
      list
        .filter((r) => {
          const u = new URL(r.url);
          if (/^(chrome-extension|data|blob):$/.test(u.protocol)) return false;
          if (
            u.hostname === "web.toddleapp.com" ||
            u.hostname.endsWith(".toddleapp.com")
          )
            return false;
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
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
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
    const out = ops.map(answer);
    route.fulfill({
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

/* ------------------------------ the welcome page ------------------------------ */

/* background.js opens it on install; wait for it to appear. */
async function findWelcome(ctx) {
  const is = (p) => /\/src\/welcome\.html$/.test(p.url());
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
        checked: e.checked,
        disabled: e.disabled,
        lock: lock && !lock.hidden ? lock.textContent.trim() : null,
      };
    };
    return {
      flags: document.getElementById("flags").checked,
      sidebar: sw("sidebar"),
      teacherNames: sw("teacherNames"),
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
        !!wp && wp.url() === `chrome-extension://${id}/src/welcome.html`,
        wp && wp.url(),
      );
      await wp.waitForFunction(() =>
        /Not licensed/.test(document.getElementById("status").textContent),
      );
      const st = await prefs(wp);
      check(
        "student flags start hidden (Show student flags off)",
        st.flags === false,
        st,
      );
      check(
        "without a licence the licensed switches are locked, with the reason in words",
        st.sidebar.disabled &&
          st.teacherNames.disabled &&
          !st.sidebar.checked &&
          /needs a licence/.test(st.sidebar.lock) &&
          /needs a licence/.test(st.teacherNames.lock),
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
          links.licence === `chrome-extension://${id}/src/options.html`,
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
      check(
        "Toddle: flags hidden before any change",
        !(await a.isVisible(".StudentAlerts__container___t")),
      );
      await wp.focus("#flags");
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Saved\. Student flags shown/.test(
          document.getElementById("saved").textContent,
        ),
      );
      check(
        "Show student flags on: stored as gbxHideFlags false, and says Saved",
        (await stored(wp)).gbxHideFlags === false,
        await stored(wp),
      );
      check(
        "…and the open Toddle page shows flags",
        await a
          .waitForSelector(".StudentAlerts__container___t", {
            state: "visible",
            timeout: 4000,
          })
          .then(() => true)
          .catch(() => false),
      );
      await wp.keyboard.press("Space");
      await wp.waitForFunction(() =>
        /Saved\. Student flags hidden/.test(
          document.getElementById("saved").textContent,
        ),
      );
      check(
        "Show student flags off: stored as gbxHideFlags true, and Toddle hides them",
        (await stored(wp)).gbxHideFlags === true &&
          (await a
            .waitForSelector(".StudentAlerts__container___t", {
              state: "hidden",
              timeout: 4000,
            })
            .then(() => true)
            .catch(() => false)),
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
        !lic.sidebar.disabled &&
          !lic.teacherNames.disabled &&
          lic.sidebar.checked &&
          lic.teacherNames.checked &&
          lic.sidebar.lock === null &&
          lic.teacherNames.lock === null,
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
    await p.goto(`chrome-extension://${id}/src/options.html`);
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
    await p.setViewportSize({ width: 340, height: 640 });
    await p.goto(`chrome-extension://${id}/src/popup.html`);
    await p.waitForFunction(
      () =>
        document.getElementById("licence-text").textContent !==
        "Checking your licence…",
    );
    const s = await p.evaluate(() => ({
      version: document.getElementById("version").textContent,
      licence: document.getElementById("licence-text").textContent,
      flagsShown: document.getElementById("flags").checked,
      sidebar: document.getElementById("sidebar").checked,
      sidebarLocked: document.getElementById("sidebar").disabled,
      icon: document.querySelector(".app-icon")?.getAttribute("src"),
    }));
    check(
      "shows the version",
      /Version \d+\.\d+\.\d+/.test(s.version),
      s.version,
    );
    check("shows the licence", /Individual licence/.test(s.licence), s.licence);
    check(
      "student flags are off (hidden) by default",
      s.flagsShown === false,
      s.flagsShown,
    );
    check(
      "licensed switches are on and unlocked",
      s.sidebar && !s.sidebarLocked,
      s,
    );
    check(
      "uses the extension's own icon",
      s.icon === "../icons/icon128.png",
      s.icon,
    );
    const size = await p.evaluate(() => ({
      width: document.body.offsetWidth,
      scrollWidth: document.documentElement.scrollWidth,
      height: Math.ceil(document.body.getBoundingClientRect().height),
    }));
    check(
      "fits a toolbar menu (about 340px wide, under Chrome's 600px height, no sideways scroll)",
      size.width <= 360 && size.scrollWidth <= 360 && size.height <= 600,
      size,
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
    const menuOrder = await tabThrough(6);
    check(
      "every menu control is reachable by Tab, in reading order",
      menuOrder.map((x) => x.id).join(",") ===
        "licence-link,flags,sidebar,teacherNames,feedback,help",
      menuOrder,
    );
    check(
      "every menu control shows a focus ring",
      menuOrder.every((x) => x.ring),
      menuOrder,
    );
    const names = await p.evaluate(() =>
      ["flags", "sidebar", "teacherNames"].map((id) => {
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
      posts.map(({ body, ...x }) => x),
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

  /* ---- home page ---- */
  begin("Home page: teacher names and My classes");
  {
    const p = await open(ctx, "/platform/1/courses");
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
          e.querySelector(".tee-primary-teacher")?.textContent || "",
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
    await p.click("#apply");
    await p.waitForTimeout(500);
    check(
      "🔍 All courses shows all four classes again",
      (await p.$$('[data-test-id^="course-feed-table-class-"]')).length === 4,
    );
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
    await shot(p, "home-teacher-names");
    await p.close();
  }

  /* ---- student sidebar ---- */
  begin("Student sidebar");
  {
    const p = await open(ctx, "/platform/1/attendance");
    const alex = '[aria-label="Show profile details for Moyo, Alex"]';
    const bo = '[aria-label="Show profile details for Chen, Bo"]';
    await p.waitForSelector(alex);
    await p.waitForTimeout(500);
    check(
      "flags are hidden in the list by default",
      !(await p.isVisible(".StudentAlerts__container___t")),
    );
    await p.hover(alex);
    await p.waitForTimeout(600);
    check(
      "hovering a name no longer opens anything",
      !(await p.$("[class*=popupContainer]")),
    );
    await p.click(alex);
    await p.waitForSelector(".tee-sb-details .tee-sb-section", {
      timeout: 5000,
    });
    const sb = await p.evaluate(() => {
      const c = document
        .querySelector("[class*=popupContainer]")
        .getBoundingClientRect();
      const t = (s) =>
        [...document.querySelectorAll(s)].map((e) => e.textContent.trim());
      return {
        dockedRight: Math.round(c.right) === innerWidth,
        fullHeight: Math.round(c.bottom) === innerHeight,
        navigated: window.__navigatedTo || null,
        email: document
          .querySelector(".tee-sb-row .tee-sb-mail")
          ?.getAttribute("href"),
        grade: [...document.querySelectorAll(".tee-sb-row")]
          .filter(
            (r) => r.querySelector(".tee-sb-label")?.textContent === "Grade",
          )
          .map((r) => r.querySelector(".tee-sb-value").textContent),
        contacts: [...document.querySelectorAll(".tee-sb-contact")].map(
          (c) => ({
            name: c.querySelector(".tee-sb-contact-name").textContent,
            mail: c.querySelector("a")?.getAttribute("href") || null,
          }),
        ),
        classes: t(".tee-sb-class-title"),
        alertsHidden:
          getComputedStyle(
            document.querySelector("[class*=StudentAlertsSection]"),
          ).display === "none",
        eye: document.querySelector(".tee-sb-flags")?.textContent.trim(),
        profileLink: document
          .querySelector(".tee-sb-profile")
          ?.getAttribute("href"),
        /* beside the name, left of Toddle's messaging button, labelled */
        profileBeside: (() => {
          const b = document.querySelector(".tee-sb-profile");
          const acts = b && b.parentElement;
          return !!(
            acts &&
            /accessPopoverActions/.test(acts.className) &&
            b.nextElementSibling &&
            b.nextElementSibling.querySelector("[aria-haspopup=menu]") &&
            b.getAttribute("aria-label") === "Open full profile" &&
            !document.querySelector(".tee-sb-bar .tee-sb-profile")
          );
        })(),
      };
    });
    check(
      "a click opens the sidebar docked right, full height",
      sb.dockedRight && sb.fullHeight,
      sb,
    );
    check(
      "the click no longer jumps to the profile page",
      sb.navigated === null,
      sb.navigated,
    );
    check(
      "the student's email is a mail link",
      sb.email === "mailto:alex.moyo@school.example",
      sb.email,
    );
    check(
      "contacts: the email is a mail link; none is shown when there is none",
      JSON.stringify(sb.contacts) ===
        JSON.stringify([
          { name: "Tendai Moyo", mail: "mailto:tendai.moyo@home.example" },
          { name: "Rudo Moyo", mail: null },
        ]),
      sb.contacts,
    );
    check(
      "one grade: the student's year group's, not the division's span",
      JSON.stringify(sb.grade) === '["Grade 11 · Class of 2028"]',
      sb.grade,
    );
    check(
      "classes carry their primary teacher",
      JSON.stringify(sb.classes) ===
        JSON.stringify(["Biology 1Sam Price", "Chemistry 1Ian Page"]),
      sb.classes,
    );
    check(
      "the flags section is hidden, with an eye button",
      sb.alertsHidden && sb.eye === "Show flags",
      sb,
    );
    check(
      "Open full profile links to this student",
      /\/student-profile\/8001\/overview\?studentId=8001$/.test(
        sb.profileLink || "",
      ),
      sb.profileLink,
    );
    check(
      "Open full profile is an icon beside the name, left of Toddle's messaging button",
      sb.profileBeside,
      sb,
    );
    await shot(p, "sidebar");
    await p.click(".tee-sb-flags");
    check(
      "the eye shows this student's flags here",
      await p.isVisible("[class*=StudentAlertsSection]"),
    );
    check(
      "…while they stay hidden in the list",
      !(await p.isVisible(".StudentAlerts__container___t")),
    );
    await shot(p, "sidebar-flags-shown");

    // 🔍 the pointer leaving the sidebar must not close it
    await p.hover(".tee-sb-classes, .tee-sb-details");
    await p.mouse.move(400, 600);
    await p.waitForTimeout(500);
    check(
      "🔍 moving the pointer out of the sidebar keeps it open",
      !!(await p.$("[class*=popupContainer]")),
    );
    // 🔍 hover elsewhere while open; switch; same name again; Esc
    await p.hover(bo);
    await p.waitForTimeout(400);
    check(
      "🔍 hovering another name while open changes nothing",
      (
        await p.textContent("[class*=accessPopoverRoot] [class*=__name]")
      ).startsWith("Moyo"),
    );
    await p.click(bo);
    await p.waitForFunction(() =>
      document
        .querySelector("[class*=accessPopoverRoot] [class*=__name]")
        ?.textContent.startsWith("Chen"),
    );
    await p.waitForSelector(".tee-sb-class-title");
    check(
      "🔍 clicking another student switches to them, flags hidden again for them",
      (await p.textContent(".tee-sb-class-title")).startsWith("Biology 2"),
    );
    check(
      "🔍 where Toddle shows its own profile button, ours is not added beside it",
      await p.evaluate(
        () =>
          !!document.querySelector('[aria-label="Open user profile"]') &&
          !document.querySelector(".tee-sb-profile"),
      ),
    );
    await p.click(bo);
    await p.waitForTimeout(400);
    check(
      "🔍 clicking the same name again closes it",
      !(await p.$("[class*=popupContainer]")),
    );
    await p.click(alex);
    await p.waitForSelector("[class*=popupContainer]");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    check("🔍 Esc closes it", !(await p.$("[class*=popupContainer]")));
    await p.close();
  }

  /* ---- student profile ---- */
  begin("Student profile");
  {
    const p = await open(ctx, "/platform/1/student-profile/8001/overview");
    await p
      .waitForFunction(
        () => document.querySelectorAll(".tee-primary-teacher").length === 2,
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
    const rows = await p.$$eval(".Classes__classContainer___t", (l) =>
      l.map((r) => r.querySelector("[class*=titleLabel___]").textContent),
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
    const map = await p.evaluate(() =>
      [...document.querySelectorAll(".gbx-arrow")].map((b) => ({
        cell: b
          .closest("th")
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
        const c = b.closest("th").getBoundingClientRect();
        const l = b.parentElement
          .querySelector(".gbx-test-label")
          .getBoundingClientRect();
        /* Toddle's column menu (⋮) appears on a tool cell's right edge. */
        let menu = true;
        if (b.getAttribute("data-gbx-kind") === "tool") {
          const m = b.parentElement.querySelector(".header-filter");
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
    await p.click(essayTool("CHECKLIST"));
    await p.waitForTimeout(600);
    let g = await groups();
    check(
      "the Essay's checklist toggle opens the checklist only",
      g.length === 1 && /Essay · Checklist/.test(g[0]),
      g,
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

  /* ---- the closed loop, at runtime ---- */
  begin("Closed loop");
  {
    const p = await open(ctx, "/platform/1/courses");
    await p.waitForSelector(".tee-primary-teacher");
    const reply = await p.evaluate(
      () =>
        new Promise((res) => {
          window.addEventListener("message", (e) => {
            if (
              e.data &&
              e.data.type === "GBX_QUERY_RESULT" &&
              e.data.payload.id === "evil-1"
            )
              res(e.data.payload);
          });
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
          );
          setTimeout(() => res("no reply"), 3000);
        }),
    );
    check(
      "🔍 a page script asking the hook for any other query is refused",
      reply && reply.error === "not-allowed",
      reply,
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
    const popupUrl = `chrome-extension://${id}/src/popup.html`;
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
      ],
      popupUrl,
    );
    check(
      "🔍 an unexpected host, another Formspree form, or the form posted from a Toddle page would fail the run",
      caught.length === 4,
      caught,
    );
    await p.close();
  }

  /* ---- without a licence: the free parts work, the paid parts stay off ---- */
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
        "flags stay hidden in the popover (free)",
        !(await a.isVisible("[class*=StudentAlertsSection]")),
      );
      await a.hover(".tee-sb-flags");
      await a.click(".tee-sb-flags");
      check(
        "the eye button still works in the plain popover (free)",
        await a.isVisible("[class*=StudentAlertsSection]"),
      );
      await a.close();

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

      const m = await free.ctx.newPage();
      await m.setViewportSize({ width: 340, height: 640 });
      await m.goto(`chrome-extension://${id}/src/popup.html`);
      await m.waitForFunction(
        () =>
          document.getElementById("licence-text").textContent ===
          "Not licensed",
      );
      const locked = await m.evaluate(() =>
        ["sidebar", "teacherNames"].map((k) => ({
          disabled: document.getElementById(k).disabled,
          says: document.getElementById(`${k}-lock`).textContent,
          visible: !!document.getElementById(`${k}-lock`).offsetParent,
        })),
      );
      check(
        "the menu's licensed switches are locked, and say so in words",
        locked.every(
          (x) => x.disabled && x.visible && /needs a licence/.test(x.says),
        ),
        locked,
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
if (failed.length || failedHard) process.exit(1);
