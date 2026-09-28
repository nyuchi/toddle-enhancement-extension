/**
 * Render the Chrome Web Store promo tiles.
 *
 * Rendered rather than drawn, so the tiles use the real Noto Serif / Noto Sans
 * the rest of the brand uses. Captured as JPEG because the store rejects
 * alpha, and a JPEG cannot carry an alpha channel at all — which is a stronger
 * guarantee than remembering to flatten a PNG.
 */
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..");

const TILES = [
  {
    name: "promo-marquee-1400x560.jpg",
    width: 1400,
    height: 560,
    small: false,
  },
  { name: "promo-small-440x280.jpg", width: 440, height: 280, small: true },
];

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

for (const tile of TILES) {
  const page = await browser.newPage({
    viewport: { width: tile.width, height: tile.height },
    deviceScaleFactor: 1,
  });
  await page.goto(`file://${join(here, "tile.html")}`, {
    waitUntil: "networkidle",
  });
  if (tile.small) {
    await page.evaluate(() => {
      document.body.classList.add("small");
      document.getElementById("sub").textContent =
        "Rubrics as columns. Flags hidden.";
    });
  }
  // Let the webfont settle before capturing, or the tile ships in a fallback face.
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: join(out, tile.name),
    type: "jpeg",
    quality: 95,
  });
  await page.close();
  console.log(`${tile.name}: ${tile.width}x${tile.height}, JPEG (no alpha)`);
}

await browser.close();
