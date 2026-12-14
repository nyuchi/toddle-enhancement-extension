/**
 * The content scripts of an LMS the teacher turns on (the worker's job 5):
 * Google Classroom's host is optional (src/lms/classroom.manifest.json), so
 * its script is not in the manifest, where its hosts would be asked for on
 * install and on the update. It is registered here once Chrome grants the
 * host, and taken away when the host is taken back.
 */

/** Classroom's content script, as Chrome registers it. */
export const CLASSROOM_SCRIPT = Object.freeze({
  id: "tee-classroom",
  matches: ["https://classroom.google.com/*"],
  js: ["build/content/classroom.js"],
  runAt: "document_idle" as const,
  persistAcrossSessions: true,
});

/** What to do with the script: register it, take it away, or nothing.
    Pure. */
export function scriptChange(
  granted: boolean,
  registered: boolean,
): "register" | "unregister" | null {
  if (granted && !registered) return "register";
  if (!granted && registered) return "unregister";
  return null;
}

/** Bring Classroom's script in line with whether its host is granted. */
export async function syncScripts(): Promise<void> {
  try {
    const granted = await chrome.permissions.contains({
      origins: [...CLASSROOM_SCRIPT.matches],
    });
    const registered =
      (
        await chrome.scripting.getRegisteredContentScripts({
          ids: [CLASSROOM_SCRIPT.id],
        })
      ).length > 0;
    const change = scriptChange(granted, registered);
    if (change === "register")
      await chrome.scripting.registerContentScripts([
        {
          ...CLASSROOM_SCRIPT,
          matches: [...CLASSROOM_SCRIPT.matches],
          js: [...CLASSROOM_SCRIPT.js],
        },
      ]);
    else if (change === "unregister")
      await chrome.scripting.unregisterContentScripts({
        ids: [CLASSROOM_SCRIPT.id],
      });
  } catch {
    /* tried again on the next start, install or permission change */
  }
}
