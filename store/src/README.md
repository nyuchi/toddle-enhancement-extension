# Tile sources

`tile.html` is the promo tile, laid out once and rendered at both sizes —
`body.small` carries the small-tile overrides. `render.mjs` captures it.

Keeping one template for both sizes is deliberate: two templates drift, and a
marquee tile that does not match the small tile looks like a mistake in a
listing where they appear together.
