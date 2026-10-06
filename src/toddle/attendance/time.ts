/**
 * Times of day as the Attendance dashboard writes them: 12-hour, "8:00 am",
 * and a range with one am/pm when both ends share it ("8:00 – 10:50 am",
 * "11:30 am – 12:50 pm"). Pure: minutes after midnight in, text out.
 */

function hm(minutes: number): { text: string; pm: boolean } {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return { text: `${h}:${String(m % 60).padStart(2, "0")}`, pm: h24 >= 12 };
}

/** 570 → "9:30 am"; 0 → "12:00 am"; 720 → "12:00 pm". */
export function formatClock(minutes: number): string {
  const t = hm(minutes);
  return `${t.text} ${t.pm ? "pm" : "am"}`;
}

/** 480, 650 → "8:00 – 10:50 am"; 690, 770 → "11:30 am – 12:50 pm". The
    first am/pm is dropped when both ends share it. */
export function formatRange(start: number, end: number): string {
  const a = hm(start);
  const b = hm(end);
  const mer = (pm: boolean) => (pm ? "pm" : "am");
  return a.pm === b.pm
    ? `${a.text} – ${b.text} ${mer(b.pm)}`
    : `${a.text} ${mer(a.pm)} – ${b.text} ${mer(b.pm)}`;
}

/** 170 → "2h 50m"; 45 → "45m"; 120 → "2h". */
export function formatSpan(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}m`;
  return r ? `${h}h ${r}m` : `${h}h`;
}
