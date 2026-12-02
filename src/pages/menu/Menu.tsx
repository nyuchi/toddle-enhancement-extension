/**
 * The toolbar menu: the version, the feature switches, and a feedback form
 * in the menu itself.
 *
 * Switches are saved by shared/use-switches.ts, which every page uses: a
 * switch takes effect on open Toddle tabs at once, with no reload.
 */
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import {
  type SwitchKey,
  openAboutPage,
  openTab,
  version,
} from "@/lib/extension";
import { cn } from "@/lib/utils";

import { CompatLine } from "../shared/CompatPanel";
import { FeedbackView } from "./FeedbackView";
import { LinkButton } from "../shared/LinkButton";
import { HELP_URL, SUPPORT_URL, changelogUrl } from "./links";
import { SCHOOL_TEXT, menuView } from "./model";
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
   switch in src/lib/settings.ts (the flags have their own key). Every
   switch belongs to a feature in features/registry.ts, which its test
   holds. */
type Row = {
  id: "flags" | Exclude<SwitchKey, "enabled">;
  name: string;
  description: string;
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
      },
      {
        id: "sidebarFamily",
        name: "Family tab",
        description: "Contacts and family accounts.",
        sub: true,
      },
      {
        id: "sidebarTimetable",
        name: "Timetable",
        description: "The Now card, today and this week.",
        sub: true,
      },
      {
        id: "sidebarClassLists",
        name: "Class lists",
        description: "A teacher's classes and their students.",
        sub: true,
      },
      {
        id: "sidebarFlags",
        name: "Flags in the sidebar",
        description: "A student's flags in their panel.",
        sub: true,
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
      },
      {
        id: "teacherNamesHome",
        name: "On the home page",
        description: "At the end of each class's row.",
        sub: true,
      },
      {
        id: "teacherNamesProfile",
        name: "On student profiles",
        description: "Beside each of the student's classes.",
        sub: true,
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
      },
      {
        id: "gradebookExport",
        name: "Export",
        description: "Excel and CSV buttons in the toolbar.",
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
      },
      {
        id: "attendanceStudents",
        name: "Students tab",
        description: "Year group and the class each is in now.",
        sub: true,
      },
      {
        id: "attendanceExcusals",
        name: "Excusals tab",
        description: "Year group, excusal type and time out.",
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
  const [view, setView] = useState<View>("menu");
  const focusNext = useRef<string | null>(null);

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

  const v = menuView(settings, flagsShown, school);
  /* One switch: a module's own, or one of its settings (indented). The
     school's lock says so under it. */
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
        className={r.sub ? "pl-lg" : undefined}
        onChange={(on) =>
          void (r.id === "flags" ? setFlagsShown(on) : setSwitch(r.id, on))
        }
      />
    );
  };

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

        <p
          id="open-source"
          className="flex flex-wrap items-center justify-between gap-x-md gap-y-xxs rounded-lg border border-border-subtle bg-card px-base py-md text-xs leading-5 text-muted-foreground"
        >
          <span>
            <strong className="text-foreground">Free and open source</strong>,
            for every teacher.
          </span>
          <span className="flex items-center gap-base">
            <LinkButton id="about" onClick={openAboutPage}>
              About
            </LinkButton>
            <LinkButton id="support" onClick={() => openTab(SUPPORT_URL)}>
              Support the project
            </LinkButton>
          </span>
        </p>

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
          <CompatLine version={VERSION} onDetails={openAboutPage} />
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
