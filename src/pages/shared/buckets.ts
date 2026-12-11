/**
 * The buckets, modules and parts the extension's pages show: only what
 * exists on an LMS the extension supports (src/lms/adapters.json), so a
 * feature of one LMS's own is never offered where that LMS is not.
 */
import { bucketsFor } from "@/lib/modules";
import { ADAPTERS } from "@/lms/active";

export const SHOWN_BUCKETS = bucketsFor(ADAPTERS.map((a) => a.id));
