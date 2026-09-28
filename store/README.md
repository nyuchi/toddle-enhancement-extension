# Chrome Web Store assets

| File                         | Size                | Format            | Source                        |
| ---------------------------- | ------------------- | ----------------- | ----------------------------- |
| `promo-small-440x280.jpg`    | 440×280             | JPEG              | generated                     |
| `promo-marquee-1400x560.jpg` | 1400×560            | JPEG              | generated                     |
| `listing.md`                 | —                   | —                 | hand-written copy             |
| screenshots                  | 1280×800 or 640×400 | JPEG / 24-bit PNG | **not generated — see below** |

The store rejects images with an alpha channel. The tiles are captured as JPEG
rather than PNG for that reason: a JPEG cannot carry alpha at all, which is a
better guarantee than remembering to flatten a PNG.

## Regenerating the tiles

They are rendered in a headless browser rather than drawn, so they use the real
Noto Serif / Noto Sans the rest of the brand uses. Edit `src/tile.html`, then:

```sh
npx --yes playwright@1.63 install chromium   # first time only
node store/src/render.mjs
```

Playwright is deliberately not a dependency of this repo — the extension and
its build have none, and a store asset regenerated twice a year does not
justify the first one. If Chromium is already on the machine, point at it:

```sh
CHROMIUM_PATH=/path/to/chrome node store/src/render.mjs
```

## Screenshots

**These have to be captured from the real extension against a real Toddle
gradebook.** They are not generated here, and they should not be mocked up: a
store listing screenshot is a claim about what the product looks like.

Before you capture:

- Use a **test or demo class**, never a live one.
- Turn the **flag switch on** first, so no student flag appears in a public,
  permanent image.
- Check every frame for names, photos and email addresses before uploading.
- Export as JPEG, or 24-bit PNG with no alpha.

A good set, in the order a browsing teacher needs them:

1. The gradebook with an assessment expanded into columns — the whole point,
   first.
2. The per-assessment chevron mid-expand, showing it is per-assessment and not
   all-or-nothing.
3. The flag switch, off and on, as a pair.
4. The CSV export.

Up to five are allowed; four strong ones beat five with a weak one.
