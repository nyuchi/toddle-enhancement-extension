/**
 * End to end, gradebook writes (issue 208): a teacher with Edit grades on
 * expands an assessment, clicks a cell in one of its columns, fills the
 * column in, confirms, and the stand-in Toddle receives exactly the writes
 * Toddle's own gradebook sends; Undo sends the old values back. With the
 * switch off, a click opens nothing and nothing can be written. Issue 214:
 * the column opens in the sidebar, and a click that says where its cell is
 * opens an editor on the cell itself; a level picked there shows in the
 * grid at once, marked as not saved.
 *
 * The stand-in answers assessment 4001 with digit ids while this runs
 * (standIn.numericIds), as live Toddle does. check() and friends are in
 * e2e/harness.mjs.
 */
import { begin, check, open, setSetting, shot } from "./harness.mjs";
import { standIn, students } from "./toddle.mjs";

const PATH = "/platform/1/learning-course/6001/class/7001/gradebook/grid";
const ORIGINAL = ["student", "4001__evaluationStatus__71_RUBRIC"];

/* the grid's columns as the extension handed them to the canvas: index
   of the first one that is the extension's own */
const firstOwnColumn = (p) =>
  p.evaluate((orig) => {
    const cols = window.__gridProps?.columns ?? [];
    return cols.findIndex((c) => !orig.includes(c.id));
  }, ORIGINAL);

async function expanded(p) {
  await p.waitForSelector('.gbx-bar .gbx-btn:has-text("Expand all")', {
    timeout: 8000,
  });
  await p.click('.gbx-bar .gbx-btn:has-text("Expand all")');
  let at = -1;
  for (let i = 0; i < 40 && at < 0; i++) {
    await p.waitForTimeout(150);
    at = await firstOwnColumn(p);
  }
  return at;
}

/** Gradebook: edit grades */
export async function editGrades({ ctx }) {
  begin("Gradebook: edit grades (issue 208)");
  standIn.numericIds = true;
  standIn.writes.length = 0;
  standIn.saved.clear();
  const kids = Object.values(students);
  try {
    /* ---- off, as a new install has it: a click opens nothing ---- */
    {
      const p = await open(ctx, PATH);
      await p.evaluate(() =>
        localStorage.setItem(
          "userInfo",
          JSON.stringify({ id: "5001", user_type: "staff", token: "x" }),
        ),
      );
      const col = await expanded(p);
      await p.evaluate(
        (c) => window.__gridProps.onCellClicked([c, 1], {}),
        col,
      );
      await p.waitForTimeout(600);
      check(
        "Edit grades off (the default): a click on a column's cell opens nothing, and nothing is written",
        col > 0 &&
          !(await p.$('[aria-label^="Edit grades"]')) &&
          !(await p.$("[data-gbx-cell]")) &&
          standIn.writes.length === 0,
        { col, writes: standIn.writes.length },
      );
      await p.close();
    }

    await setSetting("gradebookEdit", true);

    /* ---- on: fill in the column, confirm, save ---- */
    const p = await open(ctx, PATH);
    await p.evaluate(() =>
      localStorage.setItem(
        "userInfo",
        JSON.stringify({ id: "5001", user_type: "staff", token: "x" }),
      ),
    );
    const col = await expanded(p);
    await p.evaluate((c) => window.__gridProps.onCellClicked([c, 1], {}), col);
    /* issue 214: the column opens in the sidebar, as its Edit grades view */
    const dialog = '.tee-sb-panel [role="region"][aria-label^="Edit grades"]';
    const opened = await p
      .waitForSelector(dialog, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    const selects = p.locator(`${dialog} select[data-gbx-edit]`);
    const rows = await selects.count();
    const options = opened
      ? await selects
          .nth(1)
          .evaluate((s) => [...s.options].map((o) => o.textContent))
      : [];
    const focused = opened
      ? await p.evaluate(
          (d) =>
            document.querySelector(`*:has(> *)`) &&
            [...document.querySelectorAll("*")]
              .map((e) => e.shadowRoot)
              .filter(Boolean)
              .some(
                (r) =>
                  r.querySelector(d) &&
                  r.activeElement?.matches?.("select[data-gbx-edit]"),
              ),
          dialog,
        )
      : false;
    check(
      "Edit grades on: a click on a column's cell opens the column in the sidebar, with every student, its own levels, at the student clicked",
      opened &&
        rows === kids.length &&
        options.join("|") === "–|L1 · Level 1|L2 · Level 2|L3 · Level 3" &&
        focused,
      { opened, rows, options, focused },
    );
    await shot(p, "edit-column-open");

    /* the first student (L3 already) to L1, the second (empty) to L2 */
    const values = await selects
      .nth(1)
      .evaluate((s) => [...s.options].map((o) => o.value));
    await selects.nth(0).selectOption(values[1]);
    await selects.nth(1).selectOption(values[2]);
    const before = standIn.writes.length;
    await p.click(`${dialog} button:has-text("Save 2 changes")`);
    const summary = await p
      .locator(`${dialog} ol li`)
      .allTextContents()
      .catch(() => []);
    check(
      "Save asks first: a summary of the two changes, and nothing written yet",
      summary.length === 2 &&
        summary.some((t) => /L3 → L1/.test(t)) &&
        summary.some((t) => /– → L2/.test(t)) &&
        standIn.writes.length === before,
      { summary, writes: standIn.writes.length - before },
    );
    await shot(p, "edit-column-confirm");
    await p.click(`${dialog} button:has-text("Confirm and save")`);
    await p.waitForSelector(`${dialog} :text("Saved 2 grades to Toddle")`, {
      timeout: 8000,
    });
    const sent = standIn.writes.slice(before);
    const tool = sent.filter((w) => w.op === "handleAssessmentToolResponse");
    const rated = sent.filter((w) => w.op === "createIBPYPElementRatings");
    check(
      "Confirmed: each student's level written as Toddle's own gradebook writes it, with the standard's rating",
      tool.length === 2 &&
        tool.every(
          (w) =>
            w.v.type === "STANDARD_BASED_RUBRIC" &&
            w.v.parentType === "STUDENT_ASSIGNMENT" &&
            w.v.studentAssessmentEvaluationId === 123 &&
            w.v.creatorType === "STAFF" &&
            w.v.createdBy === "5001" &&
            /^\d+$/.test(w.v.columnId),
        ) &&
        rated.length === 1 &&
        rated[0].v.elementRatings.length === 2 &&
        rated[0].v.elementRatings.every(
          (r) =>
            r.ibPYPElementType === "UBD_LEARNING_STANDARD" &&
            r.academicTermId === "3001" &&
            r.learningCourseId === "6001" &&
            r.isPublished === false,
        ),
      sent,
    );
    await shot(p, "edit-column-saved");

    /* ---- Undo: L3 back for the first, the second cleared ---- */
    const beforeUndo = standIn.writes.length;
    await p.click(`${dialog} button:has-text("Undo")`);
    await p.waitForTimeout(1200);
    const undone = standIn.writes.slice(beforeUndo);
    const back = undone.filter((w) => w.op === "handleAssessmentToolResponse");
    check(
      "Undo: the first student's L3 written back, the second's cell cleared and its standard's rating deleted",
      back.length === 2 &&
        back.filter((w) => w.v.columnId === null).length === 1 &&
        back.filter((w) => /^\d+$/.test(w.v.columnId ?? "")).length === 1 &&
        undone.some(
          (w) =>
            w.op === "deleteMultipleIBPYPElementRatings" &&
            w.v.input.length === 1,
        ) &&
        undone.some(
          (w) =>
            w.op === "createIBPYPElementRatings" &&
            w.v.elementRatings.length === 1,
        ),
      undone,
    );
    await p.click(`${dialog} button:has-text("Done")`);

    /* ---- issue 214: the grade picked on the cell itself ---- */
    const BOX = { x: 300, y: 200, width: 90, height: 34 };
    const beforeCell = standIn.writes.length;
    await p.evaluate(
      ({ c, b }) => window.__gridProps.onCellClicked([c, 0], { bounds: b }),
      { c: col, b: BOX },
    );
    const list = p.locator('[data-gbx-cell] [role="listbox"]');
    const onCell = await list
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    const where = onCell
      ? await p
          .locator("[data-gbx-cell]")
          .evaluate((e) => ({ left: e.style.left, top: e.style.top }))
      : null;
    const levels = onCell
      ? (await list.locator('[role="option"]').allTextContents()).map((t) =>
          t.replace(/\d$/, ""),
        )
      : [];
    check(
      "Issue 214: a click on a cell opens the editor on that cell, with the column's levels, and the column in the sidebar",
      onCell &&
        where?.left === "300px" &&
        where?.top === "200px" &&
        levels.join("|") === "–|L1|L2|L3" &&
        !!(await p.$(dialog)),
      { onCell, where, levels },
    );
    await shot(p, "edit-cell-open");

    /* 1: the first level for the first student, and on to the next row */
    await list.press("1");
    await p.waitForTimeout(500);
    const painted = await p.evaluate(
      (c) => window.__gridProps.getCellContent([c, 0]),
      col,
    );
    const nextOpen = await p
      .locator('[data-gbx-cell] [role="listbox"]')
      .getAttribute("aria-label")
      .catch(() => null);
    const nextTop = await p
      .locator("[data-gbx-cell]")
      .evaluate((e) => e.style.top)
      .catch(() => null);
    const counted = await p
      .locator(`${dialog} :text("1 change")`)
      .count()
      .catch(() => 0);
    check(
      "Issue 214: the level picked shows in the cell at once, marked as not saved; the editor moves down a row; nothing is written",
      painted?.data === "L1" &&
        painted?.themeOverride?.bgCell === "#e4dbeb" &&
        !!nextOpen &&
        nextOpen.startsWith(kids[1].firstName) &&
        nextTop === "234px" &&
        counted > 0 &&
        standIn.writes.length === beforeCell,
      {
        painted,
        nextOpen,
        nextTop,
        counted,
        writes: standIn.writes.length - beforeCell,
      },
    );
    await shot(p, "edit-cell-pending");

    /* Escape leaves the second student's cell as it was; Discard clears
       the first's change in the sidebar, and the cell is Toddle's again */
    await p.locator('[data-gbx-cell] [role="listbox"]').press("Escape");
    await p.click(`${dialog} button:has-text("Discard")`);
    await p.waitForTimeout(500);
    const after = await p.evaluate(
      (c) => window.__gridProps.getCellContent([c, 0]),
      col,
    );
    check(
      "Issue 214: Escape closes the cell editor; Discard in the sidebar takes the change out of the cell; still nothing written",
      !(await p.$("[data-gbx-cell]")) &&
        after?.themeOverride?.bgCell !== "#e4dbeb" &&
        standIn.writes.length === beforeCell,
      { after, writes: standIn.writes.length - beforeCell },
    );
    await p.close();
  } finally {
    await setSetting("gradebookEdit", false);
    standIn.numericIds = false;
    standIn.saved.clear();
  }
}
