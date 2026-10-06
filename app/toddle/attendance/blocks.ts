/**
 * The Attendance dashboard's block times, as Toddle writes them in its
 * column headers ("Block 1", "8:30 - 9:50 am"). Pure: text in, minutes
 * after midnight out.
 *
 * src/attendance-page.js (the page-world half, which works out each row's
 * class now, and lends the same reading to the sidebar) has the same
 * reading in plain JavaScript; blocks.test.ts runs both on the same cases,
 * so the class under a name and the border round its column cannot
 * disagree.
 */

export interface TimeRange {
  /** Minutes after midnight, inclusive. */
  start: number;
  /** Minutes after midnight, exclusive. */
  end: number;
}

function clock(
  h: string | undefined,
  m: string | undefined,
  mer: string | null,
): number | null {
  let hours = Number(h);
  const minutes = Number(m ?? 0);
  if (hours > 23 || minutes > 59) return null;
  if (mer) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (mer === "pm" ? 12 : 0);
  }
  return hours * 60 + minutes;
}

/**
 * "8:30 - 9:50 am", "12:10 - 1:30 pm", "11:30 am – 12:50 pm", "13:00-14:20"
 * → { start, end }; null when there is no time range in the text. One am/pm
 * at the end covers both ends unless that would put the start after the end
 * (11:30 - 12:50 pm starts in the morning).
 */
export function parseTimeRange(
  text: string | null | undefined,
): TimeRange | null {
  const m = String(text ?? "")
    .toLowerCase()
    .replace(/\./g, "")
    .match(
      /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/,
    );
  if (!m || (!m[2] && !m[5] && !m[3] && !m[6])) return null;
  const endMer = m[6] || m[3] || null;
  const end = clock(m[4], m[5], endMer);
  let start: number | null;
  if (m[3]) start = clock(m[1], m[2], m[3]);
  else if (endMer) {
    start = clock(m[1], m[2], endMer);
    if (start != null && end != null && start > end)
      start = clock(m[1], m[2], endMer === "pm" ? "am" : "pm");
  } else start = clock(m[1], m[2], null);
  if (start == null || end == null || start >= end) return null;
  return { start, end };
}

/** The block whose time holds `minutes` (start inclusive, end exclusive);
    null between blocks and out of hours. */
export function currentBlock<B extends TimeRange>(
  blocks: readonly B[],
  minutes: number,
): B | null {
  for (const b of blocks) if (minutes >= b.start && minutes < b.end) return b;
  return null;
}
