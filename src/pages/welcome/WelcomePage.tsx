/**
 * The welcome page, opened once on install (the background worker,
 * src/background/worker.ts): what the extension does, the teacher's
 * defaults, and the next steps. Every feature is free (from 0.22.0).
 */
import { useState, type ReactNode } from "react";

import { SOURCE_URL, SUPPORT_URL } from "../menu/links";
import { menuView } from "../menu/model";
import { Card, PageShell } from "../shared/PageShell";
import { SwitchRow } from "../shared/SwitchRow";
import { useSwitches } from "../shared/use-switches";
import { type WelcomeSwitch, savedText } from "./saved";

/* What the extension adds, each a tile: a name and one plain line. */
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
    <li className="rounded-md border border-border-subtle bg-background p-md">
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
        <Card id="what" title="What it does on Toddle">
          <p className="max-w-prose">
            It adds the views Toddle does not have, inside Toddle itself. Open
            Toddle as usual and they are there. Every feature is free, and each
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
            <strong>A closed loop.</strong> It reads Toddle for you, the teacher
            at the screen, and sends nothing from Toddle anywhere. No account,
            no tracking. Only what you choose leaves: a spreadsheet you save, or
            feedback you send from the menu (what you type, nothing from
            Toddle). The source is public, so anyone can check.
          </p>
        </Card>

        <Card id="defaults" title="Your defaults">
          <p className="mb-md max-w-prose text-sm text-muted-foreground">
            Each change is saved at once, on this computer. You can change them
            later from the extension's toolbar icon.
          </p>
          {v && (
            <div className="grid gap-md md:grid-cols-2">
              <SwitchRow
                id="flags"
                className="rounded-lg border border-border-subtle bg-card md:col-span-2"
                name="Show student flags"
                description="On by default: Toddle's flags as Toddle shows them. Switch off to conceal every flag across Toddle while your screen is shown to a class; the student sidebar's Show flags then shows one student's. The top bar has the same switch."
                view={v.flags}
                onChange={(on) => void change("flags", on)}
              />
              <SwitchRow
                id="sidebar"
                className="rounded-lg border border-border-subtle bg-card"
                name="Student sidebar"
                description="Click a student's name for their details, contacts and classes."
                view={v.sidebar}
                lockable
                onChange={(on) => void change("sidebar", on)}
              />
              <SwitchRow
                id="teacherNames"
                className="rounded-lg border border-border-subtle bg-card"
                name="Primary teacher names"
                description="Beside each class on the home page and student profiles."
                view={v.teacherNames}
                lockable
                onChange={(on) => void change("teacherNames", on)}
              />
              <SwitchRow
                id="gradebook"
                className="rounded-lg border border-border-subtle bg-card"
                name="Gradebook tools"
                description="Columns per criterion, the table view and its export to Excel or CSV, from the gradebook's toolbar."
                view={v.gradebook}
                lockable
                onChange={(on) => void change("gradebook", on)}
              />
              <SwitchRow
                id="attendance"
                className="rounded-lg border border-border-subtle bg-card"
                name="Attendance dashboard details"
                description="Under each student's name: their year group, and the class they are in now."
                view={v.attendance}
                lockable
                onChange={(on) => void change("attendance", on)}
              />
            </div>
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
                className="font-semibold text-link hover:text-link-hover hover:underline"
              >
                View the source
              </a>
              <a
                id="support"
                href={SUPPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-link hover:text-link-hover hover:underline"
              >
                Support the project
              </a>
            </p>
          </Card>

          <Card id="next" title="Next steps">
            <p>
              <a
                href="https://web.toddleapp.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center rounded-full bg-primary px-base-plus font-semibold text-primary-foreground hover:bg-primary/80"
              >
                Open Toddle
              </a>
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
