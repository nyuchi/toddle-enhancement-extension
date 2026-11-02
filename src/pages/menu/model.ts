/**
 * What the toolbar menu shows, worked out from what is stored and the
 * licence: pure functions, tested in model.test.ts. Menu.tsx only draws it.
 */
import type { LicenceState, Settings, SwitchKey } from "@/lib/extension";

/** The licensed features' switches, then the free ones with a switch of
    their own. Flags are not here: they keep their own long-standing key
    (gbxHideFlags), not teeSettings. */
export const LICENSED_SWITCHES = [
  "sidebar",
  "teacherNames",
  "gradebook",
  "attendance",
] as const;
export const FREE_SWITCHES = ["flagVisibility", "myClasses"] as const;

export const LOCKED_TEXT = "Locked: needs a licence";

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
  attendance: SwitchView;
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
): MenuView {
  const on = settings.enabled !== false;
  const known = !!licence?.ready;
  const licensed = known && !!licence?.valid;
  const licensedSwitch = (k: SwitchKey): SwitchView => ({
    checked: licensed && settings[k],
    disabled: !licensed || !on,
    lock: known && !licensed ? LOCKED_TEXT : "",
  });
  const freeSwitch = (checked: boolean): SwitchView => ({
    checked,
    disabled: !on,
    lock: "",
  });
  return {
    enabled: { checked: on, disabled: false, lock: "" },
    /* the flag visibility module; off, flags are Toddle's alone */
    flagVisibility: freeSwitch(settings.flagVisibility !== false),
    /* "Show student flags": on unless the teacher conceals them; part of
       the module, so inert while it is off */
    flags: {
      checked: flagsShown,
      disabled: !on || settings.flagVisibility === false,
      lock: "",
    },
    myClasses: freeSwitch(settings.myClasses !== false),
    sidebar: licensedSwitch("sidebar"),
    teacherNames: licensedSwitch("teacherNames"),
    gradebook: licensedSwitch("gradebook"),
    attendance: licensedSwitch("attendance"),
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
