/**
 * One bucket's switches (src/lib/modules.ts), as the settings page and the
 * welcome page draw them: each module a card, its switch first, then its
 * parts indented in the card, inert while the module is off. A switch the
 * school set says so under it, and is locked.
 */
import { Card, CardContent } from "@/components/ui/card";
import type { Bucket, ModuleId, PartDef } from "@/lib/modules";

import { type MenuView, SCHOOL_TEXT } from "../menu/model";
import { SwitchRow } from "./SwitchRow";

export function BucketSwitches({
  bucket,
  view,
  idPrefix = "",
  onChange,
}: {
  bucket: Bucket;
  view: MenuView;
  /** Prefixed to each switch's id, where two pages' ids could meet. */
  idPrefix?: string;
  onChange: (id: ModuleId, on: boolean) => void;
}) {
  const row = (p: PartDef, sub: boolean) => {
    const v = view[p.id];
    return (
      <SwitchRow
        key={p.id}
        id={`${idPrefix}${p.id}`}
        name={p.name}
        description={p.description}
        view={v}
        lockable={v.lock === SCHOOL_TEXT}
        className={sub ? "pl-lg" : undefined}
        onChange={(on) => onChange(p.id, on)}
      />
    );
  };
  return (
    <div className="flex flex-col gap-sm" data-bucket={bucket.id}>
      {bucket.modules.map((m) => (
        <Card
          key={m.id}
          size="sm"
          data-module={m.id}
          className="gap-0 py-0 ring-border-subtle data-[size=sm]:gap-0 data-[size=sm]:py-0"
        >
          {row(m, false)}
          {m.parts.length > 0 && (
            <CardContent
              aria-label={`${m.name} parts`}
              role="group"
              className="divide-y divide-border-subtle border-t border-border-subtle bg-muted/40 px-0 group-data-[size=sm]/card:px-0"
            >
              {m.parts.map((p) => row(p, true))}
            </CardContent>
          )}
        </Card>
      ))}
    </div>
  );
}
