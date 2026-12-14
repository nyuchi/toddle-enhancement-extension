/**
 * The student: their photo beside their name, email, grade, age and
 * today's code; then the homeroom advisor, the school's fields, contacts,
 * flags and the classes (Today and All). From the shared roster, each
 * thing once.
 *
 * This is the panel's shell for a student: it never waits on today's
 * timetable or the flags. Those are components of their own, each in its
 * own slot (Part) with its own error boundary: TodayTimetable.tsx for the
 * day's code, the Now card and the Today tab, Flags.tsx for the flags.
 */
import { isFailed, notFound } from "./reason";
import { loaded } from "./data";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { now } from "@/toddle/clock";
import { Glyph } from "@/toddle/icons";
import {
  gradeLine,
  initials,
  mailtoHref,
  photoSrc,
  primaryOne,
  shownFields,
} from "./logic";
import { copyText, MAIL_NOTE_MS, watchMail } from "./mail";
import { type StudentSection } from "./model";
import {
  IconButton,
  MessageButton,
  Part,
  PersonRow,
  Row,
  Section,
  StaffLink,
  TabSet,
  useModel,
  useSidebar,
} from "./parts";
import { EmailAll, PrimaryGroup, WithGroup } from "./TeacherGroup";
import { TimetableError, TodayDaily, TodayPeriods } from "./TodayTimetable";
import { WeekTimetable, warmWeek } from "./WeekTimetable";
import type { Contact, Roster, Student } from "@/lms/data";
import { FlagsFailed, StudentFlags } from "./Flags";

export interface OpenStudent {
  id: string;
  name: string;
}

/** The photo and name, email, grade and age, and the day's code. */
export function StudentHead({ who }: { who: OpenStudent }) {
  const model = useModel();
  const { parts } = useSidebar();
  const details = model.data.details(who.id);
  const student = loaded(details) ? details.student : null;
  const sub = ["Student", gradeLine(student, now())]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="tee-sb-head">
      <Avatar photo={student?.photo ?? ""} name={who.name} />
      <div className="tee-sb-who">
        <div className="tee-sb-name" title={who.name}>
          {who.name}
        </div>
        {student?.email ? <HeaderEmail address={student.email} /> : null}
        <div className="tee-sb-sub">{sub}</div>
        {parts.timetable ? (
          <div className="tee-sb-dailyslot">
            <Part name="Today's attendance">
              <TodayDaily studentId={who.id} />
            </Part>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* How long "Copied" stays. */
const COPIED_MS = 2000;

/** The student's email, on its own line under their name: a click copies
    it (and says so), the envelope beside it writes to them. A long address
    is cut with an ellipsis, the whole of it on hover. */
export function HeaderEmail({
  address,
  extra = null,
}: {
  address: string;
  /* after the envelope: a staff member's message button */
  extra?: ReactNode;
}) {
  const href = mailtoHref(address);
  const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = (text: string, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    setNote(text);
    timer.current = setTimeout(() => setNote(""), ms);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <div className="tee-sb-hemail">
      <div className="tee-sb-hemail-line">
        <button
          type="button"
          className="tee-sb-hmail"
          title={address}
          aria-label={`Copy ${address}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            /* a person's click only: a script cannot write the clipboard */
            if (!e.nativeEvent.isTrusted) return;
            /* only a real address, trimmed: never other text from the page */
            if (!href) return;
            void copyText(address.trim(), e.currentTarget).then((ok) =>
              say(ok ? "Copied" : "Couldn't copy", COPIED_MS),
            );
          }}
        >
          {address}
        </button>
        {href ? (
          <IconButton asChild className="tee-sb-hmailto">
            <a
              href={href}
              aria-label={`Email ${address}`}
              data-tee-tip="Write an email"
              onClick={(e) =>
                watchMail(e, href, e.currentTarget, (t) => say(t, MAIL_NOTE_MS))
              }
            >
              <Glyph role="mail" />
            </a>
          </IconButton>
        ) : null}
        {extra}
      </div>
      {note ? (
        <div className="tee-sb-copied" role="status" aria-live="polite">
          {note}
        </div>
      ) : null}
    </div>
  );
}

/* The one photo: the student's (or the staff member's), large; their
   initials when there is none. Only an https address is ever loaded. */
export function Avatar({
  photo,
  name,
  who = "Student",
}: {
  photo: string;
  name: string;
  who?: string;
}) {
  const src = photoSrc(photo);
  return src ? (
    <img
      className="tee-sb-avatar"
      src={src}
      alt={name ? `Photo of ${name}` : `${who} photo`}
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

/** Everything under the header, for the student. */
export function StudentDetails({ who, n }: { who: OpenStudent; n: number }) {
  const model = useModel();
  useSidebar();
  const state = model.data.details(who.id);
  if (!loaded(state))
    return (
      <div className="tee-sb-details">
        <div className="tee-sb-muted">
          {isFailed(state)
            ? notFound("This student's details", state.failed)
            : "Loading details…"}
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
  const model = useModel();
  const student = roster.student;
  const accounts = student.familyAccounts;
  /* Four tabs instead of one long scroll (owner's request, 2 December
     2026): the student, their family, today's timetable, and their
     teachers (every class, each with its teachers). The header and the
     Now card stay above them. */
  return (
    <div className="tee-sb-details">
      <TabSet<StudentSection>
        /* the tab row names whose it is (a screen reader hears it on
           arriving at a tab) */
        label={`${who.name || "Student"}: sections`}
        idBase={`student-${who.id}`}
        kind="student"
        className="tee-sb-viewtabs"
        value={s.section.student}
        onChange={(v) => model.setSection({ student: v })}
        /* the Timetable tab's week, asked as a pointer rests on the tab */
        onIntent={(v) => {
          if (v === "timetable" && s.parts.timetable)
            warmWeek(model, s.page, who.id);
        }}
        tabs={[
          {
            id: "student" as const,
            label: "Student",
            icon: "student" as const,
            panel: (
              <>
                <Section title="Student">
                  {/* the school's Student Group and Room number, when it has them */}
                  {shownFields(s.page.labels, student.additional).map((f) => (
                    <Row key={f.label} label={f.label}>
                      {f.value}
                    </Row>
                  ))}
                  {/* the student's email: in the header, under their name */}
                  {student.studentId ? (
                    <Row label="Student ID">{student.studentId}</Row>
                  ) : null}
                  {student.enrolled ? (
                    <Row label="Enrolled">{student.enrolled}</Row>
                  ) : null}
                </Section>
                {/* the homeroom advisors: a list of people, so a section of
                    their own, heading above and the list full width (not a
                    label | value row, which pushed every advisor right).
                    It needs the academic year. */}
                <Homeroom id={who.id} />
                {/* the flags: their own component, afresh for every panel */}
                {s.parts.flags ? (
                  <Part
                    key={n}
                    name="Flags"
                    fallback={(retry) => <FlagsFailed onRetry={retry} />}
                  >
                    <StudentFlags who={who} />
                  </Part>
                ) : null}
              </>
            ),
          },
          s.parts.family && {
            id: "family" as const,
            label: "Family",
            icon: "family" as const,
            panel: (
              <>
                <Contacts who={who} student={student} />
                {accounts.length ? (
                  <Section title={`Family accounts (${accounts.length})`}>
                    {accounts.map((c, i) => (
                      <ContactRow key={`${c.id}:${i}`} contact={c} />
                    ))}
                    <EmailAll
                      people={accounts}
                      noun={["family account", "family accounts"]}
                      className="tee-sb-accounts-all"
                    />
                  </Section>
                ) : null}
              </>
            ),
          },
          s.parts.timetable && {
            id: "timetable" as const,
            label: "Timetable",
            icon: "timetable" as const,
            panelClass: "tee-sb-todayslot",
            panel: (
              <>
                <Part
                  name="Today's timetable"
                  fallback={(retry) => <TimetableError onRetry={retry} />}
                >
                  <TodayPeriods studentId={who.id} />
                </Part>
                {/* the week: asked of Toddle only once the tab is open */}
                {s.section.student === "timetable" ? (
                  <Part name="This week">
                    <WeekTimetable studentId={who.id} />
                  </Part>
                ) : null}
              </>
            ),
          },
          {
            id: "teachers" as const,
            label: "Teachers",
            icon: "teachers" as const,
            panelClass: "tee-sb-allclasses",
            panel: <AllTab roster={roster} />,
          },
        ].filter((t): t is Exclude<typeof t, false> => !!t)}
      />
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
    <Section
      title={
        list.length > 1
          ? `Homeroom advisors (${list.length})`
          : "Homeroom advisor"
      }
      className="tee-sb-homeroom"
    >
      <div className="tee-sb-advisors">
        {list.map((t) => (
          <PersonRow
            key={t.id}
            className="tee-sb-advisor"
            name={<StaffLink person={t} />}
            nameClass="tee-sb-advisor-name"
            sub={t.title}
            subClass="tee-sb-staff-title"
            email={t.email}
            message={<MessageButton user={t} />}
          />
        ))}
        <EmailAll
          people={list}
          noun={["homeroom advisor", "homeroom advisors"]}
          className="tee-sb-advisors-all"
        />
      </div>
    </Section>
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
      <EmailAll
        people={student.contacts}
        noun={["contact", "contacts"]}
        className="tee-sb-contacts-all"
      />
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

/* ---------- Classes: Today and All, as tabs ---------- */

/* All: every active class, each with its primary teacher and parent
   course; each opens the class view, the teacher's name opens them. At the
   top, the primary teachers of all of them, as one group. */
function AllTab({ roster }: { roster: Roster }) {
  const model = useModel();
  if (!roster.classes.length)
    return <div className="tee-sb-muted">No active classes.</div>;
  return (
    <>
      <PrimaryGroup
        scope="all"
        title="Primary teachers of all classes"
        classes={roster.classes}
      />
      <ul className="tee-sb-classlist">
        {roster.classes.map((c) => {
          const primary = primaryOne(c);
          return (
            <li className="tee-sb-class" key={c.id}>
              <WithGroup
                classId={c.id}
                title={c.title}
                scope="all"
                row={
                  <div className="tee-sb-rowbtn tee-sb-stretchrow">
                    <div className="tee-sb-rowmain">
                      <div className="tee-sb-class-title">
                        {/* stretched over the row: the class opens from
                            anywhere on it but the teacher's name */}
                        <button
                          type="button"
                          className="tee-sb-classlink tee-sb-stretch"
                          data-class-id={c.id}
                          data-tee-tip="Open this class: its teachers, their emails, the room"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            model.showClass({
                              classId: c.id,
                              title: c.title,
                              /* the dashboard line's block, if this is its
                                 class; the class view finds the block now
                                 on today's timetable itself */
                              block: model.dashBlock(c.id),
                            });
                          }}
                        >
                          {c.title || "Class"}
                        </button>
                      </div>
                      {primary || c.course ? (
                        <div
                          className="tee-sb-muted tee-sb-class-meta"
                          title={primary ? "Primary teacher" : undefined}
                        >
                          {primary ? <StaffLink person={primary} /> : null}
                          {primary && c.course ? " · " : null}
                          {c.course}
                        </div>
                      ) : null}
                    </div>
                  </div>
                }
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}
