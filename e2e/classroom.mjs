/**
 * End to end: Google Classroom (issue 200, docs/lms-adapters.md step 6), on
 * the stand-in Classroom (e2e/classroom-standin.mjs).
 *
 * The test build grants Classroom's host on install, as a school's policy
 * does, and answers the teacher's Google sign-in and Classroom's API inside
 * the worker (e2e/harness.mjs). What runs is the shipped code: the worker
 * registering Classroom's script once the host is granted, the script on a
 * class page, its Class list button, the worker's questions and the shared
 * sidebar.
 */
import { begin, check, requests, shot } from "./harness.mjs";
import {
  MINE,
  NOT_MINE_SEGMENT,
  OTHER,
  ORIGIN,
  PAGES,
  STUDENTS,
  TOKEN,
} from "./classroom-standin.mjs";

const SIDEBAR = '[data-tee-feature="student-sidebar"]';
const BUTTON = `${SIDEBAR} button[title="This class's students, in the sidebar"]`;

async function worker(ctx, id) {
  return (
    ctx.serviceWorkers().find((w) => w.url().includes(id)) ||
    (await ctx.waitForEvent("serviceworker", {
      predicate: (w) => w.url().includes(id),
      timeout: 10000,
    }))
  );
}

/* The sidebar's text, inside its shadow root (open in this build only). */
const sidebarText = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('[data-tee-feature="student-sidebar"]')]
      .map((h) => h.shadowRoot?.textContent || h.textContent || "")
      .join(" "),
  );

export async function classroom({ ctx, id }) {
  begin("Google Classroom: the class list on a class page (#200)");
  const from = requests.length;
  await ctx.route(`${ORIGIN}/**`, (route) => {
    const page = PAGES[new URL(route.request().url()).pathname];
    return route.fulfill(
      page
        ? { status: 200, contentType: "text/html", body: page }
        : { status: 404, body: "not in the stand-in" },
    );
  });
  try {
    const sw = await worker(ctx, id);
    /* the host is granted: the worker registers Classroom's script itself */
    let registered = [];
    for (let i = 0; i < 20 && !registered.length; i++) {
      registered = await sw.evaluate(async () =>
        (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id),
      );
      if (!registered.length) await new Promise((r) => setTimeout(r, 250));
    }
    check(
      "with Classroom's host granted, the worker registers Classroom's script",
      registered.includes("tee-classroom"),
      registered,
    );

    /* a class the teacher teaches: the button, then the sidebar on it */
    const p = await ctx.newPage();
    await p.goto(`${ORIGIN}/c/${MINE.segment}`);
    const button = p.locator(BUTTON);
    const drawn = await button
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    check("a class page has the Class list button", drawn);
    if (drawn) {
      await button.click();
      const tab = await p
        .waitForSelector(
          `${SIDEBAR} .tee-sb-viewtabs [role=tab][data-tab=students][aria-selected=true]`,
          { timeout: 10000 },
        )
        .then(() => true)
        .catch(() => false);
      check("one click opens the sidebar on its Students tab", tab);
      let text = "";
      for (let i = 0; i < 20; i++) {
        text = await sidebarText(p);
        if (STUDENTS.every((s) => text.includes(s.name))) break;
        await p.waitForTimeout(250);
      }
      check(
        "…listing that class's students from Classroom",
        STUDENTS.every((s) => text.includes(s.name)),
        text.slice(0, 300),
      );
      await shot(p, "classroom-class-list");
    }
    check(
      "the teacher's Google token never reaches the page",
      !(await p.content()).includes(TOKEN) &&
        !(await sidebarText(p)).includes(TOKEN),
    );

    /* the worker asked Classroom's API only, and only the questions the
       extension has (src/background/classroom.ts urlFor) */
    const asked = await sw.evaluate(() => self.__teeE2eAsked || []);
    const unexpected = asked.filter(
      (u) =>
        !/^https:\/\/classroom\.googleapis\.com\/v1\/(courses(\/\d+(\/(students|teachers))?)?|userProfiles\/(me|\d+))(\?|$)/.test(
          u,
        ),
    );
    check(
      "the worker asked Classroom's API, and only its own questions",
      asked.length > 0 && unexpected.length === 0,
      unexpected.length ? unexpected : asked.length,
    );
    check(
      "…for the classes the teacher teaches, and this class's students",
      asked.some((u) => /\/v1\/courses\?(.*&)?teacherId=me/.test(u)) &&
        asked.some((u) => u.includes(`/v1/courses/${MINE.id}/students`)) &&
        !asked.some((u) => u.includes(`/v1/courses/${OTHER.id}/students`)),
      asked,
    );

    /* a class page that is not one of the teacher's classes */
    await p.goto(`${ORIGIN}/c/${NOT_MINE_SEGMENT}`);
    const other = p.locator(BUTTON);
    const otherDrawn = await other
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    if (otherDrawn) await other.click();
    const note = await p
      .waitForSelector(`${SIDEBAR} [role=status]`, { timeout: 10000 })
      .then((h) => h.textContent())
      .catch(() => "");
    check(
      "on a class the teacher doesn't teach, the button says so",
      otherDrawn && /isn't one you teach/.test(note || ""),
      note,
    );

    /* no class in the address: no button */
    await p.goto(`${ORIGIN}/`);
    await p.waitForTimeout(1500);
    check(
      "…and no Class list button off a class page",
      (await p.locator(BUTTON).count()) === 0,
    );
    await p.close();

    /* the closed loop, for this section: the browser went only to
       Classroom's own pages (the teacher's navigation); the API was asked
       inside the worker, never over the network */
    const outside = [
      ...new Set(
        requests
          .slice(from)
          .filter((r) => {
            const u = new URL(r.url);
            if (/^(chrome-extension|data|blob):$/.test(u.protocol))
              return false;
            return !(
              u.origin === ORIGIN &&
              r.method === "GET" &&
              Object.hasOwn(PAGES, u.pathname)
            );
          })
          .map((r) => `${r.method} ${r.url} from ${r.from}`),
      ),
    ];
    check(
      "on Classroom, the browser reached nothing but Classroom's pages",
      outside.length === 0,
      outside,
    );
  } finally {
    await ctx.unroute(`${ORIGIN}/**`);
  }
}
