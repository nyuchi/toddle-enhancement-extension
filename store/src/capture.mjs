#!/usr/bin/env node
/**
 * Capture the Chrome Web Store screenshots, on your machine.
 *
 * This has to run on a machine that can sign in to Toddle, which is why it is a
 * script you run rather than something CI does. It opens a real Chrome with the
 * extension loaded, waits for you to sign in and navigate, and then captures at
 * exactly the size the store wants — so the fiddly parts (dimensions, alpha,
 * remembering the flag switch) are not left to be got right by hand at 1am.
 *
 *   node store/src/capture.mjs
 *
 * It will:
 *   1. unpack the built zip (Chrome needs a directory, not a zip) and open
 *      Chrome with it loaded as an unpacked extension
 *   2. stop and wait while you sign in and open a gradebook
 *   3. capture each shot in store/src/shots.json when you press Enter
 *   4. write JPEGs — which cannot carry an alpha channel at all, a stronger
 *      guarantee than remembering to flatten a PNG
 *
 * It does NOT redact anything. Greying out names and the school name is a
 * judgement call about a real class, so it stays with the person who can see
 * what is on the screen. Run `node store/src/check-shots.mjs` afterwards to
 * confirm what you produced meets the store's rules.
 *
 * Use a test or demo class, and turn the flag switch ON before capturing.
 */
import { chromium } from "playwright";
import { createInterface } from "node:readline";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..", "..");
const unpacked = join(repo, "dist", "unpacked");
const outDir = join(repo, "store", "screenshots");

/* The store accepts 1280x800 or 640x400. 1280x800 is the one to use: it is what
   the listing shows at full size, and a 640x400 shot is upscaled and looks it. */
const WIDTH = 1280;
const HEIGHT = 800;

const shots = JSON.parse(readFileSync(join(here, "shots.json"), "utf8"));

/* The build emits a zip, and Chrome can only load an extension from a
   directory, so unpack it here. Unpacking the built artefact rather than
   pointing Chrome at src/ matters: it is the bytes that will actually ship, so
   a file missing from the package shows up now rather than in review. */
const zip = join(
  repo,
  "dist",
  JSON.parse(readFileSync(join(repo, "dist", "build.json"), "utf8")).zip,
);
if (!existsSync(zip)) {
  console.error(`No build at ${zip} — run \`npm run build\` first.`);
  process.exit(1);
}
rmSync(unpacked, { recursive: true, force: true });
mkdirSync(unpacked, { recursive: true });
try {
  execFileSync("unzip", ["-q", zip, "-d", unpacked], { stdio: "inherit" });
} catch {
  console.error(
    `Could not unzip ${zip}. Extract it to ${unpacked} by hand and re-run.`,
  );
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

const ask = (question) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((done) =>
    rl.question(question, (answer) => {
      rl.close();
      done(answer.trim());
    }),
  );
};

/* An extension only loads in a persistent context with a real profile — a plain
   launch() cannot carry one. The profile also means you stay signed in between
   runs, so a second pass does not start with a login screen. */
const profile = join(repo, ".capture-profile");
const context = await chromium.launchPersistentContext(profile, {
  headless: false,
  viewport: { width: WIDTH, height: HEIGHT },
  args: [
    `--disable-extensions-except=${unpacked}`,
    `--load-extension=${unpacked}`,
    `--window-size=${WIDTH},${HEIGHT + 120}`,
  ],
});

const page = context.pages()[0] ?? (await context.newPage());
await page.setViewportSize({ width: WIDTH, height: HEIGHT });
await page.goto("https://web.toddleapp.com", { waitUntil: "domcontentloaded" });

console.log(
  [
    "",
    "Chrome is open with the extension loaded.",
    "",
    "Before you capture anything:",
    "  · use a TEST or DEMO class, not a live one",
    "  · turn the flag switch ON, so no student flag is in any shot",
    "",
    `Each shot is captured at exactly ${WIDTH}x${HEIGHT} as JPEG.`,
    "Press Enter to capture, or type s to skip a shot.",
    "",
  ].join("\n"),
);

const captured = [];
for (const [index, shot] of shots.entries()) {
  console.log(`\n── ${index + 1}/${shots.length}  ${shot.name}`);
  console.log(`   ${shot.what}`);
  if (shot.note) console.log(`   note: ${shot.note}`);
  const answer = await ask("   Enter to capture (s to skip): ");
  if (answer.toLowerCase() === "s") {
    console.log("   skipped");
    continue;
  }
  const file = join(outDir, shot.name);
  await page.screenshot({ path: file, type: "jpeg", quality: 92 });
  console.log(`   saved ${file}`);
  captured.push(shot.name);
}

await context.close();

console.log(
  [
    "",
    `Captured ${captured.length} of ${shots.length}.`,
    "",
    "Next:",
    "  1. Grey out student names and the school name in each one.",
    "  2. node store/src/check-shots.mjs   — confirms size, format and no alpha",
    "",
    "The store needs at least one screenshot and shows up to five.",
  ].join("\n"),
);
