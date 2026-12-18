# StreamSphere — Brand Identity Reference

**Tagline:** Art that feels like you.
**Selected direction:** Concept B, "The Abstract Signature": an S drawn from two stacked circle arcs, with the top end resolving into a solid gold sphere.

## Colour
| Name | HEX | Role |
|---|---|---|
| Charcoal | `#17191E` | Primary: text, dark grounds, logo ink |
| Warm Cream | `#F5F1E8` | Primary: light grounds, reversed logo ink |
| Soft Gold | `#D9B978` | Primary: the sphere. Shape colour only, never small text on cream |
| Muted Blue | `#7896D4` | Secondary accent (campaigns, not the logo) |
| Soft Coral | `#E78B83` | Secondary accent (campaigns, not the logo) |

Logo uses charcoal or cream plus gold. Pure black (`#000`) and white (`#FFF`) monochrome versions are supplied.

## Typography
Manrope (SIL OFL, free for commercial use). Wordmark Bold 700, tracking -1.8%, exactly `StreamSphere`. Tagline Medium 500, +2% tracking. Headlines ExtraBold 800, tracking -3%. Body Medium 500, line height 1.55. Wordmarks in the SVGs are outlined, so no install is required.

## Usage
- Clear space: one sphere diameter on every side.
- Minimum size: symbol 16 px; horizontal logo 96 px wide.
- Never recolour, stretch, add shadows or gradients, or retype the name.

## Files
- `svg/` vector logos (outlined). `png/` 2400 px transparent PNGs (backgrounds baked in only for `-light` / `-dark` / `instagram-icon`).
- Lockups: `primary`, `horizontal`, `vertical`, `symbol`. Colourways: `color` (for light surfaces), `color-reverse` (for dark surfaces), `black`, `white`, `light`, `dark`.
- `streamsphere-instagram-icon-*`: square, full-bleed disc for circular profile crops.
- `svg/concepts/`, `png/concepts/`: the three explored concepts.
- `source/`: generator scripts (editable source). Run `python3 source/build_logos.py <manrope-woff-dir> svg`, then `node source/render_png.js svg png`. SVGs open directly in Figma, Illustrator and Inkscape.
- `reference-sheet.png`: the brand board as one image. `brand-board.dc.html`: its editable source.
