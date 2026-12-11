/**
 * The welcome page, opened once on install (the background worker,
 * src/background/worker.ts): what the extension does, the teacher's
 * defaults, and the next steps. Every feature is free (from 0.22.0).
 */
import { ADAPTERS, lmsHome, lmsNames } from "@/lms/active";
import { useState, type ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { SHOWN_BUCKETS } from "../shared/buckets";
import { SOURCE_URL, SUPPORT_URL } from "../menu/links";
import { menuView } from "../menu/model";
import { Card, PageShell } from "../shared/PageShell";
import { BucketSwitches } from "../shared/BucketSwitches";
import { StayInTouch } from "../shared/StayInTouch";
import { useSwitches } from "../shared/use-switches";
import { type WelcomeSwitch, savedText } from "./saved";
import { TabIcon } from "../shared/TabIcon";

/* What the extension adds, each a tile: a name and one plain line. */
/** The LMSs the extension supports, by name ("Toddle"). */
const LMS = lmsNames();

const FEATURES: { name: string; what: string }[] = [
  {
    name: "The student sidebar",
    what: "Click a student's name: their details, homeroom advisors, family and flags, and every class with its teachers.",
  },
  {
    name: "Timetable",
    what: "The class they are in now, today's blocks and this week, each with its room.",
  },
  {
    name: "Class lists",
    what: "A teacher's classes and the students on each, to email or copy in one go.",
  },
  {
    name: "Email everyone at once",
    what: "A class's teachers, a student's advisors or family, or a whole class: one email, or every address copied.",
  },
  {
    name: "Concealing student flags",
    what: "Across Toddle, so your screen can be shown to a class.",
  },
  {
    name: "Primary teacher names",
    what: "At the end of each class's row on the home page, and on student profiles.",
  },
  {
    name: "My classes",
    what: "A home-page filter for just the classes you teach.",
  },
  {
    name: "Gradebook tools",
    what: "One column per criterion, standard or checklist item, a table view, and the table as Excel or CSV.",
  },
  {
    name: "Attendance dashboard",
    what: "Each student's year group and the class they are in now; the Excusals tab's type and time out.",
  },
];

function Feature({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li className="rounded-[var(--r-card)] border border-border-subtle bg-background p-base">
      <strong className="block font-semibold">{name}</strong>
      <span className="mt-xs block text-sm text-muted-foreground">
        {children}
      </span>
    </li>
  );
}

export function WelcomePage() {
  const { settings, flagsShown, school, setSwitch, setFlagsShown } =
    useSwitches();
  const [bucket, setBucket] = useState<string>(SHOWN_BUCKETS[0]!.id);
  const [saved, setSaved] = useState("");

  const v = settings ? menuView(settings, flagsShown, school) : null;
  const change = async (id: WelcomeSwitch, on: boolean) => {
    if (id === "flags") await setFlagsShown(on);
    else await setSwitch(id, on);
    setSaved(savedText(id, on));
  };

  return (
    <>
      <a
        href="#defaults"
        className="skip sr-only rounded-md bg-card px-md py-sm focus:not-sr-only focus:absolute focus:top-sm focus:left-sm"
      >
        Skip to your defaults
      </a>
      <PageShell
        title="Welcome to the Toddle Enhancement Extension"
        kicker="Nyuchi Learning"
      >
        <Card id="what" title={`What it does on ${LMS}`}>
          <p className="max-w-prose">
            It adds the views {LMS} does not have, inside {LMS} itself. Open{" "}
            {LMS} as usual and they are there. Every feature is free, and each
            has its own switch in the toolbar menu.
          </p>
          <ul className="mt-md grid gap-sm sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <Feature key={f.name} name={f.name}>
                {f.what}
              </Feature>
            ))}
          </ul>
          <p className="loop mt-md max-w-prose text-sm">
            <strong>A closed loop.</strong> It reads {LMS} for you, the teacher
            at the screen, and sends nothing from {LMS} anywhere. No account, no
            tracking. Only what you choose leaves: a spreadsheet you save, or
            feedback you send from the menu (what you type, nothing from {LMS}).
            The source is public, so anyone can check.
          </p>
        </Card>

        <Card id="defaults" title="Your defaults">
          <p className="mb-md max-w-prose text-sm text-muted-foreground">
            Every switch the extension has, by where it shows on {LMS}. Each
            change is saved at once, on this computer; change them later from
            the toolbar icon or the settings page.
          </p>
          {v && (
            <Tabs value={bucket} onValueChange={setBucket} className="gap-md">
              <TabsList
                aria-label={`Your defaults, by where they show on ${LMS}`}
                className="h-auto max-w-full scrollbar-none flex-nowrap justify-start overflow-x-auto group-data-[orientation=horizontal]/tabs:h-auto md:flex-wrap md:overflow-visible"
              >
                {SHOWN_BUCKETS.map((b) => (
                  <TabsTrigger
                    key={b.id}
                    value={b.id}
                    /* the chosen tab is the row's one Tab stop (tabs.tsx) */
                    tabIndex={bucket === b.id ? 0 : -1}
                    data-tab={b.id}
                    className="min-h-[36px] flex-none"
                  >
                    <TabIcon id={b.id} />
                    {b.title}
                  </TabsTrigger>
                ))}
              </TabsList>
              {SHOWN_BUCKETS.map((b) => (
                <TabsContent
                  key={b.id}
                  value={b.id}
                  data-tab={b.id}
                  forceMount
                  className="data-[state=inactive]:hidden"
                >
                  <BucketSwitches
                    bucket={b}
                    view={v}
                    onChange={(id, on) => void change(id, on)}
                  />
                </TabsContent>
              ))}
            </Tabs>
          )}
          <p
            id="saved"
            className="saved mt-sm min-h-5 text-sm text-success"
            role="status"
            aria-live="polite"
          >
            {saved}
          </p>
        </Card>

        <Card id="stay" title="Stay in touch">
          <StayInTouch idPrefix="stay" />
        </Card>

        <div className="grid items-start gap-lg lg:grid-cols-2">
          <Card id="open-source" title="Free, and yours to check">
            <p className="max-w-prose text-sm text-muted-foreground">
              There is no licence and no key: every feature works for every
              teacher and every school. The code is open source under the Apache
              License 2.0.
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
            </p>
          </Card>

          <Card id="next" title="Next steps">
            <p className="flex flex-wrap gap-sm">
              {ADAPTERS.map((a) => {
                const home = lmsHome(a);
                return home ? (
                  <a
                    key={a.id}
                    href={home}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-12 items-center rounded-full bg-primary px-base-plus font-semibold text-primary-foreground hover:bg-primary/80"
                  >
                    Open {a.name}
                  </a>
                ) : null;
              })}
            </p>
            <ul className="mt-base flex list-disc flex-col gap-xs pl-base-plus text-sm">
              <li>
                <strong>The toolbar icon</strong> (pin it from Chrome's
                puzzle-piece menu) opens the menu: these switches, help and
                feedback.
              </li>
              <li>
                <strong>In the gradebook</strong>, the small arrow on an
                assessment tool's header opens its columns.
              </li>
            </ul>
          </Card>
        </div>
      </PageShell>
    </>
  );
}
