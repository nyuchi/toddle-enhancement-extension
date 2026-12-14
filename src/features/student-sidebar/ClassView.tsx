/**
 * A class (from the student, a staff member, or a teacher's row on the
 * dashboard): the block it is in; the room, the course, its subjects and
 * grades; then every teacher on it, the primary teacher first and marked,
 * each with their email and a message button, and their name opening them.
 *
 * What today's timetable adds (the block the student is in now, the room
 * a dashboard line leaves out) comes from its own components in slots of
 * their own (TodayTimetable.tsx): the class and its teachers never wait
 * on it. The subjects and grades come from a request of their own
 * (getCourseDetailsByIds), whose field names on Toddle are not confirmed: until
 * it answers, or if Toddle refuses it, their rows are simply not there.
 */
import { isFailed, notFound } from "./reason";
import { loaded } from "./data";
import { Students } from "./ClassLists";
import { teacherList } from "./logic";
import type { ClassSection, View } from "./model";
import {
  Part,
  Row,
  Section,
  StaffLink,
  TabSet,
  TeacherCard,
  useModel,
  useSidebar,
} from "./parts";
import { ClassRoom, ClassWhen, WhenLine } from "./TodayTimetable";
import { ClassTimetable, WeekRoom } from "./WeekTimetable";

type ClassViewOf = Extract<View, { kind: "class" }>;

export function ClassView({
  view,
  studentId: student,
}: {
  view: ClassViewOf;
  studentId: string | null;
}) {
  const model = useModel();
  const { parts, section } = useSidebar();
  /* the student's timetable (today's block and room, this week) only
     while the sidebar's Timetable part is on */
  const studentId = parts.timetable ? student : null;

  const info = model.data.classInfo(view.classId);
  const entry = loaded(info) ? info : null;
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
          {isFailed(info)
            ? notFound("This class", info.failed)
            : "Loading the class…"}
        </div>
      </div>
    );

  const list = teacherList(entry, given?.teachers);
  const course = entry.parentCourse || entry.course;
  /* what the header and the teachers do not already say: the room (from
     the timetable), the course (always, when it has one), its subjects and
     grades; the section goes unseen when it has none (sidebar.css) */
  /* the class's primary teacher, on the Class tab too: who to ask first */
  const primary = list.find((t) => t.primary);
  const classPanel = (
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
            fallback={<WeekRoom studentId={studentId} classId={view.classId} />}
          />
        </Part>
      ) : given?.room ? (
        <Row label="Room">{given.room}</Row>
      ) : null}
      {course ? <Row label="Course">{course}</Row> : null}
      {primary ? (
        <Row label="Primary teacher">
          <StaffLink person={primary} />
        </Row>
      ) : null}
      <Part name="Class details">
        <SubjectsAndGrades classId={view.classId} />
      </Part>
    </Section>
  );
  /* Class, Timetable (the student's week in this class, opened from a
     student), Teachers and Students (its class list), as tabs, as the
     student and staff views are: one section at a time, not one scroll */
  const tabs: {
    id: ClassSection;
    label: string;
    icon: "teaches" | "timetable" | "teachers" | "lists";
    panel: React.ReactNode;
  }[] = [{ id: "class", label: "Class", icon: "teaches", panel: classPanel }];
  if (studentId)
    tabs.push({
      id: "timetable",
      label: "Timetable",
      icon: "timetable",
      panel: (
        <Part name="This week">
          <ClassTimetable studentId={studentId} classId={view.classId} />
        </Part>
      ),
    });
  tabs.push({
    id: "teachers",
    label: `Teachers (${list.length})`,
    icon: "teachers",
    panel: (
      <Section title="Teachers">
        {list.length ? null : (
          <div className="tee-sb-muted">No teachers listed.</div>
        )}
        {list.map((t) => (
          <TeacherCard key={t.id} teacher={t} className="tee-sb-teacher" />
        ))}
      </Section>
    ),
  });
  if (parts.classLists)
    tabs.push({
      id: "students",
      label: "Students",
      icon: "lists",
      /* asked of Toddle only once the tab is open */
      panel:
        section.class === "students" ? (
          <Section title="Students" className="tee-sb-classlists">
            <Students classId={view.classId} />
          </Section>
        ) : null,
    });
  /* a tab this class does not have (no student, no class lists): Class */
  const value = tabs.some((t) => t.id === section.class)
    ? section.class
    : "class";
  return (
    <div className="tee-sb-details tee-sb-view">
      {heading}
      <TabSet<ClassSection>
        label={`${entry.title || view.title || "Class"}: sections`}
        idBase={`class-${view.classId}`}
        kind="class"
        className="tee-sb-viewtabs"
        value={value}
        onChange={(v) => model.setSection({ class: v })}
        onIntent={(v) => {
          if (v === "students") model.data.classStudents(view.classId);
        }}
        tabs={tabs}
      />
    </div>
  );
}

/** "Subject" and "Grade" rows (or "Subjects", "Grades" for several), from
    the class's own details; nothing while they load, nothing if Toddle
    refused them. */
function SubjectsAndGrades({ classId }: { classId: string }) {
  const model = useModel();
  const more = model.data.classDetails(classId);
  if (!loaded(more)) return null;
  const { subjects, grades } = more;
  return (
    <>
      {subjects.length ? (
        <Row label={subjects.length > 1 ? "Subjects" : "Subject"}>
          {subjects.join(", ")}
        </Row>
      ) : null}
      {grades.length ? (
        <Row label={grades.length > 1 ? "Grades" : "Grade"}>
          {grades.join(", ")}
        </Row>
      ) : null}
    </>
  );
}
