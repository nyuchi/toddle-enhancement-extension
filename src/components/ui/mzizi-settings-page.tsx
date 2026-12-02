/* Installed from api.mzizi.dev/v1/ui/mzizi-settings-page
   (mzizi-dev/mzizi-registry 4b488a2:
   components/registry/n6-pages/mzizi-settings-page.tsx, sha256
   2bda76da55231dca8e3f70edff81bfda51e06c104ade645dc31c6a2f16e4b9a4).

   LOCAL CHANGES, to fix upstream:
   - the active section follows `activeSection` when it changes (the
     registry copy reads it once), so the page's address can choose it;
   - the nav is labelled and says which section is shown (aria-current);
   - `aside` and `header` slots: the extension's icon and name above the
     title, a line under the nav;
   - the wrapper is a div inside the page's own <main>, not role=main;
   - the page is Mzizi's wide container (--container-wide), for rows with
     a switch: here max-w-4xl names Mzizi's spacing scale (--space-4xl),
     not a container, and drew the page a few rem wide;
   - 12px between the nav's buttons (gap-3), not 8: Mzizi's own floor is
     9px between neighbouring controls (--space-control-between). */

import * as React from "react";

import { cn } from "@/lib/utils";

interface SettingSection {
  id: string;
  label: string;
  icon?: React.ReactNode;
}
interface MziziSettingsPageProps {
  title?: string;
  sections: SettingSection[];
  activeSection?: string;
  onSectionChange?: (id: string) => void;
  /** Above the title: the app's icon and name. */
  header?: React.ReactNode;
  /** Under the nav. */
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function MziziSettingsPage({
  title = "Settings",
  sections,
  activeSection,
  onSectionChange,
  header,
  aside,
  children,
  className,
}: MziziSettingsPageProps) {
  const [active, setActive] = React.useState(activeSection || sections[0]?.id);
  React.useEffect(() => {
    if (activeSection) setActive(activeSection);
  }, [activeSection]);

  return (
    <div
      data-slot="mzizi-settings-page"
      data-portal="https://mzizi.dev/components/mzizi-settings-page"
      className={cn("min-h-screen bg-background", className)}
    >
      <div className="mx-auto max-w-[var(--container-wide)] px-4 py-6 sm:px-6">
        {header}
        <h1 className="mb-6 text-xl font-bold text-foreground">{title}</h1>
        <div className="flex flex-col gap-6 md:flex-row">
          {/* Sidebar nav (desktop) / horizontal scroll (mobile) */}
          <nav aria-label="Settings sections" className="shrink-0 md:w-56">
            <div className="flex scrollbar-none gap-3 overflow-x-auto md:flex-col md:overflow-visible">
              {sections.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-section={s.id}
                  aria-current={active === s.id ? "page" : undefined}
                  onClick={() => {
                    setActive(s.id);
                    onSectionChange?.(s.id);
                  }}
                  className={cn(
                    "flex min-h-[48px] shrink-0 items-center gap-2 rounded-[var(--r-md)] px-3 py-2.5 text-left text-sm font-medium transition-colors",
                    active === s.id
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  {s.icon && <span className="text-base">{s.icon}</span>}
                  {s.label}
                </button>
              ))}
            </div>
            {aside}
          </nav>
          {/* Content */}
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </div>
    </div>
  );
}
