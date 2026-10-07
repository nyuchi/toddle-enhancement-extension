/**
 * The dashboard's rows, worked out in the extension's world
 * (page-channel.ts) from what the page-world half captured, on a Students
 * tab drawn in jsdom: the class now, today's plan, the sidebar's "Now",
 * and the Excusals tab's header blocks. The page-world half is a stand-in
 * on a real MessageChannel, answering as src/page-world/attendance-page.js does.
 */
import { afterEach, describe, expect, it } from "vitest";

import { pageChannel } from "./page-channel";

const DASH_CLASS =
  "StudentsAttendanceDetailsTable__avatarWithSubtextContainer___x";

function studentsTab() {
  document.body.innerHTML = `<table><thead><tr><th>Student</th><th><span>Block 1</span><span>8:30 - 9:50 am</span></th><th><span>Block 3</span><span>11:30 - 12:50 pm</span></th></tr></thead><tbody>
<tr><td><div class="${DASH_CLASS}"><div aria-label="Show profile details for Moyo, Alex">AV</div><div><span>Moyo, Alex</span><span>Biology 1+3 more</span></div></div></td><td></td><td></td></tr>
<tr><td><div class="${DASH_CLASS}"><div aria-label="Show profile details for Chen, Bo">AV</div><div><span>Chen, Bo</span><span>Art</span></div></div></td><td></td><td></td></tr>
</tbody></table>`;
}

const ALEX = {
  id: "8001",
  asked: ["2026-10-01"],
  gradeId: "31",
  gradeName: "Grade 12",
  yearGroupId: "41",
  yearGroup: "Class of 2027",
  attendance: [
    {
      periodId: "p3",
      periodLabel: "Block 3",
      date: "2026-10-01",
      courseId: "7004",
      courseTitle: "Chemistry 1",
      homeroom: false,
      mark: { label: "Present", abbreviation: "P", color: "var(--teal-600)" },
    },
  ],
  enrolled: [
    {
      periodId: "p1",
      periodLabel: "Block 1",
      selected: true,
      courseId: "7001",
      courseTitle: "Biology 1",
    },
  ],
};

/** A stand-in page-world half: answers data? and rows? as it would. */
function pageHalf(minutes = 720, avatars?: unknown[]) {
  const ch = new MessageChannel();
  let version = 1;
  const asked: { t: string }[] = [];
  ch.port2.onmessage = (ev: MessageEvent) => {
    const d = ev.data as { t: string; id: string; have?: number };
    asked.push(d);
    if (d.t === "student?") {
      const s = d as unknown as { student: string };
      ch.port2.postMessage({
        t: "data",
        id: d.id,
        version,
        same: false,
        data: {
          students: s.student === "8001" ? [ALEX] : [],
          yearGroups: [],
          last: { asked: ["2026-10-01"], dates: ["2026-10-01"] },
          excusals: { all: [], active: [] },
          bell: [],
          rotation: [],
        },
      });
    }
    if (d.t === "data?")
      ch.port2.postMessage(
        d.have === version
          ? { t: "data", id: d.id, version, same: true, data: null }
          : {
              t: "data",
              id: d.id,
              version,
              same: false,
              data: {
                students: [ALEX],
                yearGroups: [
                  { id: "8002", grade: "Grade 11", yearGroup: "Class of 2028" },
                ],
                last: { asked: ["2026-10-01"], dates: ["2026-10-01"] },
                excusals: { all: [], active: [] },
                bell: [],
                rotation: [],
              },
            },
      );
    if (d.t === "rows?")
      ch.port2.postMessage({
        t: "rows",
        id: d.id,
        clock: { year: 2026, month: 10, day: 1, minutes },
        avatars: avatars ?? [
          { name: "Show profile details for Moyo, Alex", student: "8001" },
          { name: "Show profile details for Chen, Bo", student: "8002" },
        ],
      });
  };
  return {
    channel: pageChannel(
      ch.port1,
      document,
      () => "/platform/1/attendance-dashboard",
    ),
    asked,
    bump: () => version++,
    close: () => ch.port1.close(),
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the dashboard's rows, from what the page half captured", () => {
  it("each row: the year group, the class in the block now, today's plan", async () => {
    studentsTab();
    const p = pageHalf();
    const rows = await p.channel.askRows(2000);
    expect(rows?.today).toBe(true);
    expect(rows?.minutes).toBe(720);
    expect(rows?.rows[0]).toEqual({
      name: "Show profile details for Moyo, Alex",
      known: true,
      grade: "Grade 12",
      yearGroup: "Class of 2027",
      now: {
        classId: "7004",
        title: "Chemistry 1",
        label: "Block 3",
        time: "11:30 - 12:50 pm",
        start: 690,
        end: 770,
      },
      plan: [
        {
          label: "Block 1",
          time: "8:30 - 9:50 am",
          start: 510,
          end: 590,
          classId: "7001",
          title: "Biology 1",
        },
        {
          label: "Block 3",
          time: "11:30 - 12:50 pm",
          start: 690,
          end: 770,
          classId: "7004",
          title: "Chemistry 1",
        },
      ],
    });
    /* Bo: only a year group from another answer, no classes */
    expect(rows?.rows[1]).toMatchObject({
      known: true,
      grade: "Grade 11",
      yearGroup: "Class of 2028",
      now: null,
    });
    /* never the marks */
    expect(JSON.stringify(rows)).not.toMatch(/Present/);
    /* asked again: the capture only when it changed */
    await p.channel.askRows(2000);
    expect(
      p.asked.filter((q) => q.t === "data?").map((q) => (q as never)["have"]),
    ).toEqual([-1, 1]);
    p.close();
  });

  it("an avatar the page half read for another label is no student: the row moved", async () => {
    studentsTab();
    const p = pageHalf(720, [
      { name: "Show profile details for Chen, Bo", student: "8002" },
      { name: "Show profile details for Moyo, Alex", student: "8001" },
    ]);
    const rows = await p.channel.askRows(2000);
    expect(rows?.rows.map((r) => [r.name, r.known])).toEqual([
      ["Show profile details for Chen, Bo", false],
      ["Show profile details for Moyo, Alex", false],
    ]);
    p.close();
  });

  it("between blocks, no class now; another day, no plan", async () => {
    studentsTab();
    const p = pageHalf(600);
    const rows = await p.channel.askRows(2000);
    expect(rows?.rows[0]?.now).toBe(null);
    expect(rows?.rows[0]?.plan).toHaveLength(2);
    p.close();
  });

  it("the sidebar's Now: the block, its class and the mark; null between blocks; nothing for a student it does not know", async () => {
    studentsTab();
    const p = pageHalf();
    expect(await p.channel.nowFor("8001")).toEqual({
      label: "Block 3",
      time: "11:30 - 12:50 pm",
      start: 690,
      end: 770,
      course: { id: "7004", title: "Chemistry 1" },
      mark: { label: "Present", abbreviation: "P", color: "var(--teal-600)" },
    });
    expect(await p.channel.nowFor("9999")).toBe(undefined);
    expect(await p.channel.nowFor("<b>")).toBe(undefined);
    /* asked for that student alone: never the whole capture */
    expect(p.asked.map((q) => q.t)).not.toContain("data?");
    expect(
      p.asked
        .filter((q) => q.t === "student?")
        .map((q) => (q as never)["student"]),
    ).toEqual(["8001", "9999"]);
    p.close();
    const q = pageHalf(600);
    expect(await q.channel.nowFor("8001")).toBe(null);
    q.close();
  });

  it("the Excusals tab: the Students tab's header blocks, and a version that moves only when something did", async () => {
    studentsTab();
    const p = pageHalf();
    const first = await p.channel.askExcusals(-1, 2000);
    if (!first || first === "same") throw new Error("no data");
    expect(first.headers).toEqual({
      day: "2026-10-01",
      blocks: [
        { id: "p1", label: "Block 1", abbreviation: "", start: 510, end: 590 },
        { id: "p3", label: "Block 3", abbreviation: "", start: 690, end: 770 },
      ],
    });
    expect(await p.channel.askExcusals(first.version, 2000)).toBe("same");
    p.bump();
    const again = await p.channel.askExcusals(first.version, 2000);
    expect(again).not.toBe("same");
    p.close();
  });
});
