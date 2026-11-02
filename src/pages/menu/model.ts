/**
 * What the toolbar menu shows, worked out from what is stored and the
 * licence: pure functions, tested in model.test.ts. Menu.tsx only draws it.
 */
import type { LicenceState, Settings, SwitchKey } from "@/lib/extension";
import type { SchoolModules } from "@/lib/school-modules";

/** The licensed features' switches, then the free ones with a switch of
    their own. Flags are not here: they keep their own long-standing key
    (gbxHideFlags), not teeSettings. */
export const LICENSED_SWITCHES = [
  "sidebar",
  "teacherNames",
  "gradebook",
  "gradebookExport",
  "attendance",
  "attendanceStudents",
  "attendanceExcusals",
] as const;

/** Each part's module: a part's switch is inert while its module is off
    (src/features/registry.ts, where each part names its module). */
export const PART_OF: Readonly<Partial<Record<SwitchKey, SwitchKey>>> = {
  gradebookExport: "gradebook",
  attendanceStudents: "attendance",
  attendanceExcusals: "attendance",
};
export const FREE_SWITCHES = ["flagVisibility", "myClasses"] as const;

export const LOCKED_TEXT = "Locked: needs a licence";
export const SCHOOL_TEXT = "Set by your school";

export interface SwitchView {
  checked: boolean;
  disabled: boolean;
  /** Words beside a locked switch; "" when it is not locked. */
  lock: string;
}

export interface MenuView {
  enabled: SwitchView;
  flagVisibility: SwitchView;
  flags: SwitchView;
  myClasses: SwitchView;
  sidebar: SwitchView;
  teacherNames: SwitchView;
  gradebook: SwitchView;
  gradebookExport: SwitchView;
  attendance: SwitchView;
  attendanceStudents: SwitchView;
  attendanceExcusals: SwitchView;
  /** Off: every switch but the master is inert, and drawn dimmed. */
  dimmed: boolean;
}

/**
 * The switches as they are drawn.
 *
 * The master switch decides: off, every other switch is inert, the flags
 * switch included (off means off, src/lib/settings.ts), because a menu that let
 * you flip a switch with no effect would be lying about what it does.
 * Without a licence the licensed switches show off, cannot be changed, and
 * say so in words; the teacher's own choice is kept and shown again once
 * licensed. Until the licence is known they wait, unlocked words and all.
 */
export function menuView(
  settings: Settings,
  flagsShown: boolean,
  licence: Pick<LicenceState, "ready" | "valid"> | null,
  /** The modules the school set by Chrome policy (src/lib/school-modules.ts):
      shown as set, and locked. */
  school: SchoolModules = {},
): MenuView {
  const on = settings.enabled !== false;
  const known = !!licence?.ready;
  const licensed = known && !!licence?.valid;
  const bySchool = (k: SwitchKey) =>
    typeof school[k as keyof SchoolModules] === "boolean";
  /* what is stored, unless the school says otherwise */
  const value = (k: SwitchKey) =>
    bySchool(k)
      ? school[k as keyof SchoolModules] === true
      : settings[k] !== false;
  /* a part waits on its module: off, the part does nothing */
  const moduleOff = (k: SwitchKey) => {
    const module = PART_OF[k];
    return module ? !value(module) : false;
  };
  const licensedSwitch = (k: SwitchKey): SwitchView => ({
    checked: licensed && value(k),
    disabled: !licensed || !on || bySchool(k) || moduleOff(k),
    lock: known && !licensed ? LOCKED_TEXT : bySchool(k) ? SCHOOL_TEXT : "",
  });
  const freeSwitch = (k: SwitchKey): SwitchView => ({
    checked: value(k),
    disabled: !on || bySchool(k),
    lock: bySchool(k) ? SCHOOL_TEXT : "",
  });
  return {
    enabled: { checked: on, disabled: false, lock: "" },
    /* the flag visibility module; off, flags are Toddle's alone */
    flagVisibility: freeSwitch("flagVisibility"),
    /* "Show student flags": on unless the teacher conceals them; part of
       the module, so inert while it is off */
    flags: {
      checked: flagsShown,
      disabled: !on || !value("flagVisibility"),
      lock: "",
    },
    myClasses: freeSwitch("myClasses"),
    sidebar: licensedSwitch("sidebar"),
    teacherNames: licensedSwitch("teacherNames"),
    gradebook: licensedSwitch("gradebook"),
    gradebookExport: licensedSwitch("gradebookExport"),
    attendance: licensedSwitch("attendance"),
    attendanceStudents: licensedSwitch("attendanceStudents"),
    attendanceExcusals: licensedSwitch("attendanceExcusals"),
    dimmed: !on,
  };
}

export interface LicenceLine {
  text: string;
  valid: boolean;
  link: string;
}

/** The licence, in words. A licence for another account, or a revoked one,
    says why. */
export function licenceLine(
  state: LicenceState | null,
  formatDate: (d: Date) => string,
): LicenceLine {
  if (!state?.ready)
    return {
      text: "Checking your licence…",
      valid: false,
      link: "Licence details",
    };
  if (state.valid)
    return {
      text:
        (state.plan === "org" ? "Organisation licence" : "Individual licence") +
        (state.managed ? " from your school" : "") +
        (state.expires ? " · until " + formatDate(state.expires) : ""),
      valid: true,
      link: "Licence details",
    };
  return {
    text:
      (state.revoked || state.binding === "mismatch") && state.reason
        ? state.reason
        : "Not licensed",
    valid: false,
    /* the school's key is not entered here */
    link: state.managed ? "Licence details" : "Enter a licence key",
  };
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
