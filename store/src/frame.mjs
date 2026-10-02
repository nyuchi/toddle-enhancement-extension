#!/usr/bin/env node
/**
 * Frame raw Toddle screenshots as Chrome Web Store screenshots.
 *
 * Takes a screenshot that has already been redacted (names, IDs, emails,
 * photos and the school name covered by skeleton bars before capture) and sets
 * it in the listing's frame: the mineral strip down the left edge, a small
 * eyebrow, a Noto Serif headline, and the screenshot in a white card. Output is
 * exactly 1280x800 JPEG, which the store takes and which cannot carry alpha.
 *
 *   node store/src/frame.mjs store/src/frames.json --raw ~/shots/raw
 *
 * The manifest is a list of shots:
 *   { "in": "01-gradebook.png", "out": "01-gradebook",
 *     "headline": "Every criterion, in its own column.",
 *     "layout": "top" | "side", "crop": [x, y, w, h], "eyebrow": "..." }
 * `in` is relative to --raw (default: the manifest's directory), so nothing
 * machine-specific is committed. Each shot is written to
 * store/screenshots/<out>.jpg. A missing input is skipped, not fatal: the set is
 * usually captured a few at a time.
 *
 * `--size 1200x630` renders the same set at another size for blog headers and
 * social cards, into store/screenshots/<width>x<height>/ so it never mixes with
 * the store set (check-shots.mjs reads only the top folder). The frame is the
 * same template; below 700px tall it tightens its margins so the screenshot
 * keeps its room.
 *
 * Rendered at 1x, straight to 1280x800. Rendering at 2x and downsampling was
 * tried and measured softer — about 13% less edge contrast in the screenshot
 * and slightly less in the headline — because Chromium's own 1x scaling of the
 * screenshot and its 1x text rasterisation are already as sharp as that size
 * allows. CHROMIUM_PATH points at a local Chromium, as for render.mjs.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const rawFlag = args.indexOf("--raw");
const rawArg = rawFlag >= 0 ? args.splice(rawFlag, 2)[1] : undefined;
const sizeFlag = args.indexOf("--size");
const sizeArg = sizeFlag >= 0 ? args.splice(sizeFlag, 2)[1] : undefined;
const manifestPath = args[0];
const size = /^(\d+)x(\d+)$/.exec(sizeArg ?? "1280x800");
if (!manifestPath || !size) {
  console.error(
    "Usage: node store/src/frame.mjs <manifest.json> [--raw <dir>] [--size <w>x<h>]",
  );
  process.exit(1);
}
const WIDTH = Number(size[1]);
const HEIGHT = Number(size[2]);
/* The store size goes in the folder the store set lives in; any other size
   gets a folder of its own. */
const outDir = sizeArg
  ? resolve(here, "..", "screenshots", `${WIDTH}x${HEIGHT}`)
  : resolve(here, "..", "screenshots");
const rawDir = resolve(rawArg ?? dirname(resolve(manifestPath)));
const shots = JSON.parse(readFileSync(manifestPath, "utf8"));

const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

function dataUrl(file) {
  const type = MIME[extname(file).toLowerCase()];
  if (!type) throw new Error(`${file}: not a PNG or JPEG`);
  return `data:${type};base64,${readFileSync(file).toString("base64")}`;
}

mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
const page = await browser.newPage({
  viewport: { width: WIDTH, height: HEIGHT },
  deviceScaleFactor: 1,
});

let done = 0;
let skipped = 0;
let failed = 0;
for (const shot of shots) {
  const input = resolve(rawDir, shot.in);
  const name = `${shot.out.replace(/\.(jpe?g|png)$/i, "")}.jpg`;
  if (!existsSync(input)) {
    console.log(`skip ${name.padEnd(24)} no input at ${input}`);
    skipped += 1;
    continue;
  }
  if (shot.layout && !["top", "side"].includes(shot.layout)) {
    console.log(`FAIL ${name.padEnd(24)} layout must be "top" or "side"`);
    failed += 1;
    continue;
  }

  await page.goto(`file://${join(here, "frame.html")}`, {
    waitUntil: "networkidle",
  });
  const fit = await page.evaluate((options) => window.frame(options), {
    layout: shot.layout,
    eyebrow: shot.eyebrow,
    headline: shot.headline,
    src: dataUrl(input),
    crop: shot.crop,
    width: WIDTH,
    height: HEIGHT,
  });
  // Let the webfont settle before capturing, or the frame ships in a fallback face.
  await page.evaluate(() => document.fonts.ready);

  writeFileSync(
    join(outDir, name),
    await page.screenshot({ type: "jpeg", quality: 95 }),
  );

  const note =
    fit.scale < 1 ? `screenshot at ${Math.round(fit.scale * 100)}%` : "1:1";
  console.log(`ok   ${name.padEnd(24)} ${WIDTH}x${HEIGHT} JPEG, ${note}`);
  done += 1;
}

await browser.close();

console.log("");
console.log(
  `${done} framed, ${skipped} skipped (no input yet)${failed ? `, ${failed} failed` : ""}. Output: ${outDir}`,
);
if (done) {
  console.log(
    "Check every frame for a legible name, ID, email, photo or school name before uploading.",
  );
}
process.exit(failed ? 1 : 0);
