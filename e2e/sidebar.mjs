/**
 * End to end, the student sidebar: on class attendance, the class and the
 * student now, teachers, the timetable, from any page, and where it does
 * not run.
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { join } from "node:path";
import { ADMIN_PATH, API, ORIGIN } from "./toddle.mjs";
import {
  artifacts,
  at,
  check,
  begin,
  dayTrouble,
  detailsTrouble,
  open,
  shot,
  allTab,
  sbTab,
  ALEX_GRADE,
  setFlagsConcealed,
  flagLook,
  flagsUntil,
  allConcealed,
  allShown,
} from "./harness.mjs";

/* A class's teachers are on its Teachers tab: open it (when this view is a
   class's), then wait for a teacher's card to show. */
async function classTeachers(page, opts = {}) {
  await page.waitForSelector(".tee-sb-view .tee-sb-teacher", {
    state: "attached",
    ...opts,
  });
  const tab = await page.$(
    '[data-tee-tabs="class"] [role=tab][data-tab="teachers"][aria-selected="false"]',
  );
  /* a DOM click: the keyboard focus a check reads stays where it was */
  if (tab) await tab.evaluate((el) => el.click());
  await page.waitForSelector(".tee-sb-view .tee-sb-teacher", opts);
}

/** Student sidebar */
export async function classAttendance({ ctx }) {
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
            label: a.closest(".tee-sb-section").querySelector(".tee-sb-heading")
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

    // The sidebar's own icons (0.12.0): never Toddle's icon module.
    const icons = await p.evaluate(() => {
      const icon = (sel) => {
        const svg = document.querySelector(sel + " svg");
        return (
          svg && {
            name: svg.getAttribute("data-tee-icon"),
            size: [svg.getAttribute("width"), svg.getAttribute("height")],
            box: svg.getAttribute("viewBox"),
            parts: svg.children.length,
          }
        );
      };
      return {
        close: icon(".tee-sb-bar .tee-sb-close"),
        profile: icon(".tee-sb-bar .tee-sb-profile"),
        message: icon(".tee-sb-advisor .tee-sb-msg"),
        toddleModuleRan: !!window.__ranOtherModule || !!window.__ranIconModule,
      };
    });
    check(
      "the sidebar's icons are its own, at the sidebar's size, in a 24-unit box",
      icons.close?.name === "own:close" &&
        icons.profile?.name === "own:profile" &&
        icons.message?.name === "own:message" &&
        [icons.close, icons.profile, icons.message].every(
          (i) => i.box === "0 0 24 24" && i.parts > 0,
        ) &&
        JSON.stringify(icons.close.size) === '["20","20"]',
      icons,
    );
    check(
      "🔍 nothing of Toddle's webpack modules is run: its icon module is not read",
      !icons.toddleModuleRan,
      icons,
    );

    // The class teacher group: beside every class; tick, then email.
    await allTab(p);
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
            (c) => c.getAttribute("aria-checked") === "true",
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
    /* A single address: the notice sits just under its own row (the
       homeroom advisor's, in Details; the group stays open in Classes). */
    await sbTab(p, "student");
    await p.click(".tee-sb-panel .tee-sb-advisor a.tee-sb-mail");
    const single = await p
      .waitForFunction(
        () => {
          const n = document.querySelector(".tee-sb-panel .tee-sb-mailnote");
          const link = document.querySelector(
            ".tee-sb-panel .tee-sb-advisor a.tee-sb-mail",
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
    await sbTab(p, "teachers");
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
    await sbTab(p, "student");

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
            if (e.origin !== window.location.origin) return;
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
    await p.waitForSelector(".tee-sb-panel .tee-sb-advisor .tee-sb-mail");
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
}

/** Sidebar: the class now, on every dashboard tab and in the popover */
export async function classNow({ ctx }) {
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
    await classTeachers(p, {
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
          "Primary teacher": "Ian Page",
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
    /* the view opens on its Educator tab; what they teach this student is
       on Teaches (a DOM click: the focus a check reads stays put) */
    await p.waitForSelector(
      '.tee-sb-panel[data-tee-view=staff] [data-tee-tabs="staff"] [role=tab][data-tab="teaches"]',
      { timeout: 5000 },
    );
    await p.$eval(
      '.tee-sb-panel [data-tee-tabs="staff"] [role=tab][data-tab="teaches"]',
      (el) => el.click(),
    );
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
        sub: box.querySelector(".tee-sb-staffhead .tee-sb-sub")?.textContent,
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
        /* "Staff · their title" under the name; title and role in the
           Educator card, as a student's details are in theirs */
        staff.sub === "Staff · Head of Science" &&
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
    await sbTab(p, "student");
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
    await sbTab(p, "family");
    await p.click(
      '.tee-sb-heading .tee-sb-msg[aria-label="Message the family of Moyo, Alex"]',
    );
    await p.click(
      '.tee-sb-contact .tee-sb-msg[aria-label="Message Tendai Moyo"]',
    );
    await sbTab(p, "student");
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
    await classTeachers(p);
    v = await view(p);
    check(
      "a class from the student's full list opens it too; not in its block now, so no block, but its room from this week's timetable",
      v.title === "Biology 1" &&
        v.now === null &&
        v.rows.Room === "Room 4" &&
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
    await classTeachers(p, {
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
      sub: document.querySelector(".tee-sb-staffhead .tee-sb-sub")?.textContent,
      view: document.querySelector(".tee-sb-panel")?.dataset.teeView,
    }));
    check(
      "Periods tab: a teacher with no class in the row gets their own view: no Back, nothing about a student",
      v.title === "Tari Teacher" &&
        tari.view === "staff" &&
        v.back === null &&
        tari.email === "tari.teacher@school.example" &&
        tari.sub === "Staff · Grade 11 Coordinator" &&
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
    await sbTab(p, "student");
    const longMail = await p
      .waitForSelector(".tee-sb-advisor .tee-sb-mail", { timeout: 5000 })
      .then(() =>
        p.evaluate(() => {
          const m = document.querySelector(".tee-sb-advisor .tee-sb-mail");
          const cs = getComputedStyle(m);
          const section = m.closest(".tee-sb-section");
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
            /* a section of their own: the heading above, the list from
               the section's left edge, no label column beside it */
            heading: section.querySelector(".tee-sb-heading")?.textContent,
            fullWidth:
              Math.abs(
                m.closest(".tee-sb-advisors").getBoundingClientRect().left -
                  (section.getBoundingClientRect().left +
                    parseFloat(getComputedStyle(section).borderLeftWidth) +
                    parseFloat(getComputedStyle(section).paddingLeft)),
              ) < 1,
          };
        }),
      )
      .catch((e) => ({ error: String(e) }));
    check(
      "a 40-character email stays on one line, cut with an ellipsis, the whole of it in its title; the advisors are a section of their own, full width under their heading",
      longMail.text === "amara.duarte-whitfield@riverside.example" &&
        longMail.text.length === 40 &&
        longMail.title === longMail.text &&
        longMail.href === "mailto:" + longMail.text &&
        longMail.lines === 1 &&
        longMail.ellipsis &&
        longMail.inside &&
        (longMail.heading || "").startsWith("Homeroom advisor") &&
        longMail.fullWidth,
      longMail,
    );
    // 0.8.4: a class whose two teachers both come back as primary (ELA on
    // live Toddle) shows one Primary pill at most, not two.
    await allTab(p);
    await p.click(".tee-sb-panel .tee-sb-classlink[data-class-id='7005']");
    await classTeachers(p, {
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
    // 0.23.0: a class's room and its times this week, from the student's
    // week (getStudentsTimetableSlots), and the Timetable tab's week, day by day.
    await p.click(".tee-sb-panel .tee-sb-back");
    await allTab(p);
    await p.click(".tee-sb-panel .tee-sb-classlink[data-class-id='7002']");
    /* the class's week is on its Timetable tab */
    await p.click(
      '.tee-sb-panel [data-tee-tabs="class"] [role=tab][data-tab="timetable"]',
    );
    await p.waitForSelector(
      ".tee-sb-panel .tee-sb-classweek .tee-sb-weekslot",
      {
        timeout: 5000,
      },
    );
    const meets = await p.evaluate(() => ({
      room: [...document.querySelectorAll(".tee-sb-classinfo .tee-sb-row")]
        .find((r) => r.querySelector(".tee-sb-label")?.textContent === "Room")
        ?.querySelector(".tee-sb-value")?.textContent,
      rows: [
        ...document.querySelectorAll(".tee-sb-classweek .tee-sb-weekslot-when"),
      ].map((r) => r.textContent),
    }));
    check(
      "a class's view: its room, and each time it meets this week (block, time, room), five school days",
      meets.room === "Room 12" &&
        meets.rows.length === 5 &&
        meets.rows.every(
          (r) => r.startsWith("Block 3 · ") && r.endsWith(" · Room 12"),
        ),
      meets,
    );
    await p.click(".tee-sb-panel .tee-sb-back");
    await sbTab(p, "timetable");
    await p.waitForSelector(".tee-sb-panel .tee-sb-week .tee-sb-weekday", {
      timeout: 5000,
    });
    const week = await p.evaluate(() =>
      [...document.querySelectorAll(".tee-sb-week .tee-sb-weekday")].map(
        (d) => ({
          day: d.getAttribute("data-day"),
          slots: d.querySelectorAll(".tee-sb-weekslot").length,
          classes: [...d.querySelectorAll(".tee-sb-weekslot-class")].map(
            (c) => c.textContent,
          ),
        }),
      ),
    );
    check(
      "the Timetable tab's week: Monday to Friday, each day's block by class",
      week.length === 5 &&
        week.every(
          (d) => d.slots === 1 && d.classes.join("|") === "Biology 2",
        ) &&
        new Date(week[0].day + "T12:00").getDay() === 1,
      week,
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
    await classTeachers(a);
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
}

/** Sidebar: primary teachers of Today and All, and every teacher's name */
export async function teachers({ ctx }) {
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
      state: "attached",
    });
    await sbTab(g, "timetable");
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
            (c) => c.getAttribute("aria-checked") === "true",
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
    await g.waitForSelector(".tee-sb-details .tee-sb-classlink", {
      state: "attached",
    });
    check(
      "…and Back puts focus back on their name",
      await g.evaluate(
        () => window.__deepActive()?.getAttribute("data-staff-id") === "5003",
      ),
    );
    // …the homeroom advisor (on a class, but timetabled in none today)…
    await sbTab(g, "student");
    await g.waitForSelector(".tee-sb-advisor .tee-sb-stafflink", {
      timeout: 5000,
    });
    await g.click(".tee-sb-advisor .tee-sb-stafflink");
    await g.waitForSelector(
      '.tee-sb-panel [data-tee-tabs="staff"] [role=tab][data-tab="teaches"]',
      { timeout: 5000 },
    );
    await g.$eval(
      '.tee-sb-panel [data-tee-tabs="staff"] [role=tab][data-tab="teaches"]',
      (el) => el.click(),
    );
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
    await sbTab(g, "timetable");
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
    await classTeachers(r, { timeout: 5000 });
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
    await classTeachers(r, { timeout: 5000 });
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
}

/** Sidebar: the student's attendance now, and where they are */
export async function studentNow({ ctx }) {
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
    await classTeachers(a);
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

    // Each thing once: name, grade, email, student ID, contacts, classes,
    // read across the student view's tabs (Timetable aside: it repeats
    // today's classes on purpose).
    const once = await a.evaluate(() => {
      const panel = document.querySelector(".tee-sb-panel");
      const hidden = [
        ...panel.querySelectorAll(
          ".tee-sb-viewtabs > [role=tabpanel][hidden]:not([data-tab=timetable])",
        ),
      ];
      /* Timetable lists today's classes again, as it should: left closed,
         so each class is counted once, in Teachers */
      const today = panel.querySelector(
        ".tee-sb-viewtabs > [role=tabpanel][data-tab=timetable]",
      );
      const wasOpen = today && !today.hidden;
      if (today) today.hidden = true;
      hidden.forEach((el) => (el.hidden = false));
      const text = panel.innerText;
      hidden.forEach((el) => (el.hidden = true));
      if (today && wasOpen) today.hidden = false;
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
    await t.waitForSelector(".tee-sb-today .tee-sb-slot", {
      timeout: 8000,
      state: "attached",
    });
    await sbTab(t, "timetable");
    const tabs = () =>
      t.evaluate(() => ({
        selected: [
          ...document.querySelectorAll('[data-tee-tabs="student"] .tee-sb-tab'),
        ].map(
          (b) =>
            b.getAttribute("data-tab") + ":" + b.getAttribute("aria-selected"),
        ),
        shown: [
          ...document.querySelectorAll(".tee-sb-viewtabs > .tee-sb-tabpanel"),
        ]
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
      "Timetable: today's classes in time order, the one now marked",
      JSON.stringify(tb.selected) ===
        '["student:false","family:false","timetable:true","teachers:false"]' &&
        JSON.stringify(tb.shown) === '["timetable"]' &&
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
    /* "Not marked" is words and a circle, wider than a code's 24px: it
       stays in its row, clear of the teachers icon beside it (0.23.0 let
       it spill under the icon). */
    const clear = await t.evaluate(() => {
      const u = document.querySelector(".tee-sb-today .tee-sb-unmarked");
      const btn = u
        ?.closest(".tee-sb-classrow")
        ?.querySelector(".tee-sb-grpbtn");
      if (!u || !btn) return null;
      /* the words and the circle themselves: their box can be narrower
         than what they draw */
      const parts = [...u.children].map((el) => el.getBoundingClientRect());
      const box = u.closest(".tee-sb-rowbtn").getBoundingClientRect();
      const b = btn.getBoundingClientRect();
      return {
        gap: Math.round(b.left - Math.max(...parts.map((r) => r.right))),
        inside: parts.every(
          (r) => r.left >= box.left && r.right <= box.right + 0.5,
        ),
      };
    });
    check(
      "🔍 'Not marked' sits in its row, clear of the teachers icon",
      clear && clear.inside && clear.gap >= 4,
      clear,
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
    await t.waitForSelector(".tee-sb-today .tee-sb-slot", {
      timeout: 8000,
      state: "attached",
    });
    await ctx.clock.setSystemTime(at(9, 0));
    await ctx.clock.runFor(31000);
    await t.waitForTimeout(300);
    await allTab(t);
    tb = await tabs();
    check(
      "a click on Teachers shows every class",
      JSON.stringify(tb.selected) ===
        '["student:false","family:false","timetable:false","teachers:true"]' &&
        JSON.stringify(tb.shown) === '["teachers"]' &&
        (await t.isVisible('.tee-sb-classlink[data-class-id="7001"]')),
      tb,
    );
    await t.focus(".tee-sb-tab[data-tab=teachers]");
    await t.keyboard.press("ArrowLeft");
    tb = await tabs();
    check(
      "arrow keys move between the tabs, focus with them",
      JSON.stringify(tb.shown) === '["timetable"]' && tb.focus === "timetable",
      tb,
    );
    await t.keyboard.press("End");
    tb = await tabs();
    check(
      "…End goes to Teachers",
      JSON.stringify(tb.shown) === '["teachers"]' && tb.focus === "teachers",
      tb,
    );
    await t.keyboard.press("Home");
    tb = await tabs();
    check(
      "…Home goes to Student",
      JSON.stringify(tb.shown) === '["student"]' && tb.focus === "student",
      tb,
    );
    await sbTab(t, "timetable");
    await t.click('.tee-sb-today .tee-sb-slotopen[data-class-id="7004"]');
    await classTeachers(t);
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
    await v3.waitForSelector(".tee-sb-today .tee-sb-slot", {
      timeout: 8000,
      state: "attached",
    });
    await sbTab(v3, "timetable");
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
        asked3.some((b) => /getStudentTabsAttendanceDetails/.test(b)) &&
        !asked3.some((b) => /"getTimetableWidgetEnrolledPeriods"/.test(b)),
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
      state: "attached",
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
      "a day with no classes: 'No classes today' on the Now card and in the Timetable tab, which stays",
      (await w.textContent(".tee-sb-todayslot")) === "No classes today" &&
        !!(await w.$(".tee-sb-tab[data-tab=timetable]")) &&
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
        asked.filter((b) => /getTimetableWidgetEnrolledPeriods/.test(b))
          .length === 1,
      {
        c,
        asked: asked.map((b) => (b.match(/"operationName":"(\w+)"/) || [])[1]),
      },
    );
    await d.close();
  }
}

/** Sidebar: today's timetable on its own, and the shell without it */
export async function timetable({ ctx }) {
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
      "couldn't load: 'Today's timetable not found: <why>' and Retry in the Now card and the Today tab, a console note, the rest of the sidebar as ever",
      /^Today's timetable not found: Toddle .+Retry$/.test(s.now) &&
        s.today === s.now &&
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
      .waitForSelector(".tee-sb-today .tee-sb-slot", {
        timeout: 8000,
        state: "attached",
      })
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
}

/** Sidebar from anywhere: name links, avatars that navigate, the gradebook */
export async function fromAnywhere({ ctx }) {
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
    /* scrolled down and across, as a teacher looking for a student is */
    await gg.hover("#grid-scroller");
    await gg.mouse.wheel(90, 120);
    await gg.waitForTimeout(300);
    const scrolled = await gg.evaluate(() => {
      const sc = document.getElementById("grid-scroller");
      return { top: sc.scrollTop, left: sc.scrollLeft };
    });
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
    await gg.waitForTimeout(700);
    const kept = await gg.evaluate(() => {
      const sc = document.getElementById("grid-scroller");
      return {
        top: sc.scrollTop,
        left: sc.scrollLeft,
        reset: !!window.__resetOnPanel,
      };
    });
    check(
      "gradebook grid: opening the sidebar from a student keeps the grid where it was scrolled",
      kept.reset &&
        scrolled.top > 0 &&
        scrolled.left > 0 &&
        kept.top === scrolled.top &&
        kept.left === scrolled.left,
      { kept, scrolled },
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
    /* a click on a student's flag icon (where Toddle's renderer drew it)
       is Toddle's: its own popup, not the sidebar. Flags shown: concealed
       icons are not drawn, so there is nothing of Toddle's to click. */
    await setFlagsConcealed(false);
    await gg.keyboard.press("Escape");
    await gg.evaluate(() => {
      document.getElementById("toddle-popover").hidden = true;
      window.__toddleClicks = [];
    });
    await gg.waitForTimeout(300);
    await gg.evaluate(() => {
      window.__clickAt = { localEventX: 128, localEventY: 17 };
    });
    await gg.click('.cell.student[data-row="0"]');
    await gg.waitForTimeout(400);
    gs = await gridState();
    check(
      "gradebook grid: a click on a student's flag icon opens Toddle's own popup, not the sidebar",
      gs.panels === 0 &&
        gs.toddlePopover &&
        gs.toddleClicks.join("|") === "0,0",
      gs,
    );
    /* and beside the icon, on the name, it is the sidebar's again */
    await gg.evaluate(() => {
      document.getElementById("toddle-popover").hidden = true;
      window.__toddleClicks = [];
      window.__clickAt = { localEventX: 40, localEventY: 17 };
    });
    await gg.click('.cell.student[data-row="0"]');
    await gg
      .waitForSelector(".tee-sb-panel .tee-sb-details", { timeout: 5000 })
      .catch(() => {});
    gs = await gridState();
    check(
      "gradebook grid: a click on the student's name beside the flags still opens the sidebar",
      gs.panels === 1 && !gs.toddlePopover && gs.toddleClicks.length === 0,
      gs,
    );
    /* concealed again, a click where the icon was is the sidebar's: there
       is no flag of Toddle's on the screen to open */
    await setFlagsConcealed(true);
    await gg.keyboard.press("Escape");
    await gg.waitForTimeout(500);
    await gg.evaluate(() => {
      window.__toddleClicks = [];
      window.__clickAt = { localEventX: 128, localEventY: 17 };
    });
    await gg.click('.cell.student[data-row="0"]');
    await gg
      .waitForSelector(".tee-sb-panel .tee-sb-details", { timeout: 5000 })
      .catch(() => {});
    gs = await gridState();
    check(
      "gradebook grid, flags concealed: a click where a flag icon would be opens the sidebar, not Toddle's flags",
      gs.panels === 1 && !gs.toddlePopover && gs.toddleClicks.length === 0,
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
}

/** One sidebar everywhere */
export async function everywhere({ ctx }) {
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
    /* Mzizi's spacing scale (its --space-* tokens, xxs to lg); a tag's
       padding (2px 6px) on pills is on it too. */
    const SCALE = [0, 2, 4, 6, 8, 10, 12, 16, 20, 24];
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
            probe.style.color = "var(--border-subtle)";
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
            const gap = Math.round(r(h).top - r(s).top - border);
            /* the first section under a view's tabs starts flush with them,
               with no divider: said as "tab" when it does */
            const underTabs = s.matches(
              ".tee-sb-viewtabs > [role=tabpanel] > .tee-sb-section:first-child",
            );
            return [
              underTabs && gap === 0 ? "tab" : gap,
              first ? Math.round(r(first).top - r(h).bottom) : null,
            ].join("/");
          }),
          token: getComputedStyle(panel.querySelector(".tee-sb-sub")).color,
          /* Mzizi's muted foreground, as the panel resolves it */
          mzizi: (() => {
            const probe = document.createElement("span");
            probe.style.color = "var(--muted-foreground)";
            panel.appendChild(probe);
            const muted = getComputedStyle(probe).color;
            probe.remove();
            return { muted };
          })(),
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
        `${name}: the header lines up (photo and text centred, 36px bar buttons on one line in a 52px bar, one-line time, same-size chips, 440px, no overflow)`,
        g.width === 440 &&
          g.barHeight === 52 &&
          g.photo === "64x64" &&
          g.photoVsText <= 2 &&
          JSON.stringify(g.barSizes) === '["36x36"]' &&
          g.barMids.length === 1 &&
          g.whenOneLine === true &&
          g.chips[0] === "24x24" &&
          g.chips[0] === g.chips[1] &&
          !g.overflow,
        g,
      );
      check(
        `${name}: Mzizi's look: every icon button the standard, a round 36×36 box (Mzizi's desktop h-control, its full radius) with a thin border, 20px glyphs, the tab's underline 4px, Mzizi's tokens and type, not Toddle's`,
        JSON.stringify(g.iconSizes) === '["36x36"]' &&
          JSON.stringify(g.glyphs) === '["20x20"]' &&
          g.frames.length === 1 &&
          g.frames[0] === `1px solid ${g.borderToken} 9999px` &&
          g.underline === "4px" &&
          /* Mzizi's secondary text, never the stand-in Toddle's own */
          g.token === g.mzizi.muted &&
          g.token !== "rgb(111, 111, 111)" &&
          /Noto Sans/.test(g.font),
        g,
      );
      check(
        `${name}: every margin and padding is on Mzizi's spacing scale; each section a card, its heading 16px inside it, then 16px to its content; no label wraps, all 144px`,
        g.offCount === 0 &&
          g.headingGap.length > 0 &&
          g.headingGap.every((x) => x === "16/16") &&
          g.labelsWrap.length === 0 &&
          JSON.stringify(g.labelWidths) === "[144]",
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
}

/** Admin portal (School setup): Toddle's own, no sidebar */
export async function adminPortal({ ctx }) {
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
}

/** Student profile */
export async function studentProfile({ ctx }) {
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
}
