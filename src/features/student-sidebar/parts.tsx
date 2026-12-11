/**
 * The sidebar's small parts: sections and rows, people, attendance codes,
 * email and phone links, message buttons, and the notices an email link
 * leaves when no email app opens. Everything from Toddle is rendered as
 * text; links are only ever built by logic.ts (mailto:, tel:).
 */
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import { SectionErrorBoundary } from "@/components/section-error-boundary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

import { Glyph, type IconRole } from "@/toddle/icons";
import {
  type CodeCount,
  type MessageUser,
  codeColour,
  mailtoHref,
  messageTarget,
  telHref,
} from "./logic";
import { MAIL_NOTE_MS, watchMail } from "./mail";
import type { SidebarModel, SidebarState } from "./model";
import type { Mark, Person } from "@/lms/data";

/* ---------- the model, for every part ---------- */

export const ModelContext = createContext<SidebarModel | null>(null);

export function useModel(): SidebarModel {
  const m = useContext(ModelContext);
  if (!m) throw new Error("the sidebar's parts need its model");
  return m;
}

export function useSidebar(): SidebarState {
  return useStore(useModel().state);
}

/* ---------- notices under what was clicked ---------- */

/* One notice at a time, read out once, in the flow just under the block
   that holds what was clicked (its row, its person): it moves what is
   below it down rather than covering anything, and goes after a while. */
interface Note {
  owner: string;
  text: string;
}
const NoteContext = createContext<{
  note: Note | null;
  show: (owner: string, text: string) => void;
}>({ note: null, show: () => {} });
const BlockContext = createContext<string | null>(null);

export function NoteProvider({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((owner: string, text: string) => {
    if (timer.current) clearTimeout(timer.current);
    const next = { owner, text };
    setNote(next);
    timer.current = setTimeout(
      () => setNote((n) => (n === next ? null : n)),
      MAIL_NOTE_MS,
    );
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <NoteContext.Provider value={{ note, show }}>
      {children}
    </NoteContext.Provider>
  );
}

/** A block a notice can sit under: `render` draws it, the notice follows. */
function Noted({ render }: { render: () => ReactNode }) {
  const id = useId();
  const { note } = useContext(NoteContext);
  return (
    <>
      <BlockContext.Provider value={id}>{render()}</BlockContext.Provider>
      {note?.owner === id && (
        <div className="tee-sb-mailnote" role="status" aria-live="polite">
          {note.text}
        </div>
      )}
    </>
  );
}

/** Say something under the block this part is in. */
function useSay(): (text: string) => void {
  const owner = useContext(BlockContext);
  const { show } = useContext(NoteContext);
  return (text) => {
    if (owner) show(owner, text);
  };
}

/* ---------- component slots ---------- */

/** A component slot in the panel (today's timetable, the flags): its own
    error boundary, so an exception there becomes that component's own
    error state (`fallback`, given a retry) and the rest of the panel goes
    on. Without a fallback, a failed part draws nothing. */
export function Part({
  name,
  fallback = null,
  children,
}: {
  name: string;
  fallback?: ReactNode | ((retry: () => void) => ReactNode);
  children: ReactNode;
}) {
  return (
    <SectionErrorBoundary
      section={name}
      fallback={typeof fallback === "function" ? fallback : () => fallback}
    >
      {children}
    </SectionErrorBoundary>
  );
}

/* ---------- layout ---------- */

export function Section({
  title,
  className,
  heading,
  children,
}: {
  title: string;
  className?: string;
  /* beside the heading (the family's message button) */
  heading?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={cn("tee-sb-section", className)}>
      <div className="tee-sb-heading">
        {title}
        {heading}
      </div>
      {children}
    </div>
  );
}

export function Row({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Noted
      render={() => (
        <div className="tee-sb-row">
          <span className="tee-sb-label">{label}</span>
          <span className="tee-sb-value">{children}</span>
        </div>
      )}
    />
  );
}

/* ---------- links ---------- */

/** An email address: a mailto: link when it is a plain address, its whole
    self in the title (the line may be cut short). */
export function MailLink({ address }: { address: string }) {
  const href = mailtoHref(address);
  const say = useSay();
  if (!href)
    return (
      <span className="tee-sb-mail" title={address}>
        {address}
      </span>
    );
  return (
    <a
      className="tee-sb-mail"
      href={href}
      title={address}
      onClick={(e) => watchMail(e, href, e.currentTarget, say)}
    >
      {address}
    </a>
  );
}

export function Phone({ number }: { number: string }) {
  const href = telHref(number);
  return href ? (
    <a className="tee-sb-phone" href={href} title={number}>
      {number}
    </a>
  ) : (
    <div className="tee-sb-phone" title={number}>
      {number}
    </div>
  );
}

/* ---------- attendance codes ---------- */

/** An attendance code, as Toddle draws it: a circle in the colour Toddle
    gives it, the code in white; its name on hover and to screen readers. */
export function CodeChip({ mark, what }: { mark: Mark; what: string }) {
  const colour = codeColour(mark.color);
  return (
    <span
      className="tee-sb-code"
      role="img"
      aria-label={`${what}: ${mark.label}`}
      title={mark.label}
      style={colour ? { backgroundColor: colour } : undefined}
    >
      {mark.abbreviation || mark.label}
    </span>
  );
}

/** No code (yet): Toddle's empty circle with a dash, with the words beside
    it. The circle carries the name for screen readers; the words are for
    the eye only, so nothing is announced twice. */
export function NoneChip({ label }: { label: string }) {
  return (
    <span className="tee-sb-unmarked">
      <span className="tee-sb-unmarked-text" aria-hidden="true">
        {label}
      </span>
      <span
        className="tee-sb-code tee-sb-code-none"
        role="img"
        aria-label={`Attendance: ${label.toLowerCase()}`}
      >
        –
      </span>
    </span>
  );
}

/** Today's codes, counted: a chip per code and its count. */
export function SummaryLine({ list }: { list: CodeCount[] }) {
  return (
    <div className="tee-sb-summary">
      {list.map((s) => (
        <span className="tee-sb-count" key={s.abbreviation || s.label}>
          <CodeChip mark={s} what="Attendance" />
          <span className="tee-sb-times">×{s.count}</span>
        </span>
      ))}
    </div>
  );
}

/** "Room 12 · Sam Price · Biology Teacher": the room, then each teacher
    with their Display Title, muted; each name opens that person. */
export function RoomLine({
  room,
  people,
  className,
}: {
  room?: string;
  people: readonly Person[];
  className: string;
}) {
  return (
    <div className={className}>
      {room ? room + (people.length ? " · " : "") : null}
      {people.map((t, i) => (
        <Fragment key={`${t.id}:${i}`}>
          {i ? ", " : null}
          <StaffLink person={t} className="tee-sb-staff-name" />
          {t.title ? (
            <>
              {" · "}
              <span className="tee-sb-staff-title">{t.title}</span>
            </>
          ) : null}
        </Fragment>
      ))}
    </div>
  );
}

/* ---------- buttons ---------- */

/** Toddle's small outlined icon button (its student popover's), on
    Mzizi's Button at its Toddle size. */
export function IconButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      size="toddle-icon"
      className={cn("tee-sb-iconbtn", className)}
      {...props}
    />
  );
}

/** A person's message button: Toddle's own chat with them when it can
    open, else an email, else nothing. `words`: a labelled button (the
    family's) instead of an icon alone. */
export function MessageButton({
  user,
  words,
}: {
  user: MessageUser;
  words?: string;
}) {
  const model = useModel();
  const { page } = useSidebar();
  const say = useSay();
  const target = messageTarget(user, page.chat);
  if (!target) return null;
  const look = words
    ? "tee-sb-msg tee-sb-textbtn"
    : "tee-sb-msg tee-sb-iconbtn";
  const inside = (
    <>
      <Glyph role="message" />
      {words ? <span>{words}</span> : null}
    </>
  );
  if (target.kind === "email") {
    const href = target.href;
    return (
      <Button
        asChild
        variant="outline"
        size={words ? "toddle-sm" : "toddle-icon"}
        className={look}
      >
        <a
          href={href}
          aria-label={target.label}
          onClick={(e) => watchMail(e, href, e.currentTarget, say)}
        >
          {inside}
        </a>
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size={words ? "toddle-sm" : "toddle-icon"}
      className={look}
      aria-label={target.label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        /* a person's click only: a script's synthetic click opens nothing */
        if (!e.nativeEvent.isTrusted) return;
        const at = e.currentTarget;
        const href = user.family ? "" : mailtoHref(user.email);
        void model.page.chat(user.id, !!user.family).then((ok) => {
          /* Toddle's chat gone since the button was drawn: email instead */
          if (ok || !href) return;
          window.location.href = href;
          watchMail(e, href, at, say);
        });
      }}
    >
      {inside}
    </Button>
  );
}

/* ---------- people ---------- */

/** A staff member's name that opens them in the panel (the staff view),
    the way a class's row opens the class. Their name as text; an id that
    is not one of Toddle's leaves it plain text. */
export function StaffLink({
  person,
  className,
}: {
  person: Person;
  className?: string;
}) {
  const model = useModel();
  const id = String(person.id ?? "");
  if (!/^\d{1,30}$/.test(id))
    return <span className={className}>{person.name || "—"}</span>;
  return (
    <button
      type="button"
      className={cn("tee-sb-stafflink", className)}
      data-staff-id={id}
      data-tee-tip="Open this teacher's details"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        model.showStaff(person);
      }}
    >
      {person.name || "—"}
    </button>
  );
}

/** A person: the name, then their title or relationship, phones and
    email, a line each; the message button at the right, on the name line. */
export function PersonRow({
  className,
  name,
  nameClass,
  badge,
  sub,
  subClass,
  phones = [],
  email,
  none,
  message,
}: {
  className: string;
  /* text, or a staff member's name that opens them (StaffLink) */
  name: ReactNode;
  nameClass?: string;
  badge?: string;
  sub?: string;
  subClass?: string;
  phones?: readonly string[];
  email?: string;
  none?: string;
  message?: ReactNode;
}) {
  return (
    <Noted
      render={() => (
        <div className={cn("tee-sb-person", className)}>
          <div className="tee-sb-person-main">
            <div className={cn("tee-sb-person-name", nameClass)}>
              {name || "—"}
              {badge ? (
                <Badge variant="secondary" className="tee-sb-badge">
                  {badge}
                </Badge>
              ) : null}
            </div>
            {sub ? (
              <div className={cn("tee-sb-muted", subClass)}>{sub}</div>
            ) : null}
            {phones.map((ph, i) => (
              <Phone key={`${ph}:${i}`} number={ph} />
            ))}
            {email ? (
              <MailLink address={email} />
            ) : none ? (
              <div className="tee-sb-muted">{none}</div>
            ) : null}
          </div>
          {message}
        </div>
      )}
    />
  );
}

/** A teacher: their name (which opens them), title, email and message
    button; Primary marked in a class's list of teachers. */
export function TeacherCard({
  teacher,
  className,
}: {
  teacher: Person & { primary?: boolean };
  className: "tee-sb-teacher" | "tee-sb-card";
}) {
  return (
    <PersonRow
      className={className}
      name={<StaffLink person={teacher} />}
      badge={teacher.primary && className === "tee-sb-teacher" ? "Primary" : ""}
      sub={teacher.title}
      subClass="tee-sb-staff-title"
      email={teacher.email}
      none="No email"
      message={<MessageButton user={teacher} />}
    />
  );
}

/**
 * Tabs, as the sidebar draws them: a row of tabs and their panels, the
 * ARIA tabs pattern (arrows, Home and End move between tabs; only the
 * chosen tab is in the Tab order). Every panel stays mounted and is hidden
 * when not chosen, so a group opened or a list scrolled in one is as it was
 * on coming back. `look`: "line", the underlined row (a view's sections);
 * "pills", a small segmented switch (a choice inside a section).
 */
export function TabSet<T extends string>({
  label,
  idBase,
  kind,
  tabs,
  value: asked,
  onChange,
  onIntent,
  look = "line",
  className,
}: {
  /** what the tabs are, for screen readers ("Student", "Classes") */
  label: string;
  /** unique to this tab set on the page */
  idBase: string;
  /** which view's tabs these are, for the stylesheet and tests: the label
      names the person, this does not change */
  kind?: string;
  tabs: readonly {
    id: T;
    label: ReactNode;
    /** an icon beside the word (issue 171): decorative, the word names the tab */
    icon?: IconRole;
    panel: ReactNode;
    /** extra classes on this tab's panel */
    panelClass?: string;
  }[];
  value: T;
  onChange: (id: T) => void;
  /** A pointer resting on a tab (150ms), or focus arriving on it: a tab
      whose data is asked for only once shown can ask for it now, so it is
      there by the click. Never more than that tab's own. */
  onIntent?: (id: T) => void;
  look?: "line" | "pills";
  className?: string;
}) {
  const ids = tabs.map((t) => t.id);
  /* a tab switched off (its part's switch): the first tab instead */
  const value = ids.includes(asked) ? asked : (ids[0] as T);
  const tabId = (id: T) => `tee-sb-tab-${id}-${idBase}`;
  const resting = useRef(0);
  const intent = (id: T) => {
    window.clearTimeout(resting.current);
    if (onIntent && id !== value)
      resting.current = window.setTimeout(() => onIntent(id), 150);
  };
  const panelId = (id: T) => `tee-sb-panel-${id}-${idBase}`;
  return (
    <div className={cn("tee-sb-tabset", `tee-sb-tabset-${look}`, className)}>
      <div
        className={cn("tee-sb-tabs", look === "pills" && "tee-sb-pills")}
        role="tablist"
        aria-label={label}
        data-tee-tabs={kind}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className="tee-sb-tab"
            id={tabId(t.id)}
            role="tab"
            data-tab={t.id}
            aria-controls={panelId(t.id)}
            aria-selected={value === t.id}
            tabIndex={value === t.id ? 0 : -1}
            onPointerEnter={() => intent(t.id)}
            onPointerLeave={() => window.clearTimeout(resting.current)}
            onFocus={() => {
              if (onIntent && t.id !== value) onIntent(t.id);
            }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChange(t.id);
            }}
            onKeyDown={(e) => {
              const k = e.key;
              if (
                k !== "ArrowLeft" &&
                k !== "ArrowRight" &&
                k !== "Home" &&
                k !== "End"
              )
                return;
              e.preventDefault();
              e.stopPropagation();
              const at = ids.indexOf(t.id);
              const n = ids.length;
              const next =
                k === "Home"
                  ? ids[0]!
                  : k === "End"
                    ? ids[n - 1]!
                    : ids[(at + (k === "ArrowRight" ? 1 : n - 1)) % n]!;
              onChange(next);
              e.currentTarget.parentElement
                ?.querySelector<HTMLElement>(`[role=tab][data-tab="${next}"]`)
                ?.focus();
            }}
          >
            {t.icon ? <Glyph role={t.icon} /> : null}
            <span className="tee-sb-tab-word">{t.label}</span>
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          className={cn("tee-sb-tabpanel", t.panelClass)}
          role="tabpanel"
          data-tab={t.id}
          data-tee-tabs={kind}
          id={panelId(t.id)}
          aria-labelledby={tabId(t.id)}
          hidden={value !== t.id}
          /* the shown panel takes focus after its tab (WAI-ARIA tabs: a
             panel that starts with text, not a control, is reached by
             Tab); a hidden one is out of the order */
          tabIndex={value === t.id ? 0 : -1}
        >
          {t.panel}
        </div>
      ))}
    </div>
  );
}
