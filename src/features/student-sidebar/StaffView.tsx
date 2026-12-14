/**
 * A staff member, opened from their name anywhere in the panel (a class's
 * teachers, the Now card, a block on Today, the homeroom advisor), or from
 * Toddle's own avatar on the Attendance dashboard: their photo (only an
 * https address Toddle already gave us), name, email (a click copies it,
 * the envelope writes), Toddle's chat with them, their Display Title and
 * role. Opened from a student, also what they teach that student: the
 * student's classes they are on (Primary marked), each opening the class,
 * and today's blocks with them.
 *
 * Everything here is what the sidebar already loaded: no request of its
 * own, and no Toddle address for a staff profile (there is no confirmed
 * one). Today's blocks are today's timetable's own component, in its own
 * slot (Part), so the rest never waits on it or breaks with it.
 */
import { isFailed, notFound } from "./reason";
import { loaded } from "./data";
import { lmsName } from "@/lms/active";
import { Badge } from "@/components/ui/badge";

import {
  classesTaughtBy,
  mergePeople,
  messageTarget,
  staffRows,
} from "./logic";
import type { StaffSection, View } from "./model";
import {
  MessageButton,
  Part,
  Row,
  Section,
  TabSet,
  useModel,
  useSidebar,
} from "./parts";
import { ClassLists } from "./ClassLists";
import { Avatar, HeaderEmail } from "./StudentView";
import { StaffToday, TimetableError } from "./TodayTimetable";
import type { Person } from "@/lms/data";

type StaffViewOf = Extract<View, { kind: "staff" }>;

export function StaffView({
  view,
  student,
}: {
  view: StaffViewOf;
  student: { id: string; name: string } | null;
}) {
  const model = useModel();
  const { section, parts } = useSidebar();
  /* what was known where they were clicked, and what the sidebar has
     loaded about them since */
  /* and their own record, which fills what the click did not carry (a
     course's Staff members tab gives only an id and a name) */
  const profile = model.data.staffProfile(view.id);
  const own = profile && loaded(profile) ? profile : null;
  const known = [view.known, model.data.knownStaff(view.id), own].filter(
    (p): p is Person => !!p,
  );
  const person = mergePeople(known) ?? {
    id: view.id,
    name: view.name,
    email: "",
    title: "",
  };
  const name = person.name || view.name;
  return (
    <div className="tee-sb-details tee-sb-view tee-sb-staffview">
      <StaffHead
        person={{ ...person, name }}
        known={known.length > 0}
        loading={profile === "loading"}
      />
      {/* As the student view: who they are, then what they teach this
          student (opened from one), then their class lists, as tabs (the
          owner, 10 December 2026: "the student profile is the base") */}
      <TabSet<StaffSection>
        label={`${name || "Staff member"}: sections`}
        idBase={`staff-${view.id}`}
        kind="staff"
        className="tee-sb-viewtabs"
        value={
          (section.staff === "teaches" && !student) ||
          (section.staff === "lists" && !parts.classLists)
            ? "educator"
            : section.staff
        }
        onChange={(v) => model.setSection({ staff: v })}
        /* their classes, asked as a pointer rests on Class lists */
        onIntent={(v) => {
          if (v === "lists") model.data.staffClasses(view.id);
        }}
        tabs={[
          {
            id: "educator" as const,
            label: "Educator",
            icon: "student" as const,
            panel: (
              <Section title="Educator" className="tee-sb-staffcard">
                {staffRows(person).map((r) => (
                  <Row key={r.label} label={r.label}>
                    {r.value}
                  </Row>
                ))}
                {own?.subjects?.length ? (
                  <Row label="Subjects">{own.subjects.join(", ")}</Row>
                ) : null}
                {profile === "loading" ? (
                  <div className="tee-sb-muted">Loading…</div>
                ) : !staffRows(person).length && !own?.subjects?.length ? (
                  <div className="tee-sb-muted">
                    {lmsName()} gave no more about them.
                  </div>
                ) : null}
              </Section>
            ),
          },
          student && {
            id: "teaches" as const,
            label: "Teaches",
            icon: "teaches" as const,
            panel: <Teaches staffId={view.id} student={student} />,
          },
          parts.classLists && {
            id: "lists" as const,
            label: "Class lists",
            icon: "lists" as const,
            /* asked of Toddle only once the tab is open */
            panel:
              section.staff === "lists" ? (
                <ClassLists staffId={view.id} />
              ) : null,
          },
        ].filter((t): t is Exclude<typeof t, false | null> => !!t)}
      />
    </div>
  );
}

/** Photo | name, email (copy, write) and the message button, "Staff". */
function StaffHead({
  person,
  known,
  loading,
}: {
  person: Person;
  known: boolean;
  loading: boolean;
}) {
  const { page } = useSidebar();
  /* Toddle's chat with them; without it, the envelope beside the email
     already writes to them, so no second email button. Only for someone
     the sidebar itself loaded: a name a page script chose (an id the
     roster does not know) gets no Message beside it. */
  const chat = known && messageTarget(person, page.chat)?.kind === "toddle";
  const message = chat ? <MessageButton user={person} /> : null;
  return (
    <div className="tee-sb-head tee-sb-staffhead">
      <Avatar photo={person.photo ?? ""} name={person.name} who="Staff" />
      <div className="tee-sb-who">
        <div className="tee-sb-view-title" tabIndex={-1}>
          {person.name || "Staff member"}
        </div>
        {person.email ? (
          <HeaderEmail address={person.email} extra={message} />
        ) : (
          <>
            <div className="tee-sb-muted">
              {loading ? "Loading…" : "No email"}
            </div>
            {message ? (
              <div className="tee-sb-hemail-line">{message}</div>
            ) : null}
          </>
        )}
        {/* as a student's "Student · Grade 12" */}
        <div className="tee-sb-sub">
          {["Staff", person.title].filter(Boolean).join(" · ")}
        </div>
      </div>
    </div>
  );
}

/** "Teaches Alex Moyo": the student's classes this person is on, and
    today's blocks with them. */
function Teaches({
  staffId,
  student,
}: {
  staffId: string;
  student: { id: string; name: string };
}) {
  const model = useModel();
  const { parts } = useSidebar();
  const roster = model.data.details(student.id);
  const who = (loaded(roster) && roster.student.name) || student.name;
  const classes = loaded(roster)
    ? classesTaughtBy(roster.classes, staffId)
    : [];
  return (
    <Section title={`Teaches ${who}`} className="tee-sb-teaches">
      {roster === "loading" ? (
        <div className="tee-sb-muted">Loading the classes…</div>
      ) : isFailed(roster) ? (
        <div className="tee-sb-muted">
          {notFound("This student's classes", roster.failed)}
        </div>
      ) : classes.length ? (
        <ul className="tee-sb-classlist tee-sb-taughtlist">
          {classes.map((c) => (
            <li className="tee-sb-taught" key={c.id}>
              <button
                type="button"
                className="tee-sb-rowbtn tee-sb-taughtlink"
                data-class-id={c.id}
                data-tee-tip="Open this class: its teachers, their emails, the room"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  model.showClass({
                    classId: c.id,
                    title: c.title,
                    block: model.dashBlock(c.id),
                  });
                }}
              >
                <div className="tee-sb-rowmain">
                  <div className="tee-sb-taught-title">
                    {c.title || "Class"}
                    {c.primary ? (
                      <Badge variant="secondary" className="tee-sb-badge">
                        Primary
                      </Badge>
                    ) : null}
                  </div>
                  {c.course ? (
                    <div className="tee-sb-muted tee-sb-taught-meta">
                      {c.course}
                    </div>
                  ) : null}
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="tee-sb-muted">Not on any of their classes.</div>
      )}
      {parts.timetable ? (
        <>
          <div className="tee-sb-subheading">Today</div>
          <div className="tee-sb-staffdayslot">
            <Part
              name="Today's timetable"
              fallback={(retry) => <TimetableError onRetry={retry} />}
            >
              <StaffToday studentId={student.id} staffId={staffId} />
            </Part>
          </div>
        </>
      ) : null}
    </Section>
  );
}
