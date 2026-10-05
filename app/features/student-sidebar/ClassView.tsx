/**
 * A class (from the student, or a teacher's row on the dashboard): the
 * block it is in, the room and the parent course, then every teacher on
 * it, the primary teacher first and marked, each with their email and a
 * message button. Or, for a teacher with no class to show, their card.
 */
import { now } from "@/toddle/clock";
import { type ViewBlock, blockHeading, minutesOf, teacherList } from "./logic";
import { programmeOf, type View } from "./model";
import { Row, Section, TeacherCard, useModel, useSidebar } from "./parts";

/** A block from the dashboard's line has no room or timetabled teacher:
    today's timetable has them, for the slot of that class starting then. */
function filled(
  block: ViewBlock | null,
  classId: string,
  slots:
    | {
        course: { id: string } | null;
        start: number | null;
        room: string;
        teachers: ViewBlock["teachers"];
      }[]
    | null,
): ViewBlock | null {
  if (!block || block.room || !slots) return block;
  const hit = slots.find(
    (s) => s.course?.id === classId && s.start === block.start,
  );
  return hit ? { ...block, room: hit.room, teachers: hit.teachers } : block;
}

export function ClassView({
  view,
  studentId,
}: {
  view: Exclude<View, null>;
  studentId: string | null;
}) {
  const model = useModel();
  const s = useSidebar();
  const minutes = minutesOf(now());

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
  const day = studentId
    ? model.data.day(
        studentId,
        now(),
        s.page.year,
        programmeOf(window.location.pathname),
        s.page.v3,
      )
    : null;
  const block = filled(
    view.block,
    view.classId,
    day && typeof day === "object" ? day.slots : null,
  );
  const when = blockHeading(block, minutes);
  const heading = (
    <>
      <div className="tee-sb-view-title" tabIndex={-1}>
        {entry?.title || view.title || "Class"}
      </div>
      {when ? <div className="tee-sb-sub tee-sb-now">{when}</div> : null}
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

  const list = teacherList(entry, block?.teachers);
  /* what the header and the teachers do not already say: the room (from
     the timetable) and the parent course, when it has another name */
  const room = block?.room ?? "";
  return (
    <div className="tee-sb-details tee-sb-view">
      {heading}
      {room || entry.course ? (
        <Section title="Class">
          {room ? <Row label="Room">{room}</Row> : null}
          {entry.course ? (
            <Row label="Parent course">{entry.course}</Row>
          ) : null}
        </Section>
      ) : null}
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
