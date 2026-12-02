/** "Saved." and what changed, announced after each switch on the welcome
    page, by the switch's own name (src/lib/modules.ts). Pure, tested in
    saved.test.ts. */
import { type ModuleId, allSwitches } from "@/lib/modules";

export type WelcomeSwitch = ModuleId;

export function savedText(id: WelcomeSwitch, on: boolean): string {
  const name =
    id === "flags"
      ? "Showing student flags"
      : (allSwitches().find((s) => s.id === id)?.name ?? id);
  return `Saved. ${name} ${on ? "switched on" : "switched off"}.`;
}
