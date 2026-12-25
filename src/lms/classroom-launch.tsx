/**
 * On every Google Classroom page: My classes, which opens the extension's
 * sidebar on the teacher's own class lists (issue 200). On a class page,
 * also a Class list button, which opens the sidebar on that class's
 * students, as the gradebook toolbar's Class list does on Toddle (issue
 * 184); and Export Excel and CSV, the class's returned grades
 * (src/lms/classroom-grades.ts), while the extension is on (issue 200; no
 * switch of its own yet). The sidebar is the
 * shared one (src/features/student-sidebar), unchanged; only where the
 * click comes from is Classroom's.
 *
 * The class is the one whose address on Classroom (its alternateLink, from
 * Classroom's API) has the page's /c/<segment>: matched, never decoded.
 * The teacher's first click signs them in to Google, if they are not
 * already.
 */
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { shouldRun } from "@/features/define";
import { feature } from "@/features/registry";
import type { ClassLists } from "@/features/student-sidebar";
import { Download, List, Users } from "@/lib/icons";
import { KEY as SETTINGS_KEY, normalise } from "@/lib/settings";
import { createStore, useStore, type Store } from "@/lib/store";
import { XLSX_MIME, xlsx } from "@/lib/xlsx";
import { mountFeature, type Mounted } from "@/runtime/mount";

import { CLASSROOM, classSegment } from "./classroom";
import type { ClassroomData, ClassroomError } from "./classroom-data";
import {
  CLASSROOM_CSV_FILE,
  CLASSROOM_XLSX_FILE,
  gradeRows,
  gradesCsv,
  gradesSheet,
} from "./classroom-grades";

/** The class among the teacher's whose Classroom address ends in the
    page's segment, or null. Pure. */
export function courseForSegment(
  courses: readonly { id: string; link: string }[],
  segment: string,
): string | null {
  for (const c of courses) {
    try {
      if (classSegment(new URL(c.link).pathname) === segment) return c.id;
    } catch {
      /* no address: not this one */
    }
  }
  return null;
}

/** What the buttons say when they cannot do it. Pure. */
export function whyNot(
  reason: ClassroomError | "not-yours" | "no-grades",
): string {
  switch (reason) {
    case "no-grades":
      return "Nothing to export: this class has no students or published coursework yet.";
    case "not-set-up":
      return "Google Classroom sign-in isn't set up in this version yet.";
    case "signed-out":
      return "Sign in to Google to see this class's students.";
    case "refused":
      return "Google Classroom didn't share this class's list.";
    case "not-yours":
      return "This class isn't one you teach.";
    case "failed":
      return "Couldn't reach Google Classroom. Try again in a moment.";
  }
}

/** Is Classroom's grades export switched on (the registry's
    classroom-export), for these stored switches? Pure. */
export function classroomExportOn(stored: unknown, path: string): boolean {
  return shouldRun(feature("classroom-export"), {
    settings: normalise(stored) as unknown as Record<string, boolean>,
    path,
    lms: CLASSROOM,
  }).run;
}

/** The export's switches, as they are and as they change. */
function watchExport(): Store<boolean> {
  const on = createStore(false);
  let stored: unknown = undefined;
  const decide = () =>
    on.set(classroomExportOn(stored, window.location.pathname));
  void chrome.storage.local.get([SETTINGS_KEY]).then((got) => {
    stored = got[SETTINGS_KEY];
    decide();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !(SETTINGS_KEY in changes)) return;
    stored = changes[SETTINGS_KEY].newValue;
    decide();
  });
  return on;
}

export function startClassroomLaunch(
  css: string,
  lists: ClassLists,
  data: ClassroomData,
): void {
  let mounted: Mounted | null = null;
  let known: { id: string; link: string }[] | null = null;
  const exportOn = watchExport();
  /* on a class page now: Classroom is a single-page app */
  const classPage = createStore(false);

  /** The class on this page, among the teacher's: its id, or why not. */
  async function thisClass(): Promise<
    { id: string } | { why: ClassroomError | "not-yours" }
  > {
    const segment = classSegment(window.location.pathname);
    if (!segment) return { why: "not-yours" };
    const why = await data.signIn();
    if (why) return { why };
    known ??= await data.courses();
    let id = courseForSegment(known, segment);
    if (!id) {
      /* a class added since: ask once more */
      known = await data.courses();
      id = courseForSegment(known, segment);
    }
    return id ? { id } : { why: "not-yours" };
  }

  /* The file's link lives in the extension's closed shadow root, never in
     Classroom's page, where a page script could read its address. */
  function save(blob: Blob, name: string) {
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.hidden = true;
    (mounted?.root ?? document.body).appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 3000);
  }

  function Launch() {
    const on = useStore(lists.on);
    const canExport = useStore(exportOn);
    const onClass = useStore(classPage);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    if (!on && !(canExport && onClass)) return null;
    async function run(job: () => Promise<void>) {
      if (busy) return;
      setBusy(true);
      setNote("");
      try {
        await job();
      } catch {
        setNote(whyNot("failed"));
      } finally {
        setBusy(false);
      }
    }
    const open = () =>
      run(async () => {
        const c = await thisClass();
        if ("why" in c) return setNote(whyNot(c.why));
        lists.open(c.id);
      });
    const openMine = () =>
      run(async () => {
        const why = await data.signIn();
        if (why) return setNote(whyNot(why));
        lists.openStaffLists(await data.me());
      });
    const exportAs = (kind: "xlsx" | "csv") =>
      run(async () => {
        const c = await thisClass();
        if ("why" in c) return setNote(whyNot(c.why));
        let g;
        try {
          g = await data.grades(c.id);
        } catch (e) {
          const why = (e as { reason?: unknown }).reason;
          return setNote(
            whyNot(
              why === "not-set-up" || why === "signed-out" || why === "refused"
                ? why
                : "failed",
            ),
          );
        }
        const rows = gradeRows(g);
        if (rows.length < 2 || (rows[0]?.length ?? 0) < 2)
          return setNote(whyNot("no-grades"));
        if (kind === "xlsx")
          save(
            new Blob([xlsx([gradesSheet(rows)]) as BlobPart], {
              type: XLSX_MIME,
            }),
            CLASSROOM_XLSX_FILE,
          );
        else
          save(
            new Blob([gradesCsv(rows)], { type: "text/csv;charset=utf-8;" }),
            CLASSROOM_CSV_FILE,
          );
      });
    return (
      <div className="flex flex-col items-end gap-sm">
        {note && (
          <p
            role="status"
            className="max-w-72 rounded-[var(--r-card)] border border-border bg-card px-base py-sm text-sm text-foreground shadow-md"
          >
            {note}
          </p>
        )}
        <div className="flex items-center gap-md" aria-busy={busy}>
          {canExport && onClass && (
            <span
              role="group"
              aria-label="Export grades"
              className="tee-classroom-export inline-flex items-center gap-md"
            >
              <Button
                variant="outline"
                size="toddle"
                className="tee-classroom-export-xlsx cursor-pointer gap-sm bg-card shadow-md"
                title="Download this class's returned grades as an Excel workbook (.xlsx)"
                onClick={() => void exportAs("xlsx")}
              >
                <Download
                  aria-hidden="true"
                  focusable="false"
                  className="size-5"
                />
                <span>Export Excel</span>
              </Button>
              <Button
                variant="outline"
                size="toddle"
                className="tee-classroom-export-csv cursor-pointer bg-card shadow-md"
                aria-label="Export CSV"
                title="Download this class's returned grades as a CSV file"
                onClick={() => void exportAs("csv")}
              >
                CSV
              </Button>
            </span>
          )}
          {on && onClass && (
            <Button
              variant="outline"
              size="toddle"
              className="cursor-pointer gap-sm bg-card shadow-md"
              title="This class's students, in the sidebar"
              aria-busy={busy}
              onClick={() => void open()}
            >
              <List aria-hidden="true" focusable="false" className="size-5" />
              <span>Class list</span>
            </Button>
          )}
          {on && (
            <Button
              variant="outline"
              size="toddle"
              className="tee-classroom-mine cursor-pointer gap-sm bg-card shadow-md"
              title="Your classes and their students, in the sidebar"
              aria-busy={busy}
              onClick={() => void openMine()}
            >
              <Users aria-hidden="true" focusable="false" className="size-5" />
              <span>My classes</span>
            </Button>
          )}
        </div>
      </div>
    );
  }

  /* Classroom is a single-page app: the class page's buttons come and go
     with its address, checked as it changes; My classes stays. */
  let path = "";
  function follow() {
    if (window.location.pathname === path && mounted?.host.isConnected) return;
    path = window.location.pathname;
    classPage.set(classSegment(path) !== null);
    if (!mounted?.host.isConnected)
      mounted = mountFeature(feature("student-sidebar"), Launch, {
        css,
        hostStyle:
          "position:fixed;right:24px;bottom:24px;z-index:2147483000;display:block",
      });
  }
  follow();
  window.addEventListener("popstate", follow);
  setInterval(follow, 1000);
}
