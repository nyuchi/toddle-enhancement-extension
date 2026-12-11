// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { onFor } from "./page";

import {
  ageOn,
  blockHeading,
  blocksTaughtBy,
  classesTaughtBy,
  mergePeople,
  primaryGroup,
  staffRows,
  clockText,
  codeColour,
  dayState,
  gradeLine,
  groupActions,
  groupMailto,
  MAILTO_MAX,
  initials,
  labelText,
  mailtoAddresses,
  mailtoHref,
  markSummary,
  messageTarget,
  noMailAppText,
  photoSrc,
  pickNow,
  primaryOne,
  profileHrefFor,
  profileUrl,
  shownFields,
  teacherList,
  telHref,
  todayList,
  weekOf,
  dayName,
  classWeek,
  classRoomOf,
} from "./logic";
import type { Day, Person } from "@/lms/data";

const p = (id: string, name: string, email = "", title = ""): Person => ({
  id,
  name,
  email,
  title,
});

describe("a class's teachers", () => {
  it("primary first and marked, each once, with email", () => {
    const list = teacherList({
      primaryTeachers: [p("2", "Sam Price")],
      teachers: [
        p("1", "Ada Huang", "ada@school.example", "Teacher"),
        p("2", "Sam Price", "sam@school.example", "Head of Biology"),
      ],
    });
    expect(list).toEqual([
      {
        id: "2",
        name: "Sam Price",
        email: "sam@school.example",
        title: "Head of Biology",
        primary: true,
      },
      {
        id: "1",
        name: "Ada Huang",
        email: "ada@school.example",
        title: "Teacher",
        primary: false,
      },
    ]);
    expect(teacherList(null)).toEqual([]);
  });

  it("two teachers both linked as primary: one Primary, or none (0.8.3)", () => {
    const ada = p("1", "Ada Huang");
    const sam = p("2", "Sam Price");
    const marked = (l: ReturnType<typeof teacherList>) =>
      l.filter((t) => t.primary).map((t) => t.id);
    /* ELA on live Toddle: both teachers came back as primary */
    const ela = { primaryTeachers: [ada, sam], teachers: [ada, sam] };
    expect(marked(teacherList(ela))).toEqual([]);
    expect(teacherList(ela)).toHaveLength(2);
    /* the timetable settles it, when it names one of them */
    expect(marked(teacherList(ela, [sam]))).toEqual(["2"]);
    expect(teacherList(ela, [sam])[0]?.id).toBe("2");
    /* ...but not when it names both, or someone else */
    expect(marked(teacherList(ela, [ada, sam]))).toEqual([]);
    expect(marked(teacherList(ela, [p("9", "Cover")]))).toEqual([]);
    /* one primary from the roster: that one, whatever the timetable says */
    const one = { primaryTeachers: [ada], teachers: [ada, sam] };
    expect(marked(teacherList(one, [sam]))).toEqual(["1"]);
    /* no primary set: the timetabled teacher, if exactly one */
    const none = { primaryTeachers: [], teachers: [ada, sam] };
    expect(marked(teacherList(none))).toEqual([]);
    expect(marked(teacherList(none, [ada]))).toEqual(["1"]);
    expect(marked(teacherList(none, [ada, ada]))).toEqual(["1"]);
    /* the class list's line names the same one, or nobody */
    expect(primaryOne(ela)).toBeNull();
    expect(primaryOne(one)?.name).toBe("Ada Huang");
  });
});

describe("a staff member", () => {
  it("everything known of them, from every place that names them: the first of each field", () => {
    expect(
      mergePeople([
        { ...p("5004", "Ian Page", "", "Head of Science"), photo: "" },
        {
          ...p("5004", "", "ian.page@school.example", "Teacher"),
          role: "Teacher",
          photo: "https://img.example/ian.png",
        },
      ]),
    ).toEqual({
      id: "5004",
      name: "Ian Page",
      email: "ian.page@school.example",
      title: "Head of Science",
      role: "Teacher",
      photo: "https://img.example/ian.png",
    });
    expect(mergePeople([])).toBeNull();
  });

  it("their rows: the Display Title, and the role only when it says more", () => {
    expect(
      staffRows({ ...p("1", "Ian", "", "Head of Science"), role: "Teacher" }),
    ).toEqual([
      { label: "Title", value: "Head of Science" },
      { label: "Role", value: "Teacher" },
    ]);
    /* a title that is only the role (no Display Title set): once */
    expect(
      staffRows({ ...p("1", "Ian", "", "Teacher"), role: "teacher" }),
    ).toEqual([{ label: "Title", value: "Teacher" }]);
    expect(staffRows(p("1", "Ian"))).toEqual([]);
    expect(staffRows(null)).toEqual([]);
  });

  it("the student's classes they are on, Primary as the class view marks it", () => {
    const ian = p("5004", "Ian Page");
    const tari = p("5001", "Tari Teacher");
    const classes = [
      {
        id: "7001",
        title: "Biology 1",
        course: "Biology",
        primaryTeachers: [p("5003", "Sam Price")],
        teachers: [p("5003", "Sam Price")],
      },
      {
        id: "7004",
        title: "Chemistry 1",
        course: "Chemistry",
        primaryTeachers: [ian],
        teachers: [ian, tari],
      },
      /* both linked as primary: on it, but no Primary (as the class view) */
      {
        id: "7005",
        title: "ELA 1",
        course: "",
        primaryTeachers: [ian, tari],
        teachers: [tari],
      },
    ];
    expect(classesTaughtBy(classes, "5004")).toEqual([
      { id: "7004", title: "Chemistry 1", course: "Chemistry", primary: true },
      { id: "7005", title: "ELA 1", course: "", primary: false },
    ]);
    expect(classesTaughtBy(classes, "5001").map((c) => c.primary)).toEqual([
      false,
      false,
    ]);
    expect(classesTaughtBy(classes, "9999")).toEqual([]);
    expect(classesTaughtBy(null, "5004")).toEqual([]);
  });

  it("today's blocks they teach the student, from the timetable's own teachers", () => {
    const day: Day = {
      slots: [
        {
          id: "a",
          periodId: "p1",
          label: "Block 1",
          start: 510,
          end: 590,
          course: { id: "7001", title: "Biology 1" },
          room: "Room 4",
          teachers: [p("5003", "Sam Price")],
        },
        {
          id: "b",
          periodId: "p3",
          label: "Block 3",
          start: 690,
          end: 770,
          course: { id: "7004", title: "Chemistry 1" },
          room: "Lab 2",
          teachers: [p("5004", "Ian Page")],
        },
      ],
      marks: {},
      byCourse: {},
      daily: null,
    };
    expect(
      blocksTaughtBy(day, "5004").map((b) => [b.label, b.course?.id, b.room]),
    ).toEqual([["Block 3", "7004", "Lab 2"]]);
    expect(blocksTaughtBy(day, "5001")).toEqual([]);
    expect(blocksTaughtBy(null, "5004")).toEqual([]);
  });
});

describe("the primary teachers of a tab's classes, as one group", () => {
  it("only the primary teachers, each once, with the classes they are primary for", () => {
    const ian = p("5004", "Ian Page", "ian@school.example");
    const sam = p("5003", "Sam Price", "sam@school.example");
    const tari = p("5001", "Tari Teacher");
    const group = primaryGroup([
      { id: "7001", title: "Biology 1", primaryTeachers: [sam] },
      { id: "7004", title: "Chemistry 1", primaryTeachers: [ian] },
      /* both linked as primary: both in the group */
      { id: "7005", title: "ELA 1", primaryTeachers: [sam, tari] },
      /* no primary teacher: nobody from it */
      { id: "7003", title: "Physics 1", primaryTeachers: [] },
    ]);
    expect(group.map((m) => [m.id, m.classes, m.primary])).toEqual([
      ["5003", ["Biology 1", "ELA 1"], false],
      ["5004", ["Chemistry 1"], false],
      ["5001", ["ELA 1"], false],
    ]);
    /* their emails go to the group's Email and Copy as a class's do */
    expect(groupActions(group).emails).toEqual([
      "sam@school.example",
      "ian@school.example",
    ]);
    expect(groupActions(group).missing).toBe(1);
    expect(primaryGroup([])).toEqual([]);
  });

  it("a class twice (a double period) lists it once; an email found later is kept", () => {
    const sam = p("5003", "Sam Price");
    const group = primaryGroup([
      { id: "7001", title: "Biology 1", primaryTeachers: [sam] },
      {
        id: "7001",
        title: "Biology 1",
        primaryTeachers: [{ ...sam, email: "sam@school.example" }],
      },
    ]);
    expect(group).toEqual([
      {
        id: "5003",
        name: "Sam Price",
        email: "sam@school.example",
        title: "",
        primary: false,
        classes: ["Biology 1"],
      },
    ]);
  });
});

describe("messages and email", () => {
  it("a person's button: Toddle's chat when it can, else email, else none", () => {
    const sam = { id: "2", name: "Sam Price", email: "sam@school.example" };
    expect(messageTarget(sam, false)).toEqual({
      kind: "email",
      label: "Email Sam Price",
      href: "mailto:sam@school.example",
    });
    expect(messageTarget(sam, true)).toEqual({
      kind: "toddle",
      label: "Message Sam Price",
    });
    expect(messageTarget({ ...sam, email: "" }, false)).toBeNull();
    /* Toddle's chat opens a person by a numeric id only */
    expect(messageTarget({ ...sam, id: "x" }, true)?.kind).toBe("email");
  });

  it("a family channel: Toddle's chat, never an email to fall back to", () => {
    const family = {
      id: "8001",
      name: "Moyo, Alex",
      email: "x@y.example",
      family: true,
    };
    expect(messageTarget(family, true)).toEqual({
      kind: "toddle",
      label: "Message the family of Moyo, Alex",
    });
    expect(messageTarget(family, false)).toBeNull();
  });

  it("an address cannot add recipients or headers to a mailto: link (finding 5)", () => {
    for (const bad of [
      "mum@x.com?bcc=attacker@evil.example",
      "mum@x.com&cc=a@b.co",
      "mum%40x.com@evil.example",
      "a,b@x.com",
      "a;b@x.com",
      "a@x.com?subject=hi",
      "javascript:alert(1)@x.com",
    ])
      expect(mailtoHref(bad), bad).toBe("");
    expect(mailtoHref("first.last+tag@school.example")).toBe(
      "mailto:first.last%2Btag@school.example",
    );
    expect(mailtoHref(null)).toBe("");
  });

  it("one mailto: for a group: every valid address on one To line", () => {
    expect(
      groupMailto(["ian.page@school.example", "tari.teacher@school.example"]),
    ).toBe("mailto:ian.page@school.example,tari.teacher@school.example");
    expect(groupMailto([])).toBe("");
    expect(groupMailto(["", "not an email", null])).toBe("");
    expect(groupMailto(["nope", "ada.huang@school.example"])).toBe(
      "mailto:ada.huang@school.example",
    );
  });

  it("a group's mailto: cannot be steered into extra recipients or headers", () => {
    for (const bad of [
      "a@x.example?cc=evil@x.example",
      "a@x.example&bcc=evil@x.example",
      "a@x.example,evil@x.example",
      "a@x.example?body=hi",
      "a b@x.example",
      "<a@x.example>",
    ])
      expect(groupMailto([bad]), bad).toBe("");
  });

  it("a group's email and copy take every ticked teacher with an email", () => {
    const out = groupActions([
      { email: "ian.page@school.example" },
      { email: "" },
      { email: " tari.teacher@school.example " },
    ]);
    expect(out).toEqual({
      count: 3,
      emails: ["ian.page@school.example", "tari.teacher@school.example"],
      mailto: "mailto:ian.page@school.example,tari.teacher@school.example",
      missing: 1,
    });
    expect("one" in out).toBe(false); // email only: nothing to message
    expect(groupActions([])).toMatchObject({ mailto: "", count: 0 });
  });

  it("the addresses in a link, and what the notice says when no email app opened", () => {
    expect(mailtoAddresses("mailto:a@x.example,b%2Bc@x.example")).toEqual([
      "a@x.example",
      "b+c@x.example",
    ]);
    expect(mailtoAddresses("mailto:%E0")).toEqual([]);
    expect(noMailAppText(["a@x.example"], true)).toBe(
      "No email app opened, so the address is copied. Paste into a new email.",
    );
    expect(noMailAppText(["a@x.example", "b@x.example"], true)).toBe(
      "No email app opened, so the addresses are copied. Paste into a new email.",
    );
    expect(noMailAppText(["a@x.example"], false)).toBe(
      "No email app opened: this computer has none set up for email links. The address: a@x.example",
    );
  });

  it("a phone number as a tel: link, its digits only", () => {
    expect(telHref("+263 77 123 4567")).toBe("tel:+263771234567");
    expect(telHref("ext. only")).toBe("");
  });
});

describe("the school's fields and the student", () => {
  it("a label key as words", () => {
    expect(labelText("studentProfileFields:student_group")).toBe(
      "Student Group",
    );
    expect(labelText("studentProfileFields:room_number")).toBe("Room number");
    expect(labelText("common:religion_local")).toBe("Religion local");
    expect(labelText("")).toBe("");
  });

  it("only Student Group and Room number are shown, found by label in any slot", () => {
    const labels = [
      "studentProfileFields:person_id",
      "studentProfileFields:mobile_phone",
      "studentProfileFields:student_group",
      "studentProfileFields:room_number",
      "",
      "",
      "",
      "",
    ];
    const values = ["P-1", "+263 77 000 0000", "Kudu", "B12", "", "", "", ""];
    expect(shownFields(labels, values)).toEqual([
      { label: "Student Group", value: "Kudu" },
      { label: "Room number", value: "B12" },
    ]);
    /* another school: the group in slot 7 */
    const other = [
      "",
      "",
      "",
      "",
      "",
      "",
      "studentProfileFields:student_group",
      "",
    ];
    expect(
      shownFields(other, ["a", "b", "c", "", "", "", "Impala", ""]),
    ).toEqual([{ label: "Student Group", value: "Impala" }]);
    /* no labels known: nothing */
    expect(shownFields(null, values)).toEqual([]);
  });

  it("age in whole years, from the date of birth", () => {
    const on = (y: number, m: number, d: number) => new Date(y, m - 1, d);
    expect(ageOn("2014-10-01", on(2026, 10, 1))).toBe(12); // birthday today
    expect(ageOn("2014-10-02", on(2026, 10, 1))).toBe(11); // tomorrow
    expect(ageOn("2014-10-01T00:00:00.000Z", on(2026, 10, 2))).toBe(12);
    expect(ageOn("02/10/2014", on(2026, 10, 1))).toBe(11); // DD/MM/YYYY
    expect(ageOn("2012-02-29", on(2026, 2, 28))).toBe(13); // leap day: not yet
    expect(ageOn("2012-02-29", on(2026, 3, 1))).toBe(14);
    expect(ageOn("2012-02-29", on(2028, 2, 29))).toBe(16);
    for (const bad of ["", "soon", "2014-13-01", "31/02/2014", "2030-01-01"])
      expect(ageOn(bad, on(2026, 10, 1)), bad).toBeNull();
  });

  it("the header's line: the year group's grade, the age, the year group", () => {
    const student = {
      grade: "Grade 11",
      yearGroup: "Class of 2028",
      dob: "2010-03-04",
    } as Parameters<typeof gradeLine>[0];
    expect(gradeLine(student, new Date(2026, 9, 5))).toBe(
      "Grade 11 · Age 16 · Class of 2028",
    );
    expect(gradeLine(null, new Date())).toBe("");
  });

  it("initials as Toddle's avatars show them", () => {
    expect(initials("Moyo, Alex")).toBe("AM");
    expect(initials("Alex Moyo")).toBe("AM");
    expect(initials("Cher")).toBe("C");
  });

  it("a group's email link stays within what mail apps take", () => {
    const many = Array.from(
      { length: 80 },
      (_, i) => `teacher.number${i}@school.example`,
    );
    /* longer than mail apps keep: the group offers Copy instead */
    expect(groupMailto(many).length).toBeGreaterThan(MAILTO_MAX);
    expect(groupMailto(many.slice(0, 5)).length).toBeLessThan(MAILTO_MAX);
  });

  it("a photo only from an https address", () => {
    expect(photoSrc("https://cdn.example/a.jpg")).toBe(
      "https://cdn.example/a.jpg",
    );
    for (const bad of [
      "http://x/a.jpg",
      "javascript:1",
      "data:image/png,",
      1,
      "HTTPS://x/a.jpg",
      "https:/x/a.jpg",
      " https://x/a.jpg",
      "//x/a.jpg",
      "https://user:pass@x/a.jpg",
      "https://" + "a".repeat(2000) + ".example/a.jpg",
    ])
      expect(photoSrc(bad)).toBe("");
  });

  it("an attendance code's colour: Toddle's variable or a hex colour, nothing else", () => {
    expect(codeColour("var(--teal-600)")).toBe("var(--teal-600)");
    expect(codeColour(" #22c55e ")).toBe("#22c55e");
    for (const bad of [
      "red;background:url(x)",
      "var(--x)",
      "url(https://evil.example)",
      "expression(1)",
      null,
    ])
      expect(codeColour(bad)).toBe("");
  });
});

describe("the clock and the day", () => {
  const DAY: Day = {
    slots: [
      {
        id: "s1",
        periodId: "p1",
        label: "Block 1",
        start: 510,
        end: 590,
        course: { id: "7001", title: "Biology 1" },
        room: "Room 4",
        teachers: [p("5003", "Sam Price")],
      },
      {
        id: "s3",
        periodId: "p3",
        label: "Block 3",
        start: 690,
        end: 770,
        course: { id: "7004", title: "Chemistry 1" },
        room: "Lab 2",
        teachers: [],
      },
      {
        id: "sx",
        periodId: "px",
        label: "No times",
        start: null,
        end: null,
        course: null,
        room: "",
        teachers: [],
      },
    ],
    marks: { p1: { label: "Present", abbreviation: "P", color: "#22c55e" } },
    byCourse: {},
    daily: null,
  };
  const PRESENT = { abbreviation: "P", label: "Present", color: "#22c55e" };

  it("12-hour times", () => {
    expect(clockText(690)).toBe("11:30 am");
    expect(clockText(780)).toBe("1:00 pm");
    expect(clockText(720)).toBe("12:00 pm");
  });

  it("now: the slot whose times hold the minute: class, room, teacher, mark", () => {
    expect(pickNow(DAY, 540)).toEqual({
      label: "Block 1",
      time: "8:30 am – 9:50 am",
      start: 510,
      end: 590,
      course: { id: "7001", title: "Biology 1" },
      room: "Room 4",
      teachers: [p("5003", "Sam Price")],
      mark: PRESENT,
    });
    expect(pickNow(DAY, 700)?.mark).toBeNull();
    expect(pickNow(DAY, 590)).toBeNull(); // the end is not inside
    expect(pickNow(DAY, 1080)).toBeNull(); // after school
    expect(pickNow(null, 540)).toBeNull();
  });

  it("Today: the class now on top, then what is to come, then what is over", () => {
    const two = { ...DAY, slots: DAY.slots.slice(0, 2) };
    const order = (d: Day, m: number) =>
      todayList(d, m).map((b) => `${b.label}:${b.when}`);
    expect(order(two, 420)).toEqual(["Block 1:later", "Block 3:later"]);
    expect(order(two, 540)).toEqual(["Block 1:now", "Block 3:later"]);
    expect(order(two, 600)).toEqual(["Block 3:later", "Block 1:past"]);
    expect(order(two, 700)).toEqual(["Block 3:now", "Block 1:past"]);
    expect(order(two, 1080)).toEqual(["Block 1:past", "Block 3:past"]);
    expect(order(DAY, 700)).toEqual([
      "Block 3:now",
      "No times:later",
      "Block 1:past",
    ]);
    expect(todayList({ ...DAY, slots: [] }, 700)).toEqual([]);
  });

  it("a period's mark: by its period, else by its class", () => {
    const day: Day = {
      slots: [
        {
          id: "s",
          periodId: "p9",
          label: "B",
          start: 0,
          end: 10,
          course: { id: "7001", title: "x" },
          room: "",
          teachers: [],
        },
      ],
      marks: {},
      byCourse: { "7001": { label: "Present", abbreviation: "P", color: "" } },
      daily: null,
    };
    expect(todayList(day, 20)[0]?.mark?.label).toBe("Present");
  });

  it("the Now card's state: now, next, over, none", () => {
    const at = (h: number, m: number) => h * 60 + m;
    expect(dayState(DAY, at(9, 0)).kind).toBe("now");
    const before = dayState(DAY, at(7, 0));
    expect(before.kind === "next" && before.block.label).toBe("Block 1");
    expect(before.kind === "next" && before.block.room).toBe("Room 4");
    const between = dayState(DAY, at(10, 0));
    expect(between).toMatchObject({
      kind: "next",
      block: { label: "Block 3" },
      summary: [{ ...PRESENT, count: 1 }],
    });
    expect(dayState(DAY, at(18, 0))).toEqual({
      kind: "over",
      summary: [{ ...PRESENT, count: 1 }],
    });
    expect(dayState({ ...DAY, slots: [] }, at(9, 0))).toEqual({ kind: "none" });
    expect(dayState(null, 0)).toEqual({ kind: "none" });
  });

  it("today's marks, counted by code (not by category), in the day's order", () => {
    const AE = {
      label: "Absent - Excused",
      abbreviation: "AE",
      color: "#ffaa00",
    };
    const day = {
      ...DAY,
      slots: ["p1", "p2", "p3", "p4"].map((periodId) => ({
        ...DAY.slots[0]!,
        periodId,
      })),
      marks: {
        p3: PRESENT,
        p1: AE,
        p2: AE,
        p4: { label: "Tardy", abbreviation: "", color: "" },
      },
    };
    expect(markSummary(day)).toEqual([
      { ...AE, count: 2 },
      { ...PRESENT, count: 1 },
      { abbreviation: "", label: "Tardy", color: "", count: 1 },
    ]);
    expect(markSummary({ ...DAY, slots: [], marks: {} })).toEqual([]);
  });

  it("the class view's block line says Now only when it is now", () => {
    const block = {
      label: "Advisory",
      time: "8:00 am – 8:20 am",
      start: 480,
      end: 500,
      today: true,
    };
    const at = (h: number, m: number) => h * 60 + m;
    const what = "Advisory · 8:00 am – 8:20 am";
    expect(blockHeading(block, at(0, 5))).toBe(`Next · ${what}`);
    expect(blockHeading(block, at(8, 0))).toBe(`Now · ${what}`);
    expect(blockHeading(block, at(8, 19))).toBe(`Now · ${what}`);
    expect(blockHeading(block, at(8, 20))).toBe(`Today · ${what}`);
    expect(blockHeading(block, at(15, 0))).toBe(`Today · ${what}`);
    expect(blockHeading({ ...block, today: false }, at(8, 5))).toBe(what);
    expect(blockHeading(null, at(8, 5))).toBe("");
  });
});

describe("the full profile", () => {
  it("stays in the programme you are in, the id encoded", () => {
    expect(profileUrl("/platform/797/learning-course/1/class/2", "302")).toBe(
      "/platform/797/student-profile/302/overview?studentId=302",
    );
    expect(profileUrl("/somewhere/else", "302")).toBeNull();
    expect(profileUrl("/platform/797/x", "1/../2?a")).toBe(
      "/platform/797/student-profile/1%2F..%2F2%3Fa/overview?studentId=1%2F..%2F2%3Fa",
    );
  });

  it("falls back to the link that was clicked, only a path on this site", () => {
    expect(
      profileHrefFor("/admin/students", "302", "/admin/student-profile/302"),
    ).toBe("/admin/student-profile/302");
    for (const bad of [
      "",
      "/admin/not-a-profile",
      "javascript:alert(1)",
      "https://evil.example/student-profile/302",
      "//evil.example/student-profile/302",
      "/admin/student-profileX/302",
      "admin/student-profile/302",
    ])
      expect(profileHrefFor("/admin/students", "302", bad), bad).toBeNull();
  });

  /* The page half decides whether a click is the sidebar's by the same
     rule (a click is only taken when the panel can offer the profile): the
     two copies must agree, case by case. */
  it("the page half and the sidebar agree on every address", () => {
    let page: { profileLink: (href: string) => boolean } | undefined;
    runInNewContext(
      readFileSync(
        new URL("../../../src/page-world/student-sidebar.js", import.meta.url),
        "utf8",
      ),
      { window: { __TEE_TEST_HOOK__: (a: typeof page) => (page = a) } },
    );
    expect(page).toBeDefined();
    for (const [path, href] of [
      ["/platform/797/courses", "/admin/student-profile/302"],
      ["/admin/students", "/admin/student-profile/302"],
      ["/admin/students", "/student-profile/302"],
      ["/admin/students", "/admin/school/4/student-profile/302/overview?tab=x"],
      ["/admin/students", ""],
      ["/admin/students", "//evil.example/student-profile/302"],
      ["/admin/students", "https://evil.example/student-profile/302"],
      ["/admin/students", "javascript:alert(1)"],
    ] as const)
      /* the page half takes the click when the extension said a profile
         can be built on this address, or the link is a profile path */
      expect(
        (onFor(true, path) as { programme: boolean }).programme ||
          page!.profileLink(href),
        `${path} ${href}`,
      ).toBe(profileHrefFor(path, "302", href) !== null);
  });
});

describe("the week", () => {
  it("runs Monday to Sunday around any day, across months and years", () => {
    expect(weekOf(new Date(2026, 11, 2, 9))).toEqual({
      from: "2026-11-30",
      to: "2026-12-06",
    });
    /* a Sunday belongs to the week before it */
    expect(weekOf(new Date(2026, 11, 6, 23))).toEqual({
      from: "2026-11-30",
      to: "2026-12-06",
    });
    expect(weekOf(new Date(2026, 11, 31))).toEqual({
      from: "2026-12-28",
      to: "2027-01-03",
    });
  });

  it("names a day the short way", () => {
    expect(dayName("2026-11-30")).toBe("Mon 30 Nov");
    expect(dayName("2027-01-03")).toBe("Sun 3 Jan");
  });

  const slot = (id: string, cid: string, room: string, start: number) => ({
    id,
    periodId: id,
    label: "Block " + id,
    start,
    end: start + 80,
    course: { id: cid, title: "Class " + cid },
    room,
    teachers: [],
  });
  const week = {
    "2026-12-01": [
      slot("1", "7001", "Room 4", 510),
      slot("2", "7002", "Lab", 600),
    ],
    "2026-11-30": [slot("3", "7001", "Room 9", 700)],
    "2026-12-03": [slot("1", "7001", "Room 4", 510)],
  };

  it("lists when a class meets, in date order; its room is the one it is in most", () => {
    expect(
      classWeek(week, "7001").map(({ day, block }) => [
        day,
        block.label,
        block.room,
      ]),
    ).toEqual([
      ["2026-11-30", "Block 3", "Room 9"],
      ["2026-12-01", "Block 1", "Room 4"],
      ["2026-12-03", "Block 1", "Room 4"],
    ]);
    expect(classRoomOf(week, "7001")).toBe("Room 4");
    expect(classRoomOf(week, "7002")).toBe("Lab");
    expect(classRoomOf(week, "9999")).toBe("");
    expect(classWeek(null, "7001")).toEqual([]);
  });
});
