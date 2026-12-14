/**
 * Teachers as a group, to email together: each with a checkbox, all ticked
 * to begin with. Email writes one email to everyone ticked; Copy emails puts
 * their addresses on the clipboard; a status line says how many.
 *
 * Two kinds, one picker (GroupPicker):
 *  - a class's teachers: beside every class in the student's Classes
 *    (Today and All), an icon opens them in place (WithGroup);
 *  - the primary teachers of a tab's classes: at the top of Today and of
 *    All, each person once, with the classes they are primary for
 *    (PrimaryGroup).
 *
 * Email only: Toddle's chat opens one person at a time and has no group to
 * open, so a group offers no Message, and sends nothing to Toddle's chat.
 */
import { isFailed, notFound } from "./reason";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

import { Glyph } from "@/toddle/icons";
import {
  type GroupMember,
  counted,
  groupActions,
  groupMailto,
  MAILTO_MAX,
  mailtoHref,
  primaryGroup,
  teacherList,
  uniqueEmails,
} from "./logic";
import { copyText, MAIL_NOTE_MS, watchMail } from "./mail";
import { IconButton, useModel, useSidebar } from "./parts";
import { Badge } from "@/components/ui/badge";
import type { ClassEntry, Person } from "@/lms/data";

/** Where a group is: the All tab, or one Today slot by its position (a
    double period lists one class twice; each row gets its own group). */
export type Scope = "all" | `today${number}`;

/** A class row with its teachers icon beside it, and the group beneath.
    `row` is the row itself (its button opens the class). */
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

/** One class's teachers, the primary teacher first and marked. */
function GroupBox({
  classId,
  groupKey,
}: {
  classId: string;
  /** scope and class: the ticks are this group's own */
  groupKey: string;
}) {
  const model = useModel();
  useSidebar();
  const info = model.data.classInfo(classId);
  if (info === "loading" || isFailed(info))
    return (
      <div className="tee-sb-muted tee-sb-grpnote">
        {info === "loading"
          ? "Loading the teachers…"
          : notFound("This class's teachers", info.failed)}
      </div>
    );
  return (
    <GroupPicker
      members={teacherList(info)}
      groupKey={groupKey}
      none="No teachers are listed for this class."
    />
  );
}

/** The primary teachers of every class in a tab, as one group at its top:
    a row that opens them in place. `classes`: the tab's classes as the
    roster has them; `loading`: some are still on their way. */
export function PrimaryGroup({
  scope,
  title,
  classes,
  loading = false,
}: {
  scope: "today" | "all";
  title: string;
  classes: readonly Pick<ClassEntry, "id" | "title" | "primaryTeachers">[];
  loading?: boolean;
}) {
  const model = useModel();
  const { groups } = useSidebar();
  /* not a class id (those are digits): never one class's group */
  const key = `primary:${scope}`;
  const open = !!groups.open[key];
  const boxId = `tee-sb-grp-primary-${scope}`;
  const members = primaryGroup(classes);
  return (
    <div className="tee-sb-primarygrp" data-tee-primary={scope}>
      <button
        type="button"
        className="tee-sb-primarybtn"
        aria-controls={boxId}
        aria-expanded={open}
        data-tee-tip="Email them, or copy their addresses"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          model.setGroupOpen(key, !open);
        }}
      >
        <span className="tee-sb-rowmain">
          <span className="tee-sb-primary-title">{title}</span>
          <span className="tee-sb-muted tee-sb-primary-meta">
            {loading && !members.length
              ? "Loading…"
              : counted(members.length, "teacher", "teachers")}
          </span>
        </span>
        <span className="tee-sb-iconbtn tee-sb-grpbtn" aria-hidden="true">
          <Glyph role="people" />
        </span>
      </button>
      <div
        className="tee-sb-grp"
        id={boxId}
        data-tee-group={key}
        hidden={!open}
      >
        {!open ? null : loading && !members.length ? (
          <div className="tee-sb-muted tee-sb-grpnote">
            Loading the teachers…
          </div>
        ) : (
          <GroupPicker
            members={members}
            groupKey={key}
            none="No primary teachers are listed for these classes."
          />
        )}
      </div>
    </div>
  );
}

/** The group itself: a checkbox per person, Email, Copy emails, and the
    status line. The same for one class's teachers and for a tab's. */
function GroupPicker({
  members,
  groupKey,
  none,
}: {
  members: readonly GroupMember[];
  /** the ticks are this group's own */
  groupKey: string;
  /** what it says with nobody in it */
  none: string;
}) {
  const model = useModel();
  const { groups } = useSidebar();

  if (!members.length)
    return <div className="tee-sb-muted tee-sb-grpnote">{none}</div>;

  const off = groups.off[groupKey] ?? {};
  const picked = members.filter((t) => !off[t.id]);
  const now = groupActions(picked);
  const why = picked.length
    ? "None of the ticked teachers has an email"
    : "Tick at least one teacher";
  let status = `${counted(now.count, "teacher", "teachers")} ticked`;
  if (now.missing)
    status += ` · ${counted(now.missing, "has no email", "have no email")}`;

  return (
    <>
      <ul className="tee-sb-grplist">
        {members.map((t) => (
          <li className="tee-sb-grpitem" key={t.id}>
            <label className="tee-sb-grppick">
              {/* Mzizi's checkbox, in Toddle's own "on" colour (as the
                  switches are): Mzizi's primary is Toddle's red, which
                  reads as an error here */}
              <Checkbox
                className="tee-sb-grpcheck data-[state=checked]:border-switch-on data-[state=checked]:bg-switch-on"
                checked={!off[t.id]}
                onCheckedChange={(on) =>
                  model.setTicked(groupKey, t.id, on === true)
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
                {t.classes?.length ? (
                  <span className="tee-sb-muted tee-sb-grpclasses">
                    {t.classes.join(", ")}
                  </span>
                ) : null}
                <span className="tee-sb-muted tee-sb-grpmail">
                  {mailtoHref(t.email) ? t.email.trim() : "No email on file"}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <GroupBar
        emails={now.emails}
        mailLink={now.mailto}
        noun={["teacher", "teachers"]}
        why={why}
        status={status}
      />
    </>
  );
}

/** Email and Copy emails for a list of addresses, and a status line that
    says what happened. A group of teachers (GroupPicker) uses it under its
    ticks; the homeroom advisors and the contacts use it as it is
    (EmailAll). */
function GroupBar({
  emails,
  mailLink,
  noun,
  why,
  status,
}: {
  emails: readonly string[];
  /** the one email link to all of them, from groupMailto */
  mailLink: string;
  /** what one and several of them are called: "teacher", "teachers" */
  noun: readonly [string, string];
  /** why both are off, with no address */
  why: string;
  /** what the status line says between actions */
  status: string;
}) {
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
  const n = emails.length;
  /* too many for one email link: Copy still takes them all */
  const tooLong = mailLink.length > MAILTO_MAX;
  const mail = n > 0 && !tooLong;
  const mailWhy = tooLong
    ? "Too many addresses for one email link: use Copy emails"
    : why;
  return (
    <>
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
            href={mail ? mailLink : undefined}
            tabIndex={0}
            aria-disabled={mail ? "false" : "true"}
            data-tee-tip={mail ? `Email ${counted(n, ...noun)}` : mailWhy}
            onClick={(e) => {
              e.stopPropagation();
              if (!mail) return e.preventDefault();
              /* said in the group's own status line, where the count was */
              watchMail(e, mailLink, e.currentTarget, (text) =>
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
            copyText(emails.join(", "), e.currentTarget).then(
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

/** Email everyone in a list, or copy all their addresses: the homeroom
    advisors, a student's contacts. Each address once. Nothing with fewer
    than two addresses: a single address already has its own copy and
    write buttons beside it. */
export function EmailAll({
  people,
  noun,
  className,
}: {
  people: readonly Pick<Person, "email">[];
  noun: readonly [string, string];
  className?: string;
}) {
  const emails = uniqueEmails(people);
  if (emails.length < 2) return null;
  return (
    <div className={`tee-sb-emailall ${className ?? ""}`.trim()}>
      <GroupBar
        emails={emails}
        mailLink={groupMailto(emails)}
        noun={noun}
        why=""
        status={`${counted(emails.length, "email address", "email addresses")}`}
      />
    </div>
  );
}
