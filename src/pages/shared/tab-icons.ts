/**
 * The icon beside each tab on the settings and welcome pages (owner, 11
 * December 2026: tabs carry icons, so people remember where things are).
 * Mzizi's icon set (@/lib/icons, Lucide), chosen by what the tab holds;
 * the tab's word always stays beside it. Keyed by the tab's id: the
 * General and About tabs, and the Features buckets (src/lib/modules.ts),
 * which the welcome page's defaults share.
 */
import {
  BookOpen,
  CalendarCheck,
  ClipboardList,
  Code,
  Flag,
  GraduationCap,
  House,
  KeyRound,
  type LucideIcon,
  Mail,
  PanelRight,
  Power,
  School,
} from "@/lib/icons";

export const TAB_ICONS: Readonly<Record<string, LucideIcon>> = {
  /* General */
  extension: Power,
  school: School,
  lms: GraduationCap,
  /* Features: one per bucket */
  flags: Flag,
  sidebar: PanelRight,
  home: House,
  gradebook: ClipboardList,
  attendance: CalendarCheck,
  classroom: BookOpen,
  /* About */
  "open-source": Code,
  licence: KeyRound,
  stay: Mail,
};
