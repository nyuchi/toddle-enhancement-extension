/** "Saved." and what changed, announced after each switch on the welcome
    page. Pure, tested in saved.test.ts. */
export type WelcomeSwitch =
  | "flags"
  | "sidebar"
  | "teacherNames"
  | "gradebook"
  | "attendance";

const NAMES: Record<WelcomeSwitch, string> = {
  flags: "Student flags",
  sidebar: "Student sidebar",
  teacherNames: "Primary teacher names",
  gradebook: "Gradebook tools",
  attendance: "Attendance dashboard details",
};

export function savedText(id: WelcomeSwitch, on: boolean): string {
  const what =
    id === "flags"
      ? on
        ? "shown"
        : "hidden"
      : on
        ? "switched on"
        : "switched off";
  return `Saved. ${NAMES[id]} ${what}.`;
}

export const WELCOME_LOCK = "Locked: needs a licence. Add one below.";
