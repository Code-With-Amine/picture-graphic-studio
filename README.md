# StreamSphere — *Art that feels like you.*

A creative e‑commerce site for **posters and stickers**, built on top of the original **Picture Graphic Studio** (which is still here, unchanged, at `/create`).

| | |
|---|---|
| **Storefront** `/` `/products` `/collections` | Responsive catalogue with search, filters, categories, collections, product pages, sizes and materials in **MAD**, featured / new, related products. |
| **Try it in your space** `/preview` | Customers add a photo of a wall, bedroom, laptop, phone… and see a poster or sticker on it — placed, resized, rotated, put in perspective, lit and shadowed to match the room. Runs in the browser. |
| **Create your own artwork** `/create` | The Picture Graphic Studio: rough, pixelated or low‑res pictures become clean vector graphics (SVG, PDF, PNG, JPEG). Customers can also order the result as a personalised poster or sticker. |
| **Cart + WhatsApp ordering** `/cart` | No customer accounts. A browser cart; checkout prepares a WhatsApp message with items, sizes, quantities, prices, delivery details and total. **The customer presses Send** — the site never claims an order was received. |
| **Admin** `/admin` | Only the owner. Upload products, photos and print files, set sizes / materials / prices, publish, feature, manage categories and collections, set the WhatsApp number and branding. Everything lives in Supabase. |

Stack: Next.js 16 (App Router, Cache Components) · React 19 · TypeScript · Tailwind CSS v4 · Supabase (Postgres, Auth, Storage, RLS) · React Konva + OpenCV.js for the preview studio.

---

## Set it up

You need Node.js 20.9+ and a Supabase project (this repo is wired to the project in `.env.local`).

```powershell
npm install
copy .env.example .env.local     # then fill in your own values (see below)
npm run dev                      # http://localhost:3000
```

`.env.local` (git‑ignored) needs only **public** values:

| Variable | What |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the **publishable** key (`sb_publishable_…`) |
| `NEXT_PUBLIC_SITE_URL` | public origin of the site (used in the sitemap and metadata) |

**There is no secret key, service‑role key or database password anywhere in this app.** Administrator actions run with the signed‑in administrator's own session and are enforced by Row Level Security in the database.

### 1. Check the connection

```powershell
npm run db:check
```

Reports whether Auth is reachable, which tables and storage buckets exist, and whether public sign‑ups are on. It uses only the public key.

### 2. Apply the database migrations (once)

The four files in `supabase/migrations/` create the tables, constraints, indexes, Row Level Security policies, storage buckets and the admin functions. They were tested against a real Postgres (PGlite) in `tests/db`.

```powershell
npx supabase login               # in YOUR terminal: opens the browser, you paste the code back
npm run db:push -- --dry-run     # shows what will be applied
npm run db:push                  # applies it to the project in NEXT_PUBLIC_SUPABASE_URL
npm run db:check                 # should now show tables + buckets
npm run db:types                 # regenerate src/lib/supabase/database.types.ts from the live schema
```

If the CLI asks for the **database password**, type it in your terminal when prompted (Supabase Dashboard → Project Settings → Database). Never put it in a file in this repo.

### 3. Create the first administrator (no public registration)

1. Supabase Dashboard → **Authentication → Users → Add user** → your email + a strong password, tick **Auto Confirm**.
2. `npm run admin:arm` — creates a one‑time setup code (only its SHA‑256 hash is stored in the database).
3. Open `/admin/login`, sign in, and enter the code on `/admin/setup`. The database checks it, burns it, and makes you the owner. After that nobody else can claim it.
4. Turn off public sign‑ups: **Authentication → Sign In / Providers → Allow new users to sign up: off**. (Only you need an account.)

### 4. Configure WhatsApp ordering

`/admin/settings` → **WhatsApp number** in international format (e.g. `+212 6 12 34 56 78`), plus the greeting, store name, tagline, hero text, announcement bar, delivery note and social links. Until a number is set, the cart explains that ordering on WhatsApp isn't switched on yet — the app never invents a number.

### 5. Add your first product

`/admin/products/new`:

1. Name (and optional Arabic name), type (poster or sticker), description, category, collections.
2. **Photos** — shown in the shop (public bucket `product-images`).
3. **Artwork for “Try it in your space”** — a flat, straight‑on image of the print itself (best on a clean background; PNG with transparency is ideal for stickers). Falls back to the first photo.
4. **Sizes & materials** — one row per orderable variant with its price in MAD.
5. **Original print files** (optional) — production files, kept in the **private** bucket `product-designs` that only administrators can read.
6. Tick **Published** (and **Featured** for the homepage) and save.

**Personalised prints:** create one product per type (poster / sticker) with **“Template for personalised prints”** ticked. Its sizes and prices become the options on `/create`; it never appears in the shop. Without a template, personalised requests are added to the cart as “price in chat”.

---

## What runs where

- **Browser only:** the Creator Studio's vector engine (Web Worker, projects in IndexedDB), the preview studio (canvas compositing, surface detection, OpenCV.js on demand), the cart (localStorage). Photos and graphics stay on the customer's device.
- **Supabase (public key):** the catalogue (RLS lets the public read only published products and active variants), live price checks at checkout, and **optional, opt‑in** uploads of a room preview or a graphic to the insert‑only `customer-previews` bucket.
- **Supabase (administrator session):** every write — products, variants, images, taxonomy, settings, uploads — through RPC functions and storage policies that require an administrator.

### Security model, in short

- Public can read **published** products; only administrators can create, change, publish, delete or upload (`product-designs` is private).
- `customer-previews` is *insert‑only* for visitors: one random UUID folder per upload, PNG/JPEG/WebP only, 5 MB max, no listing, overwriting or deleting. Visitors choose to share; anyone holding the link can open that file.
- First administrator is claimed with a one‑time code whose hash lives in a `private` schema; there is no sign‑up page.
- All admin routes are checked server‑side (`src/proxy.ts` + per‑page checks); inputs are validated with zod on both sides.
- Cart data in `localStorage` is validated on load (links must be `http(s)`), and prices are re‑checked against the live catalogue before the WhatsApp message is prepared.

---

## Try it in your space (`/preview`)

Add a product from the picker (or arrive from a product page's “Try it in your space” button), add a photo of the wall, bedroom, laptop or phone, then:

- **Move, resize, rotate**; switch corner handles to **Perspective** to follow an angled surface; **Straighten perspective** resets it.
- **Several items**, duplicate / delete / hide / bring forward / send back, **Undo / Redo** (Ctrl+Z / Ctrl+Y), arrow keys to nudge, `[` `]` to rotate, `+` `-` to resize.
- **Show at real size**: draw a line over something whose length you know (a sofa, a door) and the print is drawn at its true size.
- **Realism**: the room's brightness and colour cast are matched, the light direction is estimated (or set by hand), prints get contact and ambient shadows or “stuck flat” for stickers, plus a little grain and softness so they don't look pasted on. Quality is reduced only while dragging.
- **Save picture** exports a JPEG up to 3200 px. Optionally **send it with your order** (see opt‑in above).

**Surface detection is classical computer vision, not a neural network.** The smallest suitable segmentation model has a non‑commercial licence, and the permissive ones are tens of MB, so the app instead (1) finds flat, edge‑free “wall space” with image maths, (2) finds rectangle‑like objects — frames, screens, tablets — with OpenCV.js (13 MB, downloaded only when you press **Find screens & frames**) and (3) lets customers click or drag to correct anything. An ML model can be plugged into `src/lib/preview/detect.ts` later without touching the rest.

The customer's room photo is separate from the print artwork: artwork comes from the admin‑managed product files; the room photo never leaves the device unless the customer opts in.

---

## Creator Studio (`/create`)

A full-screen workspace (its own route group, `src/app/(studio)/`) that turns a picture into clean, editable vector art. Everything runs in the browser with free, open-source code: no picture is uploaded, there is no paid API, subscription or model download, and it keeps working offline once loaded.

**The workflow**

1. **Open** a picture: drop it, choose it, paste it (`Ctrl+V`), reopen a recent project, or try a built-in sample. Oversized files are refused from their header (40 MB / 120 megapixels) before the browser tries to decode them. EXIF rotation and colour profiles are honoured and transparency is kept.
2. **Crop** (`C`, optional) happens *before* anything is processed, so the engine only works on the part you keep.
3. **Adjust.** The studio analyses the picture (flat artwork or photo? transparent? noisy? an enlarged pixel grid?) and picks an *artwork type* for you. Override it with Logo, Flat illustration, Sticker, Icon, Drawing / sketch, Detailed illustration or Photo; a preset only moves the sliders, it never hides one. Every control acts on the real pipeline: **Colour** (palette mode, maximum colours, colour reduction, custom palette), **Detail**, **Geometry** (smoothness, corners, simplification, shape recognition), **Clean-up** (noise, speckles, gap filling, lighting) and **Transparency** (keep, flatten, remove background). Unsupported controls are switched off, with a note, when the *Classic* engine is selected.
4. **Compare** with a slider, side by side, original only or vector only; zoom and pan, a pixel inspector (original colour, vector colour and the difference under the cursor), checkerboard / dark / light backgrounds, focus mode (`F`) and full screen.
5. **Canvas.** Square, social, poster and A‑series ratios, fit or fill, margin, backdrop colour (or transparent) and a safe‑margin guide. This is pure vector maths in `src/lib/svg/frame.ts`: changing the canvas never re‑traces.
6. **Export** to **SVG** (grouped by colour, editable paths), **PDF** (true vector via `jspdf` + `svg2pdf.js`), **PNG** (transparent) or **JPEG**, at screen size or a print size (cm / mm / in, 150–600 dpi). After saving, the studio opens the finished file and reports what it found: valid SVG markup, PDF page size and vector operators, PNG alpha and dpi, JPEG decoding. A passing report means the file is well formed; it does not promise that a printer's workflow will accept it.

Projects (the picture, your choices and the canvas) are saved automatically to this browser's IndexedDB (`src/lib/creator/projects.ts`) and listed under **Projects** and on the start screen. Nothing is uploaded.

**Ready for community features, without building them yet.** The studio talks to three small seams, so accounts, a portfolio, publishing or a marketplace can be added without touching the engine or the UI:

- `ProjectStore` (`src/lib/creator/projects.ts`): list / load / save / remove a project. Today it is `localProjectStore` (IndexedDB); a cloud store implements the same interface.
- `StudioGraphic` (`src/lib/creator/graphic.ts`): the finished, framed vector graphic (SVG markup, size, base name, backdrop). The print‑order panel already consumes it; a future “publish” step would too.
- `exportGraphic` (`src/lib/export/exporters.ts`): SVG / PDF / PNG / JPEG from that same SVG, plus `validate.ts` to inspect the result.

**The engine (`src/lib/vector/`)** is plain TypeScript with no DOM access, so it runs in a Web Worker in the app and in Node in the tests:

```
decode ▸ analyse ▸ prepare ▸ colours ▸ segment ▸ clean ▸ topology ▸ curves ▸ svg
```

- **decode** keeps a working copy of at most 4 megapixels and remembers the picture's true size, so the SVG is written in the picture's own pixels.
- **analyse** reads histograms and finite differences (no models) to suggest the artwork type and palette size.
- **prepare** recovers the real pixels of enlarged pixel art, evens out uneven lighting, applies an edge‑preserving noise filter and resamples to a size chosen from the detail level.
- **colours**: k‑means++ in OKLab, perceptual merging, each colour snapped to its true flat value (not a noisy average); anti‑aliased in‑between pixels are *grown* from their neighbours so no halo colour is invented.
- **segment / clean** find connected regions and merge the ones too small to matter into the neighbour they belong with.
- **topology** builds one planar subdivision on the pixel‑corner grid and fits every shared boundary once, so neighbouring shapes meet exactly: no white slivers, no overlaps.
- **curves** finds true corners, fits cubic Béziers (Schneider) between them and recognises straight runs, circular arcs and whole circles and ellipses, including in enlarged pixel art.
- **svg** writes one `<g>` per colour (largest first), one path per shape with holes as even‑odd sub‑paths, and an optional hairline underlay.

A stage cache remembers each result under the settings that produced it, so a geometry slider only re‑fits curves and a newer request cancels an older one at its next checkpoint. The original ImageTracer pipeline (`src/lib/pipeline/core.ts`, public domain) stays available as the selectable **Classic** engine, and is what the Studio engine is measured against in `tests/vector`.

**Honest limits.** This is classical image processing, not a neural network. Smooth gradients and photographs become posterised colour bands (more colours and the *Photograph* preset help, but a vector can't hold a continuous tone); details smaller than a few pixels in a low‑resolution picture become soft blobs; noisy inputs can leave slightly wobbly edges; arc radii vary from piece to piece except for whole circles and ellipses. The A‑series canvas uses the exact √2 ratio, so A4 comes out 210 × 296.98 mm in SVG and PDF — 0.02 mm short of the ISO 297 mm.

Under the studio, **Order it as a personalised print** adds a poster or sticker request to the cart (size and price from your template product, or “price in chat”). Optionally the customer can share a picture of the finished graphic — never the original photo — so a link goes into the WhatsApp message.

---

## Project map

```
src/
  app/
    (shop)/            home, products, collections, cart, preview
    (studio)/create/   Creator Studio (full-screen, its own layout)
    admin/             login, one-time setup, dashboard, products, categories, collections, settings
  proxy.ts             admin route gate (Next 16 "proxy", formerly middleware)
  components/
    shop/ home/ cart/  storefront UI, hero, product cards, cart + WhatsApp checkout
    preview/           Preview studio (Konva overlay + canvas compositor UI)
    creator/           Creator Studio UI (canvas, crop, adjust / canvas / export panels, dialogs)
    create/            personalised-print order panel (opened from the studio)
    admin/             product form, uploads, settings, taxonomy
    ui/                buttons, icons, sections
  lib/
    data/              catalogue queries (cached), mappers, types
    cart/              reducer, browser store, live price reconciliation
    preview/           geometry, scene (undo/redo), lighting, surfaces, detection, renderer
    vector/            the vector engine (analysis, colours, topology, curves, SVG, worker)
    creator/           studio helpers: crop, file intake, projects (IndexedDB), samples
    pipeline/          the original ImageTracer-based pipeline (the "Classic" engine)
    svg/ export/       canvas framing, exporters, file metadata (dpi), post-export checks
    supabase/          browser / server / public clients + generated types
    admin/             zod schemas, queries, auth helpers
    whatsapp.ts        order message builder (never claims an order was received)
supabase/migrations/   schema, RLS, storage buckets, admin functions
scripts/               db:check, db:push, db:types, admin:arm, vendor copy (OpenCV.js)
tests/db/              migrations run against a real Postgres (PGlite)
tests/vector/          engine stages, controls, representative pictures, benchmark (npm run test:vector)
tests/export/          framing, PNG/JPEG metadata, PDF validation
```

## Commands

```powershell
npm run dev          # development server (also copies OpenCV.js into public/vendor)
npm run build        # production build
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm test             # unit tests + database tests (migrations on PGlite)
npm run test:vector  # vector engine + export tests only (writes renders to tests/output/)
npm run db:check | db:push | db:types | admin:arm
```

## Deploying

Import the repo on Vercel (or any Node host), set the three `NEXT_PUBLIC_*` variables, set `NEXT_PUBLIC_SITE_URL` to your domain, and deploy. In Supabase → Authentication → URL Configuration, add the site URL.

## Good to know

- The interface is in English; Arabic is supported in product/category content (Cairo font, right‑to‑left).
- HEIC photos (iPhone “High Efficiency”) only work in browsers that can decode them; others show a hint to use JPEG/PNG.
- The cart lives in the customer's browser only, so it doesn't follow them to another device.
- The anonymous `customer-previews` upload is capped (5 MB, images only) but, like any open upload endpoint, can be abused — watch the bucket size in the dashboard, and delete files you don't need.
