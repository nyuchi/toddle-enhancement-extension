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

import { Button } from "@/components/ui/button";
import {
  type LicenceState,
  licenceApi,
  openLicencePage,
  openTab,
  version,
} from "@/lib/extension";
import { cn } from "@/lib/utils";

import { FeedbackView } from "./FeedbackView";
import { LinkButton } from "../shared/LinkButton";
import { HELP_URL, PRODUCT_URL, changelogUrl } from "./links";
import { formatDate, licenceLine, menuView } from "./model";
import { SwitchRow } from "../shared/SwitchRow";
import { useSwitches } from "../shared/use-switches";

type View = "menu" | "feedback";

export function Menu() {
  const VERSION = version();
  const { settings, flagsShown, setSwitch, setFlags } = useSwitches();
  const [licence, setLicence] = useState<LicenceState | null>(null);
  const [view, setView] = useState<View>("menu");
  const focusNext = useRef<string | null>(null);

  /* src/licence.js keeps one state object and changes it in place: copy it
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

  const v = menuView(settings, flagsShown, licence);
  const line = licenceLine(licence, formatDate);
  const known = !!licence?.ready;

  return (
    <>
      <main
        id="menu-view"
        aria-labelledby="menu-title"
        hidden={view !== "menu"}
        className="flex flex-col gap-2 px-4 py-3"
      >
        <header className="flex items-center gap-3">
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
          className="licence rounded-lg border border-border-subtle bg-card px-3 py-2.5"
        >
          <p
            className="flex items-start gap-2 font-semibold"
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
          <div className="mt-1 flex items-center justify-between gap-3 text-xs">
            <LinkButton
              id="version"
              className="version font-normal text-muted-foreground"
              title="What changed in this version"
              onClick={() => openTab(changelogUrl(VERSION))}
            >
              Version {VERSION}
            </LinkButton>
            <LinkButton id="licence-link" onClick={openLicencePage}>
              {line.link}
            </LinkButton>
          </div>
        </section>

        <div className="rounded-lg border border-border-subtle bg-card">
          <SwitchRow
            id="enabled"
            name="Extension on"
            description="Off leaves Toddle untouched, flags included."
            view={v.enabled}
            onChange={(on) => setSwitch("enabled", on)}
          />
        </div>

        <section
          aria-labelledby="free-heading"
          className={cn(v.dimmed && "off-dimmed opacity-60")}
        >
          <h2
            id="free-heading"
            className="mb-1 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            Free
          </h2>
          <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-card">
            <SwitchRow
              id="flags"
              name="Show student flags"
              description="Same switch as Toddle's top bar."
              view={v.flags}
              onChange={setFlags}
            />
            <SwitchRow
              id="myClasses"
              name="My classes filter"
              description="In the home page's course filter."
              view={v.myClasses}
              onChange={(on) => setSwitch("myClasses", on)}
            />
          </div>
        </section>

        <section
          id="licensed"
          aria-labelledby="licensed-heading"
          className={cn(v.dimmed && "off-dimmed opacity-60")}
        >
          <h2
            id="licensed-heading"
            className="mb-1 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            With a licence
          </h2>
          <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-card">
            <SwitchRow
              id="sidebar"
              name="Student sidebar"
              description="Details, contacts and classes."
              view={v.sidebar}
              lockable
              onChange={(on) => setSwitch("sidebar", on)}
            />
            <SwitchRow
              id="teacherNames"
              name="Primary teacher names"
              description="Beside each class on the home page."
              view={v.teacherNames}
              lockable
              onChange={(on) => setSwitch("teacherNames", on)}
            />
          </div>
          <p className="note mt-1.5 px-1 text-xs text-muted-foreground">
            Also: gradebook columns and CSV export.
          </p>
          <p
            id="needs"
            className="needs mt-1.5 px-1 text-xs"
            hidden={!known || line.valid}
          >
            These need a licence.{" "}
            <LinkButton
              id="buy"
              onClick={() => openTab(licenceApi()?.PURCHASE_URL ?? PRODUCT_URL)}
            >
              Buy one
            </LinkButton>{" "}
            or{" "}
            <LinkButton id="enter" onClick={openLicencePage}>
              enter a key
            </LinkButton>
            .
          </p>
        </section>

        <footer className="flex items-center justify-between border-t border-border-subtle pt-2">
          <Button
            id="feedback"
            variant="outline"
            size="sm"
            onClick={() => show("feedback", "fb-title")}
          >
            Send feedback
          </Button>
          <LinkButton id="help" onClick={() => openTab(HELP_URL)}>
            Help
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
