/**
 * The gradebook on a Toddle page (ISOLATED world): the toolbar, the expand
 * toggles in Toddle's header, per-criterion columns in Toddle's own grid (or
 * the table view), grade-scale badges, and the export (Excel, or CSV). Its
 * switch is `gradebook`, under the master switch.
 *
 * Each piece of UI is React in its own closed shadow root
 * (runtime/mount.tsx): the toolbar above the grid, the table under it, a
 * toggle in each header cell, the tooltip. What has to touch Toddle's own
 * grid DOM is in toddle/gradebook/dom.ts; the canvas itself is patched in
 * the page world (src/page-world/gradebook-grid.js), told what to draw over toddle/gradebook/
 * bridge.ts, on a private channel (src/content/channels.ts). Rebuilt from
 * src/content.js, unchanged in behaviour.
 */
import { feature } from "@/features/registry";
import { pagePath } from "@/lms/active";
import type { ClassLists } from "@/features/student-sidebar";
import { refusedFields } from "@/toddle/compat/mask";
import { noteContract } from "@/toddle/compat/record";
import { log } from "@/lib/observability";
import { XLSX_MIME, xlsx } from "@/lib/xlsx";
import { type Store, createStore, useStore } from "@/lib/store";
import { type Mounted, mountFeature } from "@/runtime/mount";
import {
  type GridCompat,
  type GridScores,
  type PageMessage,
  type PageWorld,
  type CellBox,
  type QueryAnswer,
  pageWorld,
  studentsFrom,
} from "@/toddle/gradebook/bridge";
import { type GridGroup, verifier } from "@/toddle/gradebook/verify";
import { CANVAS_STATUS } from "@/tokens/gradebook";
import {
  headerTable,
  TOGGLE_HOST,
  barOffset,
  clearHeader,
  ensureHeaderStyle,
  gridEl,
  headerEl,
  headerTip,
  paintHeader,
  removeHeaderStyle,
  showGrid,
  toggleCells,
  toggleHostIn,
} from "@/toddle/gradebook/dom";

import {
  allOpen,
  asText,
  csvCell,
  flip,
  openAll,
  parseColumnId,
  toggleAll,
  toggleTool,
} from "./core";
import { gradebookVerdicts } from "./compat";
import { ExpandToggle } from "./ExpandToggle";
import { CellEditor } from "./CellEditor";
import {
  ColumnEditor,
  type EditorActions,
  type EditorState,
} from "./ColumnEditor";
import {
  type Changes,
  type Write,
  changedInToddle,
  editContext,
  pendingSig,
  realChanges,
  staffIdFrom,
  undoOf,
  withPending,
  writesFor,
} from "./edit";
import {
  SETTINGS_KEY,
  editOn,
  exportOn,
  gradebookOn,
  gradebookQueries,
} from "./gate";
import {
  type GradebookState,
  INITIAL,
  chipRows,
  columnIndex,
  csvRows,
  dataOf,
  exportState,
  findAssignment,
  groupsSig,
  inlineGroups,
  openWhole,
  tipFor,
  toggleView,
  toolCols,
  unloadedInView,
  useInline,
  visibleAssignments,
  visibleCols,
} from "./model";
import {
  type Assessment,
  type Column,
  type Student,
  failed,
  parseAssessment,
  toolLabel,
} from "./parse";
import { TableView, tableShown } from "./TableView";
import { Toolbar, type ToolbarActions } from "./Toolbar";
import { SCORES_CSV_FILE, SCORES_XLSX_FILE, scoreRows } from "./scores";
import { XLSX_FILE, gradebookWorkbook, scoresSheet } from "./workbook";
import { type Tip, Tooltip } from "./Tooltip";

const COLUMNS = feature("gradebook-columns");
const EDIT = feature("gradebook-edit");

/* no sidebar to open a class list in (a test, or the sidebar not started) */
const NO_LISTS = createStore(false);

/** The class whose gradebook is on screen, from Toddle's address
    (/platform/<org>/learning-course/<course>/class/<class>/gradebook/…),
    or null. */
export function classOnScreen(pathname: string): string | null {
  const m = /\/class\/+(\d+)(?:\/|$)/i.exec(pagePath(pathname));
  return m?.[1] ?? null;
}

interface ToggleSlot {
  mounted: Mounted;
  at: Store<{ kind: "tool" | "all"; target: string }>;
}

export function startGradebook(
  css: string,
  page: PageWorld = pageWorld(),
  classLists: ClassLists | null = null,
): void {
  const store = createStore<GradebookState>(INITIAL);
  /* the column being edited (issue 208), its cell editor (issue 214) */
  const editor = createStore<EditorState | null>(null);
  const tip = createStore<Tip | null>(null);
  const loading = new Set<string>();
  /* assessments the teacher opened whole (Expand all, an assessment's »,
     picking one): when their data comes, every column it shows opens */
  const whole = new Set<string>();
  /* a student's other keys (student ID, address) to their key */
  const alias = new Map<string, string>();
  let noColour = false;
  let bar: Mounted | null = null;
  let panel: Mounted | null = null;
  let tipMount: Mounted | null = null;
  const toggles = new Map<HTMLElement, ToggleSlot>();
  let headerSig = "";
  let gridSig: string | null = null;
  let gridSeq = 0;
  /* did the canvas take the columns? (verify.ts) Its verdict comes once
     per hand-over, as the page world used to say it (GBX_GRID_APPLIED) */
  /* (An EMPTY column set gets no verdict: it says nothing about whether
     columns fit, and letting it reset `applied` made a real failure
     oscillate. `applied` is reset whenever the selection changes.) */
  const verify = verifier(
    (type, payload) => page.send(type, payload),
    (v) => {
      if (v.wanted > 0) patch({ applied: v.ok });
    },
  );
  let version = "";
  try {
    version = chrome.runtime.getManifest().version;
  } catch {
    /* no version to show */
  }

  /** Change the state only where something differs: the page world
      repeats itself every few seconds, and an unchanged state draws
      nothing. */
  function patch(p: Partial<GradebookState>) {
    const s = store.get();
    if (
      (Object.keys(p) as (keyof GradebookState)[]).every((k) =>
        Object.is(s[k], p[k]),
      )
    )
      return;
    store.set({ ...s, ...p });
  }

  /* ---------- reading Toddle ---------- */

  function refusedColour(out: QueryAnswer): boolean {
    const errs = out?.result?.errors ?? [];
    return (Array.isArray(errs) ? errs : []).some((e) =>
      /"color"/.test(asText(e?.message)),
    );
  }

  function errText(o: QueryAnswer | undefined): string {
    if (!o) return "no response";
    if (o.error) return String(o.error);
    const first = o.result?.errors?.[0];
    if (first) return String(first.message);
    return "unknown error";
  }

  /** Ask Toddle for one assessment, once (again with `fresh`, after a
      save). Only while the gradebook is on. */
  function load(aid: string, fresh = false): void {
    const s = store.get();
    if (!s.on) return;
    if (loading.has(aid) || (!fresh && dataOf(s, aid))) return;
    const Q = gradebookQueries();
    if (!Q) {
      setData(aid, failed("the query list is not loaded"));
      return;
    }
    loading.add(aid);
    const q = noColour ? Q.GRADEBOOK_PLAIN : Q.GRADEBOOK;
    void page
      .ask("getAssignmentBasicDetails", q, { id: aid, uids: Q.LG_UIDS.slice() })
      .then((out) => {
        loading.delete(aid);
        /* Without the grade scale's colours, once Toddle has refused them:
           the badges are a nicety, never worth the gradebook. */
        if (q === Q.GRADEBOOK && refusedColour(out)) {
          noColour = true;
          load(aid);
          return;
        }
        const node = out?.result?.data?.node;
        /* Toddle refusing the query itself (hook.js: "blocked"), or
           answering it */
        if (out?.error === "blocked")
          noteContract("gradebook.page-hook.query-channel", "changed", {
            blocked: true,
          });
        else if (out?.result)
          noteContract("gradebook.page-hook.query-channel", "ok");
        /* Toddle refusing a field it no longer has: its name, for the
           compatibility report */
        const refused = refusedFields(out?.result?.errors);
        if (refused.length)
          noteContract(
            "gradebook.graphql.getAssignmentBasicDetails",
            "changed",
            {
              refused,
            },
          );
        else if (node && !out.error)
          noteContract("gradebook.graphql.getAssignmentBasicDetails", "ok");
        if (!out || out.error || out.result?.errors || !node) {
          setData(aid, failed(errText(out)));
          return;
        }
        /* the students, by email, for the student column's click */
        page.send("GBX_STUDENTS", { students: studentsFrom(node) });
        try {
          const r = parseAssessment(aid, node, Q.LG_UIDS, window.DOMParser);
          for (const k of Object.keys(r.alias)) alias.set(k, r.alias[k]!);
          setData(aid, r.data);
        } catch (e) {
          setData(aid, failed("parse: " + (e as Error)?.message));
        }
      });
  }

  /** A fresh read of one assessment, waited for (issue 210): what Toddle
      has now, shown in the grid and the editor as any read is, and given
      back; null when it could not be read. Used just before a save. */
  async function fetchFresh(aid: string): Promise<Assessment | null> {
    if (!store.get().on) return null;
    const Q = gradebookQueries();
    if (!Q) return null;
    const out = await page.ask(
      "getAssignmentBasicDetails",
      noColour ? Q.GRADEBOOK_PLAIN : Q.GRADEBOOK,
      { id: aid, uids: Q.LG_UIDS.slice() },
    );
    const node = out?.result?.data?.node;
    if (!out || out.error || out.result?.errors || !node) return null;
    try {
      const r = parseAssessment(aid, node, Q.LG_UIDS, window.DOMParser);
      if (r.data.error) return null;
      for (const k of Object.keys(r.alias)) alias.set(k, r.alias[k]!);
      setData(aid, r.data);
      return r.data;
    } catch {
      return null;
    }
  }

  function setData(aid: string, d: Assessment) {
    store.set((s) => ({
      ...s,
      data: { ...s.data, [aid]: d },
      version: s.version + 1,
    }));
    editorSees(aid, d);
    /* opened whole before its tools were all known: the ones the data
       shows open too (issue 172) */
    if (whole.delete(aid))
      patch({ open: openWhole(store.get(), aid), applied: null });
  }

  /* ---------- what a teacher does ---------- */

  const actions: ToolbarActions = {
    toggleAll() {
      const s = store.get();
      const list = visibleAssignments(s);
      const cols = visibleCols(s);
      const opening = !allOpen(s.open, cols);
      for (const a of list)
        if (opening) whole.add(a.assignmentId);
        else whole.delete(a.assignmentId);
      patch({ open: toggleAll(s.open, cols), applied: null });
      if (opening) for (const a of list) load(a.assignmentId);
    },
    pick(value) {
      const s = store.get();
      /* Picking one assessment loads its columns */
      let open = s.open;
      if (value) {
        const fa = findAssignment(s, value);
        if (fa) open = openAll(open, toolCols(s, fa));
        if (fa) whole.add(value);
      }
      patch({ focus: value, open, applied: null });
      if (value) load(value);
    },
    chip(which, key) {
      const s = store.get();
      const { taskKeys, kindKeys } = chipRows(s);
      if (which === "tasks")
        patch({ tasks: flip(s.tasks, taskKeys, key), applied: null });
      else patch({ kinds: flip(s.kinds, kindKeys, key), applied: null });
    },
    toggleView() {
      const s = store.get();
      patch({ prefer: s.prefer === "inline" ? "table" : "inline" });
    },
    /* Excel and CSV: only while the export's own switch is on */
    exportXlsx() {
      if (!store.get().exportOn) return;
      void exportXlsx();
    },
    exportCsv() {
      if (!store.get().exportOn) return;
      void exportCsv();
    },
  };

  /** A header toggle. */
  function onToggle(kind: "tool" | "all", target: string) {
    const s = store.get();
    let cols: string[];
    let aid: string;
    if (kind === "tool") {
      const p = parseColumnId(target);
      if (!p) return;
      aid = p.assignmentId;
      cols = [target];
    } else {
      const a = findAssignment(s, target);
      if (!a) return;
      aid = target;
      cols = toolCols(s, a);
    }
    const opening = !allOpen(s.open, cols);
    if (kind === "all" && opening) whole.add(aid);
    else whole.delete(aid);
    patch({
      open:
        kind === "tool" ? toggleTool(s.open, target) : toggleAll(s.open, cols),
      applied: null, // re-test in-grid for this new set of columns
    });
    if (opening) load(aid);
  }

  /** True once `ok` holds, or false after `ms`: waits on the store. */
  function until(ok: () => boolean, ms: number): Promise<boolean> {
    if (ok()) return Promise.resolve(true);
    return new Promise((done) => {
      const stop = store.subscribe(() => {
        if (!ok()) return;
        stop();
        clearTimeout(timer);
        done(true);
      });
      const timer = setTimeout(() => {
        stop();
        done(ok());
      }, ms);
    });
  }

  /* The grid's score, grade and total columns as it shows them, asked of
     gradebook-grid.js on the private channel (issue 225). Null when it
     does not answer within three seconds. */
  let scoresSeq = 0;
  const scoresWaiting = new Map<number, (sc: GridScores) => void>();
  function readScores(): Promise<GridScores | null> {
    const seq = ++scoresSeq;
    return new Promise((done) => {
      const timer = setTimeout(() => {
        scoresWaiting.delete(seq);
        done(null);
      }, 3000);
      scoresWaiting.set(seq, (sc) => {
        clearTimeout(timer);
        scoresWaiting.delete(seq);
        done(sc);
      });
      page.send("GBX_READ_SCORES", { seq });
    });
  }

  /** What the export holds: every column of the assessments in view,
      whatever is expanded (issue 172), each assessment's data asked for first
      if it is not here yet. A class with no tool results gets its score,
      grade and total columns instead, as the grid shows them (issue 225).
      Null, said once, when there is nothing. */
  type Ready =
    | { kind: "tools"; s: GradebookState }
    | { kind: "scores"; rows: string[][] };
  let exporting = false;
  async function exportReady(): Promise<Ready | null> {
    if (exporting) return null; // a second click while the first prepares
    exporting = true;
    try {
      for (const aid of unloadedInView(store.get())) load(aid);
      await until(() => unloadedInView(store.get()).length === 0, 30_000);
      const s = exportState(store.get());
      if (csvRows(s).length > 1) return { kind: "tools", s };
      const rows = scoreRows(await readScores());
      if (rows.length > 1) return { kind: "scores", rows };
      window.alert(
        "Nothing to export: no results for the assessments in view yet.",
      );
      return null;
    } finally {
      exporting = false;
    }
  }

  /** The table as an Excel workbook (workbook.ts): every column in view,
      and the CSV's rows on a second sheet; or a class's scores. */
  async function exportXlsx() {
    const ready = await exportReady();
    if (!ready) return;
    if (ready.kind === "scores") {
      const bytes = xlsx([scoresSheet(ready.rows)]);
      save(
        new Blob([bytes as BlobPart], { type: XLSX_MIME }),
        SCORES_XLSX_FILE,
      );
      return;
    }
    const bytes = gradebookWorkbook(ready.s);
    save(new Blob([bytes as BlobPart], { type: XLSX_MIME }), XLSX_FILE);
  }

  async function exportCsv() {
    const ready = await exportReady();
    if (!ready) return;
    const rows = ready.kind === "scores" ? ready.rows : csvRows(ready.s);
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    save(
      blob,
      ready.kind === "scores" ? SCORES_CSV_FILE : "gradebook-expanded.csv",
    );
  }

  function save(blob: Blob, name: string) {
    const href = URL.createObjectURL(blob);
    /* The link lives in the toolbar's closed shadow root, never in
       Toddle's page, where a page script could read its address. */
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.hidden = true;
    (bar?.root ?? document.body).appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 3000);
  }

  /* ---------- the tooltip ---------- */

  const mouse = { x: 0, y: 0 };
  let gridTip = false;
  function showTip(text: string | null, rect?: DOMRect) {
    gridTip = false;
    if (!text || !rect) return tip.set(null);
    ensureTooltip();
    tip.set({ text, left: rect.left, top: rect.top, bottom: rect.bottom });
  }
  function ensureTooltip() {
    if (tipMount?.host.isConnected) return;
    tipMount?.unmount();
    tipMount = mountFeature(COLUMNS, () => <Tooltip store={tip} />, {
      css,
      hostStyle:
        "position:fixed;top:0;left:0;width:0;height:0;z-index:2147483000;pointer-events:none",
    });
  }
  /* Hover over an injected canvas cell: the page world says which one. */
  function gridHover(key: string, emailIn: string) {
    const s = store.get();
    const ix = key ? columnIndex(s).get(key) : undefined;
    const email = emailIn ? (alias.get(emailIn) ?? emailIn) : "";
    if (!ix || !email || !s.on) {
      if (gridTip) tip.set(null);
      gridTip = false;
      return;
    }
    ensureTooltip();
    tip.set({
      text: tipFor(ix.col.cells[email], ix.col, ix.grp, ix.rub, email),
      left: mouse.x + 12,
      top: mouse.y - 4,
      bottom: mouse.y + 10,
    });
    gridTip = true;
  }
  /* Our header cells in Toddle's own header: their tooltips are kept in
     dom.ts, for the cells it made only. */
  document.addEventListener("mouseover", (e) => {
    if (!store.get().on) return;
    const text = headerTip(e.target);
    if (text) showTip(text, (e.target as Element).getBoundingClientRect());
  });
  document.addEventListener("mouseout", (e) => {
    if (headerTip(e.target)) tip.set(null);
  });
  document.addEventListener(
    "mousemove",
    (e) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      if (gridTip) {
        const g = gridEl();
        if (!g || !g.contains(e.target as Node)) {
          gridTip = false;
          tip.set(null);
        }
      }
    },
    true,
  );

  /* ---------- the pieces of UI ---------- */

  function Bar() {
    const s = useStore(store);
    /* the class on screen's list, one click away, while the sidebar and its
       Class lists part are on (issue 184) */
    const listsOn = useStore(classLists?.on ?? NO_LISTS);
    const classList =
      classLists && listsOn && classOnScreen(window.location.pathname)
        ? () => {
            const id = classOnScreen(window.location.pathname);
            if (id) classLists.open(id);
          }
        : null;
    return (
      <Toolbar
        state={s}
        version={version}
        actions={actions}
        classList={classList}
      />
    );
  }
  function Panel() {
    const s = useStore(store);
    return <TableView state={s} showTip={showTip} />;
  }

  /** The toolbar above Toddle's grid and the table under it, once there is
      a grid; again whenever Toddle's re-render took them away. */
  function mountBar(): void {
    if (!store.get().on || store.get().paused) return;
    const g = gridEl();
    if (!g?.parentElement) return;
    if (bar?.host.isConnected && panel?.host.isConnected) return;
    bar?.unmount();
    panel?.unmount();
    bar = mountFeature(COLUMNS, Bar, {
      parent: g.parentElement,
      before: g,
      css,
      hostStyle: "display:block;margin:0 0 10px 0",
    });
    bar.host.classList.add("gbx-bar-host");
    panel = mountFeature(COLUMNS, Panel, {
      parent: g.parentElement,
      before: g.nextSibling,
      css,
      hostStyle: "display:block",
    });
    alignBar();
  }

  function alignBar() {
    if (bar) bar.host.style.paddingLeft = barOffset() + "px";
  }

  /** Every expand toggle in Toddle's header, as its cells are labelled
      now: one per expandable tool, and one per assignment with two or
      more. A cell that no longer wants one loses it. */
  function syncToggles(s: GradebookState) {
    for (const [host, slot] of toggles)
      if (!host.isConnected) {
        slot.mounted.unmount();
        toggles.delete(host);
      }
    const head = headerEl();
    if (!head) return;
    for (const cell of toggleCells(head)) {
      const existing = toggleHostIn(cell.host);
      const slot = existing ? toggles.get(existing) : undefined;
      const wanted = s.on && toggleView(s, cell.kind, cell.target) !== null;
      if (!wanted) {
        if (slot) {
          slot.mounted.unmount();
          toggles.delete(existing!);
        } else existing?.remove();
        cell.host.classList.remove("gbx-host");
        continue;
      }
      if (slot) {
        const now = slot.at.get();
        if (now.kind !== cell.kind || now.target !== cell.target)
          slot.at.set({ kind: cell.kind, target: cell.target });
        continue;
      }
      existing?.remove();
      ensureHeaderStyle();
      const at = createStore({ kind: cell.kind, target: cell.target });
      const Toggle = () => {
        const st = useStore(store);
        const { kind, target } = useStore(at);
        const view = toggleView(st, kind, target);
        if (!view) return null;
        return (
          <ExpandToggle
            kind={kind}
            target={target}
            {...view}
            onToggle={() => {
              const now = at.get();
              onToggle(now.kind, now.target);
            }}
          />
        );
      };
      const mounted = mountFeature(COLUMNS, Toggle, {
        parent: cell.host,
        css,
        hostStyle:
          "display:flex;flex:none;" +
          (cell.kind === "tool"
            ? "order:-1"
            : "align-self:flex-end;margin-bottom:3px"),
      });
      mounted.host.classList.add(TOGGLE_HOST);
      /* Toddle's header cell is itself a popover trigger: keep our
         presses out of it. */
      for (const type of [
        "mousedown",
        "mouseup",
        "pointerdown",
        "pointerup",
        "click",
      ])
        mounted.host.addEventListener(type, (e) => e.stopPropagation());
      cell.host.classList.add("gbx-host");
      toggles.set(mounted.host, { mounted, at });
    }
  }

  /** How many toggles the header should carry right now. */
  function togglesWanted(s: GradebookState): number {
    const head = headerEl();
    if (!head) return 0;
    return toggleCells(head).filter(
      (c) => toggleView(s, c.kind, c.target) !== null,
    ).length;
  }

  /* ---------- drawing ---------- */

  /** Only re-send when something changed: every send makes the page
      re-render the grid, which would otherwise feed back through the
      observer. gridOk is part of the key so a grid that mounts late still
      receives the columns. */
  function sendGrid(
    groups: unknown[],
    cells: Record<string, unknown>,
    sig: string,
  ) {
    const s = store.get();
    const key = sig + "#" + String(s.gridOk) + "#" + s.version;
    if (key === gridSig) return;
    gridSig = key;
    const seq = ++gridSeq;
    verify.start(seq, groups as GridGroup[]);
    page.send("GBX_SET_GRID", { groups, cells, status: CANVAS_STATUS, seq });
  }

  /** Everything of ours out of the gradebook: Toddle's own, as it was. */
  function unmountAll() {
    sendGrid([], {}, "off");
    clearHeader();
    headerSig = "";
    for (const slot of toggles.values()) slot.mounted.unmount();
    toggles.clear();
    const head = headerTable();
    for (const n of head?.querySelectorAll(`.${TOGGLE_HOST}`) ?? []) n.remove();
    for (const n of head?.querySelectorAll(".gbx-host") ?? [])
      n.classList.remove("gbx-host");
    bar?.unmount();
    panel?.unmount();
    tipMount?.unmount();
    bar = panel = tipMount = null;
    tip.set(null);
    showGrid(true);
    removeHeaderStyle();
  }

  function render() {
    const s = store.get();
    if (!s.on || s.paused) return unmountAll();
    mountBar();
    /* Not on the assessments gradebook (another tab, another page with a
       canvas grid): nothing of ours to draw. */
    if (!bar) return;
    ensureHeaderStyle();
    if (useInline(s)) {
      showGrid(true);
      const L = inlineGroups(s);
      /* a column's changes not saved yet, in its cells (issue 214) */
      const ed = editor.get();
      const cells = ed
        ? withPending(L.cells, ed.col, ed.students, ed.pending)
        : L.cells;
      sendGrid(
        L.groups,
        cells,
        groupsSig(L.groups) + "#" + (ed ? pendingSig(ed.col, ed.pending) : ""),
      );
      /* Painting header cells for columns the canvas did not take would
         leave the header and the rows out of step: wait until the body
         is confirmed. */
      const groups = s.applied === false ? [] : L.groups;
      const ix = columnIndex(s);
      headerSig = paintHeader(groups, {
        sig: s.version + "#" + groupsSig(groups),
        last: headerSig,
        indexOf: (id) => s.columnIds?.indexOf(id) ?? -1,
        tipOf: (key, toolType) => {
          const c = ix.get(key);
          return c
            ? toolLabel(toolType) + "\n" + (c.col.label || c.col.code)
            : null;
        },
      });
    } else {
      sendGrid([], {}, "none");
      clearHeader();
      headerSig = "";
      showGrid(!tableShown(s));
    }
    /* the toggles belong to the header in BOTH views */
    syncToggles(s);
  }

  store.subscribe(() => {
    try {
      render();
    } catch (e) {
      log.error("gradebook render failed", {
        module: COLUMNS.id,
        error: e as Error,
      });
    }
  });

  /* ---------- the page world ---------- */

  /* The last header and grid Toddle showed (GBX_COMPAT), judged again
     when Toddle's list of assessments comes in: whether a header with no
     tool column is a change depends on that list (issue 225). */
  let lastCompat: GridCompat | null = null;
  function applyCompat(m: GridCompat) {
    const s = store.get();
    /* checked only while the gradebook is on: it relies on them then */
    if (!s.on) return;
    /* how many tool columns Toddle's own list says the grid should show;
       unknown while the list is not in */
    const expected = s.assignments.length
      ? s.assignments.reduce((n, a) => n + toolCols(s, a).length, 0)
      : undefined;
    const { verdicts, pause } = gradebookVerdicts(m, expected);
    for (const v of verdicts)
      noteContract(v.id, v.status, v.shape, { recovered: v.recovered });
    if (pause !== !!s.paused) {
      if (pause)
        log.warn("Toddle's gradebook header changed: gradebook paused", {
          module: COLUMNS.id,
        });
      patch({ paused: pause });
    }
  }

  page.listen((m: PageMessage) => {
    const s = store.get();
    switch (m.type) {
      case "GBX_GRID_SET":
      case "GBX_MEASURED":
        verify.hear(m);
        return;
      case "GBX_ASSIGNMENTS":
        store.set({ ...s, assignments: m.assignments });
        if (lastCompat) applyCompat(lastCompat);
        return;
      case "GBX_COLUMNS": {
        /* A different column set (tab switch, filter, new grid) deserves a
           fresh in-grid attempt; the same set re-reported changes nothing. */
        const same =
          (m.columnIds ?? []).join("|") === (s.columnIds ?? []).join("|");
        if (same && (m.columnIds === null) === (s.columnIds === null)) return;
        patch(
          same
            ? { columnIds: m.columnIds }
            : { columnIds: m.columnIds, applied: null },
        );
        return;
      }
      case "GBX_HEADER_LABELS":
        if (!s.paused) syncToggles(s);
        return;
      case "GBX_SCORES":
        scoresWaiting.get(m.seq)?.(m.scores);
        return;
      case "GBX_COMPAT": {
        lastCompat = m;
        applyCompat(m);
        return;
      }
      case "GBX_HOVER":
        gridHover(m.key, m.email);
        return;
      case "GBX_CELL_CLICK":
        openEditor(m.key, m.email, m.box);
        return;
      case "GBX_GRID_STATUS":
        /* The grid mounts after the first ping, so an early false is
           normal: never latched, redrawn when the answer changes. */
        patch({ gridOk: m.ok });
        return;
    }
  });

  /* ---------- editing a column (issue 208) ---------- */

  let editorMount: Mounted | null = null;
  /* the last save, for Undo: the column as it was, and what was set */
  let lastSave: {
    aid: string;
    key: string;
    before: Column;
    set: Changes;
  } | null = null;

  /** Who, where and when, for a save; or null (then nothing can be). */
  function contextFor(aid: string) {
    const a = store.get().assignments.find((x) => x.assignmentId === aid);
    let staff: string | null = null;
    try {
      staff = staffIdFrom(window.localStorage.getItem("userInfo"));
    } catch {
      /* no storage to read */
    }
    return {
      a,
      ctx: editContext(location.pathname, a?.termId ?? null, staff),
    };
  }

  /* The column's panel: in the sidebar (issue 214), as its Edit grades
     view; on its own at the right while the sidebar is off. */
  const PANEL_ID = "edit-grades";
  const InSidebar = () => (
    <ColumnEditor store={editor} act={editActions} embedded />
  );
  function showPanel(quiet: boolean) {
    const inSidebar =
      classLists?.openPanel?.(
        {
          id: PANEL_ID,
          title: "Edit grades",
          Body: InSidebar,
          onClose(why) {
            /* × or Esc on the sidebar: the column closes, unsaved changes
               with it, as the panel's own Close did. Another view in its
               place (a student clicked): the changes stay, marked in the
               grid, and the next click on the column brings them back. */
            if (why === "dismissed") closeEditor(false);
            else {
              const st = editor.get();
              if (st?.cell) editor.set({ ...st, cell: null });
            }
          },
        },
        quiet,
      ) ?? false;
    if (inSidebar) {
      editorMount?.unmount();
      editorMount = null;
      return;
    }
    editorMount ??= mountFeature(
      EDIT,
      () => <ColumnEditor store={editor} act={editActions} />,
      {
        css,
        hostStyle:
          "position:fixed;top:0;right:0;height:100vh;z-index:2147482000",
      },
    );
  }

  /* The editor on the cell itself, over the canvas (issue 214). */
  let cellMount: Mounted | null = null;
  function showCell() {
    cellMount ??= mountFeature(
      EDIT,
      () => <CellEditor store={editor} act={editActions} />,
      {
        css,
        hostStyle:
          "position:fixed;top:0;left:0;width:0;height:0;z-index:2147482001",
      },
    );
  }
  /* the grid scrolled or the window changed under the cell: the editor
     goes (what was set stays) rather than float over another cell */
  const dropCell = () => {
    const st = editor.get();
    if (st?.cell) editor.set({ ...st, cell: null });
  };
  window.addEventListener(
    "scroll",
    (e) => {
      if (!(e.target instanceof Node) || !cellMount?.host.contains(e.target))
        dropCell();
    },
    true,
  );
  window.addEventListener("resize", dropCell);

  function openEditor(key: string, emailIn: string, box: CellBox | null) {
    const s = store.get();
    if (!s.on || !s.editOn) return;
    const ix = columnIndex(s).get(key);
    if (!ix?.col.edit) return;
    const aid = key.split("_")[0] ?? "";
    const { a, ctx } = contextFor(aid);
    const blocked = a?.termLocked
      ? "This term's grades are locked in Toddle, so they cannot be changed here."
      : !ctx
        ? "Grades cannot be saved on this page: the class, the term or your Toddle account could not be read. Reload the page and try again."
        : null;
    const email = alias.get(emailIn) ?? emailIn;
    const cur = editor.get();
    /* the same column, still being edited: its changes stay, the cell
       editor moves to the cell clicked */
    const same = cur && cur.col.key === key && cur.phase === "edit";
    const pending = same ? cur.pending : {};
    const cell =
      box && !blocked
        ? {
            email,
            box,
            before: Object.hasOwn(pending, email) ? pending[email] : undefined,
          }
        : null;
    if (same) editor.set({ ...cur, focus: email, blocked, cell });
    else {
      lastSave = null;
      editor.set({
        aid,
        title: a?.title ?? "",
        group: ix.grp.title,
        col: ix.col,
        students: ix.rub.students,
        pending,
        focus: email,
        blocked,
        phase: "edit",
        saved: 0,
        failed: 0,
        canUndo: false,
        cell,
      });
    }
    showPanel(!!cell);
    if (cell) showCell();
  }

  function closeEditor(closePanel = true) {
    editor.set(null);
    editorMount?.unmount();
    editorMount = null;
    cellMount?.unmount();
    cellMount = null;
    lastSave = null;
    if (closePanel) classLists?.closePanel?.(PANEL_ID);
  }

  /** New data for an assessment: the open column, refreshed in place. */
  function editorSees(aid: string, d: Assessment) {
    const st = editor.get();
    if (!st || st.aid !== aid) return;
    for (const g of d.groups)
      for (const c of g.cols)
        if (c.key === st.col.key) {
          editor.set({ ...st, col: c, students: d.students });
          return;
        }
  }

  const writeText = (op: Write["opName"]): string | null => {
    const Q = (window as unknown as { TEEQueries?: Record<string, unknown> })
      .TEEQueries;
    const t =
      op === "handleAssessmentToolResponse"
        ? Q?.WRITE_TOOL_RESPONSE
        : op === "createIBPYPElementRatings"
          ? Q?.WRITE_RATINGS
          : Q?.WRITE_CLEAR_RATINGS;
    return typeof t === "string" ? t : null;
  };

  /** Send a column's writes, one after another; how many students were
      saved, and how many were not. */
  async function send(
    col: Column,
    students: Student[],
    changes: Changes,
    ctx: NonNullable<ReturnType<typeof editContext>>,
  ): Promise<{ saved: number; failed: number }> {
    const real = realChanges(col, changes);
    const writes = writesFor(col, students, real, ctx);
    const bad = new Set<string>();
    const whose = (w: Write): string[] => {
      const v = w.variables;
      const list = (v.elementRatings ?? v.input) as
        | { parentId?: string }[]
        | undefined;
      const parents = list
        ? list.map((r) => r.parentId ?? "")
        : [typeof v.parentId === "string" ? v.parentId : ""];
      return students
        .filter((s) => s.parentId && parents.includes(s.parentId))
        .map((s) => s.email);
    };
    for (const w of writes) {
      const text = writeText(w.opName);
      const out = text
        ? await page.write(w.opName, text, w.variables)
        : { error: "not-ready" };
      if (out.error || out.result?.errors?.length)
        for (const e of whose(w)) bad.add(e);
    }
    const n = Object.keys(real).length;
    return { saved: n - bad.size, failed: bad.size };
  }

  async function saveGrades(undo: boolean) {
    const st = editor.get();
    if (!st || !st.col.edit) return;
    const { ctx } = contextFor(st.aid);
    if (!ctx) return;
    let col = st.col;
    let set: Changes = st.pending;
    if (undo) {
      if (!lastSave || lastSave.key !== st.col.key) return;
      /* back to the column as it was before the save */
      set = undoOf(lastSave.before, lastSave.set);
      col = {
        ...lastSave.before,
        raw: {
          ...lastSave.before.raw,
          ...realChanges(lastSave.before, lastSave.set),
        },
      };
    }
    editor.set({ ...st, phase: "saving", notice: null });
    /* Toddle's grades read again first (issue 210): nothing is written
       over a grade the teacher has not seen */
    const fresh = await fetchFresh(st.aid);
    let inToddle: Column | undefined;
    for (const g of fresh?.groups ?? [])
      inToddle ??= g.cols.find((c) => c.key === col.key);
    const moved = inToddle ? changedInToddle(col, inToddle, set) : null;
    if (!moved || moved.length) {
      if (undo) lastSave = null;
      const cur = editor.get();
      if (cur)
        editor.set({
          ...cur,
          phase: "edit",
          canUndo: false,
          notice: !moved
            ? "Toddle's grades could not be checked just now, so nothing was saved. Try again in a moment."
            : `${moved.length} ${moved.length === 1 ? "grade" : "grades"} changed in Toddle since this column was opened, so nothing was saved. The column now shows Toddle's grades: check them, then save again.`,
        });
      return;
    }
    const r = await send(col, st.students, set, ctx);
    lastSave = undo
      ? null
      : { aid: st.aid, key: st.col.key, before: st.col, set };
    noteContract(
      "gradebook.page-hook.write-channel",
      r.failed && !r.saved ? "changed" : "ok",
    );
    const now = editor.get();
    if (now)
      editor.set({
        ...now,
        pending: {},
        phase: r.failed ? "failed" : "saved",
        saved: r.saved,
        failed: r.failed,
        canUndo: !undo && r.saved > 0,
      });
    /* what Toddle has now, in the grid and here */
    load(st.aid, true);
  }

  const editActions: EditorActions = {
    set(email, value) {
      const st = editor.get();
      if (st?.phase === "edit")
        editor.set({
          ...st,
          pending: { ...st.pending, [email]: value },
          notice: null,
        });
    },
    review() {
      const st = editor.get();
      if (st?.phase === "edit" && !st.blocked)
        editor.set({ ...st, phase: "confirm" });
    },
    back() {
      const st = editor.get();
      if (st?.phase === "confirm") editor.set({ ...st, phase: "edit" });
    },
    confirm() {
      void saveGrades(false);
    },
    discard() {
      const st = editor.get();
      if (st) editor.set({ ...st, pending: {} });
    },
    undo() {
      void saveGrades(true);
    },
    close: () => closeEditor(),
    cellDone: dropCell,
    cellCancel() {
      const st = editor.get();
      if (!st?.cell) return;
      const pending = { ...st.pending };
      if (st.cell.before === undefined) delete pending[st.cell.email];
      else pending[st.cell.email] = st.cell.before;
      editor.set({ ...st, pending, cell: null });
    },
    cellMove(dir) {
      /* the page world answers with the next row's cell, as a click */
      dropCell();
      page.send("GBX_CELL_MOVE", { dir });
    },
  };
  /* every change to the column (a level picked, a save): the grid again */
  editor.subscribe(() => render());

  /* ---------- switches ---------- */

  const applySettings = (stored: unknown) => {
    const edit = editOn(stored);
    patch({
      on: gradebookOn(stored),
      exportOn: exportOn(stored),
      editOn: edit,
    });
    /* hook.js writes nothing unless told the switch is on, and stops at
       once when told it is off */
    page.setWriting(edit);
    /* switched off: the editor goes, with anything unsaved */
    if (!edit && editor.get()) closeEditor();
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[SETTINGS_KEY])
      applySettings(changes[SETTINGS_KEY].newValue);
  });
  void chrome.storage.local
    .get(SETTINGS_KEY)
    .then((got) => applySettings(got[SETTINGS_KEY]))
    .catch(() => applySettings(undefined));

  /* ---------- keeping up with Toddle ---------- */

  let timer: ReturnType<typeof setTimeout> | null = null;
  function tick() {
    timer = null;
    const s = store.get();
    if (!s.on || s.paused) return;
    try {
      mountBar();
      alignBar();
      const head = headerTable();
      if (!head) return;
      const expected =
        useInline(s) && s.applied !== false ? inlineGroups(s).count : 0;
      /* Toddle's re-renders wipe our cells: draw again whenever the page
         has drifted from the state. */
      if (
        head.querySelectorAll("th.gbx-th").length !== expected ||
        head.querySelectorAll(`.${TOGGLE_HOST}`).length !== togglesWanted(s)
      )
        render();
    } catch {
      /* Toddle mid-render: the next mutation tries again */
    }
  }
  new MutationObserver(() => {
    timer ??= setTimeout(tick, 220);
  }).observe(document.documentElement, { childList: true, subtree: true });

  page.send("GBX_PING");
  setInterval(() => page.send("GBX_PING"), 4000);
}
