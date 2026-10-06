/**
 * The licence page: the licence as it stands, a key to add or remove, and
 * what works without one.
 */
import { useEffect, useState } from "react";

import { type LicenceState, licenceApi } from "@/lib/extension";

import { LicenceForm } from "../shared/LicenceForm";
import { LicenceStatus } from "../shared/LicenceStatus";
import { Card, PageShell } from "../shared/PageShell";
import { statusView } from "../shared/licence-status";

const SUPPORT = "support@nyuchi.com";

export function LicencePage() {
  const licence = licenceApi();
  const [state, setState] = useState<LicenceState | null>(null);
  /* app/lib/licence.ts keeps one state object and changes it in place: copy it
     so React sees each change. */
  useEffect(() => licence?.onChange((s) => setState({ ...s })), [licence]);

  if (!licence)
    return (
      <PageShell title="Toddle Enhancement Extension" kicker="Nyuchi Learning">
        <p role="alert">The licence check did not load. Reload this page.</p>
      </PageShell>
    );

  return (
    <PageShell title="Toddle Enhancement Extension" kicker="Nyuchi Learning">
      <section className="rounded-lg border border-border-subtle bg-card p-5">
        <LicenceStatus state={state} />
      </section>

      <Card id="key-card" title="Licence key">
        <p className="mb-3 text-sm text-muted-foreground">
          Paste the key from your purchase email. It is checked on this machine.
          The key itself never leaves it.
        </p>
        <LicenceForm
          licence={licence}
          activatedText="Activated. Reload any open Toddle tab to pick it up."
          removable={statusView(state).removable}
          labelVisible={false}
        />
      </Card>

      <Card id="free" title="What works without a licence">
        <dl className="flex flex-col gap-3 text-sm">
          <div>
            <dt className="font-semibold">Concealing student flags</dt>
            <dd className="text-muted-foreground">
              Always free. It protects a student, and that should not be behind
              a price.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">My classes</dt>
            <dd className="text-muted-foreground">
              Free. The home page filter for just the classes you teach.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">
              Gradebook columns, CSV export, the student sidebar and primary
              teacher names
            </dt>
            <dd className="text-muted-foreground">Need a licence.</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm">
          <a
            id="buy"
            href={licence.PURCHASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-link hover:text-link-hover hover:underline"
          >
            Get a licence
          </a>
          {" · "}
          <a
            href={`mailto:${SUPPORT}`}
            className="font-semibold text-link hover:text-link-hover hover:underline"
          >
            {SUPPORT}
          </a>
        </p>
      </Card>
    </PageShell>
  );
}
