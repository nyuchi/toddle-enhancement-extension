// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  cleanShape,
  domShape,
  fieldDiff,
  fieldNames,
  maskClass,
  maskPath,
  maskToken,
  refusedFields,
} from "./mask";

/* What a report must never carry, in every spelling a page could put it. */
const NAMES = ["Alex", "Moyo", "alex", "moyo", "ALEX", "Chen", "Bo", "Tendai"];
const SECRETS = [
  "alex.moyo@school.example",
  "ALEX.MOYO@SCHOOL.EXAMPLE",
  "8001",
  "4001",
  "7 / 10",
  "Excellent work, Alex!",
  "550e8400-e29b-41d4-a716-446655440000",
];
function leaks(out: string): string[] {
  const hits: string[] = [];
  for (const n of NAMES) if (new RegExp(`\\b${n}\\b`).test(out)) hits.push(n);
  for (const s of SECRETS) if (out.includes(s)) hits.push(s);
  if (/\d{2,}/.test(out.replace(/<digits>/g, ""))) hits.push("a number");
  if (/@[^<]/.test(out)) hits.push("an address");
  if (/\s/.test(out)) hits.push("whitespace (free text)");
  return hits;
}

describe("maskToken: shapes, never data", () => {
  it("keeps the format of Toddle's keys, masking ids", () => {
    expect(maskToken("4001")).toBe("<digits>");
    expect(maskToken("4001__evaluationStatus__71_RUBRIC")).toBe(
      "<digits>__evaluationStatus__<digits>_RUBRIC",
    );
    expect(maskToken("4001__evaluationStatus__learningGoals")).toBe(
      "<digits>__evaluationStatus__learningGoals",
    );
    expect(maskToken("assessment-123")).toBe("assessment-<digits>");
    expect(maskToken("assessment123")).toBe("assessment<digits>");
    expect(maskToken("550e8400-e29b-41d4-a716-446655440000")).toBe("<uuid>");
    expect(maskToken("header:550e8400-e29b-41d4-a716-446655440000")).toBe(
      "header:<uuid>",
    );
    expect(maskToken("student")).toBe("student");
    expect(maskToken(42)).toBe("<digits>");
  });

  it("never keeps a name, an email, a mark, a comment or an id", () => {
    const tries = [
      "Alex",
      "alex",
      "ALEX",
      "Alex Moyo",
      "Moyo, Alex",
      "alex.moyo@school.example",
      "row-alex.moyo@school.example",
      "student-8001-Alex",
      "studentAlex",
      "AlexMoyo",
      "alexMoyo",
      "MoyoAlex__container___x1",
      "7 / 10",
      "7/10",
      "A+",
      "Excellent work, Alex!",
      "Excellent",
      "8001",
      "id=8001&name=Alex",
      "Tendai_Chen",
      "Bo",
      "header-Bo-Chen",
      "a7Xk2LmQ",
      "<script>alert(1)</script>",
      "x".repeat(500),
    ];
    for (const t of tries) {
      const out = maskToken(t);
      expect(leaks(out), `${t} -> ${out}`).toEqual([]);
      expect(out.length).toBeLessThanOrEqual(80);
      expect(out).toMatch(/^[A-Za-z0-9<>_\-:./$#[\](),=@+…?]*$/);
    }
    expect(maskToken("Alex Moyo")).toBe("<text>");
    expect(maskToken("studentAlex")).toBe("<word>");
    expect(maskToken("Tendai_Chen")).toBe("<word>_<word>");
    expect(maskToken("a7Xk2LmQ")).toBe("<hash>");
  });

  it("keeps structural names: Toddle's component and field names", () => {
    expect(maskToken("StudentAlerts")).toBe("StudentAlerts");
    expect(maskToken("AssessmentGradebookDataGrid")).toBe(
      "AssessmentGradebookDataGrid",
    );
    expect(maskToken("firstName")).toBe("firstName");
    expect(maskToken("assessmentToolType")).toBe("assessmentToolType");
    expect(maskToken("STANDARD_BASED_RUBRIC")).toBe("STANDARD_BASED_RUBRIC");
    expect(maskToken("MOYO")).toBe("<WORD>");
  });
});

describe("masking twice", () => {
  it("a mask masked again is the same: what is kept, read back and sent agrees", () => {
    for (const t of [
      "4001__evaluationStatus__71_RUBRIC",
      "header-cell-3",
      "col:550e8400-e29b-41d4-a716-446655440000",
      "Alex Moyo",
      "row-alex.moyo@school.example",
      "a7Xk2LmQ",
    ]) {
      const once = maskToken(t);
      expect(maskToken(once), t).toBe(once);
    }
    expect(maskPath(maskPath("/platform/12/gradebook"))).toBe(
      "/platform/<digits>/gradebook",
    );
    /* a mask's shape inside a word is still not a way through */
    expect(maskToken("<digits>Alex")).toBe("<digits><word>");
  });
});

describe("class names, paths and DOM shapes", () => {
  it("a CSS module's generated suffix is masked", () => {
    expect(maskClass("StudentAlerts__container___t3X9a")).toBe(
      "StudentAlerts__container___<hash>",
    );
    expect(maskClass("gradebook-table-header")).toBe("gradebook-table-header");
    expect(leaks(maskClass("Moyo__Alex___abc"))).toEqual([]);
  });

  it("a path keeps its pattern, never an id, a query or a fragment", () => {
    expect(maskPath("/platform/1/gradebook/assessments")).toBe(
      "/platform/<digits>/gradebook/assessments",
    );
    expect(
      maskPath(
        "https://web.toddleapp.com/platform/12/student-profile/8001/overview?email=alex.moyo@school.example#Alex",
      ),
    ).toBe("/platform/<digits>/student-profile/<digits>/overview");
    expect(leaks(maskPath("/platform/1/search/Alex%20Moyo"))).toEqual([]);
    expect(leaks(maskPath("/platform/1/u/alex.moyo@school.example"))).toEqual(
      [],
    );
  });

  it("a DOM element as tag, masked classes and child count: never its text or attributes", () => {
    const el = document.createElement("th");
    el.className = "header-leaf-node StudentRow__alex___x9Y Moyo";
    el.setAttribute("title", "Alex Moyo");
    el.setAttribute("data-email", "alex.moyo@school.example");
    el.textContent = "Alex Moyo: 7 / 10";
    el.appendChild(document.createElement("span"));
    const shape = domShape(el)!;
    expect(shape.tag).toBe("th");
    expect(shape.kids).toBe(1);
    expect(shape.cls[0]).toBe("header-leaf-node");
    expect(leaks(JSON.stringify(shape))).toEqual([]);
  });
});

describe("GraphQL shapes: names only, never values", () => {
  it("missing and added fields by name", () => {
    const answer = {
      id: "8001",
      firstName: "Alex",
      email: "alex.moyo@school.example",
      newField: "7 / 10",
      8001: { name: "Alex" },
    };
    const d = fieldDiff(["id", "firstName", "lastName", "email"], answer);
    expect(d.missing).toEqual(["lastName"]);
    expect(d.added).toEqual(["<digits>", "newField"]);
    expect(leaks(JSON.stringify(d))).toEqual([]);
    expect(fieldNames(answer)).toEqual([
      "<digits>",
      "email",
      "firstName",
      "id",
      "newField",
    ]);
  });

  it("a refusal: the field and the type Toddle named, nothing else of the message", () => {
    expect(
      refusedFields([
        { message: 'Cannot query field "subjects" on type "Course".' },
        { message: "Alex Moyo (alex.moyo@school.example) is not allowed" },
        { message: 'Cannot query field "Alex" on type "Moyo".' },
      ]),
    ).toEqual([
      { field: "subjects", type: "Course" },
      { field: "<word>", type: "<word>" },
    ]);
  });
});

describe("cleanShape: everything is cleaned again before it is kept", () => {
  it("strings masked, numbers only as small counts, bounded", () => {
    const dirty = {
      key: "Alex",
      rows: 2,
      mark: 7.5,
      big: 1234567,
      list: ["alex.moyo@school.example", "4001__evaluationStatus__71_RUBRIC"],
      "Alex Moyo": "x",
      nested: { a: { b: { c: { d: { e: "deep" } } } } },
    };
    const out = cleanShape(dirty);
    const text = JSON.stringify(out);
    expect(leaks(text)).toEqual([]);
    expect(out).toMatchObject({
      key: "<word>",
      rows: 2,
      mark: "<number>",
      big: "<number>",
      list: ["<email>", "<digits>__evaluationStatus__<digits>_RUBRIC"],
    });
    expect(text).toContain("<deep>");
  });
});
