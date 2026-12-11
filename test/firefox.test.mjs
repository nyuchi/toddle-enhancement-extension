/**
 * The Firefox manifest (scripts/lib/firefox.mjs), made from the Chrome one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GECKO_ID, firefoxManifest } from "../scripts/lib/firefox.mjs";

const chrome = JSON.parse(
  readFileSync(new URL("../manifest.json", import.meta.url), "utf8"),
);

test("the Firefox manifest: an event page, no Chrome-only keys, its add-on id", () => {
  const ff = firefoxManifest(chrome);
  assert.deepEqual(ff.background, { scripts: ["build/background.js"] });
  assert.equal(ff.externally_connectable, undefined);
  assert.equal(ff.storage, undefined);
  /* Chrome's floor is Chrome's alone: the MAIN-world content scripts need
     Chrome 111 (#186), and Firefox has its own floor below */
  assert.equal(chrome.minimum_chrome_version, "111");
  assert.equal(ff.minimum_chrome_version, undefined);
  assert.equal(ff.options_page, undefined);
  assert.equal(ff.options_ui.page, chrome.options_page);
  assert.equal(ff.browser_specific_settings.gecko.id, GECKO_ID);
  /* the first versions that read data_collection_permissions: no
     validator warning, and Firefox ESR 140 still covered */
  assert.equal(ff.browser_specific_settings.gecko.strict_min_version, "140.0");
  assert.equal(
    ff.browser_specific_settings.gecko_android.strict_min_version,
    "142.0",
  );
  assert.deepEqual(
    ff.browser_specific_settings.gecko.data_collection_permissions.required,
    ["none"],
  );
  /* the feedback form sends a typed message and an optional email address:
     both are declared, as optional */
  const optional =
    ff.browser_specific_settings.gecko.data_collection_permissions.optional;
  for (const category of [
    "technicalAndInteraction",
    "personalCommunications",
    "personallyIdentifyingInfo",
  ])
    assert.ok(optional.includes(category), category);
});

test("everything else is the Chrome extension's, unchanged", () => {
  const ff = firefoxManifest(chrome);
  for (const k of [
    "manifest_version",
    "name",
    "version",
    "permissions",
    "host_permissions",
    "content_scripts",
    "action",
    "icons",
  ])
    assert.deepEqual(ff[k], chrome[k], k);
  /* and the Chrome manifest itself is not touched */
  assert.ok(chrome.background.service_worker);
  assert.ok(chrome.storage.managed_schema);
});
