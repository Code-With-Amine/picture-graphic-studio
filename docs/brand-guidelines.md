# StreamSphere — brand guidelines

*Art that feels like you.*

These rules keep every surface — the website, Instagram posts, Reels, stories, videos and packaging — recognisably from the same studio. They describe what the site already does, so a designer (or the Creator Studio) can match it without guessing. The live version, built from the real components, is at **`/brand`** (not linked from the shop, not indexed).

**Where the values live:** colours, shadows, easing, materials and type classes are in `src/app/globals.css`. The 3D objects are `src/components/brand/` (`Orb`, `Print`, `artworks`). If a number here ever disagrees with that file, the file wins — fix this page.

---

## 1. The idea

StreamSphere is a small studio for **posters, stickers and a free Creator Studio**. The brand feels like *a bright room with good light*: warm paper, a few precious metals, one soft pearl sphere, everything slightly floating.

| Pillar | Means | Shows up as |
|---|---|---|
| Discover | finding a piece that feels right | the gallery, collections |
| Create | making your own | Creator Studio |
| Share | posting it, gifting it | export for posts, stories, Reels |
| Connect | talking to a person | ordering on WhatsApp |
| Experience | seeing it in your space | "Try it in your space" |
| Own | a real print or sticker in your hands | the product pages |

**Voice.** Plain, warm, specific. Short sentences. Say what the thing does ("Printed on matte paper"), not how amazing it is. Prices in MAD. Never claim something the product or the studio doesn't do (see §14).

---

## 2. Colour

Warm cream is the room. Charcoal is the ink. Gold, blue and coral are used sparingly, like details on an object.

| Role | Name | Hex | Use |
|---|---|---|---|
| Background (dominant) | Cream | `#F5F1E8` | page and frame backgrounds |
| Surface | Paper white | `#FBF9F4` / `#FFFDF8` | cards, panels, print mounts |
| Depth | Paper deep | `#EBE5D6` | recessed areas, skeletons |
| Text / ink | Charcoal | `#17191E` | headlines, body, primary buttons |
| Highlight | Soft gold | `#D9B978` | rules, rings, small details, borders |
| Interactive / technology | Muted blue | `#7896D4` | links in the studio, tech cues |
| Warmth | Soft coral | `#E78B83` | one small accent dot or spark per frame |

**Proportions in a composition:** cream and paper ≈ 60 %, charcoal ≈ 25 %, gold ≈ 8 %, blue ≈ 4 %, coral ≈ 3 %.

### Text-safe variants

The bright accents are for shapes, not for small text. When an accent must carry words, use its deep variant:

| Accent | Contrast on cream | Text variant | Contrast on cream |
|---|---|---|---|
| Gold `#D9B978` | 1.7 : 1 — decoration only | Gold deep `#76571A` | 5.9 : 1 |
| Blue `#7896D4` | 2.6 : 1 — decoration only | Blue deep `#3F5FA6` | 5.5 : 1 |
| Coral `#E78B83` | 2.2 : 1 — decoration only | Coral deep `#B8443B` | 4.7 : 1 |
| Charcoal `#17191E` | 15.6 : 1 | Muted text `#5B606B` | 5.6 : 1 |

Body text is charcoal, secondary text is `#5B606B` — nothing lighter. Gold on cream never carries text smaller than a large heading.

### Iridescence (mother-of-pearl, opalescent glass, holographic)

Secondary, always. **Budget: one iridescent hero per frame** — the orb *or* a holographic sticker — plus free 1 px pearl edges. If the orb is the hero, one *small* holographic sticker (under about 15 % of the frame's short side) may sit beside it as the single foil detail; never two large iridescent objects.

* Pearl (`--iris`): `#F4DDD7 → #E6DEF3 → #DAE4F5 → #DDEFE6 → #F3E6C7` — soft tints, used on edges, foils, highlights.
* Holo (`--holo`): `#F2B8B1 → #C9B6F0 → #9FB8E8 → #A9E0D2 → #EAD08F` — stronger; **small details only** (a sticker, a badge edge).
* Never fill a whole background or a whole section with either. Never put text on them. No neon, no pure-saturation rainbow.
* The orb is deliberately desaturated (≈ 55–72 % of full interference colour) so it reads as pearl, not as a rainbow.

---

## 3. Typography

| Job | Font | Setting |
|---|---|---|
| Display and section headlines | **Fraunces** (variable) | `SOFT` 100; display weight 430, tracking −0.032 em, line-height 0.96; section weight 450, tracking −0.024 em, line-height 1.04 |
| Interface, body, buttons, labels | **Manrope** | 400 body, 500–600 UI, 700 labels |
| Arabic copy | **Cairo** | right-to-left, used wherever `lang="ar"` |
| Eyebrow (small label above a headline) | Manrope 700 | 0.72 rem, +0.20 em tracking, uppercase, **gold deep**, with a short gold rule before it |

* Headlines are sentence case and end with a full stop when they are a statement ("Your world. Your creativity.").
* Use *one* serif size jump per frame: a big headline and small text. Avoid three sizes of serif.
* For social frames, size type relative to the frame width: headline ≈ 8–10 % of the width, supporting line ≈ 3.2–3.8 %, eyebrow ≈ 2.2–2.6 %.
* Never set serif body text. Never letter-space lower-case text.

---

## 4. Backgrounds

* **Cream first.** Every composition sits on `#F5F1E8` (or a surface of paper white on cream).
* **A whisper of paper grain** (`--paper-grain`, ≈ 11 % warm noise) keeps large flat areas from feeling digital. In video, keep it static — don't animate grain.
* **Soft glows, not gradients:** one or two very large radial glows at the edges — gold (~18 %), blue (~13 %), coral (~11 %) opacity — never a visible banded gradient.
* **No dark scenes.** The darkest large area in any frame is a charcoal button or a charcoal print; the background is never dark. Packaging may print charcoal *on* cream, not cream on charcoal.
* Leaf-shadow (a blurred, swaying leaf silhouette at ≈ 9–13 % opacity) is the brand's "window light". One per frame at most.

---

## 5. 3D objects

Everything floats a little, everything is made of a real material, nothing is flat clip-art.

| Object | What it is | Rules |
|---|---|---|
| **The Orb** | pearl-glass sphere, a clear glass ribbon twisting through it, a gold ring, a thin charcoal ring, a small coral satellite | the signature. One per frame. Tilt the two rings in opposite directions (somewhere between about 15° and 50°); never face-on. Soft contact shadow underneath. |
| **Prints** | a sheet of matte paper, optionally framed (oak, ink or white), with a mat board | the artwork stays the focus: it is never cropped by a frame, never covered by more than a sticker corner. Show 2–3 at different depths, never in a row. |
| **Stickers** | die-cut with a white outline and a soft drop shadow | slightly rotated (−12° to +12°), overlapping a print's corner or sitting beside it. The holographic one is the single foil detail. |
| **Sparkle** | four-point star in gold (coral for the single warm accent) | 1–3 per frame, small, never over the artwork. |
| **Ribbon / orbit lines** | thin gold ellipse, charcoal hairline | draw them as if they pass in front of *and* behind an object |

Scale hierarchy: hero object ≈ 40–55 % of the frame's short side; supporting prints ≈ 25–35 %; stickers ≈ 12–20 %; sparkles ≈ 3–6 %.

**In the Creator Studio** (the editing workspace) there is no 3D over the canvas: only flat, light panels with depth from shadows. The orb belongs to the storefront (the hero and the closing section), not to the work surface.

---

## 6. Lighting

One soft studio light, like a north-facing window.

* **Key light** from the upper left (about 11 o'clock), large and diffuse. Highlights on spheres sit at ≈ 33 % / 27 % from the top-left of the sphere.
* **Fill/bounce** is warm (from cream walls and a gold floor) from the lower right. Never cool or blue-white.
* **No harsh rim lights, no hard spotlights, no lens flares, no neon glow.**
* **Colour of shadow is warm brown**, `rgb(74 56 24)`, never black or grey. Contact shadows are soft ellipses under floating objects.
* Highlights are small, soft and white at 50–60 % — a glint, not a glare.

---

## 7. Shadows, borders and radii

### Shadows (warm brown, `rgb(74 56 24)`)

| Token | Value | Use |
|---|---|---|
| `--shadow-paper` | `0 1px 1px /.07, 0 3px 6px -2px /.08, 0 16px 32px -18px /.30` | cards, prints resting on a surface |
| `--shadow-float` | `0 2px 3px /.06, 0 14px 28px -14px /.26, 0 46px 80px -40px /.40` | hovered cards, floating prints, the product photo mount |
| `--shadow-card` | `0 1px 2px /.05, 0 8px 24px -12px /.24` | small surfaces |
| `--shadow-lift` | `0 2px 4px /.06, 0 22px 40px -18px /.32` | menus, popovers |

Three layers, always: a tight contact shadow, a mid shadow, a long soft one. One layer looks like a web card, not an object.

### Borders

* Hairline `rgb(23 25 30 / 0.07 – 0.12)` on cream — barely there.
* **Gold rule** — 1 px line fading from gold to transparent — before an eyebrow, or under a heading.
* **Pearl edge** — a 1 px iridescent border (`.edge-pearl`) on one hero surface; not on everything.
* White inner highlight (`inset 0 1px 0 #fff`) on buttons, chips and satin surfaces — the "lit top edge".

### Radii

Cards `1.4 rem` · panels `1.75 rem` · feature blocks `2 rem` · buttons, chips, inputs `full` (pill). Prints themselves have small radii (2–4 px): paper is not rounded.

---

## 8. Materials

| Material | Class | Look |
|---|---|---|
| Matte paper | `.mat-paper` | warm white `#FFFDF8` with grain and a lifted shadow |
| Frosted glass | `.mat-frost` | cream glass, blur 18 px, bright top edge — headers, floating toolbars |
| Satin | `.mat-satin` | a quiet vertical sheen — chips, icon wells |
| Pearl edge | `.edge-pearl` | 1 px iridescent border |
| Holographic foil | `.foil-holo` | stronger sweep; shifts on hover; small details only |
| Gold foil text | `.text-gold-foil` | big numerals only (`01 02 03`) |

---

## 9. Layout, formats and safe zones

Design on a **1080 px** wide canvas.

| Format | Size | Use |
|---|---|---|
| Square post | 1080 × 1080 | single product, quote |
| Portrait post | 1080 × 1350 (4 : 5) | the default feed post — takes the most space |
| Story / Reel | 1080 × 1920 (9 : 16) | stories, Reels cover and video |
| Poster 40 × 60 cm | 2 : 3 | print |

**Margins**

* All formats: keep text and logos **≥ 6 % (≈ 65 px) from every edge.**
* Square and portrait posts: profile grids crop feed posts to a portrait rectangle, so keep the key subject and any text inside the **central 75 % of the width.**
* Stories and Reels: the app draws its own interface over the top and bottom. Keep everything important between **≈ 14 % from the top (≈ 270 px)** and **≈ 20 % from the bottom (≈ 380 px)**. Treat these as working margins — platforms change their interface, so check a test post.

**Composition recipe (any format)**

1. Cream background with one or two soft glows and a leaf shadow.
2. One hero object (a print *or* the orb), slightly off-centre.
3. One supporting object (a sticker over a print's corner) and a sparkle.
4. A headline in Fraunces — four to eight words, left-aligned or centred, never both in the same series.
5. The logo, bottom-left on posts, top-centre on stories. A single call to action at most ("Explore the collection", "Start creating").

Keep a series consistent: same margins, same logo position, same corner of the sticker.

---

## 10. Logo

The uploaded logo is a square lockup: a quartered charcoal-and-cream sphere with a gold and a charcoal orbit and a gold spark, the "StreamSphere" wordmark below it.

* **Header and compact use:** the sphere inside a round cream coin plus the name set in live text (Manrope 600, −0.015 em tracking). At small sizes the wordmark inside the full logo becomes unreadable — use this lockup under ≈ 120 px tall.
* **Full lockup:** footer, packaging labels, end cards — on a cream tile, never on a busy image.
* **Clear space:** half the sphere's diameter on every side. Nothing enters it.
* **Minimum size:** coin 24 px (digital) / 8 mm (print). Full lockup 72 px (digital) / 22 mm (print).
* **Position:** bottom-left on feed posts; top-centre inside the safe zone on stories; centred on end cards; one corner on packaging, never wrapped around a fold.
* **On dark or busy artwork:** put the logo inside its cream coin. Never recolour it, outline it, add a glow, or stretch it.

---

## 11. Image treatment

* **Product photos** sit on a **paper mount**: a 6 px `#FFFDF8` border with `--shadow-float`, 4 : 5 crop. No filters, no heavy colour grading — the print's own colours are the brand.
* **Transparent stickers** sit on cream or a paper card, with a soft drop shadow and the white die-cut outline visible.
* **Mockups** (a print on a wall) use bright, warm, uncluttered rooms with a window-light feel and a visible soft shadow under the frame. No dark moody interiors.
* **Real photography** — soft daylight, warm white balance, shallow depth of field, hands and surfaces in natural wood, paper, linen.
* Don't put illustrations in a frame with text over the artwork. Don't add a vignette, a film grain, or a gradient overlay.

---

## 12. Motion (Reels, video, web)

* **Easing:** `cubic-bezier(0.2, 0.7, 0.2, 1)` for almost everything; a gentle overshoot `cubic-bezier(0.34, 1.32, 0.64, 1)` only for a sticker "landing".
* **Durations:** UI 250–550 ms; Reel scene changes 0.6–0.9 s; floating objects drift ≈ 8–12 px over ≈ 9 s, in and out.
* **The orb** turns slowly — a full revolution takes ≳ 30 s — and its rings never spin faster than the sphere.
* **Entrances:** objects arrive from slightly *behind* the frame plane (scale 0.96 → 1, a few px of translate, fade) — never fly in from off-screen.
* **Transitions:** cross-dissolves and a "slide of paper", not zooms, whips or glitch effects.
* **End card:** the orbit returns, the tagline "Art that feels like you.", the logo. Hold for ≥ 2 s.
* Nothing flashes more than three times per second. On the website, all of this is switched off for visitors who ask for reduced motion.

---

## 13. Packaging

*(Recommendations — adjust to the materials you actually order.)*

* Cream or natural paper stock; charcoal ink; **gold** (foil or ink) used only for the logo and one thin rule.
* One coral dot or spark as the single warm accent.
* Sticker sheets: white die-cut outline, a cream backing with the logo and the tagline; no holographic foil on the backing.
* Posters ship flat or in a tube with the logo coin on a cream label and the product name in Fraunces.
* Photograph it by the rules of §6–§7: soft warm shadows, bright natural light, no dark flat-lays.

---

## 14. Do and don't

**Do**

* Lead with cream, charcoal and one gold detail.
* Let the artwork be the hero; keep the 3D objects supporting.
* Use warm brown shadows, three layers deep.
* Show the real product, at a believable scale, in believable light.
* Write what the product actually is and does.

**Don't**

* Don't fill a background with a rainbow gradient, or put text on iridescent surfaces.
* Don't use dark scenes, neon, hard spotlights, lens flares or black shadows.
* Don't use more than one iridescent hero per frame.
* Don't stack serif sizes, or set body copy in the serif.
* Don't claim "museum quality", "archival", "waterproof" or any print specification you haven't confirmed with the printer — and don't call a Creator Studio export "print-ready"; it is a clean vector file, not a guarantee of print suitability.
* Don't invent reviews, stock counts, discounts or delivery times.
* Don't recolour, outline or stretch the logo.

---

## 15. Quick reference

```
Cream            #F5F1E8     Charcoal  #17191E     Gold   #D9B978 (deep #76571A)
Paper white      #FBF9F4     Muted     #5B606B     Blue   #7896D4 (deep #3F5FA6)
Paper mount      #FFFDF8     Paper deep #EBE5D6    Coral  #E78B83 (deep #B8443B)

Headline         Fraunces, SOFT 100, 430, −0.032 em, 0.96
UI / body        Manrope
Arabic           Cairo, RTL

Shadow colour    rgb(74 56 24) — three layers
Easing           cubic-bezier(0.2, 0.7, 0.2, 1)
Margins          ≥ 6 % all round · story top ≈ 14 % · story bottom ≈ 20 %
```
