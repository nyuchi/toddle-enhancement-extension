/**
 * The two lines under a student's name on the Attendance dashboard, each in
 * its own closed shadow root (index.tsx), in Toddle's small text and its
 * colours: the year group, quiet; the class now, in the body colour.
 *
 * With the sidebar on, the class now is a button: the sidebar
 * (src/page-world/student-sidebar.js) opens that class's view from it, by the
 * attributes on its host. Without it, plain text.
 */
import { Button } from "@/components/ui/button";

import type { NowView } from "./lines";

export function YearGroupLine({ value }: { value: string }) {
  return (
    <div
      data-slot="attendance-year-group"
      className="tee-dash-grade text-xs leading-[1.35] text-muted-foreground"
    >
      {value}
    </div>
  );
}

export function NowLine({ value }: { value: NowView }) {
  return (
    <div
      data-slot="attendance-now"
      className="text-xs leading-[1.35] text-foreground"
    >
      {value.linked ? (
        <Button
          type="button"
          variant="link"
          size="toddle-sm"
          /* the teacher's Display Title: on hover only, it is tight here */
          title={value.hover}
          /* an inline text button, as Toddle's own links in a table read:
             Toddle's text colour, its link colour and an underline on
             hover, Toddle's focus ring (content/toddle.css) */
          className="tee-dash-now-btn relative h-auto before:absolute before:inset-x-0 before:top-1/2 before:h-6 before:-translate-y-1/2 before:content-[''] justify-start gap-0 rounded-sm p-0 text-left text-xs leading-[1.35] font-normal whitespace-normal text-foreground select-text hover:text-link"
        >
          {value.text}
        </Button>
      ) : (
        <span title={value.hover}>{value.text}</span>
      )}
    </div>
  );
}

/** Outside a class: where the student's day is ("Next: Biology 2 at
    11:30 am", "After school · …"). Muted, so it never reads as a class
    that is on. */
export function DayLine({ value }: { value: string }) {
  return (
    <div
      data-slot="attendance-day"
      className="text-xs leading-[1.35] text-muted-foreground"
    >
      {value}
    </div>
  );
}
