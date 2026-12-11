/**
 * The student's week: this week's timetable, Monday to Sunday, from one
 * request (teeStudentWeek: the same slots as the day's, no marks). The
 * Timetable tab shows it under today's blocks, day by day; a class view
 * reads it for the room the class meets in and the times it meets this
 * week, so both show even when the class is not on today.
 *
 * Each part asks only while it is shown, and sits in its own error
 * boundary (Part, parts.tsx): a week Toddle refuses costs only the week.
 */
import { lmsName } from "@/lms/active";
import { now } from "@/toddle/clock";

import {
  type Week,
  blockOf,
  classRoomOf,
  classWeek,
  dayName,
  localDay,
  weekOf,
} from "./logic";
import type { Loaded } from "./data";
import { Row, Section, useModel, useSidebar } from "./parts";
import type { Slot } from "@/lms/data";

/** This week's timetable for a student, as far as it is known. */
function useWeek(studentId: string): Loaded<Week> {
  const model = useModel();
  const s = useSidebar();
  if (!s.page.year) return "loading";
  const { from, to } = weekOf(now());
  return model.data.week(studentId, from, to, s.page.year, s.page.v3);
}

/** Ask for the student's week ahead of the Timetable tab (a pointer
    resting on it): the one request the tab will make, now. */
export function warmWeek(
  model: ReturnType<typeof useModel>,
  page: { year: string | null; v3: boolean },
  studentId: string,
): void {
  if (!page.year) return;
  const { from, to } = weekOf(now());
  model.data.week(studentId, from, to, page.year, page.v3);
}

/** "This week", under today's blocks: each day with its blocks (block,
    time, class, room), today marked; a class opens from its name. */
export function WeekTimetable({ studentId }: { studentId: string }) {
  const week = useWeek(studentId);
  const today = localDay(now());
  const days = typeof week === "object" ? Object.keys(week).sort() : [];
  return (
    <Section title="This week" className="tee-sb-week">
      {week === "loading" ? (
        <div className="tee-sb-muted">Loading the week…</div>
      ) : week === "error" ? (
        <div className="tee-sb-muted tee-sb-week-error">
          {lmsName()} did not give this week&apos;s timetable.
        </div>
      ) : !days.length ? (
        <div className="tee-sb-muted">No classes this week.</div>
      ) : (
        <ol className="tee-sb-weekdays">
          {days.map((day) => (
            <li
              key={day}
              className="tee-sb-weekday"
              data-day={day}
              aria-current={day === today ? "date" : undefined}
            >
              <div className="tee-sb-weekday-name">
                {dayName(day)}
                {day === today ? (
                  <span className="tee-sb-badge tee-sb-weekday-today">
                    Today
                  </span>
                ) : null}
              </div>
              <ul className="tee-sb-weekslots">
                {(week as Week)[day]!.map((slot, i) => (
                  <WeekSlot key={slot.id + ":" + i} slot={slot} />
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function WeekSlot({ slot }: { slot: Slot }) {
  const model = useModel();
  const b = blockOf(slot);
  return (
    <li className="tee-sb-weekslot">
      <span className="tee-sb-muted tee-sb-weekslot-when">
        {[b.label, b.time].filter(Boolean).join(" · ") || "—"}
      </span>
      <span className="tee-sb-weekslot-what">
        {b.course ? (
          <button
            type="button"
            className="tee-sb-linkbtn tee-sb-weekslot-class"
            data-class-id={b.course.id}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              model.showClass({
                classId: b.course!.id,
                title: b.course!.title,
                block: null,
              });
            }}
          >
            {b.course.title || "Class"}
          </button>
        ) : (
          <span>—</span>
        )}
        {b.room ? (
          <span className="tee-sb-muted tee-sb-weekslot-room">
            {" · "}
            {b.room}
          </span>
        ) : null}
      </span>
    </li>
  );
}

/** A class view's Room row, from the week when today's timetable has no
    room for it (the class is not on today). */
export function WeekRoom({
  studentId,
  classId,
}: {
  studentId: string;
  classId: string;
}) {
  const week = useWeek(studentId);
  const room = classRoomOf(typeof week === "object" ? week : null, classId);
  return room ? <Row label="Room">{room}</Row> : null;
}

/** A class view's "Timetable": each time the class meets this week. */
export function ClassTimetable({
  studentId,
  classId,
}: {
  studentId: string;
  classId: string;
}) {
  const week = useWeek(studentId);
  const today = localDay(now());
  const list = classWeek(typeof week === "object" ? week : null, classId);
  return (
    <Section title="Timetable this week" className="tee-sb-classweek">
      {week === "loading" ? (
        <div className="tee-sb-muted">Loading the week…</div>
      ) : week === "error" ? (
        <div className="tee-sb-muted tee-sb-week-error">
          {lmsName()} did not give this week&apos;s timetable.
        </div>
      ) : !list.length ? (
        <div className="tee-sb-muted">Not on the timetable this week.</div>
      ) : (
        <ul className="tee-sb-weekslots">
          {list.map(({ day, block }, i) => (
            <li
              key={day + i}
              className="tee-sb-weekslot tee-sb-classmeet"
              aria-current={day === today ? "date" : undefined}
            >
              <span className="tee-sb-weekslot-day">
                {day === today ? "Today" : dayName(day)}
              </span>
              <span className="tee-sb-muted tee-sb-weekslot-when">
                {[block.label, block.time, block.room]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
