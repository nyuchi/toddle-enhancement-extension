/**
 * End to end, the flag switch: in Toddle's top bar, in the student sidebar
 * with its one reveal, and the update that carries an old hide or blur
 * over as conceal.
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { join } from "node:path";
import { API, ORIGIN } from "./toddle.mjs";
import {
  MENU,
  artifacts,
  check,
  begin,
  open,
  shot,
  setSetting,
  setFlagsConcealed,
  flagLook,
  flagsUntil,
  allConcealed,
  allShown,
  stored,
} from "./harness.mjs";

/** Flags switch in Toddle's top bar */
export async function topBarSwitch({ ctx, id }) {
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
        radius: parseFloat(getComputedStyle(b).borderTopLeftRadius),
        border: getComputedStyle(b).borderTopWidth,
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
      "the switch sits just before Toddle's help button, in its own shadow root, Mzizi's icon button (36x36, round, a thin border, a 20px glyph, Mzizi's text colour), not a copy of Toddle's, with nothing over it",
      at.before === "Learn and inspire" &&
        at.inShadow &&
        at.size === "36x36" &&
        at.radius >= 18 &&
        at.border === "1px" &&
        at.glyph === 20 &&
        at.onTop &&
        at.label === "Show student flags" &&
        at.pressed === "true" &&
        /* Mzizi's --foreground (#373635), whatever Toddle draws its own in */
        at.colour === "rgb(55, 54, 53)",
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
}

/** Sidebar: flags shown or concealed, and Show flags for one student */
export async function inSidebar({ ctx }) {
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
      /* the extension's own query (Toddle's popover asks under the same
         name, with its own text) */
      asked.filter((b) => b.includes("alerts(first: 50")).length;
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
    /* scrolled, as a teacher looking at a student further down is */
    await gg.hover("#grid-scroller");
    await gg.mouse.wheel(70, 150);
    await gg.waitForTimeout(300);
    const scrolled = await gg.evaluate(() => {
      const sc = document.getElementById("grid-scroller");
      window.__selectionChanges = 0;
      return { top: sc.scrollTop, left: sc.scrollLeft };
    });
    await gg.click(".tee-sb-flagsection .tee-sb-flags");
    gi = await iconsUntil([1, 0]);
    check(
      "gradebook grid: Show flags draws that student's row icons again, and no one else's",
      JSON.stringify(gi) === "[1,0]",
      gi,
    );
    await gg.waitForTimeout(700);
    const kept = await gg.evaluate(() => {
      const sc = document.getElementById("grid-scroller");
      return {
        top: sc.scrollTop,
        left: sc.scrollLeft,
        repaints: window.__selectionChanges,
      };
    });
    check(
      "gradebook grid: Show flags repaints the grid without moving it from where it was scrolled",
      kept.repaints > 0 &&
        scrolled.top > 0 &&
        kept.top === scrolled.top &&
        kept.left === scrolled.left,
      { kept, scrolled },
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
}

/** The update: hidden or blurred flags come back concealed */
export async function update({ ctx, id }) {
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
}
