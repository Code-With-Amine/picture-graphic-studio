# Picture Graphic Studio

Turn rough, pixelated or low-res images into clean **vector picture graphics** for Instagram, keeping the subject, composition and colors. Export as **SVG, PDF, PNG or JPEG**.

- 100% free and open-source. **No API keys**, no paid services.
- All processing runs **in your browser** (a Web Worker), so images never leave your machine.
- Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start   # production
```

Deploy: push to GitHub → import on Vercel (free tier). No environment variables are needed.

## How the graphic is made

`src/lib/pipeline/core.ts` (pure TypeScript, no DOM):

1. **Upscale** to a working size in ≤2× steps with high-quality smoothing (in the worker, via `OffscreenCanvas`).
2. **Light denoise** (removes JPEG blocks and grain).
3. **Edge detection**: blended in-between pixels at shape edges are found and set aside, so they can't create halo colors.
4. **Color reduction**: k-means++ on flat areas only (*Original colors*), or snapping to your palette (*Brand palette*).
5. **Region growing**: edge pixels join the neighboring shape they're closest to in color.
6. **Despeckle**: a 3×3 majority filter removes stray pixels.
7. **Label smoothing**: each color region is blurred as its own mask and pixels keep the winning region, so pixel stair-steps become round curves with no new colors.
8. **Vector tracing** with [imagetracerjs](https://github.com/jankovicsandras/imagetracerjs) (public domain). Paths are grouped by color and ordered largest-first.

Framing (aspect ratio, crop or fit, padding, background) is pure vector math in `src/lib/svg/frame.ts`, so changing the ratio never re-traces the image.

## Controls

| Control | What it does |
|---|---|
| Detail (Bold / Balanced / Fine) | Working resolution (640 / 896 / 1152 px long side) and the smallest shape kept |
| Smoothness | 0 = keeps corners; 100 = very rounded, poster-like curves |
| Clean up specks | Denoise + majority filter |
| Original colors / Brand palette | Auto palette (2–24 colors) or snap to your brand colors (editable in the panel) |
| Canvas | Original, 1:1 (1080²), 4:5 (1080×1350), 9:16 (1080×1920), 1.91:1 (1080×566) |
| Fit | Crop to fill · Fit with transparent padding · Fit on a background color |

## Exports (`src/lib/export/exporters.ts`)

- **SVG**: the framed vector document.
- **PDF**: true vector via `jspdf` + `svg2pdf.js` (MIT), loaded only when you export.
- **PNG**: rasterized at 1×–4× (up to 4320 px wide); transparency is kept.
- **JPEG**: same sizes, quality 60–100; transparent areas are filled with the chosen background color.

## Project map

```
src/
  app/                    layout, page, global theme (Tailwind v4 @theme tokens)
  components/
    studio/Studio.tsx     state, file intake (drop / browse / paste), layout
    studio/CompareStage   before/after slider (drag, keyboard ←/→)
    studio/ControlsPanel  graphic, color and canvas controls
    studio/ExportBar      format selector + download
    studio/Dropzone       upload + validation (PNG/JPEG/WebP/GIF/BMP/AVIF, ≤20 MB)
    ui/controls.tsx       Segmented, Slider, Toggle, Swatch primitives
  lib/
    brand.ts              brand palette (edit here)
    pipeline/             core algorithm, Web Worker, React hook, types
    svg/frame.ts          aspect ratio + fit geometry
    export/exporters.ts   SVG / PDF / PNG / JPEG
```

## Ideas for next steps

- **Batch mode**: the worker + `useVectorizer` hook already handle one job at a time; add a queue and a ZIP export (`fflate`, MIT).
- **Higher-fidelity tracing**: swap imagetracerjs for VTracer (MIT, Rust → WASM) for even smoother curves.
- **AI upscaling before tracing**: UpscalerJS / ONNX Runtime Web with a Real-ESRGAN model (free, in-browser).

## Adding an API later

If you ever connect a free-tier API, put the key in `.env.local` (git-ignored), read it only inside a Route Handler under `src/app/api/…/route.ts`, and never prefix it with `NEXT_PUBLIC_`.
