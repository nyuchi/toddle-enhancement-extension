/**
 * The school's settings in Toddle's Apollo cache, as the sidebar needs
 * them: which timetable the school is on, and the labels of the eight
 * additional profile fields. The page half (src/page-world/student-sidebar.js
 * settingsIn) only reads the raw values, by the names asked for here; what
 * they mean is worked out here, in the extension's world. Pure, tested in
 * school.test.ts.
 */

const ORDINALS = [
  "First",
  "Second",
  "Third",
  "Fourth",
  "Fifth",
  "Sixth",
  "Seventh",
  "Eighth",
] as const;

/** Toddle's setting: the school is on its newer (v3) timetable. */
export const TIMETABLE_SETTING = "Toddle2.0Timetable";

/** The setting naming each additional field's label, in order. */
export const FIELD_LABEL_SETTINGS = ORDINALS.map(
  (o) => `StudentProfile${o}AdditionalFieldLabel`,
);

/** Every setting the page half is asked to read, by the end of its key. */
export const SCHOOL_SETTINGS: readonly string[] = [
  TIMETABLE_SETTING,
  ...FIELD_LABEL_SETTINGS,
];

/** A setting's value as Toddle caches it: sometimes JSON-quoted, with
    space around; null when there is none. Pure. */
export function settingValue(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let v = raw.trim();
  if (/^".*"$/.test(v)) {
    try {
      v = String(JSON.parse(v));
    } catch {
      /* not JSON after all: as it is */
    }
  }
  return v.trim();
}

export interface SchoolSettings {
  /** on Toddle's newer timetable */
  v3: boolean;
  /** the eight additional fields' labels (i18n keys), or null when none */
  labels: string[] | null;
}

/** The school's settings from the raw values the page half read
    ({ setting name: raw value }). Pure. */
export function schoolFrom(raw: unknown): SchoolSettings {
  const r =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const own = (k: string) =>
    Object.prototype.hasOwnProperty.call(r, k) ? r[k] : undefined;
  const labels = FIELD_LABEL_SETTINGS.map((k) =>
    (settingValue(own(k)) ?? "").slice(0, 200),
  );
  return {
    v3: settingValue(own(TIMETABLE_SETTING)) === "true",
    labels: labels.some(Boolean) ? labels : null,
  };
}
