#!/usr/bin/env node
/**
 * Verify licence keys through the same WebCrypto path the extension uses.
 *
 * Node's crypto and the browser's SubtleCrypto are different implementations,
 * and it is the browser one that has to work. Ed25519 in WebCrypto only landed
 * in Chrome 137, so "it verifies in Node" proves nothing about a teacher's
 * machine.
 *
 * The page is served over 127.0.0.1 because `crypto.subtle` exists only in a
 * secure context — as it does on https://web.toddleapp.com and on the
 * chrome-extension:// options page, and as it does NOT on about:blank, which
 * is how this check first came back with six false rejections.
 *
 * Playwright is deliberately not a dependency of this repo — nothing else here
 * has one. If it is missing the test says so and exits 0 rather than failing a
 * build over a tool it chose not to depend on.
 *
 *   npm run test:licence
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { issue, newKeypair } from "./keygen.mjs";
import { buildPages } from "../lib/pages.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
/* The licence as it ships: src/lib/licence.ts, built into
   build/content/start.js, which installs TEELicence on the window. */
buildPages(root);
const licenceSource = readFileSync(
  join(root, "build", "content", "start.js"),
  "utf8",
);
const realKey = readFileSync(
  join(root, "src", "lib", "licence.ts"),
  "utf8",
).match(/export const LICENCE_PUBLIC_KEY =\s*"([^"]+)";/)?.[1];

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.log(
    "playwright is not installed — skipping the browser licence test.\n" +
      "  npx --yes playwright@1.63 install chromium && npm i -D playwright",
  );
  process.exit(0);
}

/* A throwaway keypair, so the test proves the mechanism rather than the
   particular key that happens to be shipped. The public half is patched into
   the source the browser loads. */
const pair = newKeypair();
const source = realKey
  ? licenceSource.split(realKey).join(pair.publicKey)
  : licenceSource;
if (!source.includes(pair.publicKey)) {
  console.error(
    "could not patch LICENCE_PUBLIC_KEY into build/content/start.js — has src/lib/licence.ts renamed it?",
  );
  process.exit(1);
}

const keyFor = (email, plan, months) =>
  issue({ email, plan, months, seats: 60, privateKeyRaw: pair.privateKey }).key;

const valid = keyFor("teacher@example.org", "individual");
const org = keyFor("it@school.org", "org");
const expired = keyFor("old@example.org", "individual", -1);
/* Re-sign nothing: take a good key and rewrite its payload, which is the
   attack that matters — claiming a plan you did not pay for. */
const [prefix, body, signature] = valid.split(".");
const upgraded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
upgraded.plan = "org";
const forged = `${prefix}.${Buffer.from(JSON.stringify(upgraded)).toString("base64url")}.${signature}`;

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>licence</title></head>
<body><script>globalThis.chrome={storage:{local:{get:(k,cb)=>cb({}),set(){},remove(){}},onChanged:{addListener(){}}}};</script>
<script>${source}</script></body></html>`;

const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(PAGE);
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load" });

const chrome = (await page.evaluate(() => navigator.userAgent)).match(
  /Chrome\/[\d.]+/,
)?.[0];
const hasSubtle = await page.evaluate(
  () => !!(window.crypto && window.crypto.subtle),
);
console.log(`${chrome} · crypto.subtle: ${hasSubtle}`);

const CASES = [
  ["valid individual", valid, true],
  ["valid organisation", org, true],
  ["expired", expired, false],
  ["forged (plan upgraded)", forged, false],
  ["garbage", "not-a-key", false],
  ["empty", "", false],
];

const results = await page.evaluate(
  async (cases) => {
    const out = [];
    for (const [label, key] of cases) {
      const r = await window.TEELicence.verify(key);
      out.push({
        label,
        ok: r.ok,
        reason: r.reason || "",
        plan: r.payload?.plan || "",
      });
    }
    return out;
  },
  CASES.map(([label, key]) => [label, key]),
);

/* An organisation key is the school's IT admin's to set, as Chrome policy:
   typed into the form it is refused and stored nowhere; from managed
   storage it is the key in use. The same build, in the same browser. */
const orgFlow = await page.evaluate(async (orgKey) => {
  const written = [];
  globalThis.chrome.storage.local.set = (o, cb) => {
    written.push(o);
    cb?.();
  };
  const typed = await window.TEELicence.activate(orgKey);
  globalThis.chrome.storage.managed = {
    get: () => Promise.resolve({ licenceKey: orgKey }),
  };
  window.TEELicence.reload();
  const start = Date.now();
  while (!window.TEELicence.state.managed && Date.now() - start < 3000)
    await new Promise((r) => setTimeout(r, 50));
  return {
    typedValid: typed.valid,
    typedReason: typed.reason,
    stored: written.some((o) => JSON.stringify(o).includes(orgKey)),
    managed: window.TEELicence.state.managed,
    managedValid: window.TEELicence.state.valid,
    plan: window.TEELicence.state.plan,
  };
}, org);

await browser.close();
server.close();

let failed = 0;
for (const [label, ok] of [
  [
    "organisation key typed: refused, not stored",
    !orgFlow.typedValid &&
      /school licence/.test(orgFlow.typedReason) &&
      !orgFlow.stored,
  ],
  [
    "organisation key from managed storage: in use",
    orgFlow.managed && orgFlow.managedValid && orgFlow.plan === "org",
  ],
]) {
  if (!ok) failed++;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : " " + JSON.stringify(orgFlow)}`,
  );
}
for (const [i, result] of results.entries()) {
  const expected = CASES[i][2];
  const correct = result.ok === expected;
  if (!correct) failed++;
  console.log(
    `${correct ? "ok  " : "FAIL"} ${result.ok ? "accepted" : "rejected"} ` +
      `${result.label.padEnd(24)} ${result.plan.padEnd(11)} ${result.reason}`,
  );
}

console.log(
  failed
    ? `\n${failed} case(s) behaved wrongly`
    : `\nall ${results.length + 2} cases behave correctly`,
);
process.exit(failed ? 1 : 0);
