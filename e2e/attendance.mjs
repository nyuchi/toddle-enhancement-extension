/**
 * End to end, the Attendance dashboard: the sidebar without Toddle's
 * icons, the Students tab, the year group and current block, and the
 * Excusals tab.
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { API, ORIGIN } from "./toddle.mjs";
import {
  at,
  check,
  begin,
  open,
  shot,
  setSetting,
  ALEX_GRADE,
} from "./harness.mjs";

/** Student sidebar: without Toddle's icon module */
export async function withoutIcons({ ctx }) {
  /* ---- student sidebar on the Attendance dashboard (no popover there) ---- */
  begin("Student sidebar: without Toddle's icon module");
  {
    /* The sidebar draws its own icons (0.12.0): a page without Toddle's
       icon module looks the same. */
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
      "without Toddle's icon module the sidebar draws its own glyphs, as everywhere",
      own.name === "own:close" && own.parts > 0,
      own,
    );
    await p.close();
  }
}

/** Student sidebar: Attendance dashboard, Students tab */
export async function studentsTab({ ctx }) {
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
      asked.some((b) => /getStudentDetails/.test(b)) &&
        /* Toddle's own popover asks getUserAccessPointDetails and
           getStudentAlerts; the extension's flags query has Toddle's name
           too, but its own text */
        !asked.some(
          (b) =>
            /getUserAccessPointDetails/.test(b) ||
            (/getStudentAlerts/.test(b) && !b.includes("alerts(first: 50")),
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
}

/** Attendance dashboard: the year group, the class now, the current block */
export async function yearGroup({ ctx }) {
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
      "the current block's column, and only that one, has a border in Mzizi's info colour (cobalt)",
      JSON.stringify(s.columns) === '["Block 311:30 - 12:50 pm"]' &&
        s.marked === 3 &&
        s.border?.[0] === "2px" &&
        /* Mzizi's --info (#0047ab), set in src/tokens/toddle-page.css */
        s.border?.[1] === "rgb(0, 71, 171)" &&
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
}

/** Attendance dashboard: the Excusals tab (Toddle's captured markup, made-up data) */
export async function excusals({ ctx }) {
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
}
