// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  FIELD_LABEL_SETTINGS,
  SCHOOL_SETTINGS,
  schoolFrom,
  settingValue,
} from "./school";

describe("the school's settings, from the raw values the page half read", () => {
  it("a setting's value: JSON quotes off, space trimmed; absent is null", () => {
    expect(settingValue('"true"')).toBe("true");
    expect(settingValue(" x ")).toBe("x");
    expect(settingValue('"unclosed')).toBe('"unclosed');
    expect(settingValue(undefined)).toBe(null);
    expect(settingValue(5)).toBe(null);
  });

  it("the timetable: v3 only when the setting says exactly true", () => {
    expect(schoolFrom({ "Toddle2.0Timetable": '"true"' }).v3).toBe(true);
    expect(schoolFrom({ "Toddle2.0Timetable": "true" }).v3).toBe(true);
    for (const v of ['"false"', "", "TRUE", 1, null])
      expect(schoolFrom({ "Toddle2.0Timetable": v }).v3).toBe(false);
    expect(schoolFrom(null).v3).toBe(false);
  });

  it("the additional fields' labels, in order, or null when none is set", () => {
    expect(
      schoolFrom({
        StudentProfileFirstAdditionalFieldLabel:
          '"studentProfileFields:person_id"',
        StudentProfileSecondAdditionalFieldLabel:
          "studentProfileFields:mobile_phone",
        StudentProfileThirdAdditionalFieldLabel:
          '"studentProfileFields:student_group"',
        StudentProfileFourthAdditionalFieldLabel:
          "studentProfileFields:room_number",
        StudentProfileEighthAdditionalFieldLabel: '""',
      }).labels,
    ).toEqual([
      "studentProfileFields:person_id",
      "studentProfileFields:mobile_phone",
      "studentProfileFields:student_group",
      "studentProfileFields:room_number",
      "",
      "",
      "",
      "",
    ]);
    expect(schoolFrom({}).labels).toBe(null);
    expect(schoolFrom(["x"]).labels).toBe(null);
    /* a value is capped */
    expect(
      schoolFrom({ [FIELD_LABEL_SETTINGS[0]!]: "a".repeat(500) }).labels![0],
    ).toHaveLength(200);
  });

  it("asks for nine plain names, as the page half accepts them", () => {
    expect(SCHOOL_SETTINGS).toHaveLength(9);
    for (const n of SCHOOL_SETTINGS) expect(n).toMatch(/^[\w.:]{1,80}$/);
  });

  it("an inherited property is never read as a setting", () => {
    const raw = Object.create({ "Toddle2.0Timetable": "true" }) as object;
    expect(schoolFrom(raw).v3).toBe(false);
  });
});
