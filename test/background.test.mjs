/**
 * The background worker (src/background/worker.ts), as it ships: the built,
 * unminified build/background.js (`npm test` builds first), run in a vm.
 * From 0.22.0 it has no licence: on an update it deletes what the licences
 * of 0.21 and earlier kept. Its only network use is Google Classroom's API,
 * for the extension's own Classroom content script, once a teacher turns
 * Classroom on: never on install, update or startup.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

/* Either licence server host (licenses.nyuchi.com, licences.nyuchi.dev). */
const LICENCE_HOST = /licen[cs]es\.nyuchi\./;

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const WORKER = read("build/background.js");

const LICENCE_LOCAL = ["licence", "licenceViewer", "licenceCheck"];
const LICENCE_SYNC = ["licence"];
/* the vm's arrays are another realm's: compare them as plain data */
const plain = (x) => JSON.parse(JSON.stringify(x));

function background({
  stored = {},
  synced = {},
  sync = true,
  oauth2 = null,
  granted = false,
  registered = [],
  token = "tok",
  respond = () => ({ status: 200, body: {} }),
} = {}) {
  const store = { ...stored };
  const syncStore = { ...synced };
  const removed = { local: [], sync: [] };
  const fetched = [];
  const tabs = [];
  const listeners = {};
  const added = [];
  const on = (name) => ({
    addListener: (fn) => {
      listeners[name] = fn;
      added.push(name);
    },
  });
  const scripts = [...registered];
  const tokens = { asked: [], dropped: [] };
  const chrome = {
    runtime: {
      id: "ourid",
      onInstalled: on("installed"),
      onStartup: on("startup"),
      onMessage: on("message"),
      onMessageExternal: on("external"),
      getURL: (p) => p,
      getManifest: () => (oauth2 ? { oauth2 } : {}),
      openOptionsPage: () => {},
    },
    permissions: {
      contains: () => Promise.resolve(granted),
      onAdded: on("permissionsAdded"),
      onRemoved: on("permissionsRemoved"),
    },
    scripting: {
      getRegisteredContentScripts: ({ ids }) =>
        Promise.resolve(scripts.filter((s) => ids.includes(s.id))),
      registerContentScripts: (list) => {
        scripts.push(...list);
        return Promise.resolve();
      },
      unregisterContentScripts: ({ ids }) => {
        for (const id of ids) {
          const i = scripts.findIndex((s) => s.id === id);
          if (i >= 0) scripts.splice(i, 1);
        }
        return Promise.resolve();
      },
    },
    identity: {
      getAuthToken: (o) => {
        tokens.asked.push(o);
        return Promise.resolve(token ? { token } : {});
      },
      removeCachedAuthToken: ({ token: t }) => {
        tokens.dropped.push(t);
        return Promise.resolve();
      },
    },
    tabs: { create: (o) => tabs.push(o.url) },
    storage: {
      local: {
        get: (keys, cb) => {
          const ks = Array.isArray(keys) ? keys : [keys];
          const got = Object.fromEntries(ks.map((k) => [k, store[k]]));
          if (cb) cb(got);
          return Promise.resolve(got);
        },
        set: (o) => {
          Object.assign(store, o);
          return Promise.resolve();
        },
        remove: (keys) => {
          removed.local.push(keys);
          for (const k of keys) delete store[k];
          return Promise.resolve();
        },
      },
      ...(sync
        ? {
            sync: {
              remove: (keys) => {
                removed.sync.push(keys);
                for (const k of keys) delete syncStore[k];
                return Promise.resolve();
              },
            },
          }
        : {}),
      onChanged: on("storage"),
    },
  };
  const fetch = (url, init) => {
    fetched.push({ url, init });
    const r = respond(url, init);
    return Promise.resolve({
      status: r.status,
      ok: r.status >= 200 && r.status < 300,
      json: () => Promise.resolve(r.body),
    });
  };
  runInNewContext(WORKER, { chrome, fetch, console, URL, URLSearchParams });
  const settle = () => new Promise((r) => setTimeout(r, 50));
  /* a message to the worker, as Chrome hands it over: its answer, or
     undefined where the worker does not answer */
  const ask = (msg, sender) =>
    new Promise((resolve) => {
      const async = listeners.message(msg, sender, resolve);
      if (async !== true) setTimeout(() => resolve(undefined), 20);
    });
  return {
    store,
    syncStore,
    removed,
    fetched,
    scripts,
    tokens,
    ask,
    tabs,
    listeners,
    added,
    settle,
    installed: (details) => listeners.installed(details),
    startup: () => listeners.startup(),
  };
}

const OLD = {
  licence: { key: "TEE1.example.key", at: 1 },
  licenceViewer: { email: "teacher@school.example" },
  licenceCheck: { revoked: false, iat: 1, checkedAt: 1, sha: "abc" },
  teeSettings: { enabled: true, gradebook: false },
  gbxHideFlags: true,
};

test("an update deletes the licence key, the cancelled-key result and the Toddle account's email, here and in sync", async () => {
  const bg = background({
    stored: OLD,
    synced: { licence: { key: "TEE1.example.key", at: 1 } },
  });
  bg.installed({ reason: "update", previousVersion: "0.21.0" });
  await bg.settle();
  assert.deepEqual(plain(bg.removed.local), [LICENCE_LOCAL]);
  assert.deepEqual(plain(bg.removed.sync), [LICENCE_SYNC]);
  for (const k of LICENCE_LOCAL) assert.equal(bg.store[k], undefined, k);
  assert.equal(bg.syncStore.licence, undefined);
  /* the teacher's own choices stay */
  assert.equal(bg.store.teeSettings.gradebook, false);
  assert.equal(bg.store.gbxHideFlags, true);
  /* an update opens nothing */
  assert.deepEqual(bg.tabs, []);
});

test("without sync storage (switched off, or Firefox without it), the update still deletes the local copies", async () => {
  const bg = background({ stored: OLD, sync: false });
  assert.doesNotThrow(() =>
    bg.installed({ reason: "update", previousVersion: "0.21.0" }),
  );
  await bg.settle();
  assert.deepEqual(plain(bg.removed.local), [LICENCE_LOCAL]);
  for (const k of LICENCE_LOCAL) assert.equal(bg.store[k], undefined, k);
});

test("a fresh install opens the welcome page; a browser update or a reload deletes nothing", async () => {
  const fresh = background();
  fresh.installed({ reason: "install" });
  await fresh.settle();
  assert.deepEqual(fresh.tabs, ["build/src/pages/welcome.html"]);

  const browser = background({ stored: OLD });
  browser.installed({ reason: "chrome_update" });
  await browser.settle();
  assert.deepEqual(browser.removed.local, []);
  assert.deepEqual(browser.tabs, []);
});

test("its listeners: install, startup, storage, Chrome's permission changes, and one message listener; nothing from outside the extension", () => {
  const bg = background();
  assert.deepEqual(
    [...bg.added].sort((a, b) => a.localeCompare(b)),
    [
      "installed",
      "message",
      "permissionsAdded",
      "permissionsRemoved",
      "startup",
      "storage",
    ],
  );
  assert.equal(bg.listeners.external, undefined);
});

/* the extension's own Classroom content script, on a class page */
const CLASSROOM_TAB = {
  id: "ourid",
  url: "https://classroom.google.com/u/0/c/NjM0NTY3",
  tab: { id: 7 },
};
const COURSES = { t: "tee-classroom", ask: { op: "courses" } };
const OAUTH = { client_id: "test.apps.googleusercontent.com", scopes: [] };

test("the message listener answers only the extension's own script on classroom.google.com", async () => {
  const bg = background({ oauth2: OAUTH });
  for (const sender of [
    /* a website, or another extension */
    { id: "other", url: "https://classroom.google.com/", tab: { id: 1 } },
    /* this extension on Toddle, on a look-alike host, or not in a tab */
    { ...CLASSROOM_TAB, url: "https://web.toddleapp.com/platform/1" },
    { ...CLASSROOM_TAB, url: "https://classroom.google.com.example.org/" },
    { ...CLASSROOM_TAB, url: "http://classroom.google.com/" },
    { id: "ourid", url: "chrome-extension://ourid/x.html" },
  ])
    assert.equal(
      await bg.ask(COURSES, sender),
      undefined,
      JSON.stringify(sender),
    );
  assert.equal(await bg.ask({ t: "other" }, CLASSROOM_TAB), undefined);
  assert.deepEqual(bg.fetched, []);
  assert.deepEqual(bg.tokens.asked, []);
});

test("without a Google sign-in client, every Classroom question answers not set up, and nothing is fetched", async () => {
  const bg = background();
  assert.deepEqual(plain(await bg.ask(COURSES, CLASSROOM_TAB)), {
    ok: false,
    error: "not-set-up",
  });
  assert.deepEqual(bg.fetched, []);
});

test("a Classroom question is asked on classroom.googleapis.com only, with the teacher's token, and its answer cut to ids and names", async () => {
  const bg = background({
    oauth2: OAUTH,
    respond: () => ({
      status: 200,
      body: {
        courses: [
          {
            id: "634567",
            name: "Biology 9",
            section: "Period 2",
            ownerId: "111",
            alternateLink: "https://classroom.google.com/c/NjM0NTY3",
            description: "not passed on",
          },
          { id: "../../x", name: "not an id" },
        ],
      },
    }),
  });
  const got = plain(await bg.ask(COURSES, CLASSROOM_TAB));
  assert.deepEqual(got, {
    ok: true,
    courses: [
      {
        id: "634567",
        name: "Biology 9",
        section: "Period 2",
        ownerId: "111",
        link: "https://classroom.google.com/c/NjM0NTY3",
      },
    ],
  });
  assert.equal(bg.fetched.length, 1);
  const { url, init } = bg.fetched[0];
  assert.match(url, /^https:\/\/classroom\.googleapis\.com\/v1\/courses\?/);
  assert.equal(init.headers.Authorization, "Bearer tok");
  assert.equal(init.credentials, "omit");
  /* not interactive unless the message says so (a teacher's click) */
  assert.equal(bg.tokens.asked[0].interactive, false);
});

test("a teacher's classes are asked by their Classroom id, active classes only, with the class list's scopes", async () => {
  const bg = background({
    oauth2: OAUTH,
    respond: () => ({ status: 200, body: { courses: [] } }),
  });
  assert.deepEqual(
    plain(
      await bg.ask(
        { t: "tee-classroom", ask: { op: "teacherCourses", userId: "111" } },
        CLASSROOM_TAB,
      ),
    ),
    { ok: true, courses: [] },
  );
  const u = new URL(bg.fetched[0].url);
  assert.equal(u.pathname, "/v1/courses");
  assert.equal(u.searchParams.get("teacherId"), "111");
  assert.equal(u.searchParams.get("courseStates"), "ACTIVE");
  assert.ok(!bg.tokens.asked[0].scopes.some((x) => x.includes("coursework")));
  assert.deepEqual(
    plain(
      await bg.ask(
        {
          t: "tee-classroom",
          ask: { op: "teacherCourses", userId: "teacher@school.example" },
        },
        CLASSROOM_TAB,
      ),
    ),
    { ok: false, error: "failed" },
  );
  assert.equal(bg.fetched.length, 1);
});

test("a question with an id that is not Classroom's is refused before anything is asked", async () => {
  const bg = background({ oauth2: OAUTH });
  for (const ask of [
    { op: "students", courseId: "1/../../users" },
    { op: "students", courseId: "https://evil.example/" },
    { op: "profile", userId: "someone@school.example" },
    { op: "delete", courseId: "1" },
  ])
    assert.deepEqual(
      plain(await bg.ask({ t: "tee-classroom", ask }, CLASSROOM_TAB)),
      { ok: false, error: "failed" },
    );
  assert.deepEqual(bg.fetched, []);
});

test("a refused token is forgotten and asked for once more, then the teacher is signed out", async () => {
  const bg = background({
    oauth2: OAUTH,
    respond: () => ({ status: 401, body: {} }),
  });
  assert.deepEqual(plain(await bg.ask(COURSES, CLASSROOM_TAB)), {
    ok: false,
    error: "signed-out",
  });
  assert.equal(bg.fetched.length, 2);
  assert.deepEqual(plain(bg.tokens.dropped), ["tok"]);
});

test("the grades export asks for coursework and grades with one more read-only scope, the class list never does, and each answer is cut down", async () => {
  const bg = background({
    oauth2: OAUTH,
    respond: (url) => ({
      status: 200,
      body: url.includes("/studentSubmissions")
        ? {
            studentSubmissions: [
              {
                courseWorkId: "10",
                userId: "71001",
                assignedGrade: 18,
                draftGrade: 19,
                state: "RETURNED",
                assignmentSubmission: { attachments: ["not passed on"] },
              },
              { courseWorkId: "10", userId: "71002", draftGrade: 9 },
              { courseWorkId: "x", userId: "71003", assignedGrade: 1 },
            ],
          }
        : {
            courseWork: [
              {
                id: "10",
                title: "Lab report",
                maxPoints: 20,
                description: "not passed on",
                alternateLink: "https://classroom.google.com/c/x/a/y",
              },
            ],
          },
    }),
  });
  const work = plain(
    await bg.ask(
      {
        t: "tee-classroom",
        ask: { op: "coursework", courseId: "634567" },
        interactive: true,
      },
      CLASSROOM_TAB,
    ),
  );
  assert.deepEqual(work, {
    ok: true,
    work: [{ id: "10", title: "Lab report", maxPoints: 20 }],
  });
  const grades = plain(
    await bg.ask(
      { t: "tee-classroom", ask: { op: "submissions", courseId: "634567" } },
      CLASSROOM_TAB,
    ),
  );
  /* the returned grade only: a draft is never passed on */
  assert.deepEqual(grades, {
    ok: true,
    grades: [
      { workId: "10", userId: "71001", grade: 18 },
      { workId: "10", userId: "71002", grade: null },
    ],
  });
  assert.match(
    bg.fetched[0].url,
    /^https:\/\/classroom\.googleapis\.com\/v1\/courses\/634567\/courseWork\?courseWorkStates=PUBLISHED&/,
  );
  assert.match(
    bg.fetched[1].url,
    /^https:\/\/classroom\.googleapis\.com\/v1\/courses\/634567\/courseWork\/-\/studentSubmissions\?/,
  );
  const GRADES =
    "https://www.googleapis.com/auth/classroom.coursework.students.readonly";
  assert.equal(bg.tokens.asked[0].interactive, true);
  assert.ok(bg.tokens.asked[0].scopes.includes(GRADES));
  assert.ok(bg.tokens.asked[1].scopes.includes(GRADES));
  /* the class list asks without it */
  await bg.ask(COURSES, CLASSROOM_TAB);
  assert.ok(!bg.tokens.asked.at(-1).scopes.includes(GRADES));
});

test("Classroom's content script is registered while Chrome grants its host, and taken away when it is taken back", async () => {
  const off = background();
  off.startup();
  await off.settle();
  assert.deepEqual(off.scripts, []);

  const on = background({ granted: true });
  on.startup();
  await on.settle();
  assert.deepEqual(
    plain(on.scripts).map((s) => [s.id, s.matches, s.js]),
    [
      [
        "tee-classroom",
        ["https://classroom.google.com/*"],
        ["build/content/classroom.js"],
      ],
    ],
  );

  const back = background({
    granted: false,
    registered: [{ id: "tee-classroom" }],
  });
  back.listeners.permissionsRemoved({
    origins: ["https://classroom.google.com/*"],
  });
  await back.settle();
  assert.deepEqual(back.scripts, []);
});

test("no network request on install, update or startup", async () => {
  const bg = background({ stored: OLD, oauth2: OAUTH, granted: true });
  bg.installed({ reason: "install" });
  bg.installed({ reason: "update", previousVersion: "0.21.0" });
  bg.startup();
  await bg.settle();
  assert.deepEqual(bg.fetched, []);
  assert.deepEqual(bg.tokens.asked, []);
  assert.doesNotMatch(WORKER, LICENCE_HOST);
});

/* ---------- attendance, to the class's Google Sheet (attendance.ts) ---------- */

const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-xyz";
const TAKE = {
  t: "tee-classroom",
  interactive: true,
  take: {
    courseId: "634567",
    className: "Biology 9",
    date: "2026-12-26",
    time: "08:05",
    rows: [
      { name: "Amara Okafor", mark: "Present" },
      { name: '=HYPERLINK("x")', mark: "Late" },
    ],
  },
};
const sheetsApi = (url) => {
  if (url === "https://sheets.googleapis.com/v4/spreadsheets")
    return { status: 200, body: { spreadsheetId: SHEET, spreadsheetUrl: "x" } };
  if (url.startsWith(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET}/`))
    return { status: 200, body: { updates: { updatedRows: 2 } } };
  return { status: 404, body: {} };
};

test("a first save makes the class's spreadsheet in the teacher's Drive, keeps its id, and appends the marks as typed", async () => {
  const bg = background({ oauth2: OAUTH, respond: sheetsApi });
  const got = plain(await bg.ask(TAKE, CLASSROOM_TAB));
  assert.deepEqual(got, {
    ok: true,
    saved: 2,
    link: `https://docs.google.com/spreadsheets/d/${SHEET}/edit`,
    created: true,
  });
  assert.equal(bg.fetched.length, 2);
  const [made, rows] = bg.fetched;
  assert.equal(made.url, "https://sheets.googleapis.com/v4/spreadsheets");
  assert.equal(made.init.method, "POST");
  const body = JSON.parse(made.init.body);
  assert.equal(body.properties.title, "Attendance: Biology 9");
  assert.equal(body.sheets[0].properties.title, "Attendance");
  assert.equal(
    rows.url,
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET}/values/Attendance!A%3AD:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
  );
  /* RAW: a name that looks like a formula stays text */
  assert.deepEqual(JSON.parse(rows.init.body).values, [
    ["2026-12-26", "08:05", "Amara Okafor", "Present"],
    ["2026-12-26", "08:05", '=HYPERLINK("x")', "Late"],
  ]);
  assert.equal(rows.init.headers.Authorization, "Bearer tok");
  assert.equal(rows.init.credentials, "omit");
  /* the class list's scopes and drive.file, on the teacher's click */
  assert.deepEqual(plain(bg.tokens.asked[0]), {
    interactive: true,
    scopes: [
      "https://www.googleapis.com/auth/classroom.courses.readonly",
      "https://www.googleapis.com/auth/classroom.rosters.readonly",
      "https://www.googleapis.com/auth/drive.file",
    ],
  });
  assert.deepEqual(plain(bg.store.teeClassroomSheets), { 634567: SHEET });
});

test("the next save appends to the same spreadsheet; a deleted one is made again", async () => {
  const again = background({
    oauth2: OAUTH,
    stored: { teeClassroomSheets: { 634567: SHEET } },
    respond: sheetsApi,
  });
  const got = plain(await again.ask(TAKE, CLASSROOM_TAB));
  assert.equal(got.created, false);
  assert.equal(again.fetched.length, 1);
  assert.match(
    again.fetched[0].url,
    new RegExp(`/spreadsheets/${SHEET}/values/`),
  );

  const gone = "9ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210_-abc";
  const remade = background({
    oauth2: OAUTH,
    stored: { teeClassroomSheets: { 634567: gone } },
    respond: sheetsApi,
  });
  const r = plain(await remade.ask(TAKE, CLASSROOM_TAB));
  assert.equal(r.ok, true);
  assert.equal(r.created, true);
  assert.equal(remade.fetched.length, 3);
  assert.deepEqual(plain(remade.store.teeClassroomSheets), { 634567: SHEET });
});

test("a save the worker can't check is refused before anything is asked", async () => {
  const bad = [
    { ...TAKE.take, courseId: "../x" },
    { ...TAKE.take, date: "26/12/2026" },
    { ...TAKE.take, time: "8:05" },
    { ...TAKE.take, rows: [] },
    { ...TAKE.take, rows: [{ name: "Amara", mark: "Sick" }] },
    { ...TAKE.take, rows: [{ name: "  ", mark: "Present" }] },
    /* a content script never names a spreadsheet */
    { ...TAKE.take, spreadsheetId: SHEET, rows: "x" },
  ];
  const bg = background({ oauth2: OAUTH, respond: sheetsApi });
  for (const take of bad)
    assert.deepEqual(
      plain(await bg.ask({ ...TAKE, take }, CLASSROOM_TAB)),
      { ok: false, error: "failed" },
      JSON.stringify(take),
    );
  /* and from anyone but the extension's own Classroom script, no answer */
  assert.equal(
    await bg.ask(TAKE, { ...CLASSROOM_TAB, url: "https://example.org/" }),
    undefined,
  );
  assert.deepEqual(bg.fetched, []);
  assert.deepEqual(bg.tokens.asked, []);
});

test("without a Google sign-in client, a save answers not set up and nothing is written", async () => {
  const bg = background({ respond: sheetsApi });
  assert.deepEqual(plain(await bg.ask(TAKE, CLASSROOM_TAB)), {
    ok: false,
    error: "not-set-up",
  });
  assert.deepEqual(bg.fetched, []);
  assert.equal(bg.store.teeClassroomSheets, undefined);
});
