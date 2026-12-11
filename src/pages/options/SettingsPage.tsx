/**
 * The extension's settings page (the manifest's options page), in Mzizi's
 * dashboard shell (issue 185): a fixed rail on the left with the
 * extension's mark and name at the top, the pages as its menu and the
 * version at its foot; each page in the pane beside it, split into tabs,
 * so nothing needs a long scroll (owner, 2 December 2026). On a narrow
 * window the rail folds away behind a button, as Mzizi's sidebar does.
 *
 *   General               Extension · Your school
 *   Features              a tab per bucket (src/lib/modules.ts): every
 *                         switch the extension has, with its parts
 *   Toddle compatibility  the compatibility record
 *   About                 Open source · Bought a licence before? ·
 *                         Stay in touch (the opt-in sign-up)
 *
 * The address's #fragment names the page and tab ("#features/sidebar",
 * "#compatibility"), so the menu can open the page where it is needed and
 * a reload keeps it. Each switch is saved at once (shared/use-switches.ts)
 * and reaches open Toddle tabs with no reload.
 */
import { lmsNames } from "@/lms/active";
import { type ReactNode, useEffect, useRef, useState } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { version } from "@/lib/extension";
import {
  ICON_SIZES,
  Info,
  type LucideIcon,
  Puzzle,
  ShieldCheck,
  SlidersHorizontal,
} from "@/lib/icons";
import { allSwitches } from "@/lib/modules";
import { cn } from "@/lib/utils";

import { SHOWN_BUCKETS } from "../shared/buckets";
import { type MenuView, SCHOOL_TEXT, menuView } from "../menu/model";
import { BucketSwitches } from "../shared/BucketSwitches";
import { CompatPanel } from "../shared/CompatPanel";
import { LmsList } from "../shared/LmsList";
import { Card } from "../shared/PageShell";
import { StayInTouch } from "../shared/StayInTouch";
import { SwitchRow } from "../shared/SwitchRow";
import { useSwitches } from "../shared/use-switches";
import { FreeCard, PaidCard } from "./AboutPage";
import { TabIcon } from "../shared/TabIcon";

interface PageDef {
  id: string;
  label: string;
  /** Its icon in the sidebar. */
  icon: LucideIcon;
  /** Its tabs; none for a page of one panel. */
  tabs: { id: string; label: string }[];
}

export const PAGES: readonly PageDef[] = [
  {
    id: "general",
    label: "General",
    icon: SlidersHorizontal,
    tabs: [
      { id: "extension", label: "Extension" },
      { id: "school", label: "Your school" },
      { id: "lms", label: "Learning platforms" },
    ],
  },
  {
    id: "features",
    label: "Features",
    icon: Puzzle,
    tabs: SHOWN_BUCKETS.map((b) => ({ id: b.id, label: b.title })),
  },
  {
    id: "compatibility",
    label: "Toddle compatibility",
    icon: ShieldCheck,
    tabs: [],
  },
  {
    id: "about",
    label: "About",
    icon: Info,
    tabs: [
      { id: "open-source", label: "Open source" },
      { id: "licence", label: "Bought a licence before?" },
      { id: "stay", label: "Stay in touch" },
    ],
  },
];

/** The page and tab an address names; a bucket's id alone ("#sidebar")
    is its Features tab. Pure. */
export function placeFrom(hash: string): { page: string; tab: string } {
  const [p = "", t = ""] = hash.replace(/^#/, "").split("/");
  const bucket = SHOWN_BUCKETS.find((b) => b.id === p);
  if (bucket) return { page: "features", tab: bucket.id };
  const page = PAGES.find((x) => x.id === p) ?? PAGES[0]!;
  const tab = page.tabs.find((x) => x.id === t) ?? page.tabs[0];
  return { page: page.id, tab: tab?.id ?? "" };
}

export function SettingsPage() {
  const sw = useSwitches();
  const [place, setPlace] = useState(() => placeFrom(window.location.hash));
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    const onHash = () => setPlace(placeFrom(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  /* a page chosen from the sidebar: focus goes to its heading, so a screen
     reader hears where it is (not on the first load) */
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [place.page]);

  /* on a phone the tabs are one row that scrolls sideways: the chosen
     tab is brought into view */
  useEffect(() => {
    if (!place.tab) return;
    document
      .querySelector(`[role="tab"][data-tab="${CSS.escape(place.tab)}"]`)
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [place.page, place.tab]);

  const go = (page: string, tab?: string) => {
    const next = placeFrom(`#${page}${tab ? `/${tab}` : ""}`);
    history.replaceState(
      null,
      "",
      `#${next.page}${next.tab ? `/${next.tab}` : ""}`,
    );
    setPlace(next);
  };

  const page = PAGES.find((p) => p.id === place.page) ?? PAGES[0]!;
  const v = sw.settings
    ? menuView(sw.settings, sw.flagsShown, sw.school)
    : null;

  return (
    <SidebarProvider>
      {/* shadcn's sidebar-07 at its density (owner, 11 December 2026):
          a 48px head with the mark, a quiet group label, one 32px row with
          an icon per page, 45px on a touch screen (Mzizi's Bundu floor) */}
      <Sidebar className="border-sidebar-border">
        <SidebarHeader className="p-2">
          <div className="flex h-12 items-center gap-2 px-2">
            <img
              className="app-icon size-8 shrink-0 rounded-lg"
              src="/icons/icon128.png"
              width={32}
              height={32}
              alt=""
            />
            <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
              <p className="truncate font-semibold">Toddle Enhancement</p>
              <p className="truncate text-xs text-muted-foreground">
                Nyuchi Learning
              </p>
            </div>
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Settings</SidebarGroupLabel>
            <nav aria-label="Settings sections">
              <SidebarMenu className="gap-1">
                {PAGES.map((p) => (
                  <SidebarMenuItem key={p.id}>
                    <PageButton
                      id={p.id}
                      label={p.label}
                      icon={p.icon}
                      active={page.id === p.id}
                      onGo={(id) => {
                        moved.current = true;
                        go(id);
                      }}
                    />
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="p-4">
          <p className="text-xs leading-snug text-muted-foreground">
            Version {version()}. Every change is saved at once, on this
            computer, and reaches open {lmsNames()} tabs straight away.
          </p>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <div className="mx-auto w-full max-w-[var(--container-wide)] px-4 py-6 sm:px-6">
          <div className="mb-md flex items-center gap-3">
            {/* the rail, on a narrow window */}
            <SidebarTrigger
              className="md:hidden"
              aria-label="Settings sections"
            />
            <h1 className="text-xl font-bold text-foreground">Settings</h1>
          </div>
          <section
            id={`page-${page.id}`}
            aria-labelledby="page-heading"
            data-page={page.id}
          >
            <h2
              id="page-heading"
              ref={heading}
              tabIndex={-1}
              className="mb-md text-h5 leading-snug font-semibold outline-none"
            >
              {page.label}
            </h2>
            {page.tabs.length ? (
              <Tabs
                value={place.tab}
                onValueChange={(t) => go(page.id, t)}
                className="gap-md"
              >
                <TabsList
                  aria-label={`${page.label} tabs`}
                  className="h-auto max-w-full scrollbar-none flex-nowrap justify-start overflow-x-auto group-data-[orientation=horizontal]/tabs:h-auto md:flex-wrap md:overflow-visible"
                >
                  {page.tabs.map((t) => (
                    <TabsTrigger
                      key={t.id}
                      value={t.id}
                      /* the chosen tab is the row's one Tab stop (tabs.tsx) */
                      tabIndex={place.tab === t.id ? 0 : -1}
                      data-tab={t.id}
                      className="min-h-[36px] flex-none"
                    >
                      <TabIcon id={t.id} />
                      {t.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {page.tabs.map((t) => (
                  <TabsContent key={t.id} value={t.id} data-tab={t.id}>
                    <Panel page={page.id} tab={t.id} view={v} sw={sw} />
                  </TabsContent>
                ))}
              </Tabs>
            ) : (
              <Panel page={page.id} tab="" view={v} sw={sw} />
            )}
          </section>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

/** One page in the rail: marked as the page shown; on a narrow window,
    choosing it also folds the rail away. */
function PageButton({
  id,
  label,
  icon: Icon,
  active,
  onGo,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  onGo: (id: string) => void;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <SidebarMenuButton
      type="button"
      data-section={id}
      isActive={active}
      aria-current={active ? "page" : undefined}
      className="h-8 gap-2.5 pointer-coarse:h-auto pointer-coarse:min-h-[45px]"
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        onGo(id);
      }}
    >
      {/* Mzizi's md icon size (20px), from its icon scale */}
      <Icon
        aria-hidden="true"
        style={{ width: ICON_SIZES.md, height: ICON_SIZES.md }}
      />
      <span>{label}</span>
    </SidebarMenuButton>
  );
}

/** What one page's tab shows. */
function Panel({
  page,
  tab,
  view: v,
  sw,
}: {
  page: string;
  tab: string;
  view: MenuView | null;
  sw: ReturnType<typeof useSwitches>;
}): ReactNode {
  if (page === "compatibility")
    return (
      <Card id="compat-card" title="Toddle compatibility">
        <CompatPanel version={version()} />
      </Card>
    );
  if (page === "about")
    return tab === "licence" ? (
      <PaidCard />
    ) : tab === "stay" ? (
      <Card id="stay-card" title="Stay in touch">
        <StayInTouch idPrefix="stay" />
      </Card>
    ) : (
      <FreeCard />
    );
  if (!v) return null;

  if (page === "general" && tab === "extension")
    return (
      <div className="flex flex-col gap-md">
        <div className="rounded-[var(--r-card)] border border-border-subtle bg-card">
          <SwitchRow
            id="enabled"
            name="Extension on"
            description={`Off leaves ${lmsNames()} exactly as it is, flags included, until you switch it on again.`}
            view={v.enabled}
            onChange={(on) => void sw.setSwitch("enabled", on)}
          />
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          Every feature is a module with its own switch, and most have parts you
          can switch on their own: see Features. A part waits on its module, and
          everything waits on this switch.
        </p>
      </div>
    );

  if (page === "general" && tab === "lms") return <LmsList />;

  if (page === "general" && tab === "school") {
    const set = allSwitches().filter((s) => v[s.id].lock === SCHOOL_TEXT);
    return (
      <div className="flex max-w-prose flex-col gap-md text-sm">
        <p className="text-muted-foreground">
          A school can set any module or part for every teacher through Chrome
          policy. What it sets is locked here and in the toolbar menu, and says
          so; everything else stays your choice.
        </p>
        {set.length ? (
          <ul
            id="school-set"
            className="divide-y divide-border-subtle rounded-[var(--r-card)] border border-border-subtle bg-card"
          >
            {set.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-md px-base py-3.5"
              >
                <span className="font-semibold">{s.name}</span>
                <span className="text-muted-foreground">
                  {v[s.id].checked ? "On" : "Off"}, set by your school
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p
            id="school-set"
            className="rounded-[var(--r-card)] border border-border-subtle bg-card p-base"
          >
            Your school has not set any of them: every switch is yours.
          </p>
        )}
      </div>
    );
  }

  const bucket = SHOWN_BUCKETS.find((b) => b.id === tab);
  if (page === "features" && bucket)
    return (
      <div className={cn(v.dimmed && "off-dimmed opacity-60")}>
        <p className="mb-md max-w-prose text-sm text-muted-foreground">
          {bucket.summary}
          {v.dimmed
            ? " The extension is off (General): these wait for it."
            : ""}
        </p>
        <BucketSwitches
          bucket={bucket}
          view={v}
          onChange={(id, on) =>
            void (id === "flags" ? sw.setFlagsShown(on) : sw.setSwitch(id, on))
          }
        />
      </div>
    );
  return null;
}
