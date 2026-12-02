/**
 * The switches on the extension's own pages: the same module the content
 * scripts use on Toddle (src/lib/settings.ts), put on the window as
 * `TEESettings` before anything else on the page runs. Imported first by
 * every page's main.tsx.
 */
import { installSettings } from "@/lib/settings";

installSettings();
