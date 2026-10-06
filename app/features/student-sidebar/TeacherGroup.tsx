/**
 * A class's teachers, as a group: beside every class in the student's
 * Classes (Today and All), an icon opens the class's teachers in place,
 * each with a checkbox, all ticked to begin with. Email writes one email to
 * everyone ticked; Copy emails puts their addresses on the clipboard.
 *
 * Email only: Toddle's chat opens one person at a time and has no group to
 * open, so the group offers no Message, and sends nothing to Toddle's chat.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

import { Glyph } from "@/toddle/icons";
import { counted, groupActions, mailtoHref, teacherList } from "./logic";
import { copyText, MAIL_NOTE_MS, watchMail } from "./mail";
import { IconButton, useModel, useSidebar } from "./parts";
import { Badge } from "@/components/ui/badge";

/** Where a group is: the All tab, or one Today slot by its position (a
    double period lists one class twice; each row gets its own group). */
export type Scope = "all" | `today${number}`;

/** A class row with its teachers icon beside it, and the group beneath.
    `row` is the row's own button (it opens the class). */
export function WithGroup({
  row,
  classId,
  title,
  scope,
}: {
  row: ReactNode;
  classId: string;
  title: string;
  scope: Scope;
}) {
  const model = useModel();
  const { groups } = useSidebar();
  const key = `${scope}:${classId}`;
  const open = !!groups.open[key];
  const boxId = `tee-sb-grp-${scope}-${classId.replace(/[^\w-]/g, "")}`;
  return (
    <>
      <div className="tee-sb-classrow">
        {row}
        <IconButton
          type="button"
          className="tee-sb-grpbtn"
          aria-label={`Teachers of ${title || "this class"}`}
          data-tee-tip="Teachers: email them or copy their addresses"
          aria-controls={boxId}
          aria-expanded={open}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            model.setGroupOpen(key, !open);
          }}
        >
          <Glyph role="people" />
        </IconButton>
      </div>
      <div
        className="tee-sb-grp"
        id={boxId}
        data-tee-group={classId}
        hidden={!open}
      >
        {open ? <GroupBox classId={classId} groupKey={key} /> : null}
      </div>
    </>
  );
}

function GroupBox({
  classId,
  groupKey,
}: {
  classId: string;
  /** scope and class: the ticks are this group's own */
  groupKey: string;
}) {
  const model = useModel();
  const { groups } = useSidebar();
  const info = model.data.classInfo(classId);
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const flashFor = (text: string, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    setFlash(text);
    timer.current = setTimeout(() => setFlash(null), ms);
  };

  if (info === "loading" || info === "error")
    return (
      <div className="tee-sb-muted tee-sb-grpnote">
        {info === "loading"
          ? "Loading the teachers…"
          : "This class's teachers could not be loaded."}
      </div>
    );
  const teachers = teacherList(info);
  if (!teachers.length)
    return (
      <div className="tee-sb-muted tee-sb-grpnote">
        No teachers are listed for this class.
      </div>
    );

  const off = groups.off[groupKey] ?? {};
  const picked = teachers.filter((t) => !off[t.id]);
  const now = groupActions(picked);
  const n = now.emails.length;
  const why = picked.length
    ? "None of the ticked teachers has an email"
    : "Tick at least one teacher";
  let status = `${counted(now.count, "teacher", "teachers")} ticked`;
  if (now.missing)
    status += ` · ${counted(now.missing, "has no email", "have no email")}`;

  return (
    <>
      <ul className="tee-sb-grplist">
        {teachers.map((t) => (
          <li className="tee-sb-grpitem" key={t.id}>
            <label className="tee-sb-grppick">
              <input
                type="checkbox"
                className="tee-sb-grpcheck"
                checked={!off[t.id]}
                onChange={(e) =>
                  model.setTicked(groupKey, t.id, e.currentTarget.checked)
                }
              />
              <span className="tee-sb-grpwho">
                <span className="tee-sb-grpline">
                  <span className="tee-sb-grpname">{t.name || "Unnamed"}</span>
                  {t.primary ? (
                    <Badge variant="secondary" className="tee-sb-badge">
                      Primary
                    </Badge>
                  ) : null}
                </span>
                <span className="tee-sb-muted tee-sb-grpmail">
                  {mailtoHref(t.email) ? t.email.trim() : "No email on file"}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="tee-sb-grpbar">
        {/* Email is a real link (right-click copies it, middle-click works);
            Copy is a button. Without an address both stay reachable, so
            their tooltips can say why they are off. */}
        <Button
          asChild
          variant="outline"
          size="toddle-sm"
          className="tee-sb-grpact tee-sb-grp-mail"
        >
          <a
            href={n ? now.mailto : undefined}
            tabIndex={0}
            aria-disabled={n ? "false" : "true"}
            data-tee-tip={
              n ? `Email ${counted(n, "teacher", "teachers")}` : why
            }
            onClick={(e) => {
              e.stopPropagation();
              if (!n) return e.preventDefault();
              /* said in the group's own status line, where the count was */
              watchMail(e, now.mailto, e.currentTarget, (text) =>
                flashFor(text, MAIL_NOTE_MS),
              );
            }}
          >
            <Glyph role="mail" />
            <span className="tee-sb-grpact-label">Email</span>
          </a>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="toddle-sm"
          className="tee-sb-grpact tee-sb-grp-copy"
          aria-disabled={n ? "false" : "true"}
          data-tee-tip={
            n ? `Copy ${counted(n, "email address", "email addresses")}` : why
          }
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            /* a person's click only: a script's synthetic click copies nothing */
            if (!e.nativeEvent.isTrusted || !n) return;
            copyText(now.emails.join(", "), e.currentTarget).then(
              (ok) =>
                flashFor(
                  ok
                    ? `Copied ${counted(n, "email address", "email addresses")}`
                    : "Could not copy: the browser refused. Use Email instead.",
                  2500,
                ),
              () => {
                /* the status line stays as it was */
              },
            );
          }}
        >
          <Glyph role="copy" />
          <span className="tee-sb-grpact-label">Copy emails</span>
        </Button>
      </div>
      <div
        className="tee-sb-muted tee-sb-grpstatus"
        role="status"
        aria-live="polite"
      >
        {flash ?? status}
      </div>
    </>
  );
}
