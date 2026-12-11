import { describe, expect, it } from "vitest";

import { BUCKETS } from "@/lib/modules";

import { PAGES } from "../options/SettingsPage";
import { TAB_ICONS } from "./tab-icons";

describe("tab icons", () => {
  it("every settings tab and every Features bucket has an icon", () => {
    const ids = [
      ...PAGES.flatMap((p) => p.tabs.map((t) => t.id)),
      ...BUCKETS.map((b) => b.id),
    ];
    expect(ids.filter((id) => !TAB_ICONS[id])).toEqual([]);
  });
});
