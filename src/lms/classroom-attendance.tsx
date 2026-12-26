/**
 * Take attendance on a Google Classroom class page (issue 200, step 8):
 * every student in the class, each marked Present unless the teacher
 * chooses Absent, Late or Excused, then Save to Google Sheets. The worker
 * writes it (src/background/attendance.ts) to the class's own spreadsheet
 * in the teacher's Drive, made the first time; this panel only collects
 * the marks and says what happened.
 */
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

import { MARKS, type Mark, type Saved, type Take } from "./classroom-data";

/** The teacher's own date and time now, as the sheet writes them
    (YYYY-MM-DD and HH:MM, their own clock). Pure. */
export function nowParts(now: Date): { date: string; time: string } {
  const two = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
    time: `${two(now.getHours())}:${two(now.getMinutes())}`,
  };
}

/** A save, from the class and the marks: students by name, as the panel
    lists them, each with their mark (Present unless changed). Pure. */
export function takeOf(
  courseId: string,
  className: string,
  students: readonly { id: string; name: string }[],
  marks: Readonly<Record<string, Mark>>,
  now: Date,
): Take {
  return {
    courseId,
    className,
    ...nowParts(now),
    rows: students
      .filter((s) => s.name.trim())
      .map((s) => ({ name: s.name, mark: marks[s.id] ?? "Present" })),
  };
}

/** The students in the order the panel lists them: by name. Pure. */
export function byName<T extends { name: string }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** The spreadsheet's address, kept only when it is Google Sheets' own.
    Pure. */
export function sheetHref(link: string): string {
  try {
    const u = new URL(link);
    return u.protocol === "https:" &&
      u.hostname === "docs.google.com" &&
      u.pathname.startsWith("/spreadsheets/d/")
      ? u.href
      : "";
  } catch {
    return "";
  }
}

/** What the panel says once it is saved. Pure. */
export function savedNote(s: Saved, className: string): string {
  const who = s.saved === 1 ? "1 student" : `${s.saved} students`;
  const where = className ? `Attendance: ${className}` : "the class's sheet";
  return s.created
    ? `Saved ${who} to a new Google Sheet, ${where}, in your Drive.`
    : `Saved ${who} to ${where}.`;
}

export interface AttendanceProps {
  courseId: string;
  className: string;
  students: readonly { id: string; name: string }[];
  /** Save the marks; resolves to what was saved, or rejects with why not. */
  save(take: Take): Promise<Saved>;
  /** Why a save did not happen, in words. */
  why(e: unknown): string;
  close(): void;
}

export function AttendancePanel(p: AttendanceProps) {
  const students = byName(p.students);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const counts = MARKS.map(
    (m) =>
      [
        m,
        students.filter((s) => (marks[s.id] ?? "Present") === m).length,
      ] as const,
  );
  async function save() {
    if (busy) return;
    setBusy(true);
    setNote("");
    setLink("");
    try {
      const saved = await p.save(
        takeOf(p.courseId, p.className, students, marks, new Date()),
      );
      setNote(savedNote(saved, p.className));
      setLink(sheetHref(saved.link));
    } catch (e) {
      setNote(p.why(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Take attendance"
      className="tee-classroom-attendance flex w-96 max-w-[calc(100vw-48px)] flex-col gap-md rounded-[var(--r-card)] border border-border bg-card p-base text-foreground shadow-md"
    >
      <header className="flex flex-col gap-xs">
        <h2 className="text-base font-semibold">
          Attendance{p.className ? `, ${p.className}` : ""}
        </h2>
        <p className="text-sm text-muted-foreground">
          {counts
            .filter(([, n]) => n)
            .map(([m, n]) => `${n} ${m.toLowerCase()}`)
            .join(", ") || "No students in this class yet."}
        </p>
      </header>
      {students.length > 0 && (
        <ul className="flex max-h-80 flex-col gap-md overflow-auto">
          {students.map((s) => (
            <li
              key={s.id}
              className="tee-attendance-row flex items-center justify-between gap-md"
            >
              <span className="min-w-0 truncate text-sm">{s.name}</span>
              <NativeSelect
                size="sm"
                className="tee-attendance-mark shrink-0"
                aria-label={`Mark for ${s.name}`}
                value={marks[s.id] ?? "Present"}
                disabled={busy}
                onChange={(e) => {
                  /* read now: React clears currentTarget once the handler
                     returns, before the state update runs */
                  const mark = e.currentTarget.value as Mark;
                  setMarks((m) => ({ ...m, [s.id]: mark }));
                }}
              >
                {MARKS.map((m) => (
                  <NativeSelectOption key={m} value={m}>
                    {m}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </li>
          ))}
        </ul>
      )}
      {note && (
        <p role="status" className="text-sm">
          {note}{" "}
          {link && (
            <a
              className="tee-attendance-open underline"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open the sheet
            </a>
          )}
        </p>
      )}
      <div className="flex items-center justify-end gap-md">
        <Button
          variant="outline"
          size="toddle"
          className="tee-attendance-close cursor-pointer"
          onClick={() => p.close()}
        >
          Close
        </Button>
        <Button
          size="toddle"
          className="tee-attendance-save cursor-pointer"
          disabled={busy || students.length === 0}
          aria-busy={busy}
          title="Add this attendance to the class's Google Sheet in your Drive"
          onClick={() => void save()}
        >
          Save to Google Sheets
        </Button>
      </div>
    </section>
  );
}
