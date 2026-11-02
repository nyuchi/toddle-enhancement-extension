/**
 * End to end, licences: activating one through the options page; a
 * person's or a school's; revoked keys; the school's key set by Chrome
 * policy; and what works without one.
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { API, ORIGIN } from "./toddle.mjs";
import {
  MENU,
  OPTIONS,
  artifacts,
  check,
  begin,
  mintKey,
  revocationList,
  launch,
  setFlagsConcealed,
  revoked,
  setRevoked,
} from "./harness.mjs";

/** Licence (options page) */
export async function activate({ ctx, id }) {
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
}

/** Licences: for a person or a school, and revoked keys */
export async function personOrSchool({ id, ext }) {
  /* ---- without a licence: the free parts work, the paid parts stay off ---- */
  begin("Licences: for a person or a school, and revoked keys");
  {
    const lb = await launch(ext);
    try {
      /* the stand-in server will say this key is revoked */
      const revokedKey = mintKey("revoked@school.example");
      setRevoked([createHash("sha256").update(revokedKey).digest("hex")]);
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
      setRevoked([]);
      await lb.ctx.close();
      rmSync(lb.profile, { recursive: true, force: true });
    }
  }
}

/** Licences: provided by the school (Chrome policy) */
export async function fromPolicy({ id, ext }) {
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
    /* the school also sets two modules for every teacher (src/lib/school-modules.ts) */
    const modules = { myClasses: false, gradebookExport: false };
    const setPolicy = (licenceKey) => {
      for (const dir of dirs)
        try {
          mkdirSync(dir, { recursive: true });
          const file = join(dir, "tee-e2e-licence.json");
          writeFileSync(
            file,
            JSON.stringify({
              "3rdparty": {
                extensions: {
                  [id]: licenceKey ? { licenceKey, modules } : { licenceKey },
                },
              },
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
          /* the modules the school set: applied to every switch, shown locked */
          await pop
            .waitForFunction(
              () => document.getElementById("myClasses-lock")?.hidden === false,
              null,
              { timeout: 5000 },
            )
            .catch(() => {});
          const set = await pop.evaluate(() => {
            const sw = (id) => {
              const el = document.getElementById(id);
              return {
                checked: el?.getAttribute("aria-checked"),
                disabled: el?.hasAttribute("disabled"),
                lock: document.getElementById(`${id}-lock`)?.hidden
                  ? ""
                  : document.getElementById(`${id}-lock`)?.textContent,
              };
            };
            return new Promise((r) =>
              chrome.storage.local.get(["teeSettings"], (got) =>
                r({
                  myClasses: sw("myClasses"),
                  gradebookExport: sw("gradebookExport"),
                  teacherNames: sw("teacherNames"),
                  stored: got.teeSettings,
                }),
              ),
            );
          });
          check(
            '…modules the school switched off are off for the teacher, locked, and say "Set by your school"',
            set.myClasses.checked === "false" &&
              set.myClasses.disabled &&
              set.myClasses.lock === "Set by your school" &&
              set.gradebookExport.checked === "false" &&
              set.gradebookExport.disabled &&
              set.stored?.myClasses === false &&
              set.stored?.gradebookExport === false,
            set,
          );
          await pop.setViewportSize({ width: 400, height: 600 });
          await pop.screenshot({
            path: join(artifacts, "popup-school-modules.png"),
            fullPage: true,
          });
          check(
            "…and a module the school did not name stays the teacher's own",
            set.teacherNames.checked === "true" &&
              !set.teacherNames.disabled &&
              !set.teacherNames.lock,
            set,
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
        setRevoked([createHash("sha256").update(revokedSchool).digest("hex")]);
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
        setRevoked([]);
        for (const file of written) rmSync(file, { force: true });
      }
  }
}

/** Without a licence */
export async function without({ id, ext }) {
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
      // 🔍 the export is licensed too: the licence page, and no file
      const csvTab = free.ctx
        .waitForEvent("page", { timeout: 4000 })
        .catch(() => null);
      const noFile = g
        .waitForEvent("download", { timeout: 1500 })
        .catch(() => null);
      await g.click(".gbx-bar .gbx-export-csv");
      const lic4 = await csvTab;
      check(
        "🔍 Export CSV opens the licence page instead, and saves no file (licensed)",
        !!lic4 && /options\.html/.test(lic4.url()) && !(await noFile),
        lic4 && lic4.url(),
      );
      if (lic4) await lic4.close();
      // 🔍 and the Excel export, behind the same gate
      const xlsxTab = free.ctx
        .waitForEvent("page", { timeout: 4000 })
        .catch(() => null);
      const noWorkbook = g
        .waitForEvent("download", { timeout: 1500 })
        .catch(() => null);
      await g.click(".gbx-bar .gbx-export-xlsx");
      const lic5 = await xlsxTab;
      check(
        "🔍 Export Excel opens the licence page instead, and saves no file (licensed)",
        !!lic5 && /options\.html/.test(lic5.url()) && !(await noWorkbook),
        lic5 && lic5.url(),
      );
      if (lic5) await lic5.close();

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
}
