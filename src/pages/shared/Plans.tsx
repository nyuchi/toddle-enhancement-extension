/**
 * The way to buy, on the welcome page and the licence page: the two plans,
 * what each covers and what it costs, each with its checkout (Buy Me a
 * Coffee: the licence server mints the key and emails it). With an
 * individual licence it offers the upgrade instead: the organisation
 * licence, with the upgrade code. With an organisation licence, nothing.
 *
 * Each checkout is a page the teacher opens in a new tab; the extension
 * requests nothing (test/closed-loop.test.mjs holds the addresses).
 */
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { LicenceState } from "@/lib/extension";
import type { PLANS as PlansT, UPGRADE as UpgradeT } from "@/lib/licence";
import { cn } from "@/lib/utils";

type Props = {
  plans: typeof PlansT;
  upgrade: typeof UpgradeT;
  state: LicenceState | null;
};

/** What the page should offer, from the licence as it stands. Nothing until
    the licence is known, so a licence holder never sees the wrong offer
    flash up first. */
export function offer(state: LicenceState | null): "buy" | "upgrade" | "none" {
  if (!state?.ready) return "none";
  /* the school's own licence, set by its IT admin: theirs to change */
  if (state.managed) return "none";
  if (state.valid && state.plan === "org") return "none";
  if (state.valid) return "upgrade";
  return "buy";
}

const buy = (variant: "default" | "outline") =>
  cn(buttonVariants({ variant, size: "sm" }), "no-underline");

export function Plans({ plans, upgrade, state }: Props) {
  const what = offer(state);
  if (what === "none") return null;
  if (what === "upgrade") return <Upgrade plans={plans} upgrade={upgrade} />;
  return (
    <div id="plans" className="flex flex-col gap-md">
      <div className="grid gap-md sm:grid-cols-2">
        <Plan
          id="plan-individual"
          name="Individual"
          price={plans.individual.price}
          lines={[
            "One teacher",
            "Tied to the email you buy with: the one you sign in to Toddle with",
          ]}
        >
          <a
            id="buy-individual"
            href={plans.individual.url}
            target="_blank"
            rel="noopener noreferrer"
            className={buy("outline")}
          >
            Buy for yourself
          </a>
        </Plan>
        <Plan
          id="plan-org"
          name="Organisation"
          price={plans.org.price}
          lines={[
            "Every teacher at your school",
            "Tied to your school's email domain: buy with your school email",
            "Your IT admin sets it up in Google Admin; teachers never see the key",
          ]}
        >
          <a
            id="buy-org"
            href={plans.org.url}
            target="_blank"
            rel="noopener noreferrer"
            className={buy("default")}
          >
            Buy for your school
          </a>
        </Plan>
      </div>
      <p className="max-w-prose text-sm text-muted-foreground">
        Your key arrives by email from Nyuchi within a few minutes of paying. An
        individual key is pasted above, and works on every computer where you're
        signed in to Chrome. A school key is not pasted here: your IT admin sets
        it up for every teacher in Google Admin. Need an invoice, or a school
        with more than one email domain?{" "}
        <a
          href="mailto:support@nyuchi.com"
          className="font-semibold text-link underline-offset-2 hover:underline"
        >
          support@nyuchi.com
        </a>
      </p>
    </div>
  );
}

function Plan({
  id,
  name,
  price,
  lines,
  children,
}: {
  id: string;
  name: string;
  price: string;
  lines: string[];
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-h`}
      className="flex flex-col gap-sm rounded-lg border border-border-subtle bg-card p-md"
    >
      <h3 id={`${id}-h`} className="text-sm font-semibold">
        {name}
      </h3>
      <p className="text-lg font-semibold">
        {price}{" "}
        <span className="text-sm font-normal text-muted-foreground">
          per year
        </span>
      </p>
      <ul className="flex flex-col gap-xs text-sm text-muted-foreground">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <div className="mt-auto pt-sm">{children}</div>
    </section>
  );
}

/** An individual licence: the way to the school's. */
function Upgrade({
  plans,
  upgrade,
}: {
  plans: typeof PlansT;
  upgrade: typeof UpgradeT;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(upgrade.code).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <section
      id="upgrade"
      aria-labelledby="upgrade-h"
      className="flex flex-col gap-sm rounded-lg border border-border-subtle bg-card p-md"
    >
      <h3 id="upgrade-h" className="text-sm font-semibold">
        License your whole school
      </h3>
      <p className="max-w-prose text-sm text-muted-foreground">
        The organisation licence covers every teacher at your school's email
        domain ({plans.org.price} per year). As an individual licence holder you
        get {upgrade.off} off with this code at checkout:
      </p>
      <div className="flex flex-wrap items-center gap-sm">
        <code
          id="upgrade-code"
          className="rounded-md border border-border-subtle bg-muted px-sm py-xs font-mono text-sm font-semibold tracking-wide"
        >
          {upgrade.code}
        </code>
        <button
          type="button"
          id="copy-code"
          onClick={copy}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          {copied ? "Copied" : "Copy code"}
        </button>
        <a
          id="buy-org"
          href={plans.org.url}
          target="_blank"
          rel="noopener noreferrer"
          className={buy("default")}
        >
          Upgrade your school
        </a>
      </div>
      <p
        className="max-w-prose text-sm text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        {copied ? "Code copied. Paste it at checkout. " : ""}
        Buy with your school email. When the school's key arrives, paste it
        above: it replaces yours on every computer where you're signed in to
        Chrome.
      </p>
    </section>
  );
}
