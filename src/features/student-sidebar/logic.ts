/**
 * The student sidebar's own rules, pure: what it shows, worked out from
 * Toddle's data (the shared roster, src/toddle/roster.js) and the clock. No DOM,
 * no Toddle, no React: tested in logic.test.ts.
 *
 * Ported from the 0.8 sidebar (src/page-world/student-sidebar.js) unchanged in
 * behaviour. Descriptors, codes, colours and levels are never set here:
 * they are Toddle's, read from Toddle.
 */
import type {
  Block,
  ClassEntry,
  Day,
  Mark,
  Person,
  Slot,
  Student,
} from "./types";

/* ---------- the full profile ---------- */

/** The full profile, in the same programme as the page we are on. */
export function profileUrl(
  pathname: string,
  studentId: string | null,
): string | null {
  const m = /^\/platform\/(\d+)/.exec(String(pathname || ""));
  if (!m || !studentId) return null;
  const id = encodeURIComponent(studentId);
  return `/platform/${m[1]}/student-profile/${id}/overview?studentId=${id}`;
}

/** The student a profile link goes to: "/platform/1/student-profile/8001/…"
    -> "8001". null for anything else. */
export function studentFromHref(href: string): string | null {
  const m = /\/student-profile\/(\d{1,30})(?:[/?#]|$)/.exec(String(href || ""));
  return m ? (m[1] ?? null) : null;
}

/** Where "Open full profile" goes: the address built for this programme;
    else the profile link the click came from, only if it is a path on this
    site to a student's profile (the page half sends it, so it is checked
    here again); else nowhere, and there is no button. */
export function profileHrefFor(
  pathname: string,
  studentId: string,
  knownHref: string,
): string | null {
  const made = profileUrl(pathname, studentId);
  if (made) return made;
  const href = String(knownHref || "");
  if (href.charAt(0) !== "/" || href.charAt(1) === "/") return null;
  if (
    !/^\/[\w\-./]*\/student-profile\//.test(href) &&
    !href.startsWith("/student-profile/")
  )
    return null;
  return studentFromHref(href) ? href : null;
}

/* ---------- a class's teachers ---------- */

/** The one teacher marked Primary on a class, or null. Never more than
    one: the class's primary teacher when Toddle names exactly one; else the
    timetabled teacher, when there is exactly one (and, if Toddle named
    several primaries, they are one of them); else nobody. A guess is worse
    than no pill. */
export function primaryOne(
  entry: Pick<ClassEntry, "primaryTeachers"> | null | undefined,
  timetabled?: readonly Person[] | null,
): Person | null {
  const primary = entry?.primaryTeachers ?? [];
  if (primary.length === 1) return primary[0] ?? null;
  let slot = (timetabled ?? []).filter(
    (t, i, all) =>
      t?.id != null &&
      all.findIndex((o) => String(o?.id) === String(t.id)) === i,
  );
  if (primary.length)
    slot = slot.filter((t) =>
      primary.some((p) => String(p.id) === String(t.id)),
    );
  return slot.length === 1 ? (slot[0] ?? null) : null;
}

export interface Teacher extends Person {
  primary: boolean;
}

/** Every teacher on a class, once each; the primary teacher (primaryOne)
    first and the only one marked. */
export function teacherList(
  entry: Pick<ClassEntry, "primaryTeachers" | "teachers"> | null | undefined,
  timetabled?: readonly Person[] | null,
): Teacher[] {
  const all = entry?.teachers ?? [];
  const one = primaryOne(entry, timetabled);
  const oneId = one ? String(one.id) : null;
  const out: Teacher[] = [];
  if (one && oneId) {
    const also = all.find((a) => String(a.id) === oneId);
    out.push({
      id: oneId,
      name: one.name || also?.name || "",
      email: one.email || also?.email || "",
      title: one.title || also?.title || "",
      primary: true,
    });
  }
  /* Everyone else, and any other teacher Toddle linked as primary who is
     not on the class list: listed, never marked. */
  const seen = new Set<string>(oneId ? [oneId] : []);
  for (const t of [...all, ...(entry?.primaryTeachers ?? [])]) {
    if (t?.id == null || seen.has(String(t.id))) continue;
    seen.add(String(t.id));
    out.push({
      id: String(t.id),
      name: t.name || "",
      email: t.email || "",
      title: t.title || "",
      primary: false,
    });
  }
  return out;
}

/* ---------- a staff member ---------- */

/** Everything known of one staff member, from the places that name them
    (a class's teachers, a day's block, the homeroom advisors): for each
    field, the first that is not empty. null when there is nobody. */
export function mergePeople(list: readonly Person[]): Person | null {
  const people = (list || []).filter((p) => p?.id != null);
  const first = people[0];
  if (!first) return null;
  const pick = (k: "name" | "email" | "title" | "role" | "photo") =>
    people.map((p) => p[k]).find((v) => typeof v === "string" && v) ?? "";
  return {
    id: String(first.id),
    name: pick("name"),
    email: pick("email"),
    title: pick("title"),
    role: pick("role"),
    photo: pick("photo"),
  };
}

/** The staff view's rows: their Display Title, and their role (their
    designation) when it says something the title does not. */
export function staffRows(
  p: Person | null,
): { label: string; value: string }[] {
  const title = (p?.title ?? "").trim();
  const role = (p?.role ?? "").trim();
  const rows: { label: string; value: string }[] = [];
  if (title) rows.push({ label: "Title", value: title });
  if (role && role.toLowerCase() !== title.toLowerCase())
    rows.push({ label: "Role", value: role });
  return rows;
}

export interface TaughtClass {
  id: string;
  title: string;
  /* the parent course, when it has another name */
  course: string;
  /* the one teacher marked Primary on it (primaryOne) */
  primary: boolean;
}

/** The student's classes this staff member is on (a teacher on the class,
    or linked to it as primary), in the student's order; Primary as the
    class view marks it. */
export function classesTaughtBy(
  classes: readonly ClassEntry[] | null | undefined,
  staffId: string,
): TaughtClass[] {
  const id = String(staffId);
  const out: TaughtClass[] = [];
  for (const c of classes ?? []) {
    const on = [...(c.teachers ?? []), ...(c.primaryTeachers ?? [])].some(
      (t) => String(t?.id) === id,
    );
    if (!on || out.some((x) => x.id === c.id)) continue;
    out.push({
      id: c.id,
      title: c.title,
      course: c.course,
      primary: String(primaryOne(c)?.id ?? "") === id,
    });
  }
  return out;
}

/** Today's blocks this staff member teaches the student, in time order:
    the timetable's own teachers for each block. */
export function blocksTaughtBy(day: Day | null, staffId: string): Block[] {
  const id = String(staffId);
  return (day?.slots ?? [])
    .filter((s) => (s.teachers ?? []).some((t) => String(t?.id) === id))
    .map((s) => blockOf(s, day?.marks, day?.byCourse));
}

/* ---------- a group of teachers across classes ---------- */

export interface GroupMember extends Teacher {
  /* the classes they are in this group for (a group across classes) */
  classes?: string[];
}

/** The primary teachers of several classes, as one group: Toddle's own
    primary teachers of each class (all of them, as Toddle links them), each
    person once, with the classes they are primary for, in the order the
    classes come. */
export function primaryGroup(
  classes: readonly Pick<ClassEntry, "id" | "title" | "primaryTeachers">[],
): GroupMember[] {
  const byId = new Map<string, GroupMember>();
  for (const c of classes || [])
    for (const t of c?.primaryTeachers ?? []) {
      if (t?.id == null) continue;
      const id = String(t.id);
      let m = byId.get(id);
      if (!m) {
        m = {
          id,
          name: t.name || "",
          email: t.email || "",
          title: t.title || "",
          primary: false,
          classes: [],
        };
        byId.set(id, m);
      }
      if (!m.email && t.email) m.email = t.email;
      const title = c.title || "";
      if (title && !m.classes!.includes(title)) m.classes!.push(title);
    }
  return [...byId.values()];
}

/* ---------- the clock and the day ---------- */

export function clockText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${((h + 11) % 12) + 1}:${m < 10 ? "0" : ""}${m}${h < 12 ? " am" : " pm"}`;
}

/** A timetable slot as the sidebar shows it. */
export function blockOf(
  p: Slot,
  marks?: Day["marks"] | null,
  byCourse?: Day["byCourse"] | null,
): Block {
  return {
    label: p.label || "",
    time:
      p.start != null && p.end != null
        ? `${clockText(p.start)} – ${clockText(p.end)}`
        : "",
    start: p.start,
    end: p.end,
    course: p.course || null,
    room: p.room || "",
    teachers: p.teachers || [],
    mark:
      marks?.[p.periodId] ??
      (p.course ? byCourse?.[p.course.id] : null) ??
      null,
  };
}

/** The block the student is in at `minutes` (after midnight): the block,
    its times, its class and the mark; null outside every block. */
export function pickNow(day: Day | null, minutes: number): Block | null {
  for (const p of day?.slots ?? [])
    if (
      p.start != null &&
      p.end != null &&
      p.start < p.end &&
      minutes >= p.start &&
      minutes < p.end
    )
      return blockOf(p, day?.marks, day?.byCourse);
  return null;
}

export interface CodeCount extends Mark {
  count: number;
}

/** Today's marks, counted by code (attendance is by code, not by
    category), in the day's order (each code where it first appears). */
export function markSummary(day: Day | null): CodeCount[] {
  const marks = day?.marks ?? {};
  const order: string[] = [];
  for (const s of day?.slots ?? [])
    if (s.periodId && !order.includes(s.periodId)) order.push(s.periodId);
  for (const k of Object.keys(marks)) if (!order.includes(k)) order.push(k);
  const out: CodeCount[] = [];
  const byCode: Record<string, CodeCount> = {};
  for (const k of order) {
    const m = marks[k];
    if (!m?.label) continue;
    const code = m.abbreviation || m.label;
    let c = byCode[code];
    if (!c) {
      c = byCode[code] = {
        abbreviation: m.abbreviation || "",
        label: m.label,
        color: m.color || "",
        count: 0,
      };
      out.push(c);
    }
    c.count++;
  }
  return out;
}

export type DayState =
  | { kind: "now"; block: Block }
  | { kind: "next"; block: Block; summary: CodeCount[] }
  | { kind: "over"; summary: CodeCount[] }
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "unknown" };

/** What the Now card says, from the student's day at `minutes`: "now" (in
    a block), "next" (before or between blocks), "over" (after the last),
    "none" (no classes today). */
export function dayState(day: Day | null, minutes: number): DayState {
  const slots = (day?.slots ?? []).filter(
    (p) => p.start != null && p.end != null && p.start < p.end,
  );
  if (!day || !slots.length) return { kind: "none" };
  const now = pickNow(day, minutes);
  if (now) return { kind: "now", block: now };
  const next = slots.find((p) => (p.start ?? 0) > minutes);
  if (next)
    return {
      kind: "next",
      block: blockOf(next, day.marks, day.byCourse),
      summary: markSummary(day),
    };
  return { kind: "over", summary: markSummary(day) };
}

/** A class view's block: where and when, and whether it is today's. */
export interface ViewBlock {
  label: string;
  time: string;
  start: number | null;
  end: number | null;
  room?: string;
  teachers?: Person[];
  today: boolean;
}

/** The class view's block line: "Now", "Next" or "Today" before it, by the
    clock, only for a block on today's timetable; else just the block and
    its time. */
export function blockHeading(
  block: ViewBlock | null | undefined,
  minutes: number,
): string {
  if (!block) return "";
  const what = [block.label, block.time].filter(Boolean).join(" · ");
  if (!what) return "";
  if (!block.today || block.start == null) return what;
  const prefix =
    minutes < block.start
      ? "Next"
      : block.end != null && minutes < block.end
        ? "Now"
        : "Today";
  return `${prefix} · ${what}`;
}

export type When = "past" | "now" | "later";
export interface TodayBlock extends Block {
  when: When;
}

/** Today's slots for the Today tab, each "past", "now" or "later": the one
    now first, then those to come, then those over, each in time order. */
export function todayList(day: Day | null, minutes: number): TodayBlock[] {
  const rank: Record<When, number> = { now: 0, later: 1, past: 2 };
  return (day?.slots ?? [])
    .map((p, i) => {
      const when: When =
        p.end != null && minutes >= p.end
          ? "past"
          : p.start != null && minutes >= p.start
            ? "now"
            : "later";
      return { b: { ...blockOf(p, day?.marks, day?.byCourse), when }, i };
    })
    .sort((a, z) => rank[a.b.when] - rank[z.b.when] || a.i - z.i)
    .map((x) => x.b);
}

/** Age in whole years on `today` (local), from a date of birth:
    "YYYY-MM-DD", "YYYY-MM-DDT…", or "DD/MM/YYYY". null if unreadable. */
export function ageOn(dob: string, today: Date): number | null {
  const s = String(dob || "").trim();
  let y: number, m: number, d: number;
  let hit = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(s);
  if (hit) {
    y = +hit[1]!;
    m = +hit[2]!;
    d = +hit[3]!;
  } else if ((hit = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) {
    d = +hit[1]!;
    m = +hit[2]!;
    y = +hit[3]!;
  } else return null;
  const check = new Date(y, m - 1, d);
  if (
    check.getFullYear() !== y ||
    check.getMonth() !== m - 1 ||
    check.getDate() !== d
  )
    return null;
  let age = today.getFullYear() - y;
  const tm = today.getMonth() + 1;
  const td = today.getDate();
  /* a 29 February birthday counts from 1 March in other years */
  if (tm < m || (tm === m && td < d)) age--;
  return age >= 0 && age < 120 ? age : null;
}

/** "YYYY-MM-DD", in local time. */
export function localDay(date: Date): string {
  const p = (n: number) => (n < 10 ? "0" : "") + n;
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function minutesOf(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/* ---------- the student ---------- */

/** "Grade 12 · Age 16 · Class of 2027": the year group's; nothing when
    unset. */
export function gradeLine(student: Student | null, today: Date): string {
  if (!student) return "";
  const age = ageOn(student.dob, today);
  return [student.grade, age != null ? `Age ${age}` : "", student.yearGroup]
    .filter(Boolean)
    .join(" · ");
}

/** "Moyo, Alex" -> "AM", as Toddle's avatars show it. */
export function initials(label: string): string {
  const parts = String(label || "").split(",");
  let last = (parts[0] ?? "").trim();
  let first = (parts[1] ?? "").trim();
  if (!first) {
    const words = last.split(/\s+/);
    first = words[0] ?? "";
    last = words.length > 1 ? (words[words.length - 1] ?? "") : "";
  }
  return (first.charAt(0) + last.charAt(0)).toUpperCase();
}

/** "studentProfileFields:room_number" -> "Room number". */
export function labelText(key: string): string {
  const name = String(key || "")
    .split(":")
    .pop()!;
  if (name === "student_group") return "Student Group";
  const words = name.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

/* Only these are shown: the others may hold phone numbers or ids. The
   profile's room number is the student's home room; the room for a block
   comes from the timetable. */
const SHOWN_FIELDS = ["student_group", "room_number"];

/** The school's additional fields to show, found by their label (schools
    put them in different slots), in SHOWN_FIELDS order. */
export function shownFields(
  labels: readonly string[] | null,
  values: readonly string[] | null,
): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  for (const want of SHOWN_FIELDS)
    for (let i = 0; i < 8; i++) {
      const key = labels?.[i] ?? "";
      const v = values?.[i];
      if (key.split(":").pop() === want && v) {
        out.push({ label: labelText(key), value: String(v) });
        break;
      }
    }
  return out;
}

/* ---------- email, phones and messages ---------- */

/** A mailto: link for one plain address, its local part encoded: never one
    that could carry ?bcc= or other headers. "" for anything else. */
export function mailtoHref(email: unknown): string {
  const s = typeof email === "string" ? email.trim() : "";
  if (!/^[^@\s<>"?&%=,;:/\\]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s)) return "";
  const at = s.lastIndexOf("@");
  return `mailto:${encodeURIComponent(s.slice(0, at))}@${s.slice(at + 1)}`;
}

/** One mailto: for several people: every valid address, in order, joined
    the way mail clients read a To line. "" when none is valid. Each goes
    through mailtoHref, so no address can carry a header of its own. */
/** The longest mailto: a group's Email offers. Mail apps (Outlook, and
    Windows itself) cut longer ones off without a word, leaving teachers
    out; past it, Copy emails is the way. */
export const MAILTO_MAX = 1800;

export function groupMailto(emails: readonly unknown[]): string {
  const parts = (emails || [])
    .map((e) => mailtoHref(e).slice("mailto:".length))
    .filter(Boolean);
  return parts.length ? `mailto:${parts.join(",")}` : "";
}

/** What a class's ticked teachers allow: email and copy take every ticked
    teacher who has a valid address. */
export function groupActions(picked: readonly Pick<Person, "email">[]): {
  count: number;
  emails: string[];
  mailto: string;
  missing: number;
} {
  const list = picked || [];
  const emails = list
    .map((t) => (typeof t?.email === "string" ? t.email.trim() : ""))
    .filter((e) => !!mailtoHref(e));
  return {
    count: list.length,
    emails,
    mailto: groupMailto(emails),
    missing: list.length - emails.length,
  };
}

/** The addresses in a mailto: link we made, for the clipboard. */
export function mailtoAddresses(href: string): string[] {
  try {
    return decodeURIComponent(String(href || "").replace(/^mailto:/, ""))
      .split(",")
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** What the "no email app" notice says. */
export function noMailAppText(to: readonly string[], copied: boolean): string {
  const what = to.length === 1 ? "address" : "addresses";
  return copied
    ? `No email app opened, so the ${what} ${to.length === 1 ? "is" : "are"} copied. Paste into a new email.`
    : `No email app opened: this computer has none set up for email links. The ${what}: ${to.join(", ")}`;
}

export interface MessageUser {
  id: string;
  name: string;
  email?: string;
  family?: boolean;
}

export type MessageTarget =
  | { kind: "toddle"; label: string }
  | { kind: "email"; label: string; href: string }
  | null;

/** A person's message button: Toddle's own chat when it can open, else
    email (never for a family channel), else none. Every button is offered:
    Toddle's chat applies the school's own messaging rules when it opens. */
export function messageTarget(
  user: MessageUser | null,
  inToddle: boolean,
): MessageTarget {
  if (!user) return null;
  const label = user.family
    ? `Message the family of ${user.name}`
    : `Message ${user.name}`;
  if (inToddle && /^\d{1,30}$/.test(String(user.id)))
    return { kind: "toddle", label };
  const href = !user.family ? mailtoHref(user.email) : "";
  if (href) return { kind: "email", label: `Email ${user.name}`, href };
  return null;
}

/** "tel:" with the number's digits (and a leading +), or "" for none. */
export function telHref(number: string): string {
  const digits = String(number).replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}

export function counted(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** An attendance code's colour as Toddle gives it: one of Toddle's own CSS
    variables (var(--teal-600)) or a hex colour; anything else, none (the
    chip then takes Toddle's neutral). The roster checks it; the colour is
    checked again here before it reaches a style. */
export function codeColour(c: unknown): string {
  const s = typeof c === "string" ? c.trim() : "";
  return /^var\(--[a-z]+-\d{3}\)$/.test(s) || /^#[0-9a-f]{3,8}$/i.test(s)
    ? s
    : "";
}

/** A link from Toddle's data (a flag's link or attached document), made
    safe to follow: an absolute https: address with a host and no
    credentials in it, as the browser reads it; "" for anything else
    (javascript:, data:, http:, a relative path). */
export function safeLink(u: unknown): string {
  if (typeof u !== "string" || u.length > 2000) return "";
  let url: URL;
  try {
    url = new URL(u.trim());
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || !url.hostname) return "";
  if (url.username || url.password) return "";
  return url.href;
}

/** Only https images, never anything else, for a photo: a parsed URL
    with a host and no user or password in it, as a link is checked
    (safeLink). */
export function photoSrc(s: unknown): string {
  if (typeof s !== "string" || !s.startsWith("https://")) return "";
  return safeLink(s);
}

/* ---------- a flag's text, as Markdown ---------- */

/** Inline Markdown, as data to draw with React elements (never HTML). */
export type Inline =
  | { t: "text"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "link"; href: string; c: Inline[] };

/** A block of a flag's text: a paragraph (its lines, its line breaks kept),
    a heading, or a list (each item its inline content). */
export type TextBlock =
  | { kind: "p"; lines: Inline[][] }
  | { kind: "h"; level: 1 | 2 | 3; c: Inline[] }
  | ListBlock;

/** A list: bulleted, or numbered from `start`; an item may hold a list of
    its own (indented under it, or nested in rich text). */
export type ListBlock = {
  kind: "ul" | "ol";
  start: number;
  items: ListItem[];
};
export type ListItem = { c: Inline[]; subs?: ListBlock[] };

const BULLET = /^(\s*)(?:[-*+•‣◦])\s+(.*)$/;
const NUMBERED = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/;
const LOOKS_HTML =
  /<\/?(?:p|br|div|ul|ol|li|h[1-6]|strong|em|b|i|u|span|a)\b[^>]*>/i;

/**
 * A flag's text, read as Markdown: paragraphs, line breaks, headings,
 * bulleted and numbered lists, **bold**, *italic*, `code` and links. It is
 * turned into data that the panel draws as React elements, so nothing in it
 * is ever HTML on Toddle's page. Links keep only https addresses (safeLink);
 * any other link keeps its words and loses its address. Text that comes as
 * rich-text HTML is first read as text, through DOMParser (which runs
 * nothing), into the same Markdown.
 */
export function flagTextBlocks(
  raw: string,
  Parser: (new () => DOMParser) | undefined = globalThis.DOMParser,
): TextBlock[] {
  const text =
    LOOKS_HTML.test(raw) && Parser ? htmlToMarkdown(raw, Parser) : raw;
  const blocks: TextBlock[] = [];
  /* the lists open at this point, outermost first, with each one's indent */
  let lists: { list: ListBlock; indent: number }[] = [];
  for (const para of text.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/)) {
    let p: { kind: "p"; lines: Inline[][] } | null = null;
    for (const line of para.split("\n")) {
      if (!line.trim()) continue;
      const h = HEADING.exec(line);
      if (h) {
        const level = Math.min(h[1]!.length, 3) as 1 | 2 | 3;
        blocks.push({ kind: "h", level, c: inlines(h[2]!) });
        lists = [];
        p = null;
        continue;
      }
      const b = BULLET.exec(line);
      const n = b ? null : NUMBERED.exec(line);
      if (!b && !n) {
        /* a paragraph line ends any list; a blank line before it is not
           needed */
        lists = [];
        if (!p) {
          p = { kind: "p", lines: [] };
          blocks.push(p);
        }
        p.lines.push(inlines(line.trim()));
        continue;
      }
      p = null;
      const kind = b ? "ul" : "ol";
      const indent = (b ? b[1]! : n![1]!).replace(/\t/g, "    ").length;
      const body = (b ? b[2]! : n![3]!).trim();
      const item: ListItem = { c: inlines(body) };
      /* close lists indented deeper than this item */
      while (lists.length && lists[lists.length - 1]!.indent > indent) lists.pop();
      const top = lists[lists.length - 1];
      if (top && top.indent === indent && top.list.kind === kind) {
        top.list.items.push(item);
        continue;
      }
      const list: ListBlock = {
        kind,
        start: n ? Number(n[2]) : 1,
        items: [item],
      };
      if (top && indent > top.indent && top.list.items.length) {
        /* indented under the last item: a list of its own, after any it
           already has */
        const last = top.list.items[top.list.items.length - 1]!;
        (last.subs ??= []).push(list);
      } else {
        /* a new list where one of another kind (or none) was */
        if (top && top.indent === indent) lists.pop();
        const parent = lists[lists.length - 1];
        if (!parent) blocks.push(list);
        else (parent.list.items.at(-1)!.subs ??= []).push(list);
      }
      lists.push({ list, indent });
    }
  }
  return blocks;
}

/** Inline Markdown: `code` first (nothing inside it is formatting), then
    links, **bold**, *italic* / _italic_. Unclosed markers stay as text. */
export function inlines(s: string): Inline[] {
  const out: Inline[] = [];
  const push = (v: string) => {
    if (!v) return;
    const last = out[out.length - 1];
    if (last?.t === "text") last.v += v;
    else out.push({ t: "text", v });
  };
  const re =
    /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*|(?<![A-Za-z0-9])_(?!\s)(.+?)_(?![A-Za-z0-9])/g;
  let at = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    push(s.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] != null) out.push({ t: "code", v: m[1] });
    else if (m[2] != null) {
      const href = safeLink(m[3]);
      if (href) out.push({ t: "link", href, c: inlines(m[2]) });
      else
        for (const x of inlines(m[2])) {
          if (x.t === "text") push(x.v);
          else out.push(x);
        }
    } else if (m[4] != null || m[5] != null)
      out.push({ t: "strong", c: inlines((m[4] ?? m[5])!) });
    else out.push({ t: "em", c: inlines((m[6] ?? m[7])!) });
  }
  push(s.slice(at));
  return out;
}

/** Rich text to Markdown: block elements and <br> end a line, a list item
    is one line with its marker (its own paragraphs joined, as editors such
    as ProseMirror wrap them), bold and italic keep their marks, links their
    address. Scripts and styles are dropped. */
function htmlToMarkdown(html: string, Parser: new () => DOMParser): string {
  const doc = new Parser().parseFromString(html, "text/html");
  const inline = (node: Node): string => {
    let s = "";
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        s += (child.textContent ?? "").replace(/\s+/g, " ");
        continue;
      }
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === "script" || tag === "style") continue;
      if (tag === "br") s += "\n";
      else if (tag === "strong" || tag === "b") s += `**${inline(el).trim()}**`;
      else if (tag === "em" || tag === "i") s += `*${inline(el).trim()}*`;
      else if (tag === "code") s += `\`${inline(el)}\``;
      else if (tag === "a") {
        const words = inline(el).trim();
        const href = (el.getAttribute("href") ?? "").trim();
        /* an address Markdown cannot carry (none, or with a space or a
           bracket in it) keeps just the link's words */
        s += href && !/[\s()<>[\]]/.test(href) ? `[${words}](${href})` : words;
      }
      else if (tag === "ul" || tag === "ol") continue; /* a nested list: listed below its item */
      else if (/^(p|div|h[1-6]|blockquote|li)$/.test(tag)) s += " " + inline(el) + " ";
      else s += inline(el);
    }
    return s;
  };
  const blocks: string[] = [];
  const walk = (node: Node) => {
    let loose = "";
    const flush = () => {
      if (loose.trim()) blocks.push(loose.trim());
      loose = "";
    };
    for (const child of node.childNodes) {
      if (child.nodeType !== 1) {
        if (child.nodeType === 3) loose += child.textContent ?? "";
        continue;
      }
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === "script" || tag === "style") continue;
      if (tag === "ul" || tag === "ol") {
        flush();
        const lines = listLines(el, 0);
        if (lines.length) blocks.push(lines.join("\n"));
      } else if (/^h[1-6]$/.test(tag)) {
        flush();
        const t = inline(el).replace(/\s+/g, " ").trim();
        if (t) blocks.push("#".repeat(Number(tag[1])) + " " + t);
      } else if (/^(p|blockquote)$/.test(tag)) {
        flush();
        const t = inline(el)
          .split("\n")
          .map((l) => l.replace(/\s+/g, " ").trim())
          .join("\n")
          .trim();
        if (t) blocks.push(t);
      } else if (tag === "div") {
        flush();
        walk(el);
      } else loose += inline({ childNodes: [el] } as unknown as Node);
    }
    flush();
  };
  /* a list as Markdown lines: numbered from its `start`, each nested list
     indented under its item */
  const listLines = (el: Element, depth: number): string[] => {
    const ordered = el.tagName.toLowerCase() === "ol";
    let n = Math.max(0, Number(el.getAttribute("start")) || 1) - 1;
    const out: string[] = [];
    for (const li of el.children) {
      if (li.tagName.toLowerCase() !== "li") continue;
      n += 1;
      const t = inline(li).replace(/\s+/g, " ").trim();
      if (t) out.push("  ".repeat(depth) + (ordered ? `${n}. ` : "- ") + t);
      for (const sub of li.children)
        if (/^(ul|ol)$/i.test(sub.tagName)) out.push(...listLines(sub, depth + 1));
    }
    return out;
  };
  walk(doc.body);
  return blocks.join("\n\n");
}
