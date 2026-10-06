/**
 * The Attendance dashboard's Excusals tab (ISOLATED world), on every list
 * (New, Upcoming & Ongoing's two tables, Marked, Rejected):
 *
 *   Student name   Grade 11 · Class of 2028        instead of Toddle's
 *                                                  course list (hidden,
 *                                                  never removed; on hover)
 *   Duration       6 Oct 26
 *                  Periods · P1, P2, Adv            the excusal's type; for
 *                                                  periods, in timetable
 *                                                  order (Toddle's own
 *                                                  period line hidden)
 *   Time out       8:00 – 10:50 am (2h 50m)         a column of our own,
 *                  1 day · 3 days                  after Duration
 *
 * Where it comes from: Toddle's own answers, read by the page-world half
 * (src/page-world/attendance-page.js) and handed over on the private channel
 * (toddle/attendance/page-channel.ts, excusals-data.ts). Which excusal
 * each row is: excusals-match.ts. What each says: view.ts. Toddle's
 * markup: toddle/attendance/excusals-dom.ts.
 *
 * Toddle re-draws the rows without a page load (switching lists, search,
 * filters, dates, sorting, paging, scrolling down a list of thousands), so
 * one MutationObserver watches the page: a row not read yet (no
 * data-tee-ex), or one Toddle changed, is read again; only rows whose
 * content changed are drawn again.
 *
 * Licensed, with the Attendance dashboard's switch, under the master
 * switch: shouldRun() decides, failing closed. Each piece is drawn in its
 * own closed shadow root, as text.
 */
import { type Decision, licenceFor } from "@/features/attendance-now/lines";
import { shouldRun } from "@/features/define";
import { feature } from "@/features/registry";
import type { SettingsApi } from "@/lib/extension";
import { log } from "@/lib/observability";
import { type StaticMount, mountStatic } from "@/runtime/mount";
import { ensurePageStyle } from "@/toddle/attendance/dashboard";
import {
  type ExRow,
  ROW_MARK,
  bodyRows,
  durationIndex,
  ensureCell,
  ensureHeader,
  excusalTables,
  hideTheirs,
  isOurs,
  readRow,
  restoreExcusals,
  rowText,
} from "@/toddle/attendance/excusals-dom";
import type { ExcusalData } from "@/toddle/attendance/excusals-data";
import {
  type RowText,
  matchRows,
  tableLists,
} from "@/toddle/attendance/excusals-match";
import pageRules from "@/toddle/attendance/page.css?inline";
import {
  type PageChannel,
  pageChannel,
} from "@/toddle/attendance/page-channel";
import pageTokens from "@/tokens/toddle-page.css?inline";

import { type TimeOut, nameLine, timeOut, typeLine } from "./view";

const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY
const FEATURE = feature("attendance-excusals");
/** Rows drawn per pass: a list of thousands is drawn a slice at a time. */
const SLICE = 150;

/** What a row shows, once worked out (compared to draw only what
    changed). */
interface RowView {
  name: string;
  type: string;
  /** Replaces Toddle's own period line. */
  periods: boolean;
  time: TimeOut | null;
}

interface RowState {
  text: RowText;
  parts: ExRow;
  key: string;
  name: StaticMount | null;
  type: StaticMount | null;
  time: StaticMount | null;
}

function readSettings(
  stored: unknown,
): Readonly<Record<string, boolean | undefined>> {
  const S: SettingsApi | undefined = window.TEESettings;
  if (!S || typeof S.normalise !== "function") return { enabled: false };
  return { ...S.normalise(stored) };
}

function licenceState() {
  try {
    return (
      (window.TEELicence?.state as Parameters<typeof licenceFor>[0]) ?? null
    );
  } catch {
    return null;
  }
}

/** Run or not, by shouldRun() alone. */
export function decideExcusals(
  settings: Readonly<Record<string, boolean | undefined>> | null,
  licence: Parameters<typeof licenceFor>[0],
  path: string,
): Pick<Decision, "on"> {
  if (!settings) return { on: false };
  return {
    on: shouldRun(FEATURE, {
      settings,
      licence: licenceFor(licence, "attendance"),
      path,
    }).run,
  };
}

/** The view of one row, from its excusal (null: not matched). */
export function viewOf(
  ex: ExcusalData["all"][number] | null,
  data: ExcusalData,
): RowView | null {
  if (!ex) return null;
  return {
    name: nameLine(ex),
    type: typeLine(ex, data),
    periods: ex.durationType === "PARTIAL_DAY",
    time: timeOut(ex, data, data.rotation),
  };
}

function put(
  m: StaticMount | null,
  parent: Element | null,
  before: Node | null,
  css: string,
): StaticMount | null {
  if (!parent) {
    m?.unmount();
    return null;
  }
  if (m && m.host.isConnected && m.host.parentElement === parent) return m;
  m?.unmount();
  return mountStatic(FEATURE, { parent, before, css });
}

function line(body: HTMLElement, cls: string, text: string) {
  body.replaceChildren();
  const d = document.createElement("div");
  d.className = cls;
  d.textContent = text;
  body.appendChild(d);
}

function fillTime(body: HTMLElement, t: TimeOut | null) {
  body.replaceChildren();
  if (!t) return;
  const d = document.createElement("div");
  d.className = "text-sm leading-[1.4] text-foreground";
  d.setAttribute("data-slot", "excusal-time-out");
  t.parts.forEach((p, i) => {
    if (i) d.append(", ");
    const s = document.createElement("span");
    if (p.muted) s.className = "text-muted-foreground";
    if (p.title) s.title = p.title;
    s.textContent = p.text;
    d.appendChild(s);
  });
  if (t.total) {
    const s = document.createElement("span");
    s.className = "text-muted-foreground";
    s.textContent = ` ${t.total}`;
    d.appendChild(s);
  }
  body.appendChild(d);
}

export function startAttendanceExcusals(
  css: string,
  page: PageChannel = pageChannel(),
): void {
  let settings: Readonly<Record<string, boolean | undefined>> | null = null;
  let data: ExcusalData | null = null;
  let drawn = false;
  const states = new WeakMap<HTMLTableRowElement, RowState>();
  /* rows Toddle changed since they were read */
  const dirty = new Set<HTMLTableRowElement>();

  function unmountRow(st: RowState) {
    st.name?.unmount();
    st.type?.unmount();
    st.time?.unmount();
    st.name = st.type = st.time = null;
    hideTheirs(st.parts.course, false);
    hideTheirs(st.parts.periodEl, false);
  }

  function clear() {
    restoreExcusals();
    dirty.clear();
    drawn = false;
  }

  /** Draw one row's view (null: nothing of ours but an empty Time out
      cell, so the columns stay in line). */
  function drawRow(st: RowState, view: RowView | null) {
    const r = st.parts;
    const td = ensureCell(r);
    if (!view) {
      unmountRow(st);
      return;
    }
    /* the name line, after Toddle's course line (hidden, still on hover) */
    if (view.name && r.textBox) {
      st.name = put(st.name, r.textBox, r.course?.nextSibling ?? null, css);
      const h = st.name!.host;
      h.className = "tee-dash-sub tee-dash-grade";
      h.title = (r.course?.textContent ?? "").trim();
      line(
        st.name!.body,
        "tee-dash-grade text-xs leading-[1.35] text-muted-foreground",
        view.name,
      );
      hideTheirs(r.course, true);
    } else {
      st.name?.unmount();
      st.name = null;
      hideTheirs(r.course, false);
    }
    /* the type line, under the date (Toddle's period line hidden) */
    if (view.type && r.dateBox) {
      st.type = put(
        st.type,
        r.dateBox,
        /* right after the date (or last, with no date element) */
        r.dateEl ? r.dateEl.nextSibling : null,
        css,
      );
      st.type!.host.className = "tee-ex-type";
      line(
        st.type!.body,
        "text-xs leading-[1.35] text-muted-foreground",
        view.type,
      );
      hideTheirs(r.periodEl, view.periods);
    } else {
      st.type?.unmount();
      st.type = null;
      hideTheirs(r.periodEl, false);
    }
    /* Time out */
    st.time = put(st.time, td, null, css);
    if (st.time) fillTime(st.time.body, view.time);
  }

  /** Is everything of ours for this row still where it was put? */
  function inPlace(st: RowState): boolean {
    const p = st.parts;
    const ok = (m: StaticMount | null) => !m || m.host.isConnected;
    return (
      ok(st.name) &&
      ok(st.type) &&
      ok(st.time) &&
      /* no Duration cell: no Time out cell to keep in place */
      (!p.durationCell ||
        !!p.durationCell.nextElementSibling?.hasAttribute("data-tee-ex-cell"))
    );
  }

  /* A pass over every Excusals table: rows read (new or changed), matched
     to the data, and drawn where their view changed; a slice at a time. */
  function draw(d: ExcusalData) {
    ensurePageStyle(`${pageTokens}\n${pageRules}`);
    const tables = excusalTables();
    const lists = tableLists(tables.length);
    let budget = SLICE;
    let more = false;
    tables.forEach((table, ti) => {
      const trs = bodyRows(table);
      const texts: RowText[] = [];
      const parts: RowState[] = [];
      for (const tr of trs) {
        let st = states.get(tr);
        if (!st || dirty.has(tr) || !tr.hasAttribute(ROW_MARK)) {
          const p = readRow(tr);
          const text = rowText(p);
          if (st && st.parts.course !== p.course)
            hideTheirs(st.parts.course, false);
          st = st
            ? { ...st, parts: p, text, key: st.key }
            : { parts: p, text, key: "", name: null, type: null, time: null };
          states.set(tr, st);
          dirty.delete(tr);
        }
        texts.push(st.text);
        parts.push(st);
      }
      const found = matchRows(texts, lists[ti] ?? null, d);
      const first = parts[0];
      if (first) ensureHeader(table, durationIndex(first.parts));
      parts.forEach((st, i) => {
        const view = viewOf(found[i] ?? null, d);
        const key = JSON.stringify(view);
        const marked = st.parts.tr.hasAttribute(ROW_MARK);
        if (marked && key === st.key && inPlace(st)) return;
        if (budget <= 0) {
          more = true;
          return;
        }
        budget--;
        drawRow(st, view);
        st.key = key;
        st.parts.tr.setAttribute(ROW_MARK, "1");
      });
    });
    drawn = true;
    for (const tr of dirty) if (!tr.isConnected) dirty.delete(tr);
    if (more) schedule(16);
  }

  let seq = 0;
  async function tick() {
    const mine = ++seq;
    const decision = () =>
      decideExcusals(settings, licenceState(), location.pathname);
    if (!decision().on) {
      if (drawn) clear();
      dirty.clear();
      return;
    }
    if (!excusalTables().length) return;
    const got = await page.askExcusals(data?.version ?? -1);
    if (mine !== seq || !got) return;
    if (got !== "same") data = got;
    if (!data) return;
    if (!decision().on) return clear();
    draw(data);
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  function schedule(ms = 60) {
    timer ??= setTimeout(() => {
      timer = null;
      tick().catch((error: unknown) =>
        log.error("the Excusals tab's details failed", {
          module: FEATURE.id,
          error: error instanceof Error ? error : new Error(String(error)),
        }),
      );
    }, ms);
  }

  /* Toddle's page changing (not our own cells and lines coming and
     going): the rows it touched are read again. */
  new MutationObserver((records) => {
    let any = false;
    for (const r of records) {
      if (
        r.type === "childList" &&
        [...r.addedNodes].every(isOurs) &&
        [...r.removedNodes].every(isOurs)
      )
        continue;
      const t = r.target instanceof Element ? r.target : r.target.parentElement;
      if (t && isOurs(t)) continue;
      const tr = t?.closest("tr");
      if (tr) dirty.add(tr);
      any = true;
    }
    if (any) schedule();
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  /* the page-world half: an answer came in, a switch moved */
  page.onRowsChanged(() => schedule());
  try {
    window.TEELicence?.onChange(() => schedule());
  } catch {
    /* no licence check: licensed features stay off */
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    const s = changes[SETTINGS_KEY];
    if (area !== "local" || !s) return;
    settings = readSettings(s.newValue);
    schedule();
  });
  void chrome.storage.local.get([SETTINGS_KEY]).then((got) => {
    settings = readSettings(got[SETTINGS_KEY]);
    schedule();
  });
}
