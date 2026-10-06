/**
 * The student: their photo beside their name, grade, age and today's code;
 * the Now card; then the homeroom advisor, the school's fields, contacts,
 * flags (behind the eye while flags are hidden) and the classes (Today and
 * All). From the shared roster, each thing once.
 */
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { now } from "@/toddle/clock";
import { Glyph } from "@/toddle/icons";
import {
  type TodayBlock,
  gradeLine,
  initials,
  minutesOf,
  photoSrc,
  primaryOne,
  shownFields,
  todayList,
} from "./logic";
import { programmeOf, slotTeachers, type Tab } from "./model";
import {
  CodeChip,
  MailLink,
  MessageButton,
  NoneChip,
  PersonRow,
  RoomLine,
  Row,
  Section,
  SummaryLine,
  useModel,
  useSidebar,
} from "./parts";
import { type Scope, WithGroup } from "./TeacherGroup";
import type { Block, Contact, Day, Flag, Roster, Student } from "./types";

export interface OpenStudent {
  id: string;
  name: string;
}

/** The photo and name, grade and age, and the day's code. */
export function StudentHead({ who }: { who: OpenStudent }) {
  const model = useModel();
  useSidebar();
  const details = model.data.details(who.id);
  const student = typeof details === "object" ? details.student : null;
  const sub = ["Student", gradeLine(student, now())]
    .filter(Boolean)
    .join(" · ");
  const day = useDay(who.id);
  const daily = day && typeof day === "object" ? day.daily : null;
  return (
    <div className="tee-sb-head">
      <Avatar photo={student?.photo ?? ""} name={who.name} />
      <div className="tee-sb-who">
        <div className="tee-sb-name" title={who.name}>
          {who.name}
        </div>
        <div className="tee-sb-sub">{sub}</div>
        <div className="tee-sb-dailyslot">
          {daily ? (
            <>
              <span className="tee-sb-muted">Today</span>
              <CodeChip mark={daily} what="Daily attendance" />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* The one photo: the student's, large; their initials when there is none. */
function Avatar({ photo, name }: { photo: string; name: string }) {
  const src = photoSrc(photo);
  return src ? (
    <img
      className="tee-sb-avatar"
      src={src}
      alt={name ? `Photo of ${name}` : "Student photo"}
      referrerPolicy="no-referrer"
      data-photo={src}
    />
  ) : (
    <div
      className="tee-sb-avatar tee-sb-initials"
      aria-hidden="true"
      data-photo=""
    >
      {initials(name)}
    </div>
  );
}

/** The student's day, as the sidebar can know it: null when it cannot be
    asked yet (the academic year is not known), else loading, error or the
    day. */
function useDay(id: string): Day | "loading" | "error" | null {
  const model = useModel();
  const s = useSidebar();
  return model.data.day(
    id,
    now(),
    s.page.year,
    programmeOf(window.location.pathname),
    s.page.v3,
  );
}

/** Open a class from a block on today's timetable, in that block. */
function useOpenSlot() {
  const model = useModel();
  return (b: Block) => {
    if (!b.course) return;
    model.showClass({
      classId: b.course.id,
      title: b.course.title,
      block: {
        label: b.label,
        time: b.time,
        start: b.start,
        end: b.end,
        room: b.room,
        teachers: b.teachers,
        today: true,
      },
    });
  };
}

/** The "Now" card under the photo: the mark for the block they are in,
    and where that is (block, class, the timetable's room, the timetabled
    teacher). */
export function NowCard() {
  const model = useModel();
  useSidebar();
  const openSlot = useOpenSlot();
  const st = model.nowState();
  const block = "block" in st ? st.block : null;
  const cls = block?.course ?? null;
  const teachers =
    block && st.kind === "now"
      ? slotTeachers(model.data, block, !!st.fromDashboard)
      : [];
  const head =
    { now: "Now", next: "Next", over: "School day over" }[
      st.kind as "now" | "next" | "over"
    ] ?? "Today";
  const words = {
    none: "No classes today",
    unknown: "Timetable not available",
    loading: "Loading today…",
  }[st.kind as "none" | "unknown" | "loading"];

  let main = null;
  let chip = null;
  if (st.kind === "over")
    main = st.summary.length ? (
      <SummaryLine list={st.summary} />
    ) : (
      <div className="tee-sb-muted tee-sb-summary">
        No attendance marked today
      </div>
    );
  else if (words) main = <div className="tee-sb-nowline">{words}</div>;
  else if (block) {
    if (st.kind === "now")
      chip = block.mark ? (
        <CodeChip mark={block.mark} what="Attendance for this block" />
      ) : (
        <NoneChip label="Not marked yet" />
      );
    const inner = (
      <>
        <div className="tee-sb-where-block">
          {[block.label, block.time].filter(Boolean).join(" · ")}
        </div>
        {cls ? <div className="tee-sb-where-class">{cls.title}</div> : null}
        {block.room || teachers.length ? (
          <RoomLine
            room={block.room}
            people={teachers}
            className="tee-sb-muted tee-sb-room"
          />
        ) : null}
      </>
    );
    main = (
      <>
        {cls ? (
          <button
            type="button"
            className="tee-sb-where"
            title="This class: its teachers, their emails, the room"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openSlot(block);
            }}
          >
            {inner}
          </button>
        ) : (
          <div className="tee-sb-where">{inner}</div>
        )}
        {/* before or between blocks: today's marks so far */}
        {st.kind === "next" && st.summary.length ? (
          <SummaryLine list={st.summary} />
        ) : null}
      </>
    );
  }
  return (
    <div className={`tee-sb-nowcard tee-sb-now-${st.kind}`}>
      <div className="tee-sb-nowhead">{head}</div>
      <div className="tee-sb-nowmain">{main}</div>
      <div className="tee-sb-nowchip">{chip}</div>
    </div>
  );
}

/** Everything under the header, for the student. */
export function StudentDetails({ who, n }: { who: OpenStudent; n: number }) {
  const model = useModel();
  useSidebar();
  const state = model.data.details(who.id);
  if (state === "loading" || state === "error")
    return (
      <div className="tee-sb-details">
        <div className="tee-sb-muted">
          {state === "loading"
            ? "Loading details…"
            : "Could not load this student's details."}
        </div>
      </div>
    );
  return <Details who={who} roster={state} n={n} />;
}

function Details({
  who,
  roster,
  n,
}: {
  who: OpenStudent;
  roster: Roster;
  n: number;
}) {
  const s = useSidebar();
  const student = roster.student;
  const accounts = student.familyAccounts;
  return (
    <div className="tee-sb-details">
      <Section title="Student">
        {/* the homeroom advisor: it needs the academic year */}
        <div className="tee-sb-homeroomslot">
          <Homeroom id={who.id} />
        </div>
        {/* the school's Student Group and Room number, when it has them */}
        {shownFields(s.page.labels, student.additional).map((f) => (
          <Row key={f.label} label={f.label}>
            {f.value}
          </Row>
        ))}
        {student.email ? (
          <Row label="Email">
            <MailLink address={student.email} />
          </Row>
        ) : null}
        {student.studentId ? (
          <Row label="Student ID">{student.studentId}</Row>
        ) : null}
        {student.enrolled ? (
          <Row label="Enrolled">{student.enrolled}</Row>
        ) : null}
      </Section>
      <Contacts who={who} student={student} />
      {/* flags, asked for only when shown; afresh for every panel */}
      <Flags key={n} id={who.id} />
      {accounts.length ? (
        <Section title={`Family accounts (${accounts.length})`}>
          {accounts.map((c, i) => (
            <ContactRow key={`${c.id}:${i}`} contact={c} />
          ))}
        </Section>
      ) : null}
      <ClassTabs who={who} roster={roster} />
    </div>
  );
}

/* "Homeroom advisor": name, email and message button for each; nothing
   when there is none, or the academic year is not known yet. */
function Homeroom({ id }: { id: string }) {
  const model = useModel();
  const { page } = useSidebar();
  if (!page.year) return null;
  const list = model.data.homeroom(id, page.year);
  if (!Array.isArray(list) || !list.length) return null;
  return (
    <Row label={list.length > 1 ? "Homeroom advisors" : "Homeroom advisor"}>
      <div className="tee-sb-advisors">
        {list.map((t) => (
          <PersonRow
            key={t.id}
            className="tee-sb-advisor"
            name={t.name}
            nameClass="tee-sb-advisor-name"
            sub={t.title}
            subClass="tee-sb-staff-title"
            email={t.email}
            message={<MessageButton user={t} />}
          />
        ))}
      </div>
    </Row>
  );
}

/* Contacts (the profile's contact information): relationship, phones,
   email. The family channel's message button by the heading, in words: it
   is the student's whole family channel, not one person. A contact's own
   beside their name, when they have a family account. */
function Contacts({ who, student }: { who: OpenStudent; student: Student }) {
  return (
    <Section
      title={`Contacts (${student.contacts.length})`}
      heading={
        <MessageButton
          user={{ id: who.id, name: who.name || student.name, family: true }}
          words="Message the family"
        />
      }
    >
      {student.contacts.length ? null : (
        <div className="tee-sb-muted">None listed.</div>
      )}
      {student.contacts.map((c, i) => (
        <ContactRow key={`${c.id}:${i}`} contact={c} />
      ))}
    </Section>
  );
}

function ContactRow({ contact: c }: { contact: Contact }) {
  return (
    <PersonRow
      className="tee-sb-contact"
      name={c.name}
      nameClass="tee-sb-contact-name"
      sub={c.relationship}
      subClass="tee-sb-relationship"
      phones={c.phones}
      email={c.email}
      none={c.phones.length ? "" : "No email"}
      message={
        c.accountId ? (
          <MessageButton
            user={{ id: c.accountId, name: c.name, email: c.email }}
          />
        ) : null
      }
    />
  );
}

/* The open student's flags: asked for only when shown (the eye, or flags
   shown everywhere); kept only while the panel is open. The eye is there
   only while flags are hidden everywhere, and reveals them here only. */
function Flags({ id }: { id: string }) {
  const model = useModel();
  const { flagsHidden } = useSidebar();
  const [revealed, setRevealed] = useState(false);
  const [list, setList] = useState<Flag[] | "loading" | "error" | null>(null);
  const hidden = flagsHidden && !revealed;
  useEffect(() => {
    if (hidden || list !== null) return;
    setList("loading");
    model.data.flags(id).then(
      (l) => setList(l),
      () => setList("error"),
    );
  }, [hidden, list, id, model]);
  return (
    <Section title="Flags" className="tee-sb-flagsection">
      {flagsHidden ? (
        <Button
          type="button"
          variant="outline"
          size="toddle"
          className="tee-sb-flags"
          data-tee-tip={
            hidden
              ? "Show this student's flags here only — they stay hidden everywhere else"
              : "Hide this student's flags again"
          }
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setRevealed((r) => !r);
          }}
        >
          <Glyph role={hidden ? "eye" : "eyeOff"} />
          <span>{hidden ? "Show flags" : "Hide flags"}</span>
        </Button>
      ) : null}
      {hidden ? null : (
        <div className="tee-sb-flaglist">
          {list === null || list === "loading" ? (
            <div className="tee-sb-muted">Loading flags…</div>
          ) : list === "error" ? (
            <div className="tee-sb-muted">Could not load the flags.</div>
          ) : !list.length ? (
            <div className="tee-sb-muted">No flags</div>
          ) : (
            list.map((f) => (
              <div className="tee-sb-flag" key={f.id}>
                <div className="tee-sb-flag-title">
                  {f.type ? (
                    <Badge variant="secondary" className="tee-sb-badge">
                      {f.type}
                    </Badge>
                  ) : null}
                  <span>{f.title || "—"}</span>
                </div>
                {f.description ? (
                  <div className="tee-sb-muted">{f.description}</div>
                ) : null}
              </div>
            ))
          )}
        </div>
      )}
    </Section>
  );
}

/* ---------- Classes: Today and All, as tabs ---------- */

const TABS: [Tab, string][] = [
  ["today", "Today"],
  ["all", "All"],
];

function ClassTabs({ who, roster }: { who: OpenStudent; roster: Roster }) {
  const model = useModel();
  const { tab } = useSidebar();
  const uid = `${who.id}-${roster.classes.length}`;
  const choose = (which: Tab, focus: boolean, list: HTMLElement | null) => {
    model.setTab(which);
    if (focus)
      list
        ?.querySelector<HTMLElement>(`[role=tab][data-tab="${which}"]`)
        ?.focus();
  };
  return (
    <div className="tee-sb-section tee-sb-classes">
      <div className="tee-sb-heading">Classes</div>
      <div className="tee-sb-tabs" role="tablist" aria-label="Classes">
        {TABS.map(([which, label]) => (
          <button
            key={which}
            type="button"
            className="tee-sb-tab"
            id={`tee-sb-tab-${which}-${uid}`}
            role="tab"
            data-tab={which}
            aria-controls={`tee-sb-panel-${which}-${uid}`}
            aria-selected={tab === which}
            tabIndex={tab === which ? 0 : -1}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              choose(which, false, null);
            }}
            onKeyDown={(e) => {
              const k = e.key;
              if (
                k !== "ArrowLeft" &&
                k !== "ArrowRight" &&
                k !== "Home" &&
                k !== "End"
              )
                return;
              e.preventDefault();
              const next: Tab =
                k === "Home"
                  ? "today"
                  : k === "End"
                    ? "all"
                    : which === "today"
                      ? "all"
                      : "today";
              choose(next, true, e.currentTarget.parentElement);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="tee-sb-tabpanel tee-sb-todayslot"
        role="tabpanel"
        data-tab="today"
        id={`tee-sb-panel-today-${uid}`}
        aria-labelledby={`tee-sb-tab-today-${uid}`}
        hidden={tab !== "today"}
      >
        <TodayTab id={who.id} />
      </div>
      <div
        className="tee-sb-allclasses tee-sb-tabpanel"
        role="tabpanel"
        data-tab="all"
        id={`tee-sb-panel-all-${uid}`}
        aria-labelledby={`tee-sb-tab-all-${uid}`}
        hidden={tab !== "all"}
      >
        <AllTab roster={roster} />
      </div>
    </div>
  );
}

/* Today: today's slots in time order, the current one marked, past ones
   muted; each opens its class, labelled with its block. */
function TodayTab({ id }: { id: string }) {
  const d = useDay(id);
  const openSlot = useOpenSlot();
  const list =
    d && typeof d === "object" ? todayList(d, minutesOf(now())) : null;
  if (!list)
    return (
      <div className="tee-sb-muted">
        {d === "loading"
          ? "Loading today…"
          : "Today's timetable is not available here yet."}
      </div>
    );
  if (!list.length) return <div className="tee-sb-muted">No classes today</div>;
  return (
    <ol className="tee-sb-today">
      {list.map((b, i) => (
        <li
          key={i}
          className={`tee-sb-slot tee-sb-slot-${b.when}`}
          aria-current={b.when === "now" ? "time" : undefined}
        >
          <TodayRow block={b} index={i} onOpen={() => openSlot(b)} />
        </li>
      ))}
    </ol>
  );
}

function TodayRow({
  block: b,
  index,
  onOpen,
}: {
  block: TodayBlock;
  index: number;
  onOpen: () => void;
}) {
  const inner = (
    <>
      <div className="tee-sb-slot-main tee-sb-rowmain">
        <div className="tee-sb-slot-when tee-sb-muted">
          <span className="tee-sb-slot-block">{b.label || "—"}</span>
          {b.time ? (
            <>
              {" · "}
              <span className="tee-sb-slot-time">{b.time}</span>
            </>
          ) : null}
        </div>
        {b.course ? (
          <div className="tee-sb-slot-class">{b.course.title}</div>
        ) : null}
        {b.room || b.teachers.length ? (
          <RoomLine
            room={b.room}
            people={b.teachers}
            className="tee-sb-muted tee-sb-slot-more"
          />
        ) : null}
      </div>
      {/* the period's code, far right: its mark; "–" once the period has
          begun with none; nothing for one still to come */}
      {b.mark ? (
        <CodeChip mark={b.mark} what="Attendance" />
      ) : b.when !== "later" ? (
        <NoneChip label="Not marked" />
      ) : null}
    </>
  );
  if (!b.course)
    return (
      <div className="tee-sb-slotbtn tee-sb-rowbtn" data-slot={index}>
        {inner}
      </div>
    );
  return (
    <WithGroup
      classId={b.course.id}
      title={b.course.title}
      scope={`today${index}` satisfies Scope}
      row={
        <button
          type="button"
          className="tee-sb-slotbtn tee-sb-rowbtn"
          data-slot={index}
          data-class-id={b.course.id}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onOpen();
          }}
        >
          {inner}
        </button>
      }
    />
  );
}

/* All: every active class, each with its primary teacher and parent
   course; each opens the class view. */
function AllTab({ roster }: { roster: Roster }) {
  const model = useModel();
  if (!roster.classes.length)
    return <div className="tee-sb-muted">No active classes.</div>;
  return (
    <ul className="tee-sb-classlist">
      {roster.classes.map((c) => {
        const primary = primaryOne(c)?.name ?? "";
        const meta = [primary, c.course].filter(Boolean).join(" · ");
        return (
          <li className="tee-sb-class" key={c.id}>
            <WithGroup
              classId={c.id}
              title={c.title}
              scope="all"
              row={
                <button
                  type="button"
                  className="tee-sb-classlink tee-sb-rowbtn"
                  data-class-id={c.id}
                  data-tee-tip="Open this class: its teachers, their emails, the room"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    model.showClass({
                      classId: c.id,
                      title: c.title,
                      block: model.blockFor(c.id),
                    });
                  }}
                >
                  <div className="tee-sb-rowmain">
                    <div className="tee-sb-class-title">{c.title}</div>
                    {meta ? (
                      <div
                        className="tee-sb-muted tee-sb-class-meta"
                        title={primary ? "Primary teacher" : undefined}
                      >
                        {meta}
                      </div>
                    ) : null}
                  </div>
                </button>
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
