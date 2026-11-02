/**
 * The toolbar menu: the licence, the version, the feature switches, and a
 * feedback form in the menu itself.
 *
 * Switches are saved by shared/use-switches.ts, which every page uses: a
 * switch takes effect on open Toddle tabs at once, with no reload.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  type LicenceState,
  type SwitchKey,
  licenceApi,
  openLicencePage,
  openTab,
  version,
} from "@/lib/extension";
import { cn } from "@/lib/utils";

import { CompatLine } from "../shared/CompatPanel";
import { FeedbackView } from "./FeedbackView";
import { LinkButton } from "../shared/LinkButton";
import { HELP_URL, changelogUrl } from "./links";
import { SCHOOL_TEXT, formatDate, licenceLine, menuView } from "./model";
import { Card, CardContent } from "@/components/ui/card";

import { SwitchRow } from "../shared/SwitchRow";
import { useSwitches } from "../shared/use-switches";

type View = "menu" | "feedback";

/* The switches, grouped by where on Toddle each feature appears. Each main
   feature is a module with a switch of its own; a module's parts (flag
   visibility's "Show student flags", the gradebook's export, the
   Attendance dashboard's two tabs) sit indented under it and are inert
   while it is off (model.ts PART_OF). Each module is drawn as Mzizi's
   Card, its settings in the card's content. One row per
   switch in src/lib/settings.ts (the flags have their own key); a licensed row says
   so with its badge, in either state, so the menu shows what a licence
   buys. Every switch belongs to a feature in features/registry.ts, which
   its test holds. */
type Row = {
  id: "flags" | Exclude<SwitchKey, "enabled">;
  name: string;
  description: string;
  licensed?: boolean;
  /** A setting within the switch above it: drawn indented under it. */
  sub?: boolean;
};
const GROUPS: { id: string; title: string; rows: Row[] }[] = [
  {
    id: "group-everywhere",
    title: "Across Toddle",
    rows: [
      {
        id: "flagVisibility",
        name: "Flag visibility",
        description: "Conceal flags, top-bar switch. Off: Toddle's own.",
      },
      {
        id: "flags",
        name: "Show student flags",
        description: "Off conceals them. Also in the top bar.",
        sub: true,
      },
      {
        id: "sidebar",
        name: "Student sidebar",
        description: "Click a name: details, contacts, classes.",
        licensed: true,
      },
    ],
  },
  {
    id: "group-home",
    title: "Home page",
    rows: [
      {
        id: "myClasses",
        name: "My classes filter",
        description: "Just your classes, in the course filter.",
      },
      {
        id: "teacherNames",
        name: "Primary teacher names",
        description: "Beside each class, and on profiles.",
        licensed: true,
      },
    ],
  },
  {
    id: "group-gradebook",
    title: "Gradebook",
    rows: [
      {
        id: "gradebook",
        name: "Gradebook tools",
        description: "Criterion columns, table view.",
        licensed: true,
      },
      {
        id: "gradebookExport",
        name: "Export",
        description: "Excel and CSV buttons in the toolbar.",
        licensed: true,
        sub: true,
      },
    ],
  },
  {
    id: "group-attendance",
    title: "Attendance dashboard",
    rows: [
      {
        id: "attendance",
        name: "Attendance details",
        description: "Details under each student's name.",
        licensed: true,
      },
      {
        id: "attendanceStudents",
        name: "Students tab",
        description: "Year group and the class each is in now.",
        licensed: true,
        sub: true,
      },
      {
        id: "attendanceExcusals",
        name: "Excusals tab",
        description: "Year group, excusal type and time out.",
        licensed: true,
        sub: true,
      },
    ],
  },
];

/** A group's rows as modules: each module's own row, then its settings
    (the rows marked `sub` after it). Pure. */
export function modulesOf(rows: Row[]): { module: Row; parts: Row[] }[] {
  const out: { module: Row; parts: Row[] }[] = [];
  for (const r of rows)
    if (r.sub && out.length) out[out.length - 1]!.parts.push(r);
    else out.push({ module: r, parts: [] });
  return out;
}

export function Menu() {
  const VERSION = version();
  const { settings, flagsShown, school, setSwitch, setFlagsShown } =
    useSwitches();
  const [licence, setLicence] = useState<LicenceState | null>(null);
  const [view, setView] = useState<View>("menu");
  const focusNext = useRef<string | null>(null);

  /* src/lib/licence.ts keeps one state object and changes it in place: copy it
     so React sees each change. */
  useEffect(() => {
    const L = licenceApi();
    if (!L) {
      setLicence({ ready: true, valid: false });
      return;
    }
    L.onChange((s) => setLicence({ ...s }));
  }, []);

  /* Focus moves with the view: to the form's heading when it opens, back to
     Send feedback when it closes. */
  const show = useCallback((next: View, focus: string) => {
    focusNext.current = focus;
    setView(next);
  }, []);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  }, [view]);

  if (!settings) return null; // a few milliseconds: storage is local

  const v = menuView(settings, flagsShown, licence, school);
  /* One switch: a module's own, or one of its settings (indented). The
     school's lock says so under it; a licence lock points at the notice. */
  const row = (r: Row) => {
    const view = v[r.id];
    const setBySchool = view.lock === SCHOOL_TEXT;
    return (
      <SwitchRow
        key={r.id}
        id={r.id}
        name={r.name}
        description={r.description}
        view={view}
        lockable={setBySchool}
        badge={r.licensed ? "Licence" : undefined}
        className={r.sub ? "pl-lg" : undefined}
        describedBy={view.lock && !setBySchool ? "needs" : undefined}
        onChange={(on) =>
          void (r.id === "flags" ? setFlagsShown(on) : setSwitch(r.id, on))
        }
      />
    );
  };
  const line = licenceLine(licence, formatDate);
  const known = !!licence?.ready;

  return (
    <>
      <main
        id="menu-view"
        aria-labelledby="menu-title"
        hidden={view !== "menu"}
        className="flex flex-col gap-md px-base-plus pt-base"
      >
        <header className="flex items-center gap-md">
          <img
            className="app-icon size-9 shrink-0 rounded-lg"
            src="/icons/icon128.png"
            width={36}
            height={36}
            alt=""
          />
          <div className="min-w-0">
            <h1 id="menu-title" className="text-base leading-5 font-semibold">
              Toddle Enhancement Extension
            </h1>
            <p className="text-xs leading-4 text-muted-foreground">
              Nyuchi Learning
            </p>
          </div>
        </header>

        <section
          aria-label="Licence"
          className="licence rounded-lg border border-border-subtle bg-card px-base py-md"
        >
          <div className="flex flex-wrap items-start justify-between gap-x-md gap-y-xxs">
            <p
              className="flex items-start gap-sm font-semibold"
              role="status"
              aria-live="polite"
            >
              <span
                id="licence-dot"
                aria-hidden="true"
                className={cn(
                  "dot mt-1.5 size-2 shrink-0 rounded-full",
                  line.valid ? "on bg-success" : "off bg-muted-foreground",
                )}
              />
              <span id="licence-text">{line.text}</span>
            </p>
            <LinkButton
              id="licence-link"
              className="shrink-0 text-xs leading-5"
              onClick={openLicencePage}
            >
              {line.link}
            </LinkButton>
          </div>
          <p
            id="needs"
            className="needs mt-xs text-xs leading-4 text-muted-foreground"
            hidden={!known || line.valid}
          >
            <strong className="text-foreground">Licence</strong> features are
            locked.{" "}
            <LinkButton id="buy" onClick={openLicencePage}>
              See plans
            </LinkButton>
          </p>
          <p
            id="upgrade"
            className="mt-xs text-xs leading-4 text-muted-foreground"
            hidden={!known || !line.valid || licence?.plan === "org"}
          >
            Your whole school, with {licenceApi()?.UPGRADE.off ?? "a discount"}{" "}
            off for you.{" "}
            <LinkButton id="upgrade-link" onClick={openLicencePage}>
              Upgrade
            </LinkButton>
          </p>
        </section>

        <div className="rounded-lg border border-border-subtle bg-card">
          <SwitchRow
            id="enabled"
            name="Extension on"
            description="Off leaves Toddle untouched, flags included."
            view={v.enabled}
            onChange={(on) => void setSwitch("enabled", on)}
          />
        </div>

        {GROUPS.map((group) => (
          <section
            key={group.id}
            id={group.id}
            aria-labelledby={`${group.id}-heading`}
            className={cn("pt-xs", v.dimmed && "off-dimmed opacity-60")}
          >
            <h2
              id={`${group.id}-heading`}
              className="mb-sm px-xs text-xs leading-4 font-semibold tracking-wide text-muted-foreground uppercase"
            >
              {group.title}
            </h2>
            <div className="flex flex-col gap-sm">
              {modulesOf(group.rows).map(({ module, parts }) => (
                <Card
                  key={module.id}
                  size="sm"
                  data-module={module.id}
                  className="gap-0 py-0 ring-border-subtle data-[size=sm]:gap-0 data-[size=sm]:py-0"
                >
                  {row(module)}
                  {parts.length > 0 && (
                    <CardContent
                      aria-label={`${module.name} settings`}
                      role="group"
                      className="divide-y divide-border-subtle border-t border-border-subtle bg-muted/40 px-0 group-data-[size=sm]/card:px-0"
                    >
                      {parts.map((part) => row(part))}
                    </CardContent>
                  )}
                </Card>
              ))}
            </div>
          </section>
        ))}

        <div className="rounded-lg border border-border-subtle bg-card px-base py-md">
          <CompatLine version={VERSION} onDetails={openLicencePage} />
        </div>

        <footer className="sticky bottom-0 flex items-center justify-between gap-md border-t border-border-subtle bg-background py-md text-sm">
          <span className="flex items-center gap-base">
            <LinkButton
              id="feedback"
              onClick={() => show("feedback", "fb-title")}
            >
              Send feedback
            </LinkButton>
            <LinkButton id="help" onClick={() => openTab(HELP_URL)}>
              Help
            </LinkButton>
          </span>
          <LinkButton
            id="version"
            className="version text-xs font-normal text-muted-foreground"
            title="What changed in this version"
            onClick={() => openTab(changelogUrl(VERSION))}
          >
            Version {VERSION}
          </LinkButton>
        </footer>
      </main>

      <FeedbackView
        open={view === "feedback"}
        version={VERSION}
        onClose={() => show("menu", "feedback")}
      />
    </>
  );
}
