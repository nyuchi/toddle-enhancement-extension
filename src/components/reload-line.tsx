import { Button } from "@/components/ui/button";

export const RELOAD_LINE =
  "Toddle Enhancement was updated: reload this page to finish.";

export function ReloadLine({
  reload = () => location.reload(),
}: {
  reload?: () => void;
}) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-background p-3.5 text-sm text-foreground shadow-lg"
    >
      <span>{RELOAD_LINE}</span>
      <Button size="toddle" onClick={reload}>
        Reload
      </Button>
    </div>
  );
}
