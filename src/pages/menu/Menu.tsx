/**
 * The toolbar menu: the version, the feature switches, and a feedback form
 * in the menu itself.
 *
 * Switches are saved by shared/use-switches.ts, which every page uses: a
 * switch takes effect on open Toddle tabs at once, with no reload.
 */
import { lmsNames } from "@/lms/active";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { openAboutPage, openSettings, openTab, version } from "@/lib/extension";
import { type ModuleId } from "@/lib/modules";
import { cn } from "@/lib/utils";

import { SHOWN_BUCKETS } from "../shared/buckets";
import { CompatLine } from "../shared/CompatPanel";
import { FeedbackView } from "./FeedbackView";
import { LinkButton } from "../shared/LinkButton";
import { HELP_URL, SUPPORT_URL, changelogUrl } from "./links";
import { SCHOOL_TEXT, menuView } from "./model";
import { Card, CardContent } from "@/components/ui/card";

import { SwitchRow } from "../shared/SwitchRow";
import { useSwitches } from "../shared/use-switches";

type View = "menu" | "feedback";

/* The switches, grouped by bucket (src/lib/modules.ts, where every module
   and part is defined once). Each module is drawn as Mzizi's Card, its
   parts indented in the card's content, inert while it is off (model.ts
   PART_OF). */
type Row = {
  id: ModuleId;
  name: string;
  description: string;
  /** A part of the module above it: drawn indented under it. */
  sub?: boolean;
};
const GROUPS: { id: string; title: string; rows: Row[] }[] = SHOWN_BUCKETS.map(
  (b) => ({
    id: b.menuId,
    title: b.title,
    rows: b.modules.flatMap((m) => [
      { id: m.id, name: m.name, description: m.short },
      ...m.parts.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.short,
        sub: true,
      })),
    ]),
  }),
);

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
            className="app-icon size-9 shrink-0 rounded-[var(--r-card)]"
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
          className="flex flex-wrap items-center justify-between gap-x-md gap-y-xxs rounded-[var(--r-card)] border border-border-subtle bg-card p-base text-xs leading-5 text-muted-foreground"
        >
          <span>
            <strong className="text-foreground">Free and open source</strong>,
            for every teacher.
          </span>
          <span className="flex items-center gap-base">
            <LinkButton id="settings" onClick={() => openSettings()}>
              Settings
            </LinkButton>
            <LinkButton id="about" onClick={openAboutPage}>
              About
            </LinkButton>
            <LinkButton id="support" onClick={() => openTab(SUPPORT_URL)}>
              Support the project
            </LinkButton>
          </span>
        </p>

        <div className="rounded-[var(--r-card)] border border-border-subtle bg-card">
          <SwitchRow
            id="enabled"
            name="Extension on"
            description={`Off leaves ${lmsNames()} untouched, flags included.`}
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

        <div className="rounded-[var(--r-card)] border border-border-subtle bg-card p-base">
          <CompatLine
            version={VERSION}
            onDetails={() => openSettings("compatibility")}
          />
        </div>

        <footer className="sticky bottom-0 flex items-center justify-between gap-md border-t border-border-subtle bg-background p-md px-base text-sm">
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
