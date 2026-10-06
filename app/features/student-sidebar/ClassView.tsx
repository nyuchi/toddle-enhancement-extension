/**
 * A class (from the student, or a teacher's row on the dashboard): the
 * block it is in, the room and the parent course, then every teacher on
 * it, the primary teacher first and marked, each with their email and a
 * message button. Or, for a teacher with no class to show, their card.
 *
 * What today's timetable adds (the block the student is in now, the room
 * a dashboard line leaves out) comes from its own components in slots of
 * their own (TodayTimetable.tsx): the class and its teachers never wait
 * on it.
 */
import { teacherList } from "./logic";
import type { View } from "./model";
import { Part, Row, Section, TeacherCard, useModel, useSidebar } from "./parts";
import { ClassRoom, ClassWhen, WhenLine } from "./TodayTimetable";

export function ClassView({
  view,
  studentId,
}: {
  view: Exclude<View, null>;
  studentId: string | null;
}) {
  const model = useModel();
  useSidebar();

  if (view.kind === "staff") {
    const person = model.data.knownStaff(view.id) ?? {
      id: view.id,
      name: view.name,
      email: "",
      title: "",
    };
    return (
      <div className="tee-sb-details tee-sb-view">
        <div className="tee-sb-view-title" tabIndex={-1}>
          {view.name}
        </div>
        <div className="tee-sb-sub">Staff</div>
        <Section title="Contact">
          <TeacherCard teacher={person} className="tee-sb-card" />
        </Section>
      </div>
    );
  }

  const info = model.data.classInfo(view.classId);
  const entry = typeof info === "object" ? info : null;
  const given = view.block;
  const heading = (
    <>
      <div className="tee-sb-view-title" tabIndex={-1}>
        {entry?.title || view.title || "Class"}
      </div>
      {studentId ? (
        <Part name="Today's timetable" fallback={<WhenLine block={given} />}>
          <ClassWhen
            studentId={studentId}
            classId={view.classId}
            given={given}
          />
        </Part>
      ) : (
        <WhenLine block={given} />
      )}
    </>
  );
  if (!entry)
    return (
      <div className="tee-sb-details tee-sb-view">
        {heading}
        <div className="tee-sb-muted">
          {info === "error"
            ? "Could not load this class."
            : "Loading the class…"}
        </div>
      </div>
    );

  const list = teacherList(entry, given?.teachers);
  /* what the header and the teachers do not already say: the room (from
     the timetable) and the parent course, when it has another name; the
     section goes unseen when it has neither (sidebar.css) */
  return (
    <div className="tee-sb-details tee-sb-view">
      {heading}
      <Section title="Class" className="tee-sb-classinfo">
        {studentId ? (
          <Part
            name="Today's timetable"
            fallback={given?.room ? <Row label="Room">{given.room}</Row> : null}
          >
            <ClassRoom
              studentId={studentId}
              classId={view.classId}
              given={given}
            />
          </Part>
        ) : given?.room ? (
          <Row label="Room">{given.room}</Row>
        ) : null}
        {entry.course ? <Row label="Parent course">{entry.course}</Row> : null}
      </Section>
      <Section title={`Teachers (${list.length})`}>
        {list.length ? null : (
          <div className="tee-sb-muted">No teachers listed.</div>
        )}
        {list.map((t) => (
          <TeacherCard key={t.id} teacher={t} className="tee-sb-teacher" />
        ))}
      </Section>
    </div>
  );
}
