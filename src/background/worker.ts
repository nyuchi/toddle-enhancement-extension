/**
 * Toddle Enhancement Extension — the background worker. Built by
 * vite.worker.config.ts into build/background.js (the manifest's
 * service_worker), not minified, so what ships reads as written.
 *
 * Five jobs, nothing else:
 *  1. When the extension is first installed, open the welcome page. Not on
 *     an update, not on a browser update, not when a developer reloads it.
 *  2. On the update from 0.8.2 or earlier (when student flags were hidden
 *     by default), conceal flags for a teacher who never touched the
 *     switch, so the update shows nothing they had covered
 *     (flags-default.ts).
 *  3. On an update, delete what the licences of 0.21 and earlier kept: the
 *     licence key (here and in Chrome's synced storage), the result of the
 *     last check for cancelled keys, and the email of the Toddle account
 *     last seen. The extension is free and open source from 0.22.0 and
 *     keeps none of them (forget-licence.ts).
 *  4. When the school sets modules on or off by Chrome policy (`modules`
 *     in chrome.storage.managed, src/lib/school-modules.ts), keep a copy
 *     of it for the extension's pages and write the school's choices over
 *     the teacher's switches: on install, on startup, when the policy
 *     changes, and whenever the switches are written (so a page that
 *     wrote one the school set is put right). Reads and writes this
 *     extension's own storage only.
 *
 *  5. Google Classroom, once a teacher turns it on (Settings, General,
 *     Learning platforms): register its content script while Chrome
 *     grants its host (lms-scripts.ts), and answer that script's
 *     read-only questions from Classroom's API with the teacher's Google
 *     sign-in (classroom.ts). Only questions from this extension's own
 *     script on classroom.google.com are answered, and only from
 *     Classroom's API (classroom.ts API). And, on the teacher's Save,
 *     a class's attendance appended to the Google Sheet the extension
 *     made for that class in the teacher's Drive (attendance.ts), its id
 *     kept in this extension's storage (teeClassroomSheets).
 *
 * No other network use, no timers, no other listeners — and
 * test/closed-loop.test.mjs holds it to that.
 */
import { DEFAULT_KEY, FLAGS_KEY } from "@/features/flags/concealing";
import {
  POLICY_KEY,
  SCHOOL_KEY,
  followsSchool,
  readSchoolModules,
  withSchool,
} from "@/lib/school-modules";
import { KEY as SETTINGS_KEY, normalise } from "@/lib/settings";

import {
  MESSAGE as CLASSROOM_MESSAGE,
  answer as classroomAnswer,
  askFrom,
  chromeDeps,
  fromClassroom,
} from "./classroom";
import { chromeSheets, saveAttendance, takeFrom } from "./attendance";
import { hidByDefault } from "./flags-default";
import { forgetLicence } from "./forget-licence";
import { syncScripts } from "./lms-scripts";

/* The welcome page, built from src/pages/welcome.html (scripts/lib/pages.mjs) */
const WELCOME = "build/src/pages/welcome.html";
/* The update from 0.8.2 or earlier: a teacher who never touched the flags
   switch had flags hidden. Keep them covered (concealed), rather than
   showing on a projector, after an overnight update, what that teacher had
   never seen. Only when nothing is stored: a choice a teacher made stands.
   A new install stays shown. In the same write, this install's default
   (DEFAULT_KEY): no moment where the default is "shown" and the migrated
   choice not yet stored. */
function onInstalled(details: chrome.runtime.InstalledDetails | undefined) {
  applySchool();
  void syncScripts();
  if (details && details.reason === "install")
    void chrome.tabs.create({ url: chrome.runtime.getURL(WELCOME) });
  if (!details || (details.reason !== "install" && details.reason !== "update"))
    return;
  if (details.reason === "update") forgetLicence();
  const migrate =
    details.reason === "update" && hidByDefault(details.previousVersion);
  chrome.storage.local.get([FLAGS_KEY], (got) => {
    const set: Record<string, unknown> = {};
    if (migrate && got && got[FLAGS_KEY] === undefined) set[FLAGS_KEY] = true;
    set[DEFAULT_KEY] = "shown";
    void chrome.storage.local.set(set);
  });
}

function onStartup() {
  applySchool();
  void syncScripts();
}

/* Job 5: a Classroom page's question, answered from Classroom's API, or
   nothing for anyone else. */
function onMessage(
  msg: unknown,
  sender: chrome.runtime.MessageSender,
  reply: (answer: unknown) => void,
): boolean {
  const m =
    msg && typeof msg === "object" ? (msg as Record<string, unknown>) : {};
  if (m.t !== CLASSROOM_MESSAGE || !fromClassroom(sender, chrome.runtime.id))
    return false;
  /* a class's attendance, the teacher's Save: to its Google Sheet
     (attendance.ts), the only thing the worker writes anywhere */
  if ("take" in m) {
    const take = takeFrom(m.take);
    if (!take) {
      reply({ ok: false, error: "failed" });
      return false;
    }
    void saveAttendance(take, chromeDeps(), chromeSheets(), true).then(reply);
    return true;
  }
  const ask = askFrom(m.ask);
  if (!ask) {
    reply({ ok: false, error: "failed" });
    return false;
  }
  void classroomAnswer(ask, chromeDeps(), m.interactive === true).then(reply);
  return true;
}

/* The modules the school set (job 4). Writes only what differs, so its
   own write does not set it off again. */
function applySchool() {
  void readSchoolModules().then((school) =>
    chrome.storage.local.get([SETTINGS_KEY, SCHOOL_KEY], (got) => {
      const stored = (got || {}) as Record<string, unknown>;
      const set: Record<string, unknown> = {};
      if (JSON.stringify(stored[SCHOOL_KEY] ?? {}) !== JSON.stringify(school))
        set[SCHOOL_KEY] = school;
      const mine = normalise(stored[SETTINGS_KEY]);
      if (!followsSchool(mine, school))
        set[SETTINGS_KEY] = withSchool(mine, school);
      if (Object.keys(set).length) void chrome.storage.local.set(set);
    }),
  );
}

function onStorageChanged(
  changes: Record<string, chrome.storage.StorageChange>,
  area: string,
) {
  if (
    (area === "managed" && changes[POLICY_KEY]) ||
    (area === "local" && changes[SETTINGS_KEY])
  )
    applySchool();
}

chrome.runtime.onInstalled.addListener(onInstalled);
chrome.runtime.onStartup.addListener(onStartup);
chrome.storage.onChanged.addListener(onStorageChanged);
chrome.permissions.onAdded.addListener(() => void syncScripts());
chrome.permissions.onRemoved.addListener(() => void syncScripts());
chrome.runtime.onMessage.addListener(onMessage);
