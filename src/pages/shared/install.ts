/**
 * The switches and the licence on the extension's own pages: the same
 * modules the content scripts use on Toddle (src/lib/settings.ts,
 * src/lib/licence.ts), put on the window as `TEESettings` and `TEELicence`
 * before anything else on the page runs. Imported first by every page's
 * main.tsx.
 */
import { installLicence } from "@/lib/licence";
import { installSettings } from "@/lib/settings";

installSettings();
installLicence();
