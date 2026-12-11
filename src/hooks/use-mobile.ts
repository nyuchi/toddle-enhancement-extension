/* Installed from api.mzizi.dev/v1/ui/use-mobile (mzizi-dev/mzizi-registry
   4b488a2: components/registry/n2-primitives/use-mobile.ts, sha256
   b08a67310d087589d60d79b01e0bd785be9a315e87951dd46cbc364b4d6874af).
   No local change. For the settings page's sidebar (issue 185). */

import * as React from "react";

const MOBILE_BREAKPOINT = 768;

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(
    undefined,
  );

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    mql.addEventListener("change", onChange);
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return !!isMobile;
}
