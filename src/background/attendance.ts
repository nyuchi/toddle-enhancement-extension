/**
 * Google Classroom attendance, written to a Google Sheet in the teacher's
 * own Drive (issue 200, step 8; owner, 11 December 2026: "For attendance
 * in Google Classroom our extension takes attendance for the class", and
 * "It exports to Google Sheets"; 26 December 2026: one sheet per class,
 * marked Present, Absent, Late or Excused).
 *
 * Classroom has no attendance of its own, so the teacher takes it in the
 * extension, on a class page, and saves it. The worker, and only the
 * worker, writes it with the teacher's Google sign-in: one spreadsheet per
 * class, made by the extension the first time and kept by its id in this
 * extension's own storage (SHEETS_KEY), with each save appended as rows
 * (date, time, student, mark). Nothing reaches Nyuchi.
 *
 * The sign-in asks for `drive.file` on top of the class list's scopes, on
 * the teacher's first save only: it reaches only the files the extension
 * makes (Google counts it as non-sensitive). A content script never names
 * a spreadsheet: the worker writes only to the one it made for that class,
 * or makes a new one. Values go in as typed (RAW), so a name is never read
 * as a formula.
 */
import { SCOPES, type Deps } from "./classroom";

export const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
/** The class list's scopes, and the files the extension makes in Drive. */
export const ATTENDANCE_SCOPES = [
  ...SCOPES,
  "https://www.googleapis.com/auth/drive.file",
] as const;
/** The marks a teacher can choose, in the order shown. */
export const MARKS = ["Present", "Absent", "Late", "Excused"] as const;
export type Mark = (typeof MARKS)[number];
/** The spreadsheet's one tab, and its heading row. */
export const TAB = "Attendance";
export const HEADER = ["Date", "Time", "Student", "Mark"] as const;
/** Where the worker keeps each class's spreadsheet id: { courseId: id }. */
export const SHEETS_KEY = "teeClassroomSheets";

const ID = /^\d{1,30}$/;
/* a spreadsheet's id, as Google makes them */
const SHEET_ID = /^[A-Za-z0-9_-]{20,100}$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/* a class of 500 at most in one save */
const MAX_ROWS = 500;

export interface Take {
  courseId: string;
  className: string;
  /* the teacher's own date and time, as YYYY-MM-DD and HH:MM */
  date: string;
  time: string;
  rows: { name: string; mark: Mark }[];
}

/** The attendance in a message, checked field by field, or null. Pure. */
export function takeFrom(v: unknown): Take | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  if (!ID.test(s("courseId")) || !DATE.test(s("date")) || !TIME.test(s("time")))
    return null;
  if (!Array.isArray(o.rows) || !o.rows.length || o.rows.length > MAX_ROWS)
    return null;
  const rows: Take["rows"] = [];
  for (const r of o.rows as unknown[]) {
    if (!r || typeof r !== "object") return null;
    const row = r as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!name || !(MARKS as readonly unknown[]).includes(row.mark)) return null;
    rows.push({ name: name.slice(0, 200), mark: row.mark as Mark });
  }
  return {
    courseId: s("courseId"),
    className: s("className").trim().slice(0, 150),
    date: s("date"),
    time: s("time"),
    rows,
  };
}

/** The spreadsheet's own address, from its id. Pure. */
export function sheetLink(id: string): string {
  return SHEET_ID.test(id)
    ? `https://docs.google.com/spreadsheets/d/${id}/edit`
    : "";
}

/** The spreadsheet's title, from the class's name. Pure. */
export function sheetTitle(className: string): string {
  return className ? `Attendance: ${className}` : "Attendance";
}

/** A new spreadsheet: its title, its one tab and that tab's heading row,
    frozen. Pure. */
export function createBody(className: string): unknown {
  return {
    properties: { title: sheetTitle(className) },
    sheets: [
      {
        properties: { title: TAB, gridProperties: { frozenRowCount: 1 } },
        data: [
          {
            startRow: 0,
            startColumn: 0,
            rowData: [
              {
                values: HEADER.map((h) => ({
                  userEnteredValue: { stringValue: h },
                })),
              },
            ],
          },
        ],
      },
    ],
  };
}

/** Where a save's rows go: the end of the tab, as typed. Pure. */
export function appendUrl(id: string): string {
  return `${SHEETS_API}/${id}/values/${encodeURIComponent(`${TAB}!A:D`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
}

/** A save's rows, one per student. Pure. */
export function rowsOf(take: Take): string[][] {
  return take.rows.map((r) => [take.date, take.time, r.name, r.mark]);
}

/** Each class's spreadsheet id, kept by the worker. */
export interface SheetStore {
  get(courseId: string): Promise<string | null>;
  set(courseId: string, id: string): Promise<void>;
}

export type Saved =
  | { ok: true; saved: number; link: string; created: boolean }
  | { ok: false; error: "not-set-up" | "signed-out" | "refused" | "failed" };

type Sent =
  | { ok: true; json: unknown }
  | { ok: false; error: "not-set-up" | "signed-out" | "refused" | "failed" };

/* One request to the Sheets API with the teacher's token: a stale token
   forgotten and asked once more, as Classroom's questions do. */
async function post(
  deps: Deps,
  url: string,
  body: unknown,
  interactive: boolean,
): Promise<Sent> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let token: string | null;
    try {
      token = await deps.token(interactive, ATTENDANCE_SCOPES);
    } catch (e) {
      return {
        ok: false,
        error:
          e instanceof Error && e.message === "not-set-up"
            ? "not-set-up"
            : "signed-out",
      };
    }
    if (!token) return { ok: false, error: "signed-out" };
    let res: Response;
    try {
      res = await deps.fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      });
    } catch {
      return { ok: false, error: "failed" };
    }
    if (res.status === 401 && attempt === 0) {
      await deps.drop(token);
      continue;
    }
    if (res.status === 401) return { ok: false, error: "signed-out" };
    if (res.status === 403 || res.status === 404)
      return { ok: false, error: "refused" };
    if (!res.ok) return { ok: false, error: "failed" };
    try {
      return { ok: true, json: await res.json() };
    } catch {
      return { ok: true, json: null };
    }
  }
  return { ok: false, error: "signed-out" };
}

/** Save a class's attendance (checked by takeFrom) to its spreadsheet:
    appended to the one the extension made for the class, or to a new one
    when there is none, or it was deleted or is no longer the teacher's. */
export async function saveAttendance(
  take: Take,
  deps: Deps,
  store: SheetStore,
  interactive = true,
): Promise<Saved> {
  const rows = rowsOf(take);
  const kept = await store.get(take.courseId);
  if (kept && SHEET_ID.test(kept)) {
    const r = await post(deps, appendUrl(kept), { values: rows }, interactive);
    if (r.ok)
      return {
        ok: true,
        saved: rows.length,
        link: sheetLink(kept),
        created: false,
      };
    if (r.error !== "refused") return r;
    /* gone, or no longer reachable with drive.file: a new one */
  }
  const made = await post(
    deps,
    SHEETS_API,
    createBody(take.className),
    interactive,
  );
  if (!made.ok) return made;
  const json =
    made.json && typeof made.json === "object"
      ? (made.json as Record<string, unknown>)
      : {};
  const id = typeof json.spreadsheetId === "string" ? json.spreadsheetId : "";
  if (!SHEET_ID.test(id)) return { ok: false, error: "failed" };
  await store.set(take.courseId, id);
  const r = await post(deps, appendUrl(id), { values: rows }, interactive);
  return r.ok
    ? { ok: true, saved: rows.length, link: sheetLink(id), created: true }
    : r;
}

/** chrome's own: each class's spreadsheet id in this extension's storage. */
export function chromeSheets(): SheetStore {
  const all = async (): Promise<Record<string, string>> => {
    const got = await chrome.storage.local.get([SHEETS_KEY]);
    const v = got[SHEETS_KEY];
    return v && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, string>)
      : {};
  };
  return {
    async get(courseId) {
      const id = (await all())[courseId];
      return typeof id === "string" ? id : null;
    },
    async set(courseId, id) {
      await chrome.storage.local.set({
        [SHEETS_KEY]: { ...(await all()), [courseId]: id },
      });
    },
  };
}
