/**
 * A teacher's class lists, in the sidebar's teacher view: their active
 * classes, and for each the students on it, with Email and Copy emails for
 * the whole class.
 *
 * Nothing is asked of Toddle until a teacher wants it: Show class lists
 * loads the classes (one request, teeStaffClasses), and opening a class
 * loads its students (one request each, teeClassStudents). Toddle answers
 * with what the signed-in teacher may see. Both queries are the
 * extension's own, read-only, and neither field is confirmed on Toddle:
 * if Toddle refuses one, this section says so and the rest of the panel is
 * as it was.
 *
 * Names and school emails only: no contacts, flags or grades. Nothing
 * leaves the browser except an email the teacher writes or addresses they
 * copy.
 */
import { Button } from "@/components/ui/button";
import { Glyph } from "@/toddle/icons";

import { counted } from "./logic";
import { Section, useModel, useSidebar } from "./parts";
import { EmailAll } from "./TeacherGroup";
import type { StaffClass } from "./types";

export function ClassLists({ staffId }: { staffId: string }) {
  const model = useModel();
  const { groups } = useSidebar();
  const key = `lists:${staffId}`;
  const shown = !!groups.open[key];
  return (
    <Section title="Class lists" className="tee-sb-classlists">
      {!shown ? (
        <Button
          type="button"
          variant="outline"
          size="toddle-sm"
          className="tee-sb-grpact tee-sb-lists-show"
          data-tee-tip="Their classes, and the students on each"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            model.setGroupOpen(key, true);
          }}
        >
          <Glyph role="people" />
          <span className="tee-sb-grpact-label">Show class lists</span>
        </Button>
      ) : (
        <Classes staffId={staffId} />
      )}
    </Section>
  );
}

function Classes({ staffId }: { staffId: string }) {
  const model = useModel();
  useSidebar();
  const list = model.data.staffClasses(staffId);
  if (list === "loading")
    return <div className="tee-sb-muted">Loading their classes…</div>;
  if (list === "error")
    return (
      <div className="tee-sb-muted tee-sb-lists-error">
        Toddle did not give their classes.
      </div>
    );
  if (!list.length)
    return <div className="tee-sb-muted">No active classes.</div>;
  return (
    <>
      <div className="tee-sb-muted tee-sb-lists-count">
        {counted(list.length, "class", "classes")}
      </div>
      <ul className="tee-sb-classlist tee-sb-lists">
        {list.map((c) => (
          <ClassList key={c.id} staffId={staffId} cls={c} />
        ))}
      </ul>
    </>
  );
}

/** One class: its title (which opens the class view), and its list,
    opened in place. */
function ClassList({ staffId, cls }: { staffId: string; cls: StaffClass }) {
  const model = useModel();
  const { groups } = useSidebar();
  const key = `list:${staffId}:${cls.id}`;
  const open = !!groups.open[key];
  const boxId = `tee-sb-list-${staffId.replace(/\W/g, "")}-${cls.id.replace(/\W/g, "")}`;
  return (
    <li className="tee-sb-listclass" data-class-id={cls.id}>
      <div className="tee-sb-classrow">
        <button
          type="button"
          className="tee-sb-rowbtn tee-sb-listlink"
          aria-controls={boxId}
          aria-expanded={open}
          data-tee-tip={open ? "Hide the class list" : "Show the class list"}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            model.setGroupOpen(key, !open);
          }}
        >
          <div className="tee-sb-rowmain">
            <div className="tee-sb-taught-title">{cls.title || "Class"}</div>
            {cls.course && cls.course !== cls.title ? (
              <div className="tee-sb-muted tee-sb-taught-meta">
                {cls.course}
              </div>
            ) : null}
          </div>
        </button>
        <button
          type="button"
          className="tee-sb-textbtn tee-sb-listopen"
          aria-label={`Open ${cls.title || "this class"}`}
          data-tee-tip="Open this class: its teachers, their emails, the room"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            model.showClass({
              classId: cls.id,
              title: cls.title,
              block: model.dashBlock(cls.id),
            });
          }}
        >
          Open
        </button>
      </div>
      <div className="tee-sb-grp tee-sb-listbox" id={boxId} hidden={!open}>
        {open ? <Students classId={cls.id} /> : null}
      </div>
    </li>
  );
}

function Students({ classId }: { classId: string }) {
  const model = useModel();
  useSidebar();
  const list = model.data.classStudents(classId);
  if (list === "loading")
    return (
      <div className="tee-sb-muted tee-sb-grpnote">Loading the students…</div>
    );
  if (list === "error")
    return (
      <div className="tee-sb-muted tee-sb-grpnote tee-sb-list-error">
        Toddle did not give this class&apos;s students.
      </div>
    );
  if (!list.length)
    return (
      <div className="tee-sb-muted tee-sb-grpnote">
        No students on this class.
      </div>
    );
  return (
    <>
      <div className="tee-sb-muted tee-sb-grpnote tee-sb-list-count">
        {counted(list.length, "student", "students")}
      </div>
      <ol className="tee-sb-studentlist">
        {list.map((s) => (
          <li className="tee-sb-liststudent" key={s.id}>
            <span className="tee-sb-grpname">{s.name || "Unnamed"}</span>
            <span className="tee-sb-muted tee-sb-grpmail">
              {s.email || "No email on file"}
            </span>
          </li>
        ))}
      </ol>
      <EmailAll
        people={list}
        noun={["student", "students"]}
        className="tee-sb-list-all"
      />
    </>
  );
}
