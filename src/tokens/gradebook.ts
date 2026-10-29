/**
 * N1 tokens: the gradebook's submission-status colours, as Toddle's own
 * gradebook draws them (sampled from live Toddle, the same values 0.8 used).
 *
 * Cell colour always means SUBMISSION STATUS, exactly as it does everywhere
 * else in Toddle's gradebook. These are given to the page world's canvas
 * patch as plain values (it paints them; CSS variables do not reach a
 * canvas), and drawn in the table view.
 *
 * Grade-scale colours are NOT here: they are data, read from Toddle per
 * assessment (GradeScaleValue.color), never set in code.
 */
export interface Paint {
  readonly bg: string;
  readonly fg: string;
}

export interface StatusPaint extends Paint {
  readonly label: string;
}

export const STATUS: Readonly<Record<string, StatusPaint>> = {
  LATE_SUBMISSION: { bg: "#E0F7FA", fg: "#00626C", label: "Late submission" },
  LATE: { bg: "#E0F7FA", fg: "#00626C", label: "Late submission" },
  NOT_SUBMITTED: { bg: "#FFE5E8", fg: "#A31621", label: "Not submitted" },
  OVERDUE: { bg: "#FFF1D6", fg: "#8A5A00", label: "Submission overdue" },
  SUBMISSION_PENDING: {
    bg: "#F2F2F3",
    fg: "#5F666D",
    label: "Submission pending",
  },
};

/** A cell with no status of note. */
export const NEUTRAL: Paint = { bg: "#FFFFFF", fg: "#2B333B" };

/** On the canvas, each added cell takes the submission colour of Toddle's
    own tool cell beside it, which Toddle names (data.styles.backgroundColor):
    what each name is drawn as, sampled from Toddle's canvas, and the text
    on a colour Toddle gives as a hex value. Sent to the page world with the
    columns (src/page-world/gradebook-grid.js only looks a name up). */
export const CANVAS_STATUS = {
  names: {
    red: { bg: "#FFEFEF", fg: "#A31621" },
    yellow: { bg: "#FFF8E5", fg: "#8A5A00" },
    blue: { bg: "#E5FBFD", fg: "#00626C" },
    default: { bg: "#FFFFFF", fg: "#2B333B" },
  },
  hexFg: "#5F666D",
} as const;

/** The dash in a cell with nothing assessed. */
export const EMPTY_FG = "#C2C7CE";

/** Text on a grade-scale badge: whichever has the higher contrast. */
export const BADGE_INK = { dark: "#1f2933", light: "#ffffff" } as const;

/** The header cells the gradebook adds to Toddle's own header table, in
    Toddle's page (not a shadow root): the values 0.8 drew them in, or
    Toddle's own where src/tokens/live.ts adopted them. */
export const HEADER_STYLE = {
  cellBg: "var(--tee-live-surface-secondary-enabled, #fafafb)",
  divider: "var(--tee-live-border-primary, #d5d8de)",
  text: "var(--tee-live-text-primary, #3a434d)",
} as const;

/** The Excel export's table (src/features/gradebook/workbook.ts): its
    header fill and its lines, as Toddle's gradebook header draws them. */
export const EXPORT_STYLE = {
  headFill: "#EEF0F2",
  line: "#D5D8DE",
} as const;
