/**
 * The welcome page, opened once on install (the background worker,
 * src/background/worker.ts) and again after a licence is activated: what the extension does, the teacher's
 * defaults, a licence, and the next steps.
 */
import { useEffect, useState, type ReactNode } from "react";

import { type LicenceState, licenceApi } from "@/lib/extension";

import { SCHOOL_TEXT, menuView } from "../menu/model";
import { Plans, offer } from "../shared/Plans";
import { LicenceForm } from "../shared/LicenceForm";
import { LicenceStatus } from "../shared/LicenceStatus";
import { SCHOOL_LICENCES, statusView } from "../shared/licence-status";
import { Card, PageShell } from "../shared/PageShell";
import { SwitchRow } from "../shared/SwitchRow";
import { useSwitches } from "../shared/use-switches";
import { WELCOME_LOCK, type WelcomeSwitch, savedText } from "./saved";

const linkClass =
  "font-semibold text-link hover:text-link-hover hover:underline";

function Feature({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li>
      <strong>{name}</strong>
      {children}
    </li>
  );
}

export function WelcomePage() {
  const licence = licenceApi();
  const { settings, flagsShown, school, setSwitch, setFlagsShown } =
    useSwitches();
  const [state, setState] = useState<LicenceState | null>(null);
  const [saved, setSaved] = useState("");
  useEffect(() => licence?.onChange((s) => setState({ ...s })), [licence]);

  const v = settings ? menuView(settings, flagsShown, state, school) : null;
  /* the school's lock says whose it is; a licence lock says where to add one */
  const lock = (l: string) =>
    l === SCHOOL_TEXT ? SCHOOL_TEXT : l ? WELCOME_LOCK : "";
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
            Toddle as usual and they are there.
          </p>
          <div className="mt-base grid gap-base sm:grid-cols-2">
            <div>
              <h3 className="mb-xs font-semibold">Free</h3>
              <ul className="flex list-disc flex-col gap-xs pl-base-plus text-sm">
                <Feature name="Concealing student flags">
                  , across Toddle, so a screen can be shown to a class.
                </Feature>
                <Feature name="My classes">
                  , a home-page filter for just the classes you teach.
                </Feature>
              </ul>
            </div>
            <div>
              <h3 className="mb-xs font-semibold">With a licence</h3>
              <ul className="flex list-disc flex-col gap-xs pl-base-plus text-sm">
                <Feature name="Gradebook columns">
                  , one per criterion, standard or checklist item.
                </Feature>
                <Feature name="Excel export">
                  {" "}
                  of the gradebook table, or a CSV.
                </Feature>
                <Feature name="The student sidebar">
                  : click a name for their details, contacts and classes.
                </Feature>
                <Feature name="Primary teacher names">
                  {" "}
                  beside each class.
                </Feature>
              </ul>
            </div>
          </div>
          <p className="loop mt-base max-w-prose text-sm">
            <strong>A closed loop.</strong> It reads Toddle for you, the teacher
            at the screen, and sends nothing from Toddle anywhere. No account,
            no tracking. Only what you choose leaves: a spreadsheet you save, or
            feedback you send from the menu (what you type, nothing from
            Toddle). With a licence, once a day it fetches our signed list of
            cancelled keys; that request carries no key and no data.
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
                view={{ ...v.sidebar, lock: lock(v.sidebar.lock) }}
                lockable
                onChange={(on) => void change("sidebar", on)}
              />
              <SwitchRow
                id="teacherNames"
                className="rounded-lg border border-border-subtle bg-card"
                name="Primary teacher names"
                description="Beside each class on the home page and student profiles."
                view={{ ...v.teacherNames, lock: lock(v.teacherNames.lock) }}
                lockable
                onChange={(on) => void change("teacherNames", on)}
              />
              <SwitchRow
                id="gradebook"
                className="rounded-lg border border-border-subtle bg-card"
                name="Gradebook tools"
                description="Columns per criterion, the table view and its export to Excel or CSV, from the gradebook's toolbar."
                view={{ ...v.gradebook, lock: lock(v.gradebook.lock) }}
                lockable
                onChange={(on) => void change("gradebook", on)}
              />
              <SwitchRow
                id="attendance"
                className="rounded-lg border border-border-subtle bg-card"
                name="Attendance dashboard details"
                description="Under each student's name: their year group, and the class they are in now."
                view={{ ...v.attendance, lock: lock(v.attendance.lock) }}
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
          <Card
            id="licence"
            title={statusView(state).managed ? "Your licence" : "Add a licence"}
          >
            <LicenceStatus state={state} />
            {licence && statusView(state).managed ? (
              <p
                id="school-provided"
                className="mt-md max-w-prose text-sm text-muted-foreground"
              >
                Your school provides this licence through Chrome, so there is no
                key to enter. To change it, ask your school's IT admin.
              </p>
            ) : licence ? (
              <>
                <p className="my-md max-w-prose text-sm text-muted-foreground">
                  Bought a licence? Open the link in your purchase email in this
                  Chrome and click Add it to Chrome: the licence is added for
                  you, with no key to copy. A key from an earlier email can be
                  pasted here. Either way it is checked on this computer and
                  kept in your Chrome account, so it works on any computer where
                  you're signed in to Chrome. {SCHOOL_LICENCES}
                </p>
                <LicenceForm
                  licence={licence}
                  activatedText="Activated. The student sidebar and teacher names above are unlocked. Reload any open Toddle tab to pick it up."
                  isWelcome
                />
                <p className="mt-xs max-w-prose text-sm text-muted-foreground">
                  {offer(state) === "buy" ? (
                    <>
                      No key yet?{" "}
                      <a id="buy" href="#plans-card" className={linkClass}>
                        Choose a plan
                      </a>
                      .{" "}
                    </>
                  ) : null}
                  Already have a key, or upgrading later? The{" "}
                  <a href="options.html" className={linkClass}>
                    licence page
                  </a>{" "}
                  is always in the menu.
                </p>
              </>
            ) : (
              <p role="alert">
                The licence check did not load. Reload this page.
              </p>
            )}
          </Card>

          {licence && offer(state) !== "none" ? (
            <Card
              id="plans-card"
              title={
                offer(state) === "upgrade"
                  ? "Upgrade to your school"
                  : "Get a licence"
              }
              className="lg:col-span-2"
            >
              <Plans
                plans={licence.PLANS}
                upgrade={licence.UPGRADE}
                state={state}
              />
            </Card>
          ) : null}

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
                puzzle-piece menu) opens the menu: these switches, your licence,
                help and feedback.
              </li>
              <li>
                <strong>The licence page</strong> is in that menu whenever you
                want to add, check or remove a licence.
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
