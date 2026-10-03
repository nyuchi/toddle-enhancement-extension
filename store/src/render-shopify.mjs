#!/usr/bin/env node
/**
 * Render the Shopify product images.
 *
 * Rendered rather than drawn, for the same reason the Web Store tiles are: the
 * real Noto Serif / Noto Sans and the real mineral palette, so the product
 * images match every other Nyuchi surface instead of approximating it.
 *
 * Square, because Shopify crops to a square in collection grids and cart line
 * items — a landscape image survives the product page and loses its edges
 * everywhere else. 1600x1600 is comfortably inside Shopify's 4472px limit while
 * staying sharp on a retina product page.
 *
 * JPEG, because Shopify's own guidance is a white or flat background with no
 * transparency, and a JPEG cannot carry an alpha channel even by accident.
 *
 *   node store/src/render-shopify.mjs
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "..", "shopify");

const SIZE = 1600;

/* Mineral per tier, so the two products are distinguishable at thumbnail size
   where the text is unreadable. Cobalt for the individual, malachite for the
   organisation — malachite is the "everyone" green used for the school card on
   the product page. */
const PRODUCTS = [
  {
    name: "individual-1600.jpg",
    tier: "Individual",
    price: "US$5",
    period: "per year",
    accent: "var(--cobalt)",
    points: [
      "One teacher",
      "Every assessment tool expanded into per-criterion columns",
      "CSV export of results and submission status",
    ],
  },
  {
    name: "organisation-1600.jpg",
    tier: "Organisation",
    price: "US$149.99",
    period: "per year",
    accent: "var(--malachite)",
    points: [
      "Your whole staff, one price",
      "Pushed to every teaching machine from the Google Admin console",
      "Invoice, and a named contact for support",
    ],
  },
];

/* Same Chromium discovery as the rest of the repo's browser scripts: the
   headless shell can be absent on a machine that has a perfectly good
   Chromium, and a renderer that cannot start is one nobody runs. */
function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  try {
    if (existsSync(chromium.executablePath())) return undefined;
  } catch {
    /* nothing registered */
  }
  for (const root of [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    "/opt/pw-browsers",
  ]) {
    if (!root || !existsSync(root)) continue;
    for (const entry of readdirSync(root).sort().reverse()) {
      for (const leaf of ["chrome-linux/chrome", "chrome-linux64/chrome"]) {
        const candidate = join(root, entry, leaf);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: findChromium() });

for (const product of PRODUCTS) {
  const page = await browser.newPage({
    viewport: { width: SIZE, height: SIZE },
    deviceScaleFactor: 1,
  });
  await page.goto(`file://${join(here, "shopify.html")}`, {
    waitUntil: "domcontentloaded",
  });

  /* Wait for the webfonts, or the first render lands in a fallback face and the
     image ships with the wrong typography — invisible in a headless log. */
  await page
    .evaluate(() => document.fonts.ready.then(() => true))
    .catch(() => false);

  await page.evaluate((data) => {
    document.documentElement.style.setProperty("--accent", data.accent);
    document.getElementById("tier").textContent = data.tier;
    document.getElementById("price").textContent = data.price;
    document.getElementById("period").textContent = data.period;
    const list = document.getElementById("points");
    list.innerHTML = "";
    for (const point of data.points) {
      const item = document.createElement("li");
      item.textContent = point;
      list.appendChild(item);
    }
  }, product);

  const file = join(outDir, product.name);
  await page.screenshot({ path: file, type: "jpeg", quality: 92 });
  console.log(`${product.name}  ${SIZE}x${SIZE}`);
  await page.close();
}

await browser.close();

console.log(
  [
    "",
    `Written to ${outDir}`,
    "",
    "Shopify's API only accepts images from a public HTTPS URL, and this repo is",
    "private — so these go up by drag-and-drop in the product's Media panel.",
  ].join("\n"),
);
