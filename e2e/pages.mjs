/**
 * End to end, the extension's own pages: the welcome page on a fresh
 * install, the About page (the options page), and the toolbar menu. Every
 * feature is free from 0.22.0: no page shows or asks for a licence.
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { audit } from "./spacing.mjs";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { ORIGIN } from "./toddle.mjs";
import {
  MENU,
  WELCOME,
  OPTIONS,
  artifacts,
  check,
  begin,
  FEEDBACK_URL,
  launch,
  flagLook,
  flagsUntil,
  allConcealed,
  allShown,
  findWelcome,
  prefs,
  stored,
  focusRings,
} from "./harness.mjs";

/** Welcome page (fresh install) */
export async function welcome({ id, ext }) {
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
      /* every switch is on the page; each bucket's in its own tab */
      await wp.waitForSelector("#sidebar", { state: "attached" });
      const st = await prefs(wp);
      check(
        "student flags start shown (Show student flags on: concealing is the teacher's choice)",
        st.flags === true,
        st,
      );
      check(
        "every feature's switch is on and unlocked from the start: no licence to add",
        ["sidebar", "teacherNames", "gradebook", "attendance"].every(
          (k) => !st[k].disabled && st[k].checked && st[k].lock === null,
        ),
        st,
      );
      const page = await wp.evaluate(() => {
        const a = (id) => {
          const el = document.getElementById(id);
          return el && { href: el.href, target: el.target, rel: el.rel };
        };
        return {
          toddle: [...document.querySelectorAll("a")].find(
            (a) => a.textContent.trim() === "Open Toddle",
          )?.href,
          openSource: !!document.getElementById("open-source"),
          source: a("source"),
          support: a("support"),
          text: document.body.innerText,
          licenceForm: !!document.getElementById("key"),
        };
      });
      check(
        "Open Toddle goes to Toddle; the source and Support the project open in a new tab",
        page.toddle === "https://web.toddleapp.com/" &&
          page.openSource &&
          page.source?.href ===
            "https://github.com/nyuchi/toddle-enhancement-extension" &&
          page.support?.href ===
            "https://learning.nyuchi.com/toddle-enhancement-extension#support" &&
          page.source.target === "_blank" &&
          page.support.target === "_blank" &&
          /noopener/.test(page.source.rel) &&
          /noopener/.test(page.support.rel),
        page,
      );
      check(
        "it says every feature is free and open source, and asks for no licence or key",
        /Every feature is free/.test(page.text) &&
          /Apache License 2\.0/.test(page.text) &&
          !page.licenceForm &&
          !/needs a licence|Add a licence|Get a licence|Choose a plan/i.test(
            page.text,
          ),
        page.text,
      );
      await wp.waitForTimeout(400);
      await audit(wp, "welcome");
      await wp.screenshot({
        path: join(artifacts, "welcome.png"),
        fullPage: true,
      });
      await wp.emulateMedia({ colorScheme: "dark" });
      await wp.waitForTimeout(400);
      await audit(wp, "welcome-dark");
      await wp.screenshot({
        path: join(artifacts, "welcome-dark.png"),
        fullPage: true,
      });
      await wp.emulateMedia({ colorScheme: "light" });
      /* the defaults are in tabs, one per bucket: Tab reaches every
         control shown, and each bucket's switches once its tab is chosen */
      const before = await focusRings(wp);
      const buckets = {
        flags: ["flagVisibility", "flags"],
        sidebar: [
          "sidebar",
          "sidebarFamily",
          "sidebarTimetable",
          "sidebarClassLists",
          "sidebarFlags",
        ],
        home: [
          "myClasses",
          "teacherNames",
          "teacherNamesHome",
          "teacherNamesProfile",
        ],
        gradebook: ["gradebook", "gradebookExport", "gradebookEdit"],
        attendance: ["attendance", "attendanceStudents", "attendanceExcusals"],
        classroom: ["classroomExport", "classroomAttendance"],
      };
      const perTab = {};
      for (const [tab, ids] of Object.entries(buckets)) {
        await wp.click(`#defaults [role="tab"][data-tab="${tab}"]`);
        const r = await focusRings(wp);
        perTab[tab] = {
          ok: r.ok,
          missing: ids.filter((id) => !r.stops.includes(id)),
        };
      }
      await wp.click('#defaults [role="tab"][data-tab="flags"]');
      check(
        "keyboard: every control, every switch included, is reached by Tab (each bucket's once its tab is chosen), with a visible focus ring",
        before.ok &&
          before.stops.includes("flagVisibility") &&
          Object.values(perTab).every((t) => t.ok && t.missing.length === 0),
        { before, perTab },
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

      // Teacher names off, then on: the home page follows.
      const h = await w.ctx.newPage();
      await h.goto(ORIGIN + "/platform/1/courses");
      await h.waitForSelector(".tee-primary-teacher", { timeout: 8000 });
      await wp.click('#defaults [role="tab"][data-tab="home"]');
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
      await wp.click('#defaults [role="tab"][data-tab="sidebar"]');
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
}

/** About page (the options page) */
export async function about({ ctx, id }) {
  begin("Settings page (options page): About and Toddle compatibility");
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/${OPTIONS}#compatibility`);
  await p.waitForSelector("#compat-card");
  const compatCard = !!(await p.$("#compat-card"));
  await p.click('nav[aria-label="Settings sections"] [data-section="about"]');
  await p.waitForSelector("#free-card");
  const freeText = await p.evaluate(() => document.body.innerText);
  const freeLinks = await p.evaluate(() =>
    ["license", "source", "support", "help"].map((id) => {
      const el = document.getElementById(id);
      return el && { href: el.href, target: el.target, rel: el.rel };
    }),
  );
  await p.click('[role="tab"][data-tab="licence"]');
  await p.waitForSelector("#paid-card");
  const page = await p.evaluate(() => {
    return {
      title: document.title,
      cards: [!!document.getElementById("paid-card")],
      mail: [...document.querySelectorAll('a[href^="mailto:"]')].map((e) =>
        e.getAttribute("href"),
      ),
      key: !!document.getElementById("key"),
      text: document.body.innerText,
    };
  });
  [page.license, page.source, page.support, page.help] = freeLinks;
  page.freeText = freeText;
  check(
    "the About page: free and open source, the past buyers' note, and the Toddle compatibility panel",
    /settings and about/i.test(page.title) &&
      compatCard &&
      /Free and open source/.test(page.freeText) &&
      page.cards.every(Boolean),
    page,
  );
  const SOURCE = "https://github.com/nyuchi/toddle-enhancement-extension";
  const links = [page.license, page.source, page.support, page.help];
  check(
    "…its links: the Apache License 2.0, the source, Support the project and Help, each in a new tab",
    page.license?.href === `${SOURCE}/blob/main/LICENSE` &&
      page.source?.href === SOURCE &&
      page.support?.href ===
        "https://learning.nyuchi.com/toddle-enhancement-extension#support" &&
      page.help?.href ===
        "https://support.nyuchi.com/en/collections/19764027-how-to-use-the-toddle-enhancement-extension" &&
      links.every((l) => l?.target === "_blank" && /noopener/.test(l.rel)),
    links,
  );
  check(
    "…someone who bought a licence before is thanked and told to write for a refund; there is no key to enter",
    /Bought a licence before\?/.test(page.text) &&
      /refund/.test(page.text) &&
      page.mail.includes("mailto:support@nyuchi.com") &&
      !page.key &&
      !/Not licensed|Licence key|Get a licence|Enter a licence key/.test(
        page.text,
      ),
    page.text,
  );
  await p.waitForTimeout(400);
  await audit(p, "about");
  await p.screenshot({ path: join(artifacts, "about.png"), fullPage: true });
  /* both About tabs: the open-source links on one, the refund address on
     the other */
  const licenceRings = await focusRings(p);
  await p.click('[role="tab"][data-tab="open-source"]');
  await p.waitForSelector("#free-card");
  const rings = await focusRings(p);
  check(
    "keyboard: every control is reached by Tab, with a visible focus ring",
    rings.ok &&
      rings.stops.includes("source") &&
      licenceRings.ok &&
      licenceRings.stops.includes("support@nyuchi.com"),
    { rings, licenceRings },
  );
  await p.close();
}

/** Toolbar menu */
export async function menu({ ctx, id }) {
  /* ---- toolbar menu ---- */
  begin("Toolbar menu");
  {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 400, height: 600 });
    await p.goto(`chrome-extension://${id}/${MENU}`);
    await p.waitForSelector("#open-source");
    const s = await p.evaluate(() => ({
      version: document.getElementById("version").textContent,
      openSource: document.getElementById("open-source").textContent,
      licenceBox: [
        "licence-dot",
        "licence-text",
        "licence-link",
        "needs",
        "buy",
        "upgrade",
      ].filter((id) => document.getElementById(id)),
      badges: [...document.querySelectorAll("*")]
        .filter((e) => e.children.length === 0)
        .map((e) => e.textContent.trim())
        .filter((t) => t === "Licence"),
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
    check(
      "says it is free and open source, with no licence box and no licence badges",
      /Free and open source/.test(s.openSource) &&
        s.licenceBox.length === 0 &&
        s.badges.length === 0,
      s,
    );
    const aboutOpened = await p.evaluate(
      () =>
        new Promise((resolve) => {
          chrome.tabs.create = (o) => resolve(o.url);
          window.close = () => {};
          document.getElementById("about").click();
        }),
    );
    check(
      "About opens the settings page at its About section",
      typeof aboutOpened === "string" &&
        aboutOpened.endsWith("/build/src/pages/options.html#about"),
      aboutOpened,
    );
    const supportTab = await p.evaluate(
      () =>
        new Promise((resolve) => {
          chrome.tabs.create = (o) => resolve(o.url);
          window.close = () => {};
          document.getElementById("support").click();
        }),
    );
    check(
      "Support the project opens the product page's support section",
      supportTab ===
        "https://learning.nyuchi.com/toddle-enhancement-extension#support",
      supportTab,
    );
    check(
      "Show student flags: on by default (concealing them is the teacher's choice)",
      s.flagsShown === true && s.flagsName === true,
      s,
    );
    check(
      "every feature's switch is on and unlocked: no licence",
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
         anyway. There must be one: the menu is taller than 600px,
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
    await p.waitForSelector("#open-source");
    await p.waitForTimeout(400);
    await audit(p, "popup");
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
    /* Twenty-seven stops: Settings, About and Support the project (the
       open-source line), the master switch, the switches by bucket
       (src/lib/modules.ts: student flags, student sidebar, home page and
       profiles, gradebook, attendance dashboard, Google Classroom), each
       module followed by its parts, the Toddle compatibility line's
       Details, then feedback, help and the version (its changelog). */
    const menuOrder = await tabThrough(27);
    check(
      "every menu control is reachable by Tab, in reading order",
      menuOrder.map((x) => x.id).join(",") ===
        "settings,about,support,enabled,flagVisibility,flags,sidebar,sidebarFamily,sidebarTimetable,sidebarClassLists,sidebarFlags,myClasses,teacherNames,teacherNamesHome,teacherNamesProfile,gradebook,gradebookExport,gradebookEdit,attendance,attendanceStudents,attendanceExcusals,classroomExport,classroomAttendance,compat-details,feedback,help,version",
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
        "flagVisibility",
        "flags",
        "sidebar",
        "myClasses",
        "teacherNames",
        "gradebook",
        "gradebookExport",
        "gradebookEdit",
        "attendance",
        "attendanceStudents",
        "attendanceExcusals",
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
    await audit(p, "popup-feedback");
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
      "it sent only what was typed, Nyuchi's no-reply address in place of an email, and the version",
      JSON.stringify(fields[0]) ===
        JSON.stringify({
          _subject: "Nyuchi Learning feedback",
          topic: "An idea for the extension",
          message: "The sidebar saves me a lot of clicks.",
          email: "no-reply@nyuchi.com",
          version,
        }),
      fields,
    );
    await p.waitForTimeout(400);
    await audit(p, "popup-feedback-sent");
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
    await audit(p, "popup-dark");
    await p.screenshot({
      path: join(artifacts, "popup-dark.png"),
      fullPage: true,
    });
    await p.click("#feedback");
    await p.waitForTimeout(400);
    await audit(p, "popup-feedback-dark");
    await p.screenshot({
      path: join(artifacts, "popup-feedback-dark.png"),
      fullPage: true,
    });
    await p.close();
  }
}

/** The opt-in sign-up (settings page, About: Stay in touch): nothing goes
    without the consent ticked; then one POST to the sign-up's own form,
    with only its own fields. */
export async function signup({ ctx, id }) {
  begin("Stay in touch: the opt-in sign-up");
  const SIGNUP_URL = "https://formspree.io/f/mwlognpj";
  const posts = [];
  await ctx.route(SIGNUP_URL, (route) => {
    const req = route.request();
    posts.push({ method: req.method(), body: req.postData() || "" });
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: '{"ok":true}',
    });
  });
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${id}/${OPTIONS}#about/stay`);
  await p.waitForSelector("#stay-email");
  await p.fill("#stay-email", "ana.banda@school.example");
  await p.click('#stay-form button[type="submit"]');
  await p.waitForSelector("#stay-consent-error");
  check(
    "without the consent ticked, nothing is sent, and the box says why, with focus on it",
    posts.length === 0 &&
      (await p.evaluate(() => document.activeElement?.id)) === "stay-consent",
    posts,
  );
  await p.check('input[type="radio"][value="school"]');
  /* Nyuchi Pass too, beside the extension's own (chosen to begin with) */
  await p.click("#stay-topic-campuspass");
  await p.click("#stay-consent");
  await p.click('#stay-form button[type="submit"]');
  await p.waitForSelector("#stay-done");
  const field = (body, name) =>
    (
      body.match(new RegExp(`name="${name}"\\r?\\n\\r?\\n([^\\r\\n]*)`)) || []
    )[1];
  const sent = posts[0]?.body || "";
  const names = [...sent.matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
  check(
    "ticked and sent: one POST to the sign-up's own form, with only the email, school, the updates chosen, the consent and the version",
    posts.length === 1 &&
      posts[0].method === "POST" &&
      JSON.stringify(names) ===
        JSON.stringify([
          "_subject",
          "email",
          "role",
          "topics",
          "consent",
          "version",
        ]) &&
      field(sent, "email") === "ana.banda@school.example" &&
      field(sent, "role") === "school" &&
      field(sent, "topics") === "extension,campuspass" &&
      field(sent, "consent") === "yes",
    { names, sent: sent.slice(0, 600) },
  );
  await ctx.unroute(SIGNUP_URL);
  await p.close();
}

/** The settings page's dashboard shell (issue 185): a fixed rail with the
    extension's mark and name, one item per page and the version at its
    foot; on a narrow window the rail folds behind a button. */
export async function settingsShell({ ctx, id }) {
  begin("Settings page: the dashboard shell");
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(`chrome-extension://${id}/${OPTIONS}#general/extension`);
  await p.waitForSelector("#page-heading");
  const wide = await p.evaluate(() => {
    const rail = document.querySelector('[data-slot="sidebar-container"]');
    const box = rail?.getBoundingClientRect();
    return {
      shown: !!rail && getComputedStyle(rail).display !== "none",
      left: box ? Math.round(box.left) : null,
      name: /Toddle Enhancement/.test(
        document.querySelector('[data-slot="sidebar-header"]')?.textContent ??
          "",
      ),
      pages: [
        ...document.querySelectorAll(
          'nav[aria-label="Settings sections"] [data-section]',
        ),
      ].map((b) => b.getAttribute("data-section")),
      rows: [
        ...document.querySelectorAll(
          'nav[aria-label="Settings sections"] [data-section]',
        ),
      ].map((b) => Math.round(b.getBoundingClientRect().height)),
      icons: [
        ...document.querySelectorAll(
          'nav[aria-label="Settings sections"] [data-section] svg',
        ),
      ].map((i) => Math.round(i.getBoundingClientRect().width)),
      current: document
        .querySelector(
          'nav[aria-label="Settings sections"] [aria-current="page"]',
        )
        ?.getAttribute("data-section"),
      foot: /Version/.test(
        document.querySelector('[data-slot="sidebar-footer"]')?.textContent ??
          "",
      ),
    };
  });
  check(
    "on a wide window: a rail at the left with the extension's name, one item per page, the page shown marked, and the version at its foot",
    wide.shown &&
      wide.left === 0 &&
      wide.name &&
      wide.pages.join(",") === "general,features,compatibility,about" &&
      wide.current === "general" &&
      wide.foot,
    wide,
  );
  check(
    "…the rail is dense on a mouse: one 32px row with a 20px icon per page (shadcn sidebar-07)",
    wide.rows.every((h) => h === 32) &&
      wide.icons.length === 4 &&
      wide.icons.every((w) => w === 20),
    wide,
  );
  await p.click(
    'nav[aria-label="Settings sections"] [data-section="features"]',
  );
  const heading = await p.textContent("#page-heading");
  check(
    "…an item in the rail opens its page",
    /Features/.test(heading),
    heading,
  );

  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  const folded = await p.evaluate(() => ({
    rail: !document.querySelector('[data-slot="sidebar-container"]'),
    trigger: !!document.querySelector('[data-slot="sidebar-trigger"]'),
  }));
  check(
    "on a narrow window the rail folds behind a button",
    folded.rail && folded.trigger,
    folded,
  );
  await p.click('[data-slot="sidebar-trigger"]');
  await p.waitForSelector(
    '[data-mobile="true"] nav[aria-label="Settings sections"] [data-section="about"]',
    { timeout: 4000 },
  );
  await p.click(
    '[data-mobile="true"] nav[aria-label="Settings sections"] [data-section="about"]',
  );
  await p.waitForTimeout(400);
  const after = await p.evaluate(() => ({
    heading: document.getElementById("page-heading")?.textContent,
    open: !!document.querySelector('[data-mobile="true"]'),
  }));
  check(
    "…the button opens it, and choosing a page shows it and folds the rail again",
    /About/.test(after.heading ?? "") && !after.open,
    after,
  );
  await p.close();
}
