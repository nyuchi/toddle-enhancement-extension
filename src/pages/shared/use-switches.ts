/**
 * The feature switches as stored, for any extension page: read once, kept
 * current when another page changes them, and written the way every page
 * writes them. Content scripts listen for the same keys (src/features/flags
 * for flags, every feature's own switches for the rest), so open Toddle tabs
 * follow at once.
 */
import { useEffect, useState } from "react";

import { DEFAULT_KEY, concealedFrom } from "@/features/flags/concealing";

import {
  SCHOOL_KEY,
  type SchoolModules,
  schoolModules,
} from "@/lib/school-modules";
import {
  type Settings,
  type SwitchKey,
  readLocal,
  settingsApi,
  writeLocal,
} from "@/lib/extension";

export function useSwitches() {
  const S = settingsApi();
  const [settings, setSettings] = useState<Settings | null>(null);
  /* Flag visibility: student flags shown (the default) or concealed across
     Toddle. Storage holds true, under the long-standing key, only once a
     teacher conceals them (src/features/flags); the switch says "shown". */
  const [flagsShown, setFlagsShownNow] = useState(true);
  /* The modules the school set by Chrome policy, as the background worker
     copied them (src/lib/school-modules.ts): drawn locked. */
  const [school, setSchool] = useState<SchoolModules>({});

  useEffect(() => {
    const read = () =>
      readLocal([S.FLAGS_KEY, DEFAULT_KEY, S.KEY, SCHOOL_KEY]).then((got) => {
        setFlagsShownNow(!concealedFrom(got[S.FLAGS_KEY], got[DEFAULT_KEY]));
        setSchool(schoolModules(got[SCHOOL_KEY]));
        setSettings(S.normalise(got[S.KEY]));
      });
    void read();
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (
        area === "local" &&
        (changes[S.KEY] ||
          changes[S.FLAGS_KEY] ||
          changes[DEFAULT_KEY] ||
          changes[SCHOOL_KEY])
      )
        void read();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [S]);

  /** Save one switch, over whatever is stored now (another page may have
      changed another switch since this one read). */
  const setSwitch = async (key: SwitchKey, on: boolean) => {
    const got = await readLocal([S.KEY]);
    const next = { ...S.normalise(got[S.KEY]), [key]: on };
    setSettings(next);
    await writeLocal({ [S.KEY]: next });
  };

  /** Show student flags (true) or conceal them (false). */
  const setFlagsShown = async (shown: boolean) => {
    setFlagsShownNow(shown);
    await writeLocal({ [S.FLAGS_KEY]: !shown });
  };

  return { settings, flagsShown, school, setSwitch, setFlagsShown };
}
