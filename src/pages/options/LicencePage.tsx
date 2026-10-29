/**
 * The licence page: the licence as it stands, the claim link from the
 * purchase email (ClaimCard: the usual way a licence arrives, since 0.12.0),
 * a key to add or remove (keys from emails before claim links), and what
 * works without one. When the school provides the licence (Chrome
 * policy), there is no key to show, add or remove: it says so instead.
 */
import { useEffect, useState } from "react";

import { type LicenceState, licenceApi, version } from "@/lib/extension";

import { ClaimCard } from "../shared/ClaimCard";
import { CompatPanel } from "../shared/CompatPanel";
import { LicenceForm } from "../shared/LicenceForm";
import { LicenceStatus } from "../shared/LicenceStatus";
import { Plans, offer } from "../shared/Plans";
import { Card, PageShell } from "../shared/PageShell";
import { SCHOOL_LICENCES, statusView } from "../shared/licence-status";

const SUPPORT = "support@nyuchi.com";

export function LicencePage() {
  const licence = licenceApi();
  const [state, setState] = useState<LicenceState | null>(null);
  /* src/lib/licence.ts keeps one state object and changes it in place: copy it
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
      {/* The licence and its key on the left, what is free on the right; one
          column on a narrow window. */}
      <div className="grid items-start gap-lg lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-lg">
          <section className="rounded-lg border border-border-subtle bg-card p-lg">
            <LicenceStatus state={state} />
          </section>

          {!statusView(state).managed ? (
            <Card id="claim-card" title="Add your licence">
              <ClaimCard licence={licence} />
            </Card>
          ) : null}

          <Card id="key-card" title="Licence key">
            {statusView(state).managed ? (
              <p
                id="school-provided"
                className="max-w-prose text-sm text-muted-foreground"
              >
                Your school provides this licence through Chrome, so there is no
                key to enter or remove here. To change it, ask your school's IT
                admin.
              </p>
            ) : (
              <>
                <p className="mb-md max-w-prose text-sm text-muted-foreground">
                  Have a key from an earlier licence email, or one support gave
                  you? Paste it here. It is checked on this computer and kept in
                  your Chrome account, so it works on any computer where you're
                  signed in to Chrome. It is never sent to Nyuchi.{" "}
                  {SCHOOL_LICENCES}
                </p>
                <LicenceForm
                  licence={licence}
                  activatedText="Activated. Reload any open Toddle tab to pick it up."
                  removable={statusView(state).removable}
                  labelVisible={false}
                />
              </>
            )}
          </Card>

          {offer(state) !== "none" ? (
            <Card
              id="plans-card"
              title={
                offer(state) === "upgrade"
                  ? "Upgrade to your school"
                  : "Get a licence"
              }
            >
              <Plans
                plans={licence.PLANS}
                upgrade={licence.UPGRADE}
                state={state}
              />
            </Card>
          ) : null}
        </div>

        <Card id="free" title="What works without a licence">
          <dl className="flex flex-col gap-md text-sm">
            <div>
              <dt className="font-semibold">Concealing student flags</dt>
              <dd className="text-muted-foreground">
                Always free. It protects a student, and that should not be
                behind a price.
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
                Gradebook columns, Excel and CSV export, the student sidebar and
                primary teacher names
              </dt>
              <dd className="text-muted-foreground">Need a licence.</dd>
            </div>
          </dl>
          <p className="mt-base text-sm">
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

        <Card id="compat-card" title="Toddle compatibility">
          <CompatPanel version={version()} />
        </Card>
      </div>
    </PageShell>
  );
}
