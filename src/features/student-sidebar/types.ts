/**
 * The sidebar's own view of a timetable slot. What it reads from the LMS is
 * in src/lms/data.ts.
 */
import type { Mark, Person } from "@/lms/data";

/** A timetable slot as the sidebar shows it (logic.ts blockOf). */
export interface Block {
  label: string;
  time: string;
  start: number | null;
  end: number | null;
  course: { id: string; title: string } | null;
  room: string;
  teachers: Person[];
  mark: Mark | null;
}
