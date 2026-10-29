/**
 * The Attendance dashboard's details (ISOLATED world): under each name on
 * the Students tab, instead of Toddle's list of classes,
 *
 *   Grade 12 · Class of 2027                  the student's year group
 *   Now: Chemistry 1 · Ian Page               the block happening right now,
 *                                             and its primary teacher
 *
 * and a border round the current block's column, header to last row.
 * "Now" and the border appear only when the dashboard shows today and the
 * time is inside a block; they move on by themselves every minute. Toddle's
 * own line stays, hidden, and its words show on hover.
 *
 * Outside a class the second line says where the student's day is
 * (lines.ts dayLine), muted. The Excusals tab's rows are not this
 * feature's: src/features/attendance-excusals draws them.
 *
 * Licensed, with its own switch ("Attendance dashboard" in the menu) under
 * the master switch: shouldRun() decides, failing closed (lines.ts).
 *
 * Where it comes from: the rows, worked out in this world
 * (toddle/attendance/page-channel.ts, capture.ts) from what the page-world
 * half (src/page-world/attendance-page.js) captured of Toddle's answers and React's
 * props; the primary teachers, from
 * the query channel (toddle/attendance/teachers.ts); the block times, from
 * the column headers (toddle/attendance/dashboard.ts). Each line is drawn
 * in its own closed shadow root.
 *
 * With the sidebar: the "Now:" line's host carries the class and its block
 * (class tee-dash-now, data-tee-class, -title, -block, -time, -start, -end),
 * and the sidebar opens that class's view on a click on it, as in 0.8.
 */
import type { ComponentType } from "react";

import { feature } from "@/features/registry";
import type { SettingsApi } from "@/lib/extension";
import { log } from "@/lib/observability";
import { type Store, createStore, useStore } from "@/lib/store";
import { type Mounted, mountFeature } from "@/runtime/mount";
import { currentBlock } from "@/toddle/attendance/blocks";
import { noteContract } from "@/toddle/compat/record";
import {
  DASH,
  type DashRow,
  type NameBox,
  blocksOf,
  dashRows,
  ensurePageStyle,
  hideTheirs,
  markNow,
  nameBox,
  onDashboard,
  restoreToddle,
  rowLabel,
  theirText,
} from "@/toddle/attendance/dashboard";
import pageRules from "@/toddle/attendance/page.css?inline";
import {
  type PageChannel,
  type Rows,
  pageChannel,
} from "@/toddle/attendance/page-channel";
import {
  type ClassTeachers,
  classTeachers,
} from "@/toddle/attendance/teachers";
import pageTokens from "@/tokens/toddle-page.css?inline";

import { inExcusalTable } from "@/toddle/attendance/excusals-dom";

import { DayLine, NowLine, YearGroupLine } from "./NowLines";
import {
  type LicenceView,
  type NowView,
  type RowView,
  decide,
  rowView,
} from "./lines";

const SETTINGS_KEY = "teeSettings"; // src/lib/settings.ts KEY
const FEATURE = feature("attendance-now");
/** Our hosts on Toddle's page. */
const OURS = '[data-tee-feature="attendance-now"]';
/** Tries at a class's teachers before giving up on it for this page. */
const TEACHER_TRIES = 3;

interface Line<T> {
  mounted: Mounted;
  store: Store<T>;
}
interface RowMount {
  yearGroup: Line<string> | null;
  now: Line<NowView> | null;
  state: Line<string> | null;
}

function setAttr(el: Element, name: string, value: string) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

const sameNow = (a: NowView, b: NowView) =>
  a.text === b.text &&
  a.hover === b.hover &&
  a.linked === b.linked &&
  JSON.stringify(a.now) === JSON.stringify(b.now);

/** The switches, as src/lib/settings.ts reads them (the master switch, and the
    0.8.4 carry-over from the teacher-names switch). Without src/lib/settings.ts,
    everything is off. */
function readSettings(
  stored: unknown,
): Readonly<Record<string, boolean | undefined>> {
  const S: SettingsApi | undefined = window.TEESettings;
  if (!S || typeof S.normalise !== "function") return { enabled: false };
  return { ...S.normalise(stored) };
}

function licenceState(): LicenceView | null {
  try {
    return (window.TEELicence?.state as LicenceView | undefined) ?? null;
  } catch {
    return null;
  }
}

export function startAttendanceNow(
  css: string,
  /* the private channel to the page-world half (src/content/channels.ts),
     shared with the Excusals tab's details */
  page: PageChannel = pageChannel(),
): void {
  let settings: Readonly<Record<string, boolean | undefined>> | null = null;
  /* each row's lines, by its avatar */
  const rows = new Map<HTMLElement, RowMount>();
  const teachers = new Map<string, ClassTeachers>();
  const asking = new Set<string>();
  const failed = new Map<string, number>();
  let drawn = false;

  /* One line in one closed shadow root: kept while its host is still where
     it was put, its value changed in place; else put (back). */
  function line<T>(
    prev: Line<T> | null,
    value: T | null,
    parent: HTMLElement,
    before: Node | null,
    Component: ComponentType<{ value: T }>,
    same: (a: T, b: T) => boolean,
  ): Line<T> | null {
    if (value == null) {
      prev?.mounted.unmount();
      return null;
    }
    const host = prev?.mounted.host;
    if (prev && host?.isConnected && host.parentElement === parent) {
      prev.store.set((p) => (same(p, value) ? p : value));
      return prev;
    }
    prev?.mounted.unmount();
    const store = createStore<T>(value);
    function Bound() {
      return <Component value={useStore(store)} />;
    }
    const mounted = mountFeature(FEATURE, Bound, { parent, before, css });
    return { mounted, store };
  }

  function unmountRow(m: RowMount) {
    m.yearGroup?.mounted.unmount();
    m.now?.mounted.unmount();
    m.state?.mounted.unmount();
  }

  function drawRow(key: HTMLElement, at: NameBox | null, view: RowView | null) {
    let m = rows.get(key);
    if (!at || !view) {
      if (m) unmountRow(m);
      rows.delete(key);
      if (at?.theirs) hideTheirs(at.theirs, false);
      return;
    }
    if (!m) {
      m = { yearGroup: null, now: null, state: null };
      rows.set(key, m);
    }
    const hover = theirText(at.theirs);
    /* Toddle's line (the Students tab's) hidden, never removed, and still
       there on hover */
    if (at.theirs) hideTheirs(at.theirs, true);
    /* the year group first, then the Now line or the day's state */
    const nowHost = m.now?.mounted.host;
    const stateHost = m.state?.mounted.host;
    const after =
      nowHost?.parentElement === at.box
        ? nowHost
        : stateHost?.parentElement === at.box
          ? stateHost
          : at.before;
    m.yearGroup = line(
      m.yearGroup,
      view.yearGroup,
      at.box,
      after,
      YearGroupLine,
      Object.is,
    );
    m.now = line(m.now, view.now, at.box, at.before, NowLine, sameNow);
    m.state = line(m.state, view.state, at.box, at.before, DayLine, Object.is);
    if (m.state) {
      const h = m.state.mounted.host;
      setAttr(h, "class", "tee-dash-sub tee-dash-day");
      setAttr(h, "title", hover);
    }
    if (m.yearGroup) {
      const h = m.yearGroup.mounted.host;
      setAttr(h, "class", "tee-dash-sub tee-dash-grade");
      setAttr(h, "title", hover);
    }
    if (m.now && view.now) {
      /* what the sidebar reads to open the class in its block */
      const h = m.now.mounted.host;
      const n = view.now.now;
      setAttr(h, "class", "tee-dash-sub tee-dash-now");
      setAttr(h, "title", hover);
      setAttr(h, "data-tee-class", n.classId);
      setAttr(h, "data-tee-title", n.title);
      setAttr(h, "data-tee-block", n.label);
      setAttr(h, "data-tee-time", n.time);
      setAttr(h, "data-tee-start", String(n.start));
      setAttr(h, "data-tee-end", String(n.end));
    }
  }

  /** Everything of ours off the page, and Toddle's own as it was. */
  function clear() {
    for (const m of rows.values()) unmountRow(m);
    rows.clear();
    restoreToddle();
    drawn = false;
  }

  function askTeachers(ids: string[]) {
    const fresh = [...new Set(ids)].filter(
      (id) => !asking.has(id) && (failed.get(id) ?? 0) < TEACHER_TRIES,
    );
    if (!fresh.length) return;
    fresh.forEach((id) => asking.add(id));
    void classTeachers(fresh)
      .then(
        (found) => {
          for (const [id, t] of Object.entries(found)) teachers.set(id, t);
          schedule();
        },
        (error: unknown) => {
          fresh.forEach((id) => failed.set(id, (failed.get(id) ?? 0) + 1));
          log.warn("a class's teachers could not be read", {
            module: FEATURE.id,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        },
      )
      .finally(() => fresh.forEach((id) => asking.delete(id)));
  }

  /* Toddle compatibility: the Students tab's avatar-and-name box, which
     the lines go under. Without it a row is still found from its avatar's
     table cell (rowBox), so the lines carry on: changed, recovered. */
  let lastRowCheck = "";
  function checkRows(found: DashRow[]) {
    if (!onDashboard(location.pathname)) return;
    const students = found.filter((r) => !inExcusalTable(r.container));
    if (!students.length) return;
    const boxes = students.filter((r) => r.container.matches(DASH)).length;
    const key = `${boxes > 0}`;
    if (key === lastRowCheck) return;
    lastRowCheck = key;
    noteContract(
      "attendance.dom.students-row",
      boxes ? "ok" : "changed",
      { rows: students.length, boxes },
      { recovered: !boxes },
    );
  }

  function draw(answer: Rows, linked: boolean) {
    const found: DashRow[] = dashRows();
    try {
      checkRows(found);
    } catch {
      /* a check never stops the feature */
    }
    ensurePageStyle(`${pageTokens}\n${pageRules}`);
    /* The border: only the current block's column, in every table. */
    const tables = [
      ...new Set(
        found
          .map((r) => r.container.closest("table"))
          .filter((t): t is HTMLTableElement => t instanceof HTMLTableElement),
      ),
    ];
    markNow(
      tables.map((table) => ({
        table,
        block: answer.today
          ? currentBlock(blocksOf(table), answer.minutes)
          : null,
      })),
    );
    const missing: string[] = [];
    const seen = new Set<HTMLElement>();
    found.forEach((row, i) => {
      const r = answer.rows[i];
      const key = row.trigger;
      /* the row moved since its avatar's student was read: the mutation
         that moved it asks again */
      if (!r || r.name !== rowLabel(row)) {
        if (rows.has(key)) seen.add(key);
        return;
      }
      /* the Excusals tab's rows are its own feature's
         (features/attendance-excusals): nothing of this one there */
      if (inExcusalTable(row.container)) {
        const m = rows.get(key);
        if (m) {
          unmountRow(m);
          rows.delete(key);
        }
        return;
      }
      seen.add(key);
      const view = rowView(r, teachers, linked, answer);
      if (view?.now && !teachers.has(view.now.now.classId))
        missing.push(view.now.now.classId);
      drawRow(key, nameBox(row), view);
    });
    /* rows Toddle took away, with our lines in them */
    for (const [c, m] of rows)
      if (!seen.has(c) || !c.isConnected) {
        unmountRow(m);
        rows.delete(c);
      }
    drawn = true;
    if (missing.length) askTeachers(missing);
  }

  let seq = 0;
  async function tick() {
    const mine = ++seq;
    const decision = () => decide(settings, licenceState(), location.pathname);
    if (!decision().on || !dashRows().length) {
      if (drawn) clear();
      return;
    }
    const answer = await page.askRows();
    /* a newer look is on its way, or the answer came after a switch */
    if (mine !== seq || !answer) return;
    const now = decision();
    if (!now.on) return clear();
    draw(answer, now.linked);
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  function schedule() {
    timer ??= setTimeout(() => {
      timer = null;
      tick().catch((error: unknown) =>
        log.error("the dashboard's details failed", {
          module: FEATURE.id,
          error: error instanceof Error ? error : new Error(String(error)),
        }),
      );
    }, 60);
  }

  /* Toddle's page changing; not our own lines coming and going */
  const ours = (n: Node) => n instanceof Element && n.matches(OURS);
  new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          ![...r.addedNodes].every(ours) || ![...r.removedNodes].every(ours),
      )
    )
      schedule();
  }).observe(document.documentElement, { childList: true, subtree: true });
  /* the page-world half: Toddle's answer came in, a switch moved, a minute
     passed */
  page.onRowsChanged(schedule);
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
