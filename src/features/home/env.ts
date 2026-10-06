/**
 * What the home page features share: the decision inputs (switches and
 * licence), what the course list service has learned from Toddle's course
 * list, the way to ask it for more, and the stylesheet for their shadow
 * roots.
 */
import type { Store } from "@/lib/store";
import type { PageHalf, PageState } from "@/toddle/home/page-half";

import type { HomeContext } from "./context";

export interface HomeEnv {
  readonly css: string;
  readonly context: Store<HomeContext>;
  readonly page: Store<PageState>;
  /** null when the course list service is not on this page: nothing to show then. */
  readonly half: PageHalf | null;
}

/** One home page feature: looks at the page and puts itself right. */
export interface HomePart {
  scan(): void;
}
