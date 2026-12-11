import { TAB_ICONS } from "./tab-icons";

/** A tab's icon, beside its word (tab-icons.ts); nothing for a tab with
    none. Decorative: the word names the tab. */
export function TabIcon({ id }: { id: string }) {
  const Icon = TAB_ICONS[id];
  return Icon ? <Icon aria-hidden="true" focusable="false" /> : null;
}
