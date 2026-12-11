/**
 * After an update (#186): a Toddle tab that was open when the extension was
 * replaced shows one line asking for a reload, never a toolbar that does
 * nothing, and is never reloaded for the teacher.
 *
 * The extension is reloaded with chrome.runtime.reload(), as Chrome does on
 * an update: the open tab keeps the old copy, whose runtime is gone. This
 * runs last: it replaces the extension under every step after it.
 */

import { MENU, begin, check, open, shot } from "./harness.mjs";

const LINE = '[data-tee-feature="extension-updated"]';

export async function reloadAfterUpdate({ ctx, id }) {
  begin("After an update: an open Toddle tab asks for a reload");
  const p = await open(ctx, "/platform/1/attendance");
  await p.waitForSelector("[data-tee-feature]", { timeout: 15000 });
  /* a mark on this page load: gone only if the page is reloaded */
  await p.evaluate(() => {
    window.__teeE2eStillHere = true;
  });

  /* the extension replaced, as Chrome does on an update */
  const m = await ctx.newPage();
  await m.goto(`chrome-extension://${id}/${MENU}`);
  await m.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await p.waitForTimeout(1500);

  /* the teacher comes back to the tab and presses on it */
  await p.bringToFront();
  await p.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );
  });
  const shown = await p
    .waitForFunction(
      (sel) =>
        document
          .querySelector(sel)
          ?.shadowRoot?.textContent?.includes("reload this page to finish"),
      LINE,
      { timeout: 8000 },
    )
    .then(() => true)
    .catch(() => false);
  check(
    "the open tab shows the line: 'Toddle Enhancement was updated: reload this page to finish.'",
    shown,
  );
  const rest = await p.evaluate((sel) => {
    const line = document.querySelector(sel);
    return [...document.querySelectorAll("[data-tee-feature]")]
      .filter((h) => h !== line)
      .map((h) => ({
        id: h.getAttribute("data-tee-feature"),
        display: getComputedStyle(h).display,
      }));
  }, LINE);
  check(
    "…and every other part of the extension on the page is hidden, so nothing looks alive and does nothing",
    rest.length > 0 && rest.every((r) => r.display === "none"),
    rest,
  );
  check(
    "…and the page was not reloaded for the teacher",
    await p.evaluate(() => window.__teeE2eStillHere === true),
  );
  await shot(p, "updated-reload-line");

  /* the teacher presses Reload: the new copy starts, the line is gone */
  await Promise.all([
    p.waitForNavigation({ timeout: 15000 }),
    p.locator(`${LINE} button`, { hasText: "Reload" }).click(),
  ]);
  await p.waitForSelector("[data-tee-feature]", { timeout: 15000 });
  const after = await p.evaluate(
    (sel) => ({
      line: !!document.querySelector(sel),
      mark: window.__teeE2eStillHere === true,
      shown: [...document.querySelectorAll("[data-tee-feature]")].some(
        (h) => getComputedStyle(h).display !== "none",
      ),
    }),
    LINE,
  );
  check(
    "Reload reloads the page, and the updated extension is back, with no line",
    !after.line && !after.mark && after.shown,
    after,
  );
  await p.close();
}
