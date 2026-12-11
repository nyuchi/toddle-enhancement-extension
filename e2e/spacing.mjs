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
 *           dense card floor, measured to its line box as the eye sees it
 *
 * Not measured: text in a table (its cells are the table's), what scrolls
 * under a sticky bar or out of a scroll box, screen-reader-only text, and
 * a control's own text (its padding is the control's).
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

  const cs = (el, pseudo) => getComputedStyle(el, pseudo);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (
      el.checkVisibility &&
      !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    )
      return false;
    /* screen-reader only (a skip link until it has focus) */
    if (el.closest(".sr-only")) return false;
    return true;
  };
  const name = (el) => {
    const cls = [...el.classList]
      .filter((c) => !/[:[\]/]/.test(c) && !/^(peer|group)$/.test(c))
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
  /* the nearest sticky or fixed box: what scrolls under it is not in it */
  const pinned = (el) => {
    for (let p = el; p; p = p.parentElement) {
      const pos = cs(p).position;
      if (pos === "sticky" || pos === "fixed") return p;
    }
    return null;
  };
  /* a scroll box between `el` and `top`: text outside its window is not
     drawn there */
  const clippedOut = (el, rect, top) => {
    for (let p = el; p && p !== top?.parentElement; p = p.parentElement) {
      const s = cs(p);
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX + s.overflowY)) {
        const b = p.getBoundingClientRect();
        if (
          rect.left < b.left - 0.5 ||
          rect.right > b.right + 0.5 ||
          rect.top < b.top - 0.5 ||
          rect.bottom > b.bottom + 0.5
        )
          return true;
      }
    }
    return false;
  };
  /* the box a control can be hit in: its own, or a hit-area pseudo-element
     (Mzizi's dense controls: drawn smaller, hit region kept) */
  const hitBox = (el) => {
    const r = el.getBoundingClientRect();
    let w = r.width;
    let h = r.height;
    for (const pe of ["::before", "::after"]) {
      const s = cs(el, pe);
      if (s.content === "none" || s.position !== "absolute") continue;
      let cb = el;
      if (cs(el).position === "static") {
        cb = el.parentElement;
        while (cb && cs(cb).position === "static") cb = cb.parentElement;
      }
      if (!cb) continue;
      const b = cb.getBoundingClientRect();
      const n = (v) => (v.endsWith("px") ? parseFloat(v) : null);
      const [t, bo, l, ri] = [s.top, s.bottom, s.left, s.right].map(n);
      const ph =
        t !== null && bo !== null ? b.height - t - bo : parseFloat(s.height);
      const pw =
        l !== null && ri !== null ? b.width - l - ri : parseFloat(s.width);
      if (ph > h) h = ph;
      if (pw > w) w = pw;
    }
    return { w, h };
  };
  /* drawn edges, with a box-shadow that paints the box wider (a row's
     highlight carried to the panel's edges) */
  const drawn = (el) => {
    const r = el.getBoundingClientRect();
    const s = cs(el);
    const box = {
      left: r.left + parseFloat(s.borderLeftWidth),
      right: r.right - parseFloat(s.borderRightWidth),
      top: r.top + parseFloat(s.borderTopWidth),
      bottom: r.bottom - parseFloat(s.borderBottomWidth),
    };
    if (s.boxShadow && s.boxShadow !== "none")
      for (const part of s.boxShadow.split(/,(?![^(]*\))/)) {
        if (/inset/.test(part)) continue;
        const nums = part
          .replace(/rgba?\([^)]*\)/, "")
          .trim()
          .split(/\s+/)
          .map(parseFloat);
        const [x = 0, y = 0, , spread = 0] = nums;
        box.left = Math.min(box.left, r.left + x - spread);
        box.right = Math.max(box.right, r.right + x + spread);
        box.top = Math.min(box.top, r.top + y - spread);
        box.bottom = Math.max(box.bottom, r.bottom + y + spread);
      }
    return box;
  };
  const boxed = (el) => {
    const s = cs(el);
    return (
      parseFloat(s.borderTopWidth) > 0 ||
      parseFloat(s.borderLeftWidth) > 0 ||
      (s.backgroundColor !== "rgba(0, 0, 0, 0)" &&
        s.backgroundColor !== "transparent")
    );
  };
  /* each drawn line of a text node, as the eye sees it: its line box
     (half the leading above and below the glyphs) */
  const range = document.createRange();
  const lines = (n) => {
    range.selectNodeContents(n);
    const lh = parseFloat(cs(n.parentElement).lineHeight);
    return [...range.getClientRects()]
      .filter((r) => r.width >= 1)
      .map((r) => {
        const lead = lh > r.height ? (lh - r.height) / 2 : 0;
        return {
          left: r.left,
          right: r.right,
          top: r.top - lead,
          bottom: r.bottom + lead,
          glyphs: r,
        };
      });
  };

  for (const root of roots) {
    const all = [...root.querySelectorAll("*")].filter(visible);
    const controls = all.filter(
      (el) =>
        el.matches(INTERACTIVE) &&
        !el.disabled &&
        !el.closest("[aria-hidden='true']") &&
        /* a control inside another (a button in a link) is measured as
           its outer one */
        !el.parentElement?.closest(INTERACTIVE),
    );
    const boxOf = new Map(controls.map((c) => [c, c.getBoundingClientRect()]));

    /* a text link in a run of text: exempt from the hit floor (WCAG 2.5.8
       inline exception) */
    const inline = (el) => el.tagName === "A" && cs(el).display === "inline";
    /* a box whose label carries the hit region */
    const labelled = (el) => {
      if (
        el.tagName !== "INPUT" &&
        !el.matches('[role="checkbox"], [role="radio"], [role="switch"]')
      )
        return false;
      const lab =
        el.closest("label") ||
        (el.id && root.querySelector(`label[for="${CSS.escape(el.id)}"]`));
      if (!lab) return false;
      const r = lab.getBoundingClientRect();
      return r.height >= F.hit - 0.5;
    };

    for (const c of controls) {
      const r = boxOf.get(c);
      const text = (c.innerText || "").trim();
      const svg = c.querySelector("svg");

      /* icon: the one standard, inside Toddle. A control in Toddle's own
         top bar is drawn as Toddle draws that bar's icons. */
      if (
        inToddle &&
        svg &&
        !text &&
        !c.closest("[data-tee-toddle-bar]") &&
        !c.matches('[role="checkbox"], [role="switch"], [role="radio"], input')
      ) {
        const g = svg.getBoundingClientRect();
        const radius = parseFloat(cs(c).borderTopLeftRadius);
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
      const hb = hitBox(c);
      if (
        !inline(c) &&
        !labelled(c) &&
        (hb.w < F.hit - 0.5 || hb.h < F.hit - 0.5)
      )
        out.push({
          rule: "hit",
          what: name(c),
          got: `${px(hb.w)}×${px(hb.h)}`,
        });
    }

    // gap: each control and its nearest neighbour to the right on its row
    for (const a of controls) {
      const ra = boxOf.get(a);
      let best = null;
      for (const b of controls) {
        if (a === b || a.contains(b) || b.contains(a)) continue;
        if (pinned(a) !== pinned(b)) continue;
        const rb = boxOf.get(b);
        const overlapY =
          Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (overlapY < Math.min(ra.height, rb.height) * 0.5) continue;
        if (rb.left + rb.width / 2 <= ra.left + ra.width / 2) continue;
        const g = rb.left - ra.right;
        if (!best || g < best.g) best = { b, g };
      }
      if (best && best.g < F.gap - 0.5) {
        if (inline(a) && inline(best.b)) continue;
        /* the tabs of one tab list touch by design: one control */
        if (a.matches('[role="tab"]') && best.b.matches('[role="tab"]'))
          continue;
        out.push({
          rule: "gap",
          what: `${name(a)} → ${name(best.b)}`,
          got: `${px(best.g)}px`,
        });
      }
    }

    // clash: a line of drawn text running into a control it is not in
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const host = n.parentElement;
      if (!host || !visible(host)) continue;
      const ls = lines(n);
      for (const c of controls) {
        if (c.contains(host)) continue;
        /* a control drawn over the row it opens (a stretched button) */
        if (host.closest(".tee-sb-stretchrow, .tee-sb-rowbtn")?.contains(c))
          continue;
        /* content scrolling under a sticky bar is not running into it */
        if (pinned(c) !== pinned(host)) continue;
        const r = boxOf.get(c);
        for (const l of ls) {
          const t = l.glyphs;
          const w = Math.min(t.right, r.right) - Math.max(t.left, r.left);
          const h = Math.min(t.bottom, r.bottom) - Math.max(t.top, r.top);
          /* where the two meet, both are drawn: neither scrolled out of
             its box */
          const meet = {
            left: Math.max(t.left, r.left),
            right: Math.min(t.right, r.right),
            top: Math.max(t.top, r.top),
            bottom: Math.min(t.bottom, r.bottom),
          };
          if (
            w > 2 &&
            h > 2 &&
            !clippedOut(host, meet, null) &&
            !clippedOut(c, meet, null)
          ) {
            out.push({
              rule: "clash",
              what: `"${n.textContent.trim().slice(0, 24)}" ↔ ${name(c)}`,
              got: `${px(w)}×${px(h)} overlap`,
            });
            break;
          }
        }
      }
    }

    // inset: text in a card stays clear of its edges
    for (const el of all) {
      if (el.matches(INTERACTIVE) || el.closest(INTERACTIVE)) continue;
      if (el.closest("table")) continue;
      if (!boxed(el)) continue;
      /* a card: rounded, or bordered all round (a row's highlight or a
         bar is not one) */
      {
        const s2 = cs(el);
        const round = parseFloat(s2.borderTopLeftRadius) > 0;
        const framed = ["Top", "Right", "Bottom", "Left"].every(
          (k) => parseFloat(s2[`border${k}Width`]) > 0,
        );
        if (!round && !framed) continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 160 || r.height < 44) continue;
      const inner = drawn(el);
      let min = Infinity;
      let side = "";
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const host = n.parentElement;
        if (!n.textContent.trim() || !visible(host)) continue;
        /* a control keeps its own text in (its padding is the control's) */
        if (host.closest(INTERACTIVE)) continue;
        if (pinned(host) !== pinned(el)) continue;
        /* text in a boxed child is that child's to keep in */
        let own = true;
        for (let p = host; p && p !== el; p = p.parentElement)
          if (boxed(p) && p.getBoundingClientRect().width >= 160) {
            own = false;
            break;
          }
        if (!own) continue;
        for (const l of lines(n)) {
          if (clippedOut(host, l.glyphs, el)) continue;
          for (const [s, d] of [
            ["left", l.left - inner.left],
            ["right", inner.right - l.right],
            ["top", l.top - inner.top],
            ["bottom", inner.bottom - l.bottom],
          ])
            if (d < min) {
              min = d;
              side = s;
            }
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
    "general/lms",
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
