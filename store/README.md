# Chrome Web Store assets

| File                         | Size     | Format | Source                                |
| ---------------------------- | -------- | ------ | ------------------------------------- |
| `promo-small-440x280.jpg`    | 440×280  | JPEG   | generated                             |
| `promo-marquee-1400x560.jpg` | 1400×560 | JPEG   | generated                             |
| `listing.md`                 | —        | —      | hand-written copy                     |
| screenshots                  | 1280×800 | JPEG   | **real captures, framed — see below** |

The store rejects images with an alpha channel. The tiles are captured as JPEG
rather than PNG for that reason: a JPEG cannot carry alpha at all, which is a
better guarantee than remembering to flatten a PNG.

## Regenerating the tiles

They are rendered in a headless browser rather than drawn, so they use the real
Noto Serif / Noto Sans the rest of the brand uses. Edit `src/tile.html`, then:

```sh
npm install                       # Playwright is a devDependency
npx playwright install chromium   # first time only
node store/src/render.mjs
```

If Chromium is already on the machine, point at it instead:

```sh
CHROMIUM_PATH=/path/to/chrome node store/src/render.mjs
```

## Screenshots

**These are captured from the real extension against real Toddle.** They are
not mocked up: a store listing screenshot is a claim about what the product
looks like. Only the frame around them is generated — the mineral strip, the
headline and the white card — so the listing reads as one set.

### 1. Capture, redacted before the shutter

- Use a **test or demo class**, never a live one.
- Turn the **flag switch on** first, so no student flag appears in a public,
  permanent image.
- Cover every **name, student ID, email address, photo and the school name**
  with skeleton bars — grey rounded blocks, like Toddle's own loading
  placeholders — in the page itself, _before_ you capture. Redacting in the
  page rather than in an image editor means an unredacted file never exists,
  and the bars read as part of the interface rather than as a marker pen.
- Capture just the part of the page the shot is about, as a PNG at the
  browser's normal zoom. A shot is shown at no more than 1:1 and shrunk to fit
  its card if it is larger, so capture it at least as large as it should
  appear.

Keep the raw captures **outside the repo**. `store/screenshots/` is ignored
for the same reason: even a test class can carry a name.

### 2. Frame

`src/frames.json` lists the set: for each shot, the raw file (`in`), the output
name (`out`), the `headline`, and a `layout` — `"top"` (headline across the
top, a wide card below) or `"side"` (headline on the left, a tall card on the
right). Optional: `"crop": [x, y, w, h]` in the raw image's pixels, and
`"eyebrow"` to replace "Toddle Enhancement Extension".

```sh
node store/src/frame.mjs store/src/frames.json --raw ~/path/to/raw
node store/src/check-shots.mjs
```

`in` paths are relative to `--raw`, so the manifest names files, not a
machine. A shot whose raw file is not there yet is skipped with a message, so
the set can be framed as it is captured. Output is
`store/screenshots/<out>.jpg`, exactly 1280×800, JPEG (no alpha).

For blog headers and social cards, render the same set at 1200×630 with
`--size 1200x630`. Those go to `store/screenshots/1200x630/`, apart from the
store set, in the same frame with tighter margins. The look
lives in `src/frame.html`, beside `src/tile.html` and sharing its strip and
fonts.

### 3. Check every frame

Look at every output at full size before uploading, for anything the skeleton
bars missed — a name in a tooltip, an email in a header, a photo in an avatar,
the school name in a breadcrumb — and for any flag that slipped through.
`check-shots.mjs` checks size and format; it cannot check this.

The store shows up to five; four strong ones beat five with a weak one. Lead
with the gradebook expanded into columns — the whole point, first.
