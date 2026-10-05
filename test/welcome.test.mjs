/* The welcome page writes its switches where the extension reads them, with
 * the right polarity, and locks the licensed ones until there is a licence.
 * welcome.js runs here against a minimal stand-in DOM and chrome.storage.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const src = (f) =>
  readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

function element(id) {
  const handlers = {};
  const classes = new Set();
  const el = {
    id,
    checked: false,
    disabled: false,
    hidden: false,
    value: "",
    textContent: "",
    className: "",
    href: "",
    style: {},
    children: [],
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
    },
    appendChild: (c) => el.children.push(c),
    addEventListener: (type, fn) => (handlers[type] = fn),
    closest: () => el.parent || el,
    fire: (type) => handlers[type] && handlers[type]({ target: el }),
  };
  return el;
}

function page({ stored = {}, licensed = false } = {}) {
  const els = {};
  const byId = (id) => (els[id] ||= element(id));
  for (const id of ["sidebar", "teacherNames"]) byId(id).parent = element("");
  const data = structuredClone(stored);
  const writes = [];
  const chrome = {
    storage: {
      local: {
        get: (keys, cb) =>
          cb(
            Object.fromEntries(
              keys
                .filter((k) => k in data)
                .map((k) => [k, structuredClone(data[k])]),
            ),
          ),
        set: (o, cb) => {
          writes.push(structuredClone(o));
          Object.assign(data, structuredClone(o));
          cb && cb();
        },
      },
    },
  };
  const licenceListeners = [];
  let licence = {
    ready: true,
    valid: licensed,
    reason: licensed ? "" : "no key",
  };
  const window = {
    TEELicence: {
      PURCHASE_URL: "https://learning.nyuchi.com/x",
      onChange: (fn) => (licenceListeners.push(fn), fn(licence)),
      activate: async () => {
        licence = {
          ready: true,
          valid: true,
          plan: "individual",
          email: "a@b",
        };
        licenceListeners.forEach((fn) => fn(licence));
        return licence;
      },
    },
  };
  const document = {
    getElementById: byId,
    createElement: element,
    addEventListener() {},
    documentElement: { classList: { add() {}, remove() {}, toggle() {} } },
  };
  const ctx = { window, document, chrome };
  ctx.globalThis = ctx;
  runInNewContext(src("settings.js"), ctx);
  runInNewContext(src("licence-form.js"), ctx);
  runInNewContext(src("welcome.js"), ctx);
  const flip = (id, on) => {
    byId(id).checked = on;
    byId(id).fire("change");
  };
  return { els: byId, data, writes, flip };
}

test("flags: shown by default; 'show' off stores gbxHideFlags true", () => {
  const p = page();
  /* 0.8.3 inverted this: flags are shown until a teacher hides them, so the
     welcome page's switch starts on and hiding is the deliberate act. */
  assert.equal(p.els("flags").checked, true, "shown on = visible");
  p.flip("flags", true);
  assert.deepEqual(p.writes.at(-1), { gbxHideFlags: false });
  p.flip("flags", false);
  assert.deepEqual(p.writes.at(-1), { gbxHideFlags: true });
  assert.match(p.els("saved").textContent, /Saved.*hidden/);
});

test("flags: a stored 'shown' reads back as shown", () => {
  assert.equal(
    page({ stored: { gbxHideFlags: false } }).els("flags").checked,
    true,
  );
  assert.equal(
    page({ stored: { gbxHideFlags: true } }).els("flags").checked,
    false,
  );
});

test("licensed switches are locked, with a reason in words, until licensed", () => {
  const p = page();
  for (const id of ["sidebar", "teacherNames"]) {
    assert.equal(p.els(id).disabled, true, id);
    assert.equal(p.els(id).checked, false, id);
    assert.equal(p.els(`${id}-lock`).hidden, false, id);
  }
});

test("licensed switches write teeSettings, keeping the other switch", () => {
  const p = page({
    licensed: true,
    stored: { teeSettings: { sidebar: false } },
  });
  assert.equal(p.els("sidebar").checked, false);
  assert.equal(p.els("teacherNames").checked, true, "default on");
  assert.equal(p.els("sidebar-lock").hidden, true);
  p.flip("teacherNames", false);
  assert.deepEqual(p.writes.at(-1), {
    teeSettings: {
      enabled: true,
      myClasses: true,
      sidebar: false,
      teacherNames: false,
    },
  });
  p.flip("sidebar", true);
  assert.deepEqual(p.writes.at(-1), {
    teeSettings: {
      enabled: true,
      myClasses: true,
      sidebar: true,
      teacherNames: false,
    },
  });
  assert.match(
    p.els("saved").textContent,
    /Saved.*Student sidebar switched on/,
  );
  assert.ok(!("gbxHideFlags" in p.data), "flags untouched");
});

test("activating a licence on the page unlocks the switches without a reload", async () => {
  const p = page();
  assert.equal(p.els("sidebar").disabled, true);
  p.els("key").value = "TEE1.x.y";
  p.els("activate").fire("click");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(p.els("sidebar").disabled, false);
  assert.equal(p.els("sidebar").checked, true);
  assert.equal(p.els("teacherNames").checked, true);
  assert.match(p.els("message").textContent, /Activated/);
  assert.equal(p.els("key").value, "", "the key box is cleared");
});
