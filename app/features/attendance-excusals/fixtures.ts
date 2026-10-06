/* Made-up excusals and a made-up timetable for the Excusals tab's tests
   (field names as Toddle's answers have them; every name and value here is
   fictional). */
import type {
  BellPeriod,
  Excusal,
  ExcusalData,
} from "@/toddle/attendance/excusals-data";

/* The day's timetable, as the Students tab's headers show it: Block 1
   8:00 – 9:20 am, Block 2 9:30 – 10:50 am, Advisory 10:55 am – 12:05 pm,
   Block 3 12:10 – 1:30 pm, Block 4 1:40 – 3:00 pm. */
export const BELL: BellPeriod[] = [
  { id: "101", label: "Block 1", abbreviation: "P1", start: 480, end: 560 },
  { id: "102", label: "Block 2", abbreviation: "P2", start: 570, end: 650 },
  { id: "105", label: "Advisory", abbreviation: "Adv", start: 655, end: 725 },
  { id: "103", label: "Block 3", abbreviation: "P3", start: 730, end: 810 },
  { id: "104", label: "Block 4", abbreviation: "P4", start: 820, end: 900 },
];

/* What the excusal itself says of a period: times that were seen to be
   wrong (07:00 – 07:30 for Block 1). */
export const p = (
  id: string,
  abbreviation: string,
  label: string,
  start: number | null = 420,
  end: number | null = 450,
) => ({ id, label, abbreviation, start, end });

export function excusal(over: Partial<Excusal> = {}): Excusal {
  return {
    id: "9001",
    durationType: "SINGLE_DAY",
    startDate: "2026-10-06",
    endDate: "2026-10-06",
    reason: "Appointment",
    status: "APPROVED",
    student: {
      id: "8101",
      firstName: "Student",
      middleName: "",
      lastName: "One",
      preferredName: "",
      grade: "Grade 11",
      yearGroup: "Class of 2028",
    },
    periods: [],
    ...over,
  };
}

export function data(over: Partial<ExcusalData> = {}): ExcusalData {
  return {
    version: 1,
    all: [],
    active: [],
    bell: BELL,
    headers: { day: null, blocks: [] },
    rotation: null,
    ...over,
  };
}
