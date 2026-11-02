// @vitest-environment node
import { describe, expect, it } from "vitest";

import { LOCKED_TEXT, SCHOOL_TEXT, licenceLine, menuView } from "./model";

const ALL_ON = {
  enabled: true,
  flagVisibility: true,
  myClasses: true,
  sidebar: true,
  teacherNames: true,
  gradebook: true,
  gradebookExport: true,
  attendance: true,
  attendanceStudents: true,
  attendanceExcusals: true,
};
const LICENSED_KEYS = [
  "sidebar",
  "teacherNames",
  "gradebook",
  "gradebookExport",
  "attendance",
  "attendanceStudents",
  "attendanceExcusals",
] as const;
const LICENSED = { ready: true, valid: true };
const UNLICENSED = { ready: true, valid: false };

describe("menuView", () => {
  it("a module the school set: shown as the school set it, locked, and says so", () => {
    const v = menuView(
      { ...ALL_ON, sidebar: true, myClasses: true },
      true,
      LICENSED,
      { sidebar: false, myClasses: false, gradebookExport: true },
    );
    expect(v.sidebar).toEqual({
      checked: false,
      disabled: true,
      lock: SCHOOL_TEXT,
    });
    expect(v.myClasses).toEqual({
      checked: false,
      disabled: true,
      lock: SCHOOL_TEXT,
    });
    expect(v.gradebookExport.lock).toBe(SCHOOL_TEXT);
    /* the rest stay the teacher's */
    expect(v.teacherNames).toEqual({
      checked: true,
      disabled: false,
      lock: "",
    });
  });

  it("the school turning a module off makes its parts inert; no licence says so before the school does", () => {
    const v = menuView(ALL_ON, true, LICENSED, { attendance: false });
    expect(v.attendanceStudents.disabled).toBe(true);
    expect(v.attendanceStudents.lock).toBe("");
    const off = menuView({ ...ALL_ON, flagVisibility: true }, true, LICENSED, {
      flagVisibility: false,
    });
    expect(off.flags.disabled).toBe(true);
    expect(
      menuView(ALL_ON, true, UNLICENSED, { sidebar: true }).sidebar.lock,
    ).toBe(LOCKED_TEXT);
  });

  it("a module off: its parts keep their choice but cannot be changed", () => {
    const v = menuView(
      { ...ALL_ON, gradebook: false, attendance: false },
      true,
      LICENSED,
    );
    for (const k of [
      "gradebookExport",
      "attendanceStudents",
      "attendanceExcusals",
    ] as const)
      expect(v[k]).toEqual({ checked: true, disabled: true, lock: "" });
    expect(v.gradebook).toEqual({ checked: false, disabled: false, lock: "" });
    expect(v.sidebar.disabled).toBe(false);
  });

  it("licensed and on: every switch is live and on", () => {
    const v = menuView(ALL_ON, true, LICENSED);
    for (const k of ["flags", "myClasses", ...LICENSED_KEYS] as const)
      expect(v[k]).toEqual({ checked: true, disabled: false, lock: "" });
    expect(v.dimmed).toBe(false);
  });

  it("without a licence the licensed switches are off, locked, and say why", () => {
    const v = menuView(ALL_ON, true, UNLICENSED);
    for (const k of LICENSED_KEYS)
      expect(v[k]).toEqual({
        checked: false,
        disabled: true,
        lock: LOCKED_TEXT,
      });
    expect(v.myClasses.disabled).toBe(false);
  });

  it("keeps the teacher's own choice for when a licence arrives", () => {
    const off = { ...ALL_ON, sidebar: false };
    expect(menuView(off, true, LICENSED).sidebar.checked).toBe(false);
    expect(menuView(ALL_ON, true, LICENSED).sidebar.checked).toBe(true);
  });

  it("while the licence is unknown, licensed switches wait without claiming a lock", () => {
    const v = menuView(ALL_ON, true, { ready: false, valid: false });
    expect(v.sidebar).toEqual({ checked: false, disabled: true, lock: "" });
    expect(menuView(ALL_ON, true, null).sidebar.lock).toBe("");
  });

  it("master off: every other switch is inert, flags included, and dimmed", () => {
    const v = menuView({ ...ALL_ON, enabled: false }, true, LICENSED);
    expect(v.enabled).toEqual({ checked: false, disabled: false, lock: "" });
    for (const k of ["flags", "myClasses", ...LICENSED_KEYS] as const)
      expect(v[k].disabled).toBe(true);
    expect(v.dimmed).toBe(true);
  });

  it("flags follow their own key: Show student flags is off while they are concealed", () => {
    expect(menuView(ALL_ON, false, LICENSED).flags.checked).toBe(false);
    expect(menuView(ALL_ON, true, LICENSED).flags.checked).toBe(true);
  });
});

describe("licenceLine", () => {
  const fmt = () => "Oct 5, 2027";

  it("says it is checking until the licence is known", () => {
    expect(licenceLine(null, fmt).text).toBe("Checking your licence…");
    expect(licenceLine({ ready: false, valid: false }, fmt).text).toBe(
      "Checking your licence…",
    );
  });

  it("names the plan and the end date", () => {
    expect(
      licenceLine({ ready: true, valid: true, expires: new Date() }, fmt),
    ).toEqual({
      text: "Individual licence · until Oct 5, 2027",
      valid: true,
      link: "Licence details",
    });
    expect(
      licenceLine({ ready: true, valid: true, plan: "org" }, fmt).text,
    ).toBe("Organisation licence");
  });

  it("a licence for another account, or revoked, says why in words", () => {
    const reason = "This licence is for s…@school.example.";
    expect(
      licenceLine(
        { ready: true, valid: false, binding: "mismatch", reason },
        fmt,
      ).text,
    ).toBe(reason);
    expect(
      licenceLine({ ready: true, valid: false, revoked: true, reason }, fmt)
        .text,
    ).toBe(reason);
  });

  it("the school's licence (Chrome policy) says so, and never offers to enter a key", () => {
    expect(
      licenceLine({ ready: true, valid: true, plan: "org", managed: true }, fmt)
        .text,
    ).toBe("Organisation licence from your school");
    expect(
      licenceLine(
        { ready: true, valid: false, managed: true, reason: "expired" },
        fmt,
      ).link,
    ).toBe("Licence details");
  });

  it("otherwise: not licensed, and offers to enter a key", () => {
    expect(
      licenceLine({ ready: true, valid: false, reason: "no key" }, fmt),
    ).toEqual({
      text: "Not licensed",
      valid: false,
      link: "Enter a licence key",
    });
  });

  it("the flag visibility module: its own switch, and off makes Show student flags inert (flags are Toddle's)", () => {
    const on = menuView(ALL_ON, true, LICENSED);
    expect(on.flagVisibility).toEqual({
      checked: true,
      disabled: false,
      lock: "",
    });
    const off = menuView({ ...ALL_ON, flagVisibility: false }, false, LICENSED);
    expect(off.flagVisibility).toEqual({
      checked: false,
      disabled: false,
      lock: "",
    });
    expect(off.flags.disabled).toBe(true);
    expect(off.sidebar.disabled).toBe(false);
    expect(off.dimmed).toBe(false);
    /* free: no licence needed to switch it */
    expect(menuView(ALL_ON, true, UNLICENSED).flagVisibility.disabled).toBe(
      false,
    );
  });
});
