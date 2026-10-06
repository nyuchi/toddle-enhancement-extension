/**
 * A small tag beside "Courses and classes" while My classes is applied, so
 * a short list never looks like missing data; and, for the moment after
 * Apply while the list loads again, a tag that says so, so the wait is
 * never unexplained. Mzizi's Badge, as a pill in Toddle's link colour.
 */
import { Badge } from "@/components/ui/badge";

export function ViewBadge({
  loading = null,
}: {
  /** Loading the list again: true to My classes, false back to Toddle's
      own view; null when nothing is loading. */
  loading?: boolean | null;
}) {
  if (loading !== null)
    return (
      <Badge
        variant="secondary"
        className="tee-view-badge tee-view-loading ml-2.5 animate-pulse rounded-full bg-link/10 align-middle text-link"
        role="status"
        aria-live="polite"
      >
        {loading ? "Loading your classes…" : "Loading all courses…"}
      </Badge>
    );
  return (
    <Badge
      variant="secondary"
      className="tee-view-badge ml-2.5 rounded-full bg-link/10 align-middle text-link"
      title="Showing only the classes you teach. Change it in the filter."
    >
      My classes
    </Badge>
  );
}
