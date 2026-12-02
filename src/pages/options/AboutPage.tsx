/**
 * The settings page's About tabs: that the extension is free and open
 * source, where its source is and how to support it (FreeCard), and a note
 * for anyone who bought a licence before 0.22.0 (PaidCard). There is no
 * licence to show.
 */
import { Card } from "../shared/PageShell";
import { HELP_URL, LICENSE_URL, SOURCE_URL, SUPPORT_URL } from "../menu/links";

const SUPPORT_EMAIL = "support@nyuchi.com";

export function FreeCard() {
  return (
    <Card id="free-card" title="Free and open source">
      <p className="max-w-prose text-sm text-muted-foreground">
        Every feature is free, for every teacher and every school: the gradebook
        columns and export, the student sidebar, the Attendance dashboard,
        teacher names, My classes and concealing student flags. There is no
        licence and no key.
      </p>
      <p className="mt-md max-w-prose text-sm text-muted-foreground">
        The source code is public under the{" "}
        <a
          id="license"
          href={LICENSE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-link hover:text-link-hover hover:underline"
        >
          Apache License 2.0
        </a>
        , so anyone can check exactly what the extension does.
      </p>
      <p className="mt-md flex flex-wrap gap-x-base gap-y-xs text-sm">
        <a
          id="source"
          href={SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 items-center font-semibold text-link hover:text-link-hover hover:underline"
        >
          View the source
        </a>
        <a
          id="support"
          href={SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 items-center font-semibold text-link hover:text-link-hover hover:underline"
        >
          Support the project
        </a>
        <a
          id="help"
          href={HELP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 items-center font-semibold text-link hover:text-link-hover hover:underline"
        >
          Help
        </a>
      </p>
    </Card>
  );
}

export function PaidCard() {
  return (
    <Card id="paid-card" title="Bought a licence before?">
      <p className="max-w-prose text-sm text-muted-foreground">
        Thank you for supporting the extension early. Everything you paid for
        stays on, now for free. If you would like a refund, write to{" "}
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="font-semibold text-link hover:text-link-hover hover:underline"
        >
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
    </Card>
  );
}
