/**
 * Today's timetable, as a component of its own: the Now card, the Today
 * tab's periods and the group of their primary teachers at its top, the
 * day's own attendance code in the header, a class view's block and room,
 * and a staff member's blocks with the student. Each asks for the
 * student's day itself
 * (timetable.ts), only while it is shown, and draws every state in its own
 * place: loading, the day's periods, no classes today, no timetable,
 * couldn't load (with Retry). Nothing outside these components reads the
 * timetable, and each sits in its own error boundary (Part, parts.tsx), so
 * the panel around it never waits on it and never breaks with it.
 */
import { loaded } from "./data";
import { type Reason, notFound } from "./reason";
import { type ReactNode, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { log } from "@/lib/observability";
import { useStore } from "@/lib/store";
import { now } from "@/toddle/clock";

import {
  type TodayBlock,
  type ViewBlock,
  blockHeading,
  blocksTaughtBy,
  localDay,
  minutesOf,
  todayList,
} from "./logic";
import { programmeOf, slotTeachers } from "./model";
import {
  CodeChip,
  NoneChip,
  RoomLine,
  Row,
  SummaryLine,
  useModel,
  useSidebar,
} from "./parts";
import { PrimaryGroup, type Scope, WithGroup } from "./TeacherGroup";
import { type Today, classBlock, nowFrom } from "./timetable";
import type { Block } from "./types";

/* How long to wait for the academic year Toddle is showing (the page half
   reads it from Toddle's own requests) before saying the day couldn't be
   loaded. */
export const YEAR_WAIT_MS = 8000;

/** The student's day, as this component knows it, and a retry. */
function useToday(studentId: string): { today: Today; retry: () => void } {
  const model = useModel();
  /* the clock's tick and the page's context draw it again */
  const s = useSidebar();
  useStore(model.timetable.version);
  const ask = {
    studentId,
    date: localDay(now()),
    year: s.page.year,
    programme: programmeOf(model.path()),
    v3: s.page.v3,
  };
  const today = model.timetable.read(ask);
  const waited = useWaited(today.kind === "no-year", studentId);
  if (waited.out)
    return {
      today: { kind: "error", reason: "not-ready" },
      retry: () => {
        waited.again();
        model.refresh();
      },
    };
  return { today, retry: () => model.timetable.retry(ask) };
}

/* Waiting for the academic year: a moment, then an error with Retry. */
function useWaited(waiting: boolean, key: string) {
  const [out, setOut] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    setOut(false);
    if (!waiting) return;
    const t = setTimeout(() => {
      log.warn(
        "Couldn't load today's timetable: the academic year is not known",
        {
          module: "student-sidebar",
        },
      );
      setOut(true);
    }, YEAR_WAIT_MS);
    return () => clearTimeout(t);
  }, [waiting, key, round]);
  return { out: waiting && out, again: () => setRound((r) => r + 1) };
}

/* ---------- the states, drawn the same everywhere ---------- */

function Loading({ rows }: { rows: number }) {
  return (
    <div
      className="tee-sb-tt-loading"
      role="status"
      aria-label="Loading today's timetable"
    >
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="tee-sb-skel" />
      ))}
    </div>
  );
}

/** "Today's timetable not found: <why>", with Retry. With no reason it
    is the error boundary's fallback, when a timetable component itself
    fails: "Couldn't load timetable". */
export function TimetableError({
  reason,
  onRetry,
}: {
  reason?: Reason;
  onRetry: () => void;
}) {
  return (
    <div className="tee-sb-tt-error" role="alert">
      <span>
        {reason
          ? notFound("Today's timetable", reason)
          : "Couldn't load timetable"}
      </span>
      <Button
        type="button"
        variant="outline"
        size="toddle-sm"
        className="tee-sb-textbtn tee-sb-retry"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onRetry();
        }}
      >
        Retry
      </Button>
    </div>
  );
}

/** What a state without periods says, in plain words; null for a day. */
function wordsFor(kind: Today["kind"] | "none"): string | null {
  switch (kind) {
    case "none":
      return "No classes today";
    case "none-set":
      return "No timetable for this student";
    case "no-programme":
      return "Today's timetable isn't shown on this page";
    default:
      return null;
  }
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

/* ---------- the Now card ---------- */

/** The "Now" card under the photo: the mark for the block they are in,
    and where that is (block, class, the timetable's room, the timetabled
    teacher); or what the timetable says instead. */
export function TodayNow({ studentId }: { studentId: string }) {
  const model = useModel();
  const openSlot = useOpenSlot();
  const { today, retry } = useToday(studentId);
  const st = nowFrom(today, minutesOf(now()), model.dashNowBlock());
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
  const words = wordsFor(st.kind as Today["kind"] | "none");

  let main = null;
  let chip = null;
  if (st.kind === "loading" || st.kind === "no-year")
    main = <Loading rows={2} />;
  else if (st.kind === "error")
    main = <TimetableError reason={st.reason} onRetry={retry} />;
  else if (st.kind === "over")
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
    /* The class opens from anywhere on the card (its button is stretched
       over it); each teacher's name opens that teacher. */
    main = (
      <>
        <div
          className={cls ? "tee-sb-where tee-sb-stretchrow" : "tee-sb-where"}
        >
          <div className="tee-sb-where-block">
            {[block.label, block.time].filter(Boolean).join(" · ")}
          </div>
          {cls ? (
            <div className="tee-sb-where-class">
              <button
                type="button"
                className="tee-sb-where-open tee-sb-stretch"
                title="This class: its teachers, their emails, the room"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openSlot(block);
                }}
              >
                {cls.title || "Class"}
              </button>
            </div>
          ) : null}
          {block.room || teachers.length ? (
            <RoomLine
              room={block.room}
              people={teachers}
              className="tee-sb-muted tee-sb-room"
            />
          ) : null}
        </div>
        {/* before or between blocks: today's marks so far */}
        {st.kind === "next" && st.summary.length ? (
          <SummaryLine list={st.summary} />
        ) : null}
      </>
    );
  }
  return <NowFrame kind={st.kind} head={head} main={main} chip={chip} />;
}

/** The Now card's frame: status | what | code. */
export function NowFrame({
  kind,
  head,
  main,
  chip = null,
}: {
  kind: string;
  head: string;
  main: ReactNode;
  chip?: ReactNode;
}) {
  return (
    <div className={`tee-sb-nowcard tee-sb-now-${kind}`}>
      <div className="tee-sb-nowhead">{head}</div>
      <div className="tee-sb-nowmain">{main}</div>
      <div className="tee-sb-nowchip">{chip}</div>
    </div>
  );
}

/* ---------- the day's own code, in the header ---------- */

/** "Today" and the day's own (homeroom) attendance code, when it has one;
    nothing otherwise. */
export function TodayDaily({ studentId }: { studentId: string }) {
  const { today } = useToday(studentId);
  const daily = today.kind === "day" ? today.day.daily : null;
  if (!daily) return null;
  return (
    <>
      <span className="tee-sb-muted">Today</span>
      <CodeChip mark={daily} what="Daily attendance" />
    </>
  );
}

/* ---------- the Today tab ---------- */

/** Today's periods in time order, the current one marked, past ones
    muted; each opens its class, labelled with its block. */
export function TodayPeriods({ studentId }: { studentId: string }) {
  const openSlot = useOpenSlot();
  const { today, retry } = useToday(studentId);
  if (today.kind === "loading" || today.kind === "no-year")
    return <Loading rows={3} />;
  if (today.kind === "error")
    return <TimetableError reason={today.reason} onRetry={retry} />;
  const list =
    today.kind === "day" ? todayList(today.day, minutesOf(now())) : [];
  const words = wordsFor(
    today.kind === "day" ? (list.length ? "day" : "none") : today.kind,
  );
  if (words) return <div className="tee-sb-muted">{words}</div>;
  return (
    <>
      <TodayGroup studentId={studentId} list={list} />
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
    </>
  );
}

/** "Primary teachers of today's classes": one group, at the top of Today,
    of the primary teachers of the classes on today's timetable (the
    roster's primary teachers of each), each person once. Part of today's
    timetable: it lives in its slot and its error boundary. */
function TodayGroup({
  studentId,
  list,
}: {
  studentId: string;
  list: readonly Block[];
}) {
  const model = useModel();
  const roster = model.data.details(studentId);
  const ids: string[] = [];
  for (const b of list)
    if (b.course && !ids.includes(b.course.id)) ids.push(b.course.id);
  if (!ids.length) return null;
  /* each class as the roster has it; one it does not, asked for */
  const known = loaded(roster) ? roster.classes : [];
  const classes = ids.map(
    (id) => known.find((c) => c.id === id) ?? model.data.classInfo(id),
  );
  const waiting = classes.some((c) => c === "loading");
  return (
    <PrimaryGroup
      scope="today"
      title="Primary teachers of today's classes"
      classes={classes.filter((c) => loaded(c))}
      loading={waiting}
    />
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
          <div className="tee-sb-slot-class">
            {/* the class opens from anywhere on the row (its button is
                stretched over it); a teacher's name opens the teacher */}
            <button
              type="button"
              className="tee-sb-slotopen tee-sb-stretch"
              data-class-id={b.course.id}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpen();
              }}
            >
              {b.course.title || "Class"}
            </button>
          </div>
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
        <div
          className="tee-sb-slotbtn tee-sb-rowbtn tee-sb-stretchrow"
          data-slot={index}
        >
          {inner}
        </div>
      }
    />
  );
}

/* ---------- a staff member's blocks with the student today ---------- */

/** In a staff member's view, opened from a student: the student's blocks
    today that this person teaches (the timetable's own teachers for each),
    each opening its class in that block. */
export function StaffToday({
  studentId,
  staffId,
}: {
  studentId: string;
  staffId: string;
}) {
  const openSlot = useOpenSlot();
  const { today, retry } = useToday(studentId);
  if (today.kind === "loading" || today.kind === "no-year")
    return <Loading rows={1} />;
  if (today.kind === "error")
    return <TimetableError reason={today.reason} onRetry={retry} />;
  if (today.kind !== "day")
    return <div className="tee-sb-muted">{wordsFor(today.kind)}</div>;
  const blocks = blocksTaughtBy(today.day, staffId);
  if (!blocks.length)
    return <div className="tee-sb-muted">No blocks together today</div>;
  const minutes = minutesOf(now());
  return (
    <ul className="tee-sb-classlist tee-sb-staffblocks">
      {blocks.map((b, i) => {
        const when = blockHeading({ ...b, today: true }, minutes);
        const inner = (
          <div className="tee-sb-rowmain">
            <div className="tee-sb-taught-title">{b.course?.title || "—"}</div>
            <div className="tee-sb-muted tee-sb-taught-meta">
              {[when, b.room].filter(Boolean).join(" · ")}
            </div>
          </div>
        );
        return (
          <li className="tee-sb-taught" key={i}>
            {b.course ? (
              <button
                type="button"
                className="tee-sb-rowbtn tee-sb-taughtlink"
                data-class-id={b.course.id}
                data-tee-tip="Open this class, in this block"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openSlot(b);
                }}
              >
                {inner}
              </button>
            ) : (
              <div className="tee-sb-rowbtn">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- a class view's block and room ---------- */

/** The block line under a class's title: "Now · Block 3 · 11:30 – 12:50"
    (Now, Next or Today only for a block on today's timetable). */
export function WhenLine({ block }: { block: ViewBlock | null }) {
  const when = blockHeading(block, minutesOf(now()));
  return when ? <div className="tee-sb-sub tee-sb-now">{when}</div> : null;
}

/** The block a class view is about, with today's timetable when there is
    a student: the room for a dashboard line that had none, or the block
    they are in now for a class opened from the full list. */
function useClassBlock(
  studentId: string,
  classId: string,
  given: ViewBlock | null,
): ViewBlock | null {
  const { today } = useToday(studentId);
  return classBlock(
    given,
    classId,
    today.kind === "day" ? today.day : null,
    minutesOf(now()),
  );
}

export function ClassWhen({
  studentId,
  classId,
  given,
}: {
  studentId: string;
  classId: string;
  given: ViewBlock | null;
}) {
  return <WhenLine block={useClassBlock(studentId, classId, given)} />;
}

export function ClassRoom({
  studentId,
  classId,
  given,
  fallback = null,
}: {
  studentId: string;
  classId: string;
  given: ViewBlock | null;
  /* drawn when today's timetable has no room for the class (it is not
     on today): the week's room (WeekTimetable.tsx) */
  fallback?: ReactNode;
}) {
  const room = useClassBlock(studentId, classId, given)?.room;
  return room ? <Row label="Room">{room}</Row> : <>{fallback}</>;
}
