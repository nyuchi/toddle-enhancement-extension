/**
 * A small tag beside "Courses and classes" while My classes is applied, so
 * a short list never looks like missing data. Mzizi's Badge, as a pill in
 * Toddle's link colour.
 */
import { Badge } from "@/components/ui/badge";

export function ViewBadge() {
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
