/**
 * The background worker (src/background/worker.ts), as it ships: the built,
 * unminified build/background.js (`npm test` builds first), run in a vm.
 * From 0.22.0 it has no licence: on an update it deletes what the licences
 * of 0.21 and earlier kept, and it makes no network request at all.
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

function background({ stored = {}, synced = {}, sync = true } = {}) {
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
  const chrome = {
    runtime: {
      id: "ourid",
      onInstalled: on("installed"),
      onStartup: on("startup"),
      onMessage: on("message"),
      onMessageExternal: on("external"),
      getURL: (p) => p,
      openOptionsPage: () => {},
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
  const fetch = (url) => {
    fetched.push(url);
    return Promise.reject(new Error("no network in this test"));
  };
  runInNewContext(WORKER, { chrome, fetch, console });
  const settle = () => new Promise((r) => setTimeout(r, 50));
  return {
    store,
    syncStore,
    removed,
    fetched,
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

test("no message listeners: nothing on any page, ours or a website's, can ask the worker for anything", () => {
  const bg = background();
  assert.deepEqual(
    [...bg.added].sort((a, b) => a.localeCompare(b)),
    ["installed", "startup", "storage"],
  );
  assert.equal(bg.listeners.message, undefined);
  assert.equal(bg.listeners.external, undefined);
});

test("no network request at all: not on install, update or startup", async () => {
  const bg = background({ stored: OLD });
  bg.installed({ reason: "install" });
  bg.installed({ reason: "update", previousVersion: "0.21.0" });
  bg.startup();
  await bg.settle();
  assert.deepEqual(bg.fetched, []);
  assert.doesNotMatch(WORKER, LICENCE_HOST);
  assert.ok(!/\bfetch\(/.test(WORKER), "the worker calls fetch nowhere");
});
