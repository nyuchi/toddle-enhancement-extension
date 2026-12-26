import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AttendancePanel,
  byName,
  nowParts,
  savedNote,
  sheetHref,
  takeOf,
} from "./classroom-attendance";
import { ClassroomRefused, type Take } from "./classroom-data";

afterEach(cleanup);

const STUDENTS = [
  { id: "71002", name: "Ben Tanaka" },
  { id: "71001", name: "Amara Okafor" },
  { id: "71003", name: "Chipo Ndlovu" },
];
const SHEET =
  "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit";

describe("taking attendance", () => {
  it("writes the teacher's own date and time", () => {
    expect(nowParts(new Date(2026, 0, 5, 8, 4))).toEqual({
      date: "2026-01-05",
      time: "08:04",
    });
  });

  it("marks everyone present unless the teacher changed it, by name", () => {
    const t = takeOf(
      "61001",
      "Grade 7 Science",
      byName(STUDENTS),
      { "71002": "Late" },
      new Date(2026, 11, 26, 8, 5),
    );
    expect(t).toEqual({
      courseId: "61001",
      className: "Grade 7 Science",
      date: "2026-12-26",
      time: "08:05",
      rows: [
        { name: "Amara Okafor", mark: "Present" },
        { name: "Ben Tanaka", mark: "Late" },
        { name: "Chipo Ndlovu", mark: "Present" },
      ],
    });
  });

  it("opens only Google Sheets' own address", () => {
    expect(sheetHref(SHEET)).toBe(SHEET);
    expect(
      sheetHref("https://docs.google.com.example.org/spreadsheets/d/x"),
    ).toBe("");
    expect(sheetHref("http://docs.google.com/spreadsheets/d/x")).toBe("");
    expect(sheetHref("javascript:alert(1)")).toBe("");
    expect(sheetHref("https://docs.google.com/document/d/x")).toBe("");
  });

  it("says what was saved, and where", () => {
    expect(
      savedNote({ saved: 3, link: SHEET, created: true }, "Grade 7 Science"),
    ).toBe(
      "Saved 3 students to a new Google Sheet, Attendance: Grade 7 Science, in your Drive.",
    );
    expect(savedNote({ saved: 1, link: SHEET, created: false }, "Art")).toBe(
      "Saved 1 student to Attendance: Art.",
    );
  });
});

describe("the attendance panel", () => {
  const panel = (save: (t: Take) => Promise<unknown>) =>
    render(
      <AttendancePanel
        courseId="61001"
        className="Grade 7 Science"
        students={STUDENTS}
        save={save as never}
        why={(e) =>
          e instanceof ClassroomRefused ? `why: ${e.reason}` : "why: failed"
        }
        close={() => {}}
      />,
    );

  it("lists the class by name, everyone present, and saves the marks chosen", async () => {
    const save = vi.fn(async (_t: Take) => ({
      saved: 3,
      link: SHEET,
      created: true,
    }));
    panel(save);
    const marks = screen.getAllByRole("combobox");
    expect(marks.map((m) => m.getAttribute("aria-label"))).toEqual([
      "Mark for Amara Okafor",
      "Mark for Ben Tanaka",
      "Mark for Chipo Ndlovu",
    ]);
    expect(screen.getByText("3 present")).toBeTruthy();
    fireEvent.change(marks[2]!, { target: { value: "Absent" } });
    expect(screen.getByText("2 present, 1 absent")).toBeTruthy();
    fireEvent.click(screen.getByText("Save to Google Sheets"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const take = save.mock.calls[0]![0];
    expect(take.rows.map((r) => r.mark)).toEqual([
      "Present",
      "Present",
      "Absent",
    ]);
    const status = await screen.findByRole("status");
    expect(status.textContent).toMatch(
      /Saved 3 students to a new Google Sheet/,
    );
    const open = screen.getByText("Open the sheet") as HTMLAnchorElement;
    expect(open.href).toBe(SHEET);
    expect(open.target).toBe("_blank");
    expect(open.rel).toBe("noopener noreferrer");
  });

  it("says why when it can't save", async () => {
    panel(async () => {
      throw new ClassroomRefused("not-set-up");
    });
    fireEvent.click(screen.getByText("Save to Google Sheets"));
    expect((await screen.findByRole("status")).textContent).toBe(
      "why: not-set-up ",
    );
    expect(screen.queryByText("Open the sheet")).toBeNull();
  });
});
