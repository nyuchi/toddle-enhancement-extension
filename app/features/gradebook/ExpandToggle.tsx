/**
 * The expand toggle in one of Toddle's header cells: on a tool's cell it
 * opens that tool's columns (› / ‹); on an assignment's cell with two or
 * more tools it opens or closes all of them (» / «). A small Mzizi Button,
 * in Toddle's link colour, in its own closed shadow root inside the cell.
 *
 * Which tool or assignment it acts on is read when it is clicked, from what
 * its cell is labelled now, so a cell Toddle reuses can never act for what
 * it held before.
 */
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ExpandToggle({
  kind,
  target,
  on,
  glyph,
  title,
  onToggle,
}: {
  kind: "tool" | "all";
  target: string;
  on: boolean;
  glyph: string;
  title: string;
  onToggle: (trusted: boolean) => void;
}) {
  return (
    <Button
      variant="outline"
      size="toddle-icon"
      className={cn(
        "gbx-arrow m-0 size-3.5 rounded-[3px] border-link/30 bg-link/10 p-0 text-[11px] leading-3 font-semibold text-link hover:bg-link/20 hover:text-link-hover",
        kind === "all" && "gbx-arrow-all w-[18px] tracking-[-1px]",
        on &&
          "on border-link bg-link text-primary-foreground hover:bg-link hover:text-primary-foreground",
      )}
      data-gbx-kind={kind}
      data-gbx-target={target}
      aria-expanded={on}
      aria-label={title}
      title={title}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle(e.nativeEvent.isTrusted);
      }}
    >
      {glyph}
    </Button>
  );
}
