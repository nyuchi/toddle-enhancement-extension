/**
 * The panel: docked right, below Toddle's top bar, full height, until
 * closed (×, Esc, or the same student again). The top bar: Back (in a
 * class opened from the student) or what the panel shows on the left; the
 * full profile, a message button and × on the right. Then the student's
 * header and Now card, and their details; or a class; or a teacher.
 *
 * The shell (the top bar and its buttons, the header, the details, the
 * contacts) always draws: it reads nothing of today's timetable or the
 * flags, which are components in slots of their own (Part), each in its
 * own error boundary.
 */
import { useLayoutEffect, useRef, type RefObject } from "react";

import { useStore } from "@/lib/store";

import { ClassView } from "./ClassView";
import { Glyph, IconsContext } from "@/toddle/icons";
import { profileHrefFor } from "./logic";
import { behind, type Opened, type SidebarModel } from "./model";
import {
  IconButton,
  MessageButton,
  ModelContext,
  NoteProvider,
  Part,
  useModel,
  useSidebar,
} from "./parts";
import { StaffView } from "./StaffView";
import { StudentDetails, StudentHead } from "./StudentView";
import { NowFrame, TimetableError, TodayNow } from "./TodayTimetable";
import { useTooltips } from "./tooltip";

/** What the top bar says when there is no Back: what the panel shows. */
export const BAR_TITLES: Record<string, string> = {
  class: "Class",
  staff: "Teacher",
};

/** "← Back to …": the view before this one (a class by its title, a
    person by their name), else the student; null with nowhere to go. */
export function backText(model: SidebarModel, open: Opened): string | null {
  const to = behind(open);
  if (!to) return null;
  if (to.kind === "class") {
    const info = model.data.classInfo(to.classId);
    const title = (typeof info === "object" && info.title) || to.title;
    return `← Back to ${title || "the class"}`;
  }
  return `← Back to ${to.name || "the teacher"}`;
}

export function Sidebar({ model }: { model: SidebarModel }) {
  return (
    <ModelContext.Provider value={model}>
      <Mounted />
    </ModelContext.Provider>
  );
}

function Mounted() {
  const s = useSidebar();
  const icons = useStore(useModel().page.icons);
  if (!s.on || !s.open) return null;
  return (
    <IconsContext.Provider value={icons}>
      <NoteProvider key={s.open.n}>
        <Panel open={s.open} />
      </NoteProvider>
    </IconsContext.Provider>
  );
}

function Panel({ open }: { open: Opened }) {
  const model = useModel();
  useSidebar();
  const panel = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  useTooltips(panel, tip);
  useFocus(panel);

  const { student, view } = open;
  const profile =
    student && profileHrefFor(open.path, student.id, student.href);
  const details = model.data.details(student?.id ?? "");
  const email =
    student && typeof details === "object" ? details.student.email : "";

  const back = backText(model, open);
  return (
    <div
      ref={panel}
      className="tee-sb-panel"
      role="dialog"
      aria-label={student ? "Student details" : "Class details"}
      /* set by the view shown (a class, a teacher), and by nothing else:
         the top bar's buttons other than × give way only to a view */
      data-tee-view={view ? view.kind : undefined}
    >
      <div className="tee-sb-bar">
        <div className="tee-sb-barleft">
          {back ? (
            <button
              type="button"
              className="tee-sb-back"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                model.back();
              }}
            >
              {back}
            </button>
          ) : (
            <span className="tee-sb-bartitle">
              {BAR_TITLES[view?.kind ?? ""] ?? "Student details"}
            </span>
          )}
        </div>
        <div className="tee-sb-actions">
          {profile ? (
            <IconButton asChild className="tee-sb-profile">
              <a
                href={profile}
                aria-label="Open full profile"
                data-tee-tip="Open full profile"
              >
                <Glyph role="profile" />
              </a>
            </IconButton>
          ) : null}
          {student ? (
            <MessageButton
              user={{ id: student.id, name: student.name, email }}
            />
          ) : null}
          <IconButton
            type="button"
            className="tee-sb-close"
            aria-label="Close student sidebar"
            data-tee-tip="Close (Esc)"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              model.close();
            }}
          >
            <Glyph role="close" />
          </IconButton>
        </div>
      </div>
      <div className="tee-sb-scroll">
        <div className="tee-sb-root">
          {student && !view ? (
            <>
              <StudentHead who={student} />
              <div className="tee-sb-nowslot">
                <Part
                  name="Today's timetable"
                  fallback={(retry) => (
                    <NowFrame
                      kind="error"
                      head="Today"
                      main={<TimetableError onRetry={retry} />}
                    />
                  )}
                >
                  <TodayNow studentId={student.id} />
                </Part>
              </div>
            </>
          ) : null}
          {view?.kind === "staff" ? (
            <StaffView view={view} student={student} />
          ) : view ? (
            <ClassView view={view} studentId={student?.id ?? null} />
          ) : student ? (
            <StudentDetails who={student} n={open.n} />
          ) : null}
        </div>
      </div>
      <div className="tee-sb-tip" aria-hidden="true" ref={tip} />
    </div>
  );
}

/** Focus, once the panel has drawn what it was asked to: the close button
    on opening; Back (or the title) in a class; on the way back, the class
    it came from, in the tab that shows it (else All's). */
function useFocus(panel: RefObject<HTMLDivElement | null>) {
  const model = useModel();
  const { focus } = useSidebar();
  const done = useRef(0);
  useLayoutEffect(() => {
    const p = panel.current;
    if (!p || !focus || focus.n === done.current) return;
    const close = p.querySelector<HTMLElement>(".tee-sb-close");
    if (focus.to === "close") {
      done.current = focus.n;
      close?.focus();
      return;
    }
    const toView = () =>
      p
        .querySelector<HTMLElement>(
          ".tee-sb-back, .tee-sb-details .tee-sb-view-title",
        )
        ?.focus();
    if (focus.to === "view") {
      done.current = focus.n;
      toView();
      return;
    }
    if (focus.to === "staff") {
      /* back from a person: their name where they were opened from, else
         the view's Back or title, else × */
      done.current = focus.n;
      const name = [
        ...p.querySelectorAll<HTMLElement>(
          `[data-staff-id="${CSS.escape(focus.staffId)}"]`,
        ),
      ].find((el) => !el.closest("[hidden]"));
      if (name) name.focus();
      else if (p.querySelector(".tee-sb-view")) toView();
      else close?.focus();
      return;
    }
    const sel = `[data-class-id="${CSS.escape(focus.classId)}"]`;
    /* back to a person from one of their classes: that class in their list */
    const inView = p.querySelector<HTMLElement>(`.tee-sb-view ${sel}`);
    if (inView) {
      done.current = focus.n;
      inView.focus();
      return;
    }
    const shown = p.querySelector<HTMLElement>(
      `.tee-sb-tabpanel:not([hidden]) ${sel}`,
    );
    if (shown) {
      done.current = focus.n;
      shown.focus();
      return;
    }
    if (p.querySelector(`.tee-sb-classlink${sel}`)) {
      /* in All only: show All, and focus it once drawn */
      model.setTab("all");
      return;
    }
    done.current = focus.n;
    close?.focus();
  });
}
