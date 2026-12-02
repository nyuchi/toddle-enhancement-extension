/**
 * End to end, Toddle's home page: teacher names and My classes.
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { ORIGIN } from "./toddle.mjs";
import {
  check,
  begin,
  feedTrouble,
  open,
  shot,
  setSetting,
} from "./harness.mjs";

/** Home page: teacher names and My classes */
export async function home({ ctx }) {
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
    const place = await p.evaluate(() => {
      const row = document.querySelector(
        '[data-test-id^="course-feed-table-class-"]',
      );
      const host = row.querySelector('[data-tee-feature="teacher-names"]');
      const name = host.shadowRoot.querySelector(".tee-primary-teacher");
      const title = row.querySelector(".text-body").getBoundingClientRect();
      const style = getComputedStyle(name);
      return {
        beforeArrow: host.nextElementSibling?.tagName === "BUTTON",
        inRow: host.parentElement === row,
        afterTitle: host.getBoundingClientRect().left > title.right + 16,
        fontSize: style.fontSize,
        color: style.color,
        muted: style.color === "rgb(111, 111, 111)",
      };
    });
    check(
      "the name sits at the end of the row, just before Toddle's arrow, not beside the class name",
      place.beforeArrow && place.inRow && place.afterTitle,
      place,
    );
    check(
      "…in Toddle's own text colour at body size (14px), not the small grey of a hint",
      place.fontSize === "14px" && !place.muted,
      place,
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
    /* Apply has Toddle fetch the list again (through the page half, which
       waits on the extension's world): the check reads the list once that
       load has landed, as the My classes check above does, not after a
       fixed pause a slow runner can outlast. A load that never comes still
       fails the check, after the wait. */
    const loadsBeforeMine = await p.evaluate(() => window.__loads);
    await p.click("#apply");
    await p
      .waitForFunction((n) => window.__loads > n, loadsBeforeMine, {
        timeout: 5000,
      })
      .catch(() => {});
    await p.waitForTimeout(300);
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
    const loadsBeforeAll = await p.evaluate(() => window.__loads);
    await p.click("#apply");
    await p
      .waitForFunction((n) => window.__loads > n, loadsBeforeAll, {
        timeout: 5000,
      })
      .catch(() => {});
    await p.waitForTimeout(300);
    const all = await p.evaluate(
      (before) => ({
        rows: document.querySelectorAll(
          '[data-test-id^="course-feed-table-class-"]',
        ).length,
        loaded: window.__loads > before,
      }),
      loadsBeforeAll,
    );
    check(
      "🔍 All courses shows all four classes again",
      all.loaded && all.rows === 4,
      all,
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
              if (e.origin !== window.location.origin) return;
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
}
