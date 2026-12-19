/**
 * N1 tokens: the gradebook's colours, Mzizi's (owner, 11 December 2026:
 * "We use Mzizi now purely", also inside Toddle's own grid).
 *
 * Cell colour always means SUBMISSION STATUS. These are given to the page
 * world's canvas patch as plain values (it paints them; CSS variables do not
 * reach a canvas, nor Toddle's own header table), so each is a Mzizi token's
 * light-theme value, named in MZIZI below; src/tokens/gradebook.test.ts
 * holds every one to src/tokens/mzizi-globals.css.
 *
 * Grade-scale colours are NOT here: they are data, read from Toddle per
 * assessment (GradeScaleValue.color), never set in code.
 */
/** The Mzizi tokens the gradebook paints with, by name. */
export const MZIZI = {
  "mineral-cobalt-container": "#e3f2fd",
  "mineral-cobalt-on-container": "#002966",
  "destructive-container": "#fdeded",
  error: "#b3261e",
  "mineral-gold-container": "#fff8e1",
  "exp-dusk-container": "#e4dbeb",
  "exp-dusk-on-container": "#661b9e",
  warning: "#7a5c00",
  surface: "#eeeeec",
  input: "#ffffff",
  border: "#e7e5e0",
  "text-primary": "#373635",
  "text-secondary": "#5d5d5b",
  "text-tertiary": "#7f7f7d",
  "primary-foreground": "#ffffff",
  "font-family-sans": '"Noto Sans", ui-sans-serif, system-ui, sans-serif',
} as const;

const M = MZIZI;

export interface Paint {
  readonly bg: string;
  readonly fg: string;
}

export interface StatusPaint extends Paint {
  readonly label: string;
}

export const STATUS: Readonly<Record<string, StatusPaint>> = {
  LATE_SUBMISSION: {
    bg: M["mineral-cobalt-container"],
    fg: M["mineral-cobalt-on-container"],
    label: "Late submission",
  },
  LATE: {
    bg: M["mineral-cobalt-container"],
    fg: M["mineral-cobalt-on-container"],
    label: "Late submission",
  },
  NOT_SUBMITTED: {
    bg: M["destructive-container"],
    fg: M.error,
    label: "Not submitted",
  },
  OVERDUE: {
    bg: M["mineral-gold-container"],
    fg: M.warning,
    label: "Submission overdue",
  },
  SUBMISSION_PENDING: {
    bg: M.surface,
    fg: M["text-secondary"],
    label: "Submission pending",
  },
};

/** A cell with a change not saved yet (issue 214): a colour no
    submission status uses, so it cannot be read as one. */
export const PENDING: Paint = {
  bg: M["exp-dusk-container"],
  fg: M["exp-dusk-on-container"],
};

/** A cell with no status of note. */
export const NEUTRAL: Paint = { bg: M.input, fg: M["text-primary"] };

/** On the canvas, each added cell takes the submission status of Toddle's
    own tool cell beside it, which Toddle names (data.styles.backgroundColor):
    what each name is drawn as, in Mzizi's colours (the same as STATUS), the
    text on a colour Toddle gives as a hex value, and the added columns'
    header. Sent to the page world with the columns
    (src/page-world/gradebook-grid.js only looks a name up). */
export const CANVAS_STATUS = {
  names: {
    red: { bg: M["destructive-container"], fg: M.error },
    yellow: { bg: M["mineral-gold-container"], fg: M.warning },
    blue: {
      bg: M["mineral-cobalt-container"],
      fg: M["mineral-cobalt-on-container"],
    },
    default: { bg: M.input, fg: M["text-primary"] },
  },
  hexFg: M["text-secondary"],
  headerBg: M.surface,
} as const;

/** The dash in a cell with nothing assessed. */
export const EMPTY_FG = M["text-tertiary"];

/** Text on a grade-scale badge: whichever has the higher contrast. */
export const BADGE_INK = {
  dark: M["text-primary"],
  light: M["primary-foreground"],
} as const;

/** The header cells the gradebook adds to Toddle's own header table, in
    Toddle's page (not a shadow root, so no CSS variables): Mzizi's. */
export const HEADER_STYLE = {
  cellBg: M.surface,
  divider: M.border,
  text: M["text-primary"],
  font: M["font-family-sans"],
} as const;

/** The Excel export's table (src/features/gradebook/workbook.ts): its
    header fill and its lines, Mzizi's. */
export const EXPORT_STYLE = {
  headFill: M.surface,
  line: M.border,
} as const;
