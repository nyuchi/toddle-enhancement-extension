/**
 * The feature switches as stored, for any extension page: read once, kept
 * current when another page changes them, and written the way every page
 * writes them. Content scripts listen for the same keys (app/features/flags for flags,
 * settings-bridge.js for the rest), so open Toddle tabs follow at once.
 */
import { useEffect, useState } from "react";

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
  /* The flags switch blurs student flags across Toddle, an opt-in:
     storage holds true only once a teacher chose it (app/features/flags,
     under the switch's long-standing key). */
  const [flagsBlurred, setFlagsBlurred] = useState(false);

  useEffect(() => {
    const read = () =>
      readLocal([S.FLAGS_KEY, S.KEY]).then((got) => {
        setFlagsBlurred(got[S.FLAGS_KEY] === true);
        setSettings(S.normalise(got[S.KEY]));
      });
    void read();
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === "local" && (changes[S.KEY] || changes[S.FLAGS_KEY]))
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

  const setFlags = async (blurred: boolean) => {
    setFlagsBlurred(blurred);
    await writeLocal({ [S.FLAGS_KEY]: blurred });
  };

  return { settings, flagsBlurred, setSwitch, setFlags };
}
