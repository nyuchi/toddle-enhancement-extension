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
import { readFileSync } from "node:fs";

import { begin, check, requests, shot } from "./harness.mjs";
import { readWorkbook } from "./xlsx.mjs";
import {
  MINE,
  NOT_MINE_SEGMENT,
  OTHER,
  ORIGIN,
  PAGES,
  SHEET_ID,
  STUDENTS,
  TOKEN,
} from "./classroom-standin.mjs";

/* what the export holds for the stand-in class (classroom-standin.mjs
   GRADES): returned grades only, students by name; the second title kept
   as text, never run as a formula */
const EXPECTED = [
  ["Student", "Lab report (out of 20)", "=1+1 quiz (out of 10)"],
  ["Amara Okafor", "18", "9"],
  ["Ben Tanaka", "", ""],
  ["Chipo Ndlovu", "", "7.5"],
];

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
  begin(
    "Google Classroom: the class list and grades export on a class page (#200)",
  );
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
    /* the class's grades, exported: CSV, then Excel */
    const download = async (selector) => {
      const dl = p
        .waitForEvent("download", { timeout: 15000 })
        .catch(() => null);
      await p.click(selector);
      return dl;
    };
    const csvFile = await download(`${SIDEBAR} .tee-classroom-export-csv`);
    const csv = csvFile
      ? readFileSync(await csvFile.path(), "utf8")
          .replace(/^\ufeff/, "")
          .split("\r\n")
          .map((l) =>
            [...l.matchAll(/"((?:[^"]|"")*)"/g)].map((m) =>
              m[1].replace(/""/g, '"'),
            ),
          )
      : [];
    check(
      "Export CSV saves classroom-grades.csv",
      csvFile?.suggestedFilename() === "classroom-grades.csv",
      csvFile?.suggestedFilename(),
    );
    check(
      "…a row per student by name, a column per piece of work, returned grades only",
      JSON.stringify(csv) ===
        JSON.stringify(
          EXPECTED.map((r, i) => (i === 0 ? [r[0], r[1], "'" + r[2]] : r)),
        ),
      csv,
    );
    const xlsxFile = await download(`${SIDEBAR} .tee-classroom-export-xlsx`);
    let grid = [];
    try {
      grid =
        readWorkbook(readFileSync(await xlsxFile.path())).sheets.get("Grades")
          ?.grid ?? [];
    } catch {
      /* no file, or not a workbook: the check below says so */
    }
    check(
      "Export Excel saves classroom-grades.xlsx, its Grades sheet the same, the grades as numbers",
      xlsxFile?.suggestedFilename() === "classroom-grades.xlsx" &&
        JSON.stringify(
          grid.map((r) => EXPECTED[0].map((_, c) => String(r[c] ?? ""))),
        ) === JSON.stringify(EXPECTED) &&
        grid[1]?.[1] === 18,
      grid,
    );

    /* its own switch (Settings, Google Classroom, Grades export): off takes
       the buttons away at once, on brings them back, no reload */
    const setExport = (on) =>
      sw.evaluate(async (on) => {
        const got = await chrome.storage.local.get(["teeSettings"]);
        await chrome.storage.local.set({
          teeSettings: { ...got.teeSettings, classroomExport: on },
        });
      }, on);
    const exportGroup = p.locator(`${SIDEBAR} .tee-classroom-export`);
    await setExport(false);
    const gone = await exportGroup
      .waitFor({ state: "detached", timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    await setExport(true);
    const back = await exportGroup
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    check(
      "the export follows its own switch: off hides Export Excel and CSV, on brings them back",
      gone && back,
      { gone, back },
    );

    /* attendance: every student, present unless marked otherwise, saved
       to the class's own Google Sheet (src/background/attendance.ts) */
    const take = p.locator(`${SIDEBAR} .tee-classroom-take`);
    const takeDrawn = await take
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    if (takeDrawn) await take.click();
    const panel = p.locator(`${SIDEBAR} .tee-classroom-attendance`);
    const panelDrawn = await panel
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    const marks = p.locator(`${SIDEBAR} .tee-attendance-mark select`);
    const labels = panelDrawn
      ? await marks.evaluateAll((els) =>
          els.map((e) => [e.getAttribute("aria-label"), e.value]),
        )
      : [];
    const byNameSorted = [...STUDENTS].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    check(
      "Take attendance lists the class by name, each student present",
      takeDrawn &&
        JSON.stringify(labels) ===
          JSON.stringify(
            byNameSorted.map((s) => [`Mark for ${s.name}`, "Present"]),
          ),
      labels,
    );
    await shot(p, "classroom-attendance");
    if (panelDrawn) {
      await marks.nth(2).selectOption("Absent");
      await marks.nth(1).selectOption("Late");
    }
    const counted = await panel
      .locator("header p")
      .textContent({ timeout: 5000 })
      .catch(() => "");
    check(
      "…and counts the marks as they change",
      counted === "1 present, 1 absent, 1 late",
      counted,
    );
    const saveButton = p.locator(`${SIDEBAR} .tee-attendance-save`);
    if (panelDrawn) await saveButton.click({ timeout: 10000 }).catch(() => {});
    const saved = await p
      .waitForSelector(`${SIDEBAR} .tee-classroom-attendance [role=status]`, {
        timeout: 10000,
      })
      .then((h) => h.textContent())
      .catch(() => "");
    const sheets = await sw.evaluate(() => self.__teeE2eSheets || []);
    const made = sheets.filter(
      (r) => r.url === "https://sheets.googleapis.com/v4/spreadsheets",
    );
    const appended = sheets.filter((r) =>
      r.url.includes(`/spreadsheets/${SHEET_ID}/values/`),
    );
    const rows = appended[0]?.body?.values || [];
    check(
      "Save makes the class's Google Sheet once and appends a row per student, with the marks chosen",
      /Saved 3 students to a new Google Sheet, Attendance: Grade 7 Science/.test(
        saved || "",
      ) &&
        made.length === 1 &&
        made[0].body?.properties?.title === `Attendance: ${MINE.name}` &&
        appended.length === 1 &&
        /valueInputOption=RAW/.test(appended[0].url) &&
        JSON.stringify(rows.map((r) => [r[2], r[3]])) ===
          JSON.stringify([
            [byNameSorted[0].name, "Present"],
            [byNameSorted[1].name, "Late"],
            [byNameSorted[2].name, "Absent"],
          ]) &&
        rows.every(
          (r) => /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && /^\d{2}:\d{2}$/.test(r[1]),
        ),
      { saved, made: made.length, appended: appended.length, rows },
    );
    const opens = await p
      .locator(`${SIDEBAR} .tee-attendance-open`)
      .getAttribute("href")
      .catch(() => null);
    check(
      "…and links to the sheet itself",
      opens === `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`,
      opens,
    );
    if (panelDrawn) await saveButton.click({ timeout: 10000 }).catch(() => {});
    let again = [];
    for (let i = 0; i < 20; i++) {
      again = await sw.evaluate(() => self.__teeE2eSheets || []);
      if (again.length >= 3) break;
      await p.waitForTimeout(250);
    }
    check(
      "the next save appends to the same sheet, and makes no new one",
      again.length === 3 &&
        again.filter(
          (r) => r.url === "https://sheets.googleapis.com/v4/spreadsheets",
        ).length === 1,
      again.map((r) => r.url),
    );
    /* its own switch: off takes Take attendance away */
    const setTake = (on) =>
      sw.evaluate(async (on) => {
        const got = await chrome.storage.local.get(["teeSettings"]);
        await chrome.storage.local.set({
          teeSettings: { ...got.teeSettings, classroomAttendance: on },
        });
      }, on);
    await setTake(false);
    const takeGone = await take
      .waitFor({ state: "detached", timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    const panelGone = (await panel.count()) === 0;
    await setTake(true);
    const takeBack = await take
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    check(
      "attendance follows its own switch: off hides Take attendance and its panel, on brings the button back, closed",
      takeGone && panelGone && takeBack && (await panel.count()) === 0,
      { takeGone, panelGone, takeBack },
    );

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
        !new RegExp(
          `^https://sheets\\.googleapis\\.com/v4/spreadsheets(/${SHEET_ID}/values/[^?]+:append\\?valueInputOption=RAW&insertDataOption=INSERT_ROWS)?$`,
        ).test(u) &&
        !/^https:\/\/classroom\.googleapis\.com\/v1\/(courses(\/\d+(\/(students|teachers|courseWork(\/-\/studentSubmissions)?))?)?|userProfiles\/(me|\d+))(\?|$)/.test(
          u,
        ),
    );
    check(
      "the worker asked Classroom's API, and only its own questions",
      asked.length > 0 && unexpected.length === 0,
      unexpected.length ? unexpected : asked.length,
    );
    check(
      "…for the classes the teacher teaches, and this class's students, coursework and grades",
      asked.some((u) => /\/v1\/courses\?(.*&)?teacherId=me/.test(u)) &&
        asked.some((u) => u.includes(`/v1/courses/${MINE.id}/students`)) &&
        asked.some((u) => u.includes(`/v1/courses/${MINE.id}/courseWork?`)) &&
        !asked.some((u) => u.includes(`/v1/courses/${OTHER.id}/`)),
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

    /* no class in the address: no Class list, no export; My classes */
    await p.goto(`${ORIGIN}/`);
    const mine = p.locator(`${SIDEBAR} .tee-classroom-mine`);
    const mineDrawn = await mine
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    check(
      "…and no Class list or export off a class page, only My classes",
      mineDrawn &&
        (await p.locator(BUTTON).count()) === 0 &&
        (await p.locator(`${SIDEBAR} .tee-classroom-export`).count()) === 0,
    );
    if (mineDrawn) {
      await mine.click();
      let mineText = "";
      for (let i = 0; i < 20; i++) {
        mineText = await sidebarText(p);
        if (mineText.includes(MINE.name) && mineText.includes(OTHER.name))
          break;
        await p.waitForTimeout(250);
      }
      check(
        "My classes opens the sidebar on the teacher's own classes",
        mineText.includes(MINE.name) && mineText.includes(OTHER.name),
        mineText.slice(0, 300),
      );
      await shot(p, "classroom-my-classes");
    }
    const askedMine = await sw.evaluate(() => self.__teeE2eAsked || []);
    check(
      "…asked by the teacher's own Classroom id",
      askedMine.some((u) => /\/v1\/courses\?(.*&)?teacherId=81001/.test(u)),
      askedMine.slice(-4),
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
