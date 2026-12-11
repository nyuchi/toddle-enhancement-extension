/**
 * The sidebar's icons: the extension's own, always. Since 0.12.0 nothing
 * is read from Toddle's icon module (the page half no longer borrows
 * Toddle's webpack loader): Toddle renamed or reshaped its icons without
 * notice before, and a missing icon is a broken-looking button.
 *
 * The icons are Mzizi's icon set (@/lib/icons, mzizi-icons, which is
 * Lucide: ISC licence, lucide.dev), as Lucide draws them: a 24-unit box,
 * a 2px line with round ends and joins, in currentColor (owner, 11
 * December 2026: Mzizi's icons, not hand-drawn copies, softer than the
 * 1.5px copies were). One size, 20px (the eye, 16px), which the
 * stylesheet then sets for each button.
 */
import {
  BookOpen,
  Calendar,
  Contact,
  Copy,
  Eye,
  EyeOff,
  House,
  List,
  type LucideIcon,
  Mail,
  MessageSquareText,
  Presentation,
  User,
  Users,
  X,
} from "@/lib/icons";

/** The sidebar's buttons that carry an icon. */
export const ICON_ROLES = [
  "close",
  "profile",
  "message",
  "mail",
  "copy",
  "people",
  "eye",
  "eyeOff",
  /* the sidebar's tabs (issue 171): beside each tab's word, so a tab is
     known at a glance */
  "student",
  "family",
  "timetable",
  "teachers",
  "teaches",
  "lists",
] as const;
export type IconRole = (typeof ICON_ROLES)[number];

/* Which of Mzizi's icons stands for each role. */
const OWN: Record<IconRole, LucideIcon> = {
  close: X,
  profile: Contact,
  message: MessageSquareText,
  mail: Mail,
  copy: Copy,
  people: Users,
  eye: Eye,
  eyeOff: EyeOff,
  student: User,
  family: House,
  timetable: Calendar,
  teachers: Presentation,
  teaches: BookOpen,
  lists: List,
};

/** One icon, the extension's own for this role. */
export function Glyph({ role }: { role: IconRole }) {
  const size = role === "eye" || role === "eyeOff" ? 16 : 20;
  const Icon = OWN[role];
  return (
    <Icon
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-tee-icon={`own:${role}`}
    />
  );
}
