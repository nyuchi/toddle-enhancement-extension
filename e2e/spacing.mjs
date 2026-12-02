/**
 * The spacing audit: the geometry of everything the extension draws,
 * measured against the Mzizi floors (mzizi_execute get_tokens
 * family=floors) and the extension's one icon-button standard.
 *
 * It runs at every screenshot (harness.mjs shot) and on each page the
 * extension owns, and collects what it finds; `report` at the end of the
 * run fails one check per rule that was broken anywhere, naming where.
 *
 * Scope: on Toddle's page, only the extension's own shadow roots
 * ([data-tee-feature]: this test build opens them); on the extension's
 * pages (welcome, settings, menu), the whole page.
 *
 * Rules (desktop tier: the e2e browser has a mouse):
 *   icon    an icon-only button inside Toddle is the standard: 36px
 *           square, round, a 20px glyph (8px all round)
 *   hit     an interactive control is at least 24px each way (WCAG 2.5.8,
 *           the Bundu desktop floor); an inline text link is exempt
 *   gap     neighbouring controls on a row are 9px apart, visible edge to
 *           visible edge, and never overlap
 *   clash   drawn text never runs into a control it is not part of
 *   inset   text inside a card (a boxed area) is 14px from its edges, the
 *           dense card floor
 */

import { check } from "./harness.mjs";

export const FLOOR = {
  icon: 36,
  glyph: 20,
  hit: 24,
  gap: 9,
  inset: 14,
};

const found = new Map();

/** Measure one page; what breaks a rule is kept for the report. */
export async function audit(page, surface) {
  let list;
  try {
    list = await page.evaluate(measure, FLOOR);
  } catch {
    return; // a page closing under us: nothing to measure
  }
  for (const f of list) {
    const key = `${f.rule}|${f.what}`;
    if (!found.has(key)) found.set(key, { ...f, surfaces: new Set() });
    found.get(key).surfaces.add(surface);
  }
}

/** One check per rule: every place it was broken, and where it was seen. */
export async function report() {
  const rules = ["icon", "hit", "gap", "clash", "inset"];
  const all = [...found.values()];
  for (const rule of rules) {
    const bad = all
      .filter((f) => f.rule === rule)
      .map((f) => `${f.what}: ${f.got} [${[...f.surfaces].join(", ")}]`);
    check(
      `📏 spacing audit, ${rule}: nothing under the floor anywhere`,
      bad.length === 0,
      bad.length ? bad : undefined,
    );
  }
}

/* ------------------------- in the page ------------------------- */

function measure(F) {
  const out = [];
  const hosts = [...document.querySelectorAll("[data-tee-feature]")];
  const inToddle = !location.protocol.endsWith("extension:");
  const roots = inToddle
    ? hosts.map((h) => h.shadowRoot).filter(Boolean)
    : [document];

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }))
      return false;
    return true;
  };
  const name = (el) => {
    const cls = [...el.classList]
      .filter((c) => !/^(hover|focus|data-|\[|group|has-)/.test(c))
      .slice(0, 2)
      .join(".");
    const label =
      el.getAttribute("aria-label") ||
      (el.innerText || "").trim().split("\n")[0].slice(0, 28);
    return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${label ? ` "${label}"` : ""}`;
  };
  const px = (n) => Math.round(n * 10) / 10;
  const INTERACTIVE =
    'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="option"]';

  for (const root of roots) {
    const all = [...root.querySelectorAll("*")].filter(visible);
    const controls = all.filter(
      (el) =>
        el.matches(INTERACTIVE) &&
        !el.disabled &&
        /* a control inside another (a button in a link) is measured as
           its outer one */
        !el.parentElement?.closest(INTERACTIVE),
    );
    const boxOf = new Map(controls.map((c) => [c, c.getBoundingClientRect()]));

    /* a text link in a run of text: exempt from the hit floor (WCAG 2.5.8
       inline exception) and measured as its text */
    const inline = (el) =>
      el.tagName === "A" && getComputedStyle(el).display === "inline";
    /* a native box with a label that carries the hit region */
    const labelled = (el) => {
      if (el.tagName !== "INPUT" && !el.matches('[role="checkbox"], [role="radio"], [role="switch"]'))
        return false;
      const lab =
        el.closest("label") ||
        (el.id && root.querySelector(`label[for="${CSS.escape(el.id)}"]`));
      if (!lab) return false;
      const r = lab.getBoundingClientRect();
      return r.height >= F.hit;
    };
    const boxed = (el) => {
      const cs = getComputedStyle(el);
      return (
        parseFloat(cs.borderTopWidth) > 0 ||
        parseFloat(cs.borderLeftWidth) > 0 ||
        (cs.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          cs.backgroundColor !== "transparent")
      );
    };

    for (const c of controls) {
      const r = boxOf.get(c);
      const text = (c.innerText || "").trim();
      const svg = c.querySelector("svg");

      // icon: the one standard, inside Toddle
      if (
        inToddle &&
        svg &&
        !text &&
        !c.matches('[role="checkbox"], [role="switch"], [role="radio"], input')
      ) {
        const g = svg.getBoundingClientRect();
        const radius = parseFloat(getComputedStyle(c).borderTopLeftRadius);
        const ok =
          Math.abs(r.width - F.icon) < 0.6 &&
          Math.abs(r.height - F.icon) < 0.6 &&
          radius >= F.icon / 2 - 0.5 &&
          Math.abs(g.width - F.glyph) < 0.6 &&
          Math.abs(g.height - F.glyph) < 0.6;
        if (!ok)
          out.push({
            rule: "icon",
            what: name(c),
            got: `${px(r.width)}×${px(r.height)}, radius ${px(radius)}, glyph ${px(g.width)}×${px(g.height)}`,
          });
      }

      // hit
      if (
        !inline(c) &&
        !labelled(c) &&
        (r.width < F.hit - 0.5 || r.height < F.hit - 0.5)
      )
        out.push({
          rule: "hit",
          what: name(c),
          got: `${px(r.width)}×${px(r.height)}`,
        });
    }

    // gap: each control and its nearest neighbour to the right on its row
    for (const a of controls) {
      const ra = boxOf.get(a);
      let best = null;
      for (const b of controls) {
        if (a === b || a.contains(b) || b.contains(a)) continue;
        const rb = boxOf.get(b);
        const overlapY =
          Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (overlapY < Math.min(ra.height, rb.height) * 0.5) continue;
        if (rb.left + rb.width / 2 <= ra.left + ra.width / 2) continue;
        const g = rb.left - ra.right;
        if (!best || g < best.g) best = { b, g };
      }
      if (best && best.g < F.gap - 0.5) {
        /* two plain text links in a sentence are text, not controls */
        if (inline(a) && inline(best.b)) continue;
        /* the tabs of one tab list touch by design: one control */
        if (a.matches('[role="tab"]') && best.b.matches('[role="tab"]')) continue;
        out.push({
          rule: "gap",
          what: `${name(a)} → ${name(best.b)}`,
          got: `${px(best.g)}px`,
        });
      }
    }

    // clash: a run of drawn text running into a control it is not in
    const range = document.createRange();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const host = n.parentElement;
      if (!host || !visible(host)) continue;
      range.selectNodeContents(n);
      const t = range.getBoundingClientRect();
      if (t.width < 1) continue;
      for (const c of controls) {
        if (c.contains(host)) continue;
        const r = boxOf.get(c);
        const w = Math.min(t.right, r.right) - Math.max(t.left, r.left);
        const h = Math.min(t.bottom, r.bottom) - Math.max(t.top, r.top);
        /* a control drawn over text it labels (a stretched row button)
           is the row itself */
        if (host.closest(".tee-sb-stretchrow, .tee-sb-rowbtn")?.contains(c))
          continue;
        if (w > 2 && h > 2)
          out.push({
            rule: "clash",
            what: `"${n.textContent.trim().slice(0, 24)}" ↔ ${name(c)}`,
            got: `${px(w)}×${px(h)} overlap`,
          });
      }
    }

    // inset: text in a card stays 14px from its edges
    for (const el of all) {
      if (el.matches(INTERACTIVE) || el.closest(INTERACTIVE)) continue;
      if (!boxed(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 160 || r.height < 44) continue;
      const cs = getComputedStyle(el);
      const inner = {
        left: r.left + parseFloat(cs.borderLeftWidth),
        right: r.right - parseFloat(cs.borderRightWidth),
        top: r.top + parseFloat(cs.borderTopWidth),
        bottom: r.bottom - parseFloat(cs.borderBottomWidth),
      };
      let min = Infinity;
      let side = "";
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.textContent.trim() || !visible(n.parentElement)) continue;
        /* text in a boxed child is that child's to keep in */
        let p = n.parentElement;
        let own = true;
        while (p && p !== el) {
          if (boxed(p) && p.getBoundingClientRect().width >= 160) {
            own = false;
            break;
          }
          p = p.parentElement;
        }
        if (!own) continue;
        range.selectNodeContents(n);
        const t = range.getBoundingClientRect();
        if (t.width < 1) continue;
        for (const [s, d] of [
          ["left", t.left - inner.left],
          ["right", inner.right - t.right],
          ["top", t.top - inner.top],
          ["bottom", inner.bottom - t.bottom],
        ])
          if (d < min) {
            min = d;
            side = s;
          }
      }
      if (min < F.inset - 0.5)
        out.push({
          rule: "inset",
          what: name(el),
          got: `${px(min)}px (${side})`,
        });
    }
  }
  return out;
}

/* ---------------------- the tour (end of the run) ---------------------- */

/** Every surface no screenshot covers: each settings page and tab, the
    welcome page's feature tabs, and each of the sidebar's views and tabs. */
export async function tour({ ctx, id }) {
  const { OPTIONS, WELCOME, open, sbTab } = await import("./harness.mjs");
  const settle = (p) => p.waitForTimeout(350);

  const o = await ctx.newPage();
  await o.setViewportSize({ width: 1280, height: 800 });
  for (const at of [
    "general/extension",
    "general/school",
    "features/flags",
    "features/sidebar",
    "features/home",
    "features/gradebook",
    "features/attendance",
    "compatibility",
    "about/open-source",
    "about/licence",
    "about/stay",
  ]) {
    await o.goto(`chrome-extension://${id}/${OPTIONS}#${at}`);
    await o.waitForSelector("#page-heading");
    await settle(o);
    await audit(o, `settings#${at}`);
  }
  /* and on a phone: the tabs scroll, the nav folds */
  await o.setViewportSize({ width: 390, height: 844 });
  for (const at of ["general/extension", "features/sidebar", "about/stay"]) {
    await o.goto(`chrome-extension://${id}/${OPTIONS}#${at}`);
    await o.waitForSelector("#page-heading");
    await settle(o);
    await audit(o, `settings#${at} (phone)`);
  }
  await o.close();

  const w = await ctx.newPage();
  await w.goto(`chrome-extension://${id}/${WELCOME}`);
  await settle(w);
  const tabs = await w.$$('[role="tab"]');
  for (const [i, t] of tabs.entries()) {
    await t.click();
    await settle(w);
    await audit(w, `welcome tab ${i + 1}`);
  }
  await w.close();

  const p = await open(ctx, "/platform/1/attendance");
  const alex = '[aria-label="Show profile details for Moyo, Alex"]';
  await p.waitForSelector(alex);
  await p.waitForTimeout(400);
  await p.click(alex);
  await p.waitForSelector(".tee-sb-panel", { timeout: 8000 });
  await p.waitForTimeout(800);
  for (const tab of ["student", "family", "timetable", "teachers"]) {
    await sbTab(p, tab).catch(() => {});
    await p.waitForTimeout(600);
    await audit(p, `sidebar ${tab}`);
  }
  /* a class from Today, then a teacher from it */
  await sbTab(p, "timetable").catch(() => {});
  const cls = await p.$(".tee-sb-today .tee-sb-slotopen");
  if (cls) {
    await cls.click();
    await p.waitForTimeout(800);
    await audit(p, "sidebar class view");
    const staff = await p.$(".tee-sb-panel .tee-sb-stafflink");
    if (staff) {
      await staff.click();
      await p.waitForTimeout(800);
      for (const tab of ["teaches", "lists"]) {
        await sbTab(p, tab).catch(() => {});
        await p.waitForTimeout(800);
        await audit(p, `sidebar staff ${tab}`);
      }
    }
  }
  await p.close();
}
