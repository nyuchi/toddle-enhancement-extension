#!/usr/bin/env node
/**
 * Check the screenshots against what the Chrome Web Store will accept.
 *
 * The store's rules are simple and easy to trip over after an editing pass:
 * exactly 1280x800 or 640x400, JPEG or 24-bit PNG, and no alpha channel. A file
 * that breaks one of them is rejected at upload — or worse, accepted and shown
 * letterboxed — and a hand edit in an image editor is exactly when a PNG picks
 * up transparency or a few stray pixels of size. frame.mjs writes 1280x800
 * JPEGs, so its output passes by construction; this checks it anyway, and
 * anything else that ends up in the folder.
 *
 * Reads the headers directly rather than pulling in an image library: PNG keeps
 * its dimensions and colour type in the IHDR chunk at a fixed offset, and JPEG
 * carries them in its SOF marker. Both are a few lines, and neither can be
 * wrong about the file the store will actually receive.
 *
 *   node store/src/check-shots.mjs
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, "..", "screenshots");

/** The two sizes the store accepts. 1280x800 is the one worth using. */
const SIZES = [
  { width: 1280, height: 800 },
  { width: 640, height: 400 },
];

/** 5MB is the store's per-image ceiling. */
const MAX_BYTES = 5 * 1024 * 1024;

function readPng(buffer) {
  /* IHDR is always the first chunk: 8-byte signature, 4-byte length, 4-byte
     type, then width, height, bit depth, colour type. */
  if (buffer.readUInt32BE(12) !== 0x49484452) return null; // "IHDR"
  const colourType = buffer.readUInt8(25);
  return {
    format: "PNG",
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer.readUInt8(24),
    /* Colour types 4 (grey+alpha) and 6 (RGB+alpha) carry an alpha channel. */
    alpha: colourType === 4 || colourType === 6,
    colourType,
  };
}

function readJpeg(buffer) {
  /* Walk the markers to the start-of-frame, which holds the dimensions. */
  let offset = 2;
  while (offset < buffer.length - 9) {
    if (buffer.readUInt8(offset) !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer.readUInt8(offset + 1);
    /* SOF0/1/2/3 and the progressive variants; skip DHT/DAC/RSTn markers. */
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      return {
        format: "JPEG",
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
        bitDepth: buffer.readUInt8(offset + 4),
        /* JPEG has no alpha channel at all, which is why the capture script
           writes JPEG: it cannot carry transparency even by accident. */
        alpha: false,
      };
    }
    offset += 2 + buffer.readUInt16BE(offset + 2);
  }
  return null;
}

function describe(file) {
  const buffer = readFileSync(file);
  if (buffer.length > 8 && buffer.readUInt32BE(0) === 0x89504e47) {
    return readPng(buffer);
  }
  if (buffer.length > 3 && buffer.readUInt16BE(0) === 0xffd8) {
    return readJpeg(buffer);
  }
  return null;
}

let files = [];
try {
  files = readdirSync(dir)
    .filter((name) =>
      [".png", ".jpg", ".jpeg"].includes(extname(name).toLowerCase()),
    )
    .sort();
} catch {
  console.error(
    [
      `No ${dir}`,
      "",
      "Frame some first:  node store/src/frame.mjs store/src/frames.json --raw <dir>",
    ].join("\n"),
  );
  process.exit(1);
}

if (files.length === 0) {
  console.error(`${dir} has no images. The store needs at least one.`);
  process.exit(1);
}

const problems = [];
for (const name of files) {
  const file = join(dir, name);
  const info = describe(file);
  const bytes = statSync(file).size;

  if (!info) {
    problems.push(`${name}: not a PNG or JPEG the store will take`);
    continue;
  }

  const sizeOk = SIZES.some(
    (size) => size.width === info.width && size.height === info.height,
  );
  const detail = `${info.format} ${info.width}x${info.height} ${(bytes / 1024).toFixed(0)}KB`;

  if (!sizeOk) {
    problems.push(
      `${name}: ${info.width}x${info.height} — must be exactly 1280x800 or 640x400`,
    );
  }
  if (info.alpha) {
    problems.push(
      `${name}: has an alpha channel — flatten it, or re-save as JPEG`,
    );
  }
  if (info.format === "PNG" && info.bitDepth !== 8) {
    problems.push(
      `${name}: ${info.bitDepth}-bit PNG — the store wants 24-bit (8 bits per channel)`,
    );
  }
  if (bytes > MAX_BYTES) {
    problems.push(
      `${name}: ${(bytes / 1024 / 1024).toFixed(1)}MB — over the 5MB limit`,
    );
  }

  console.log(
    `${sizeOk && !info.alpha ? "ok  " : "BAD "} ${name.padEnd(28)} ${detail}`,
  );
}

console.log("");
if (files.length > 5) {
  console.log(
    `Note: ${files.length} images here, and the store shows at most 5. Pick the best five.`,
  );
}

if (problems.length) {
  console.log(`${problems.length} problem(s):`);
  for (const problem of problems) console.log(`  ${problem}`);
  process.exit(1);
}

console.log(
  `${files.length} screenshot(s) ready to upload. Check once more that no student name or school name is legible in any of them.`,
);
