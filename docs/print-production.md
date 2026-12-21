# Print production

How StreamSphere turns an uploaded design into files a printer can use: prepared artwork, a cut path for stickers, presentation mockups, and one print-ready PDF per order.

Everything here lives inside the existing admin. It reuses the Picture Graphic Studio's vector engine, decoder and export code; it adds no paid service, no server-side image processing and no new npm dependency. All heavy work (decoding, cut-outs, outlines, nesting, PDF writing) runs in the admin's browser, in a web worker.

## Where to find it

| Place | What it does |
| --- | --- |
| Admin → Products → *a product* → **Print production** card → *Prepare for printing* | The preparation wizard for that product (`/admin/products/[id]/production`). Works for new and existing products. |
| Admin → **Print jobs** | Orders to print: list, new job, job screen (`/admin/print-jobs`, `/new`, `/[id]`). |
| Admin → Print jobs → **Settings** | Sheet sizes, margins, spacing, rotation, and the cut-line convention your printer expects. |

## The wizard

A *version* is one complete, separate set of files for a product. Each stage saves as you go, so a draft can be resumed.

**Sticker:** Upload → Detect & cut out → Border & cut path → Vectorise → Mockups → Review → Approve & publish
**Poster:** Upload → Size & frame → Vectorise → Mockups → Review → Approve & publish

- **Upload** reads the real bytes, not the file name: format, size, colour profile, EXIF rotation, animation, truncation. Limits: 25 megapixels, 50 MB per stored file.
- **Detect** (stickers) looks for *genuine* transparency: an alpha channel that is actually used, and how much of the picture is transparent. The extension proves nothing.
  - Real transparency → the sticker follows the subject's silhouette.
  - No transparency → choose **remove the background** (a free, in-browser method: flat-background removal for plain backdrops, OpenCV GrabCut for busy ones, plus a Keep/Erase brush to refine) or **keep the whole picture** with a clean outline around its outer rectangle (corner radius adjustable).
- **Border & cut path** keeps three things apart and shows them separately:
  1. the **artwork edge** (the printed design),
  2. the **printed border** (thickness, colour; default 2 mm white), with bleed beyond the cut path,
  3. the **cut path** (border + a gap, smoothed with rounded corners). A decorative border is never the cut path.
  The sticker size you enter is the *finished* sticker (cut path box). The preview shadow is preview-only and never printed.
- **Vectorise** runs the Studio's engine on the *prepared* picture. The original and the prepared picture are kept; the trace is compared with the picture on a slider and must be accepted. The wizard recommends vector for flat art and the high-resolution picture for photos and gradients, and says why; you can override (the saved reason records that you did). A trace that matches too poorly is refused.
- **Poster frame**: white, black, cream or custom colour, thickness in % or mm. The frame is part of the print file only if you tick **Print the frame**; otherwise it appears in mockups only and the print file has none.
- **Mockups** are presentation pictures, stored apart from the production files and never read by the print pipeline: sticker on a laptop, a phone and a notebook; poster on a wall.
- **Review** shows original / prepared / vectorised / mockups / print PDF as five distinct things and builds a test sheet or poster PDF, which must pass its checks.
- **Approve** freezes the version. Approving a newer version supersedes the older one, but orders already pinned to the older one keep using it. **Regenerate from the original** starts a new version without re-uploading. The wizard's **Publish the product** button needs an approved version (template products excepted). The product page's existing publish switch works as before, with a heads-up when the product has no approved print artwork.

## Print jobs (orders)

There is no orders table: the shop sends orders by WhatsApp. A *print job* is the admin's record of one order to print: a reference such as `Order-1234`, no customer details, and lines (design, size, quantity). Lines can be typed in or pre-filled by pasting the WhatsApp message. Each line is pinned to the artwork version that was approved when the job was created; "Use approved artwork" re-pins it.

**Build the print files** (in the browser) produces, per job:

| File | Contents |
| --- | --- |
| `Order-1234-Stickers-A4.pdf` / `-A3.pdf` | Artwork at true size with the cut paths on their own layer. One file per sheet size; overflow goes to extra pages. |
| `Order-1234-Stickers-A4-cutlines.pdf` / `-A3-cutlines.pdf` | The same sheets with cut paths only. |
| `Order-1234-Poster-<design>-<W>x<H>mm.pdf` | One PDF per poster size and variant. Never combined on a page. |
| `Order-1234-Summary.pdf` / `.csv` | Design, quantity, finished size, sheet assignment, sheets total, anything that could not be processed. |

- **Sheet choice:** A4, A3, or *Automatic*: the planner tries A4, A3 and a mix and keeps the one with the fewest sheets and least waste.
- **Nesting:** not a grid. Cut-path silhouettes are packed bottom-left on a fine grid with optional rotation, then verified against the exact polygons: no overlap, minimum spacing (default 3 mm), safe margin (default 10 mm). Mixed designs, sizes and quantities share sheets.
- **Cut paths** are vector strokes in a spot colour (default `CutContour`, magenta fallback) on an optional-content layer, overprinting, 0.25 pt. Name, layer, CMYK alternative, RGB fallback, stroke and overprint are all settings, because printers differ.
- **Page boxes** are exact (A4 = 595.276 × 841.89 pt, A3 = 841.89 × 1190.551 pt), `/PrintScaling /None`, no mockup shadows or effects. A "Job info" line sits in the margin on a non-printing layer.
- **Pictures** are placed at the exact physical size, downsampled above the configured maximum dpi (default 600), with their resolution reported. A JPEG that is sRGB (or untagged) and upright is embedded *unchanged*; anything else is decoded and converted to sRGB, losslessly.
- Every generated PDF is **re-read from its own bytes** and checked (page size, layers, one cut path per sticker at the expected size, spacing, margins, overlap, picture sizes, vector artwork inside its cut path…). A file that fails a check is marked invalid and blocks the job from becoming *ready*. Stickers that cannot be processed are listed in the summary instead of being dropped silently.

Status: *draft* → *ready* (every file valid, every line resolved) → *printed*, or *cancelled*; printed and cancelled jobs can be reopened. Deleting a job deletes its files after a two-step confirmation.

## Data and storage

Migration: `supabase/migrations/20261220120000_print_production.sql`.

| Table | Purpose |
| --- | --- |
| `product_artwork_versions` | One row per version: original, prepared, vector and cut-path file references with checksums, physical size, border / frame configuration (JSON), print mode and the reason for it, processing and approval status. At most one *approved* version per product. A trigger freezes approved rows: the only change they accept is being superseded by a newer version. |
| `print_jobs`, `print_job_lines`, `print_job_files` | Jobs, their lines (each pinned to a version; versions in use cannot be deleted), and the generated files. |
| `print_settings` | Single row: sheet defaults, margin, spacing, rotation, dpi, cut-line convention. |

- Row-level security on every table, admins only (`public.is_admin()`); writes that touch several tables go through `security invoker` RPCs that re-check it: `admin_approve_artwork_version`, `admin_create_print_job`, `admin_pin_print_job_line`.
- Files live in the **private** bucket `print-production` (admins only, 50 MB per file, reached with short-lived signed URLs):
  - `<product id>/<version id>/` → `original.*`, `prepared.png|jpg`, `vector.svg`, `cutline.svg`, `mockup-*.jpg`
  - `jobs/<job id>/` → the PDFs and summaries
- The cut path is **reproducible**: approval stores a fingerprint of the outlines. When a job is built, the outlines are rebuilt from the stored picture and compared; a mismatch blocks the line ("re-approve this version").
- No service-role key or database password is used or needed. Everything runs as the signed-in admin.

### Applying the migration

The migration is applied to the live Supabase project, and `src/lib/supabase/database.types.ts` is generated from that schema. On a database that does not have it yet, the new admin pages show a notice and the rest of the admin and the shop are unaffected. To apply it to another database:

```powershell
npm run db:push
npm run db:types
```

`npm run db:check` verifies the live project, including the five print tables and the `print-production` bucket, using only the public key. `tests/db/types.test.ts` checks the generated types against the migrations column by column.

## Code map

- `src/lib/print/` pure logic and PDF writer: `alpha`, `matte`, `grabcut`, `sticker` / `field` / `contour` (outlines), `sizing` (finished-size solver), `nest`, `plan`, `job`, `poster`, `pdf/{writer,svgpath,sheet,poster,inspect,validate}`, `mockup/*`, `order-match`, `icc`, `store` / `supabase-store` (persistence), `worker/*` (the web worker).
- `src/components/admin/production/` the wizard (`ProductionWizard`, `stages/*`) and the job screens (`jobs/*`).
- `src/app/admin/_actions/production.ts` server actions (publish, create job, register files, settings).
- Reused from the Studio: `src/lib/vector/*` (engine, presets, decode), `src/lib/preview/*`, OpenCV from `/vendor/opencv.js`.

## Tests

```powershell
npm test                 # everything: 37 files, 522 tests
npx --no-install vitest run tests/print   # the print feature
npm run test:db          # schema, RLS, RPCs on an in-process Postgres (PGlite)
```

Covered: alpha detection, matting and GrabCut on synthetic subjects, outlines and cut-path geometry, nesting (overlap, spacing, margins, rotation, A4/A3/auto, overflow), the PDF writer and its inspector, sheet validation including tampered files, posters (aspect ratios, frame colours and thickness, raster and vector, DCT passthrough), mockups, order parsing and matching, job building end to end (copies, several designs, mixed sizes, one sheet, A3, several sheets, unplaced stickers, repeatability), and the database.

Browser checks used a temporary in-memory harness (removed). They covered the wizard for stickers and posters, all mockups, the job screen, and the generated PDFs opened in Chrome's PDF engine: page boxes were read from the files, and a vector poster's render matched Chrome's rendering of the same SVG at 36.5 dB PSNR.

## Limits and what to ask your printer

- **Cut-line convention is supplier-specific.** The default (spot colour `CutContour`, own layer) suits many contour-cut workflows, but yours may want a different name, a registration-mark layout, or a DXF/PLT file. Check with them and set it in Settings; for a convention the settings cannot express, ask for it to be added.
- **No registration marks and no PDF/X conformance.** Colours are sRGB (declared in the PDF); the printer's RIP converts to its inks.
- **Mockups are stylised** (procedural 3D scenes), not photographs.
- **SVG originals** are not accepted; upload PNG or JPEG.
- **Vector traces are approximations.** Photos and smooth gradients lose quality when traced, so the wizard defaults them to a high-resolution picture. Vector artwork carries the engine's thin seam strokes (intentional, they hide hairline gaps) and is checked against its approved size within a tolerance, not exactly.
- **Large photos:** a stored file is limited to 50 MB. An sRGB JPEG is embedded unchanged and stays small; a wide-gamut or heavily retouched 25-megapixel photo converted to a lossless picture can exceed the limit.
- A sticker's finished size is solved to within about 0.25 mm of the size ordered (the wizard and the order summary show the size actually achieved). Raster resolution decides how sharp an edge looks at that size; the wizard warns below 150 dpi.

## Shop pictures (generated product gallery)

Visitors only ever see rows in `product_images`, so generated pictures are saved there, not in the private print-production bucket.

- **Where:** `product-images/<productId>/gallery/<kind>-<hash>.jpg`, 1600×2000 JPEG. The kind (`poster-frame`, `poster-wall`, `poster-detail`, `poster-lifestyle`, `sticker-hero`, `sticker-laptop`, `sticker-phone`, `sticker-notebook`) is read from the path. No migration.
- **Automatic:** when you save a poster or sticker, the shop pictures are made and saved by themselves if they are missing or the photo was replaced (stickers whose photo has no transparency ask the background question first). Nothing else to click.
- **Manual:** the product edit page has a "Shop pictures" card. It makes the set from the product's own photo (poster: the photo is the artwork; sticker: cut-out and die-cut border by the print worker, with a remove-background / keep-whole question when the photo has no transparency), shows the real gallery as a preview, and saves only on "Save to the shop".
- **Full control:** the print studio's Gallery step does the same from the prepared artwork (frame colour, per-picture regenerate and include).
- **Painted-in margins:** if the poster file has its own flat paper margin (white, cream, grey), it is trimmed off before framing (only flat light rows and columns, at most 12% per side, never any artwork), so the poster meets the frame with no second border.
- **Frame:** one slim black frame, sized to each poster's own proportions. The artwork fills it edge to edge: no mat, no white margin, nothing cropped or stretched. The bar is always the same fraction of the short side, so every poster has the same frame.
- **Served directly:** generated pictures bypass the Next image optimizer (they are already final size). The optimizer's upstream timeout was shorter than the download on a slow link.
- **Guard:** publishing a poster or sticker with an incomplete gallery is refused, or needs an explicit "publish anyway".

### Room photographs (the "on the wall" and second room pictures)

The two room pictures are made from REAL photographs that ship with the app, not drawings.

- **Four built-in scenes** in `public/scenes` (bedroom, sideboard, desk, shelf). The poster spot (four corners) and shadow side of each were marked once in `src/lib/gallery/scenes.ts`; the light comes from the left in all four, so shadows fall right. Nothing is uploaded or configured by the administrator.
- **Rotation:** an artwork's hash picks its wall picture's room, and its second picture uses a different room (half the list apart). The same artwork always gets the same two rooms; different artworks start at different rooms. The first scene (bedroom) is the default if the hash is unusable.
- **Placement:** `lib/gallery/photo-scene.ts` warps the framed poster to the marked corners (perspective), casts a soft and a contact shadow, then matches the room's brightness, colour and grain. The poster's picture is never altered. Posters of any shape are fitted inside the marked spot.
- **Adding or replacing a scene:** put a 4:5 photo in `public/scenes`, add an entry to `BUILT_IN_SCENES` with its four corners (0..1 of the photo), and `tests/gallery/scenes.test.ts` checks the file exists and the spot is usable.
- **Licences:** the photographs were supplied by the owner of the shop; keep their licence terms with them.
