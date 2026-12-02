/**
 * End to end, the school's policy: the modules a school's IT sets for every
 * teacher by Chrome policy (chrome.storage.managed `modules`,
 * src/lib/school-modules.ts), applied to the switches and shown locked in
 * the toolbar menu. There is no licence key to set any more (0.22.0).
 *
 * Run by e2e/run.mjs, in its order; the browser, the stand-in Toddle and
 * check() are in e2e/harness.mjs.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ORIGIN } from "./toddle.mjs";
import { MENU, artifacts, check, begin, launch } from "./harness.mjs";

/** The school's modules, set by Chrome policy */
export async function modules({ id, ext }) {
  /* Chromium reads policy only from a system directory, so this part runs
     where that directory can be written (CI makes it writable; see
     .github/workflows/ci.yml), and says it was skipped anywhere else. The
     policy names this build's extension id only, and is removed after. */
  begin("The school's modules (Chrome policy)");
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
  /* the school sets two modules for every teacher; and an old policy may
     still carry a licence key from 0.21, which is now just ignored */
  const policy = {
    modules: { myClasses: false, gradebookExport: false },
    licenceKey: "TEE1.left-over.from-0.21",
  };
  for (const dir of dirs)
    try {
      mkdirSync(dir, { recursive: true });
      const file = join(dir, "tee-e2e-policy.json");
      writeFileSync(
        file,
        JSON.stringify({ "3rdparty": { extensions: { [id]: policy } } }),
      );
      written.push(file);
    } catch {
      /* not this one */
    }
  if (!written.length) {
    console.log(
      `  – skipped: none of ${dirs.join(", ")} can be written here (set E2E_POLICY_DIR, or run as CI does)`,
    );
    return;
  }
  try {
    const mb = await launch(ext);
    try {
      const pop = await mb.ctx.newPage();
      await pop.goto(`chrome-extension://${id}/${MENU}`);
      const reached = await pop.evaluate(() =>
        chrome.storage.managed
          .get(["modules"])
          .then((g) => !!g.modules && g.modules.myClasses === false),
      );
      check(
        "the policy reaches the extension (chrome.storage.managed holds the modules)",
        reached,
        written,
      );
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
          chrome.storage.local.get(null, (got) =>
            r({
              myClasses: sw("myClasses"),
              gradebookExport: sw("gradebookExport"),
              teacherNames: sw("teacherNames"),
              stored: got.teeSettings,
              keys: Object.keys(got),
              text: document.body.innerText,
            }),
          ),
        );
      });
      check(
        'modules the school switched off are off for the teacher, locked, and say "Set by your school"',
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
        "…a module the school did not name stays the teacher's own, and on: no licence needed",
        set.teacherNames.checked === "true" &&
          !set.teacherNames.disabled &&
          !set.teacherNames.lock,
        set,
      );
      check(
        "…and a licence key left in the policy from 0.21 does nothing: no licence is shown or stored",
        !/licen[cs]e/i.test(set.text) &&
          !set.keys.some((k) => k.startsWith("licence")),
        { keys: set.keys },
      );
      await pop.close();

      /* the features the school left on work on Toddle, with no licence */
      const a = await mb.ctx.newPage();
      await a.goto(ORIGIN + "/platform/1/attendance");
      const alex = '[aria-label="Show profile details for Moyo, Alex"]';
      await a.waitForSelector(alex);
      await a.waitForTimeout(2500);
      await a.click(alex);
      check(
        "…and the student sidebar, which the school left on, works on Toddle",
        await a
          .waitForSelector(".tee-sb-details .tee-sb-section", {
            timeout: 3000,
          })
          .then(() => true)
          .catch(() => false),
      );
      await a.close();
    } finally {
      await mb.ctx.close();
      rmSync(mb.profile, { recursive: true, force: true });
    }
  } finally {
    for (const file of written) rmSync(file, { force: true });
  }
}
