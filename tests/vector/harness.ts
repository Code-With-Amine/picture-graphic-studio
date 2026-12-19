/**
 * Test harness for the vector engine.
 *
 * Fixtures are generated procedurally as SVG (so they ship no third-party artwork) and rasterised
 * with resvg, a free MPL-2.0 renderer used here only as a test dependency. Each fixture has a clean,
 * high-resolution ground truth; the engine is fed a (possibly degraded) raster and its SVG is
 * rasterised the same way and compared with that truth.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { analyzeImage } from "@/lib/vector/analyze";
import { rgbToOklab } from "@/lib/vector/color";
import { runClassicEngine } from "@/lib/vector/classic";
import { createEngineCache, runStudioEngine, type EngineCache } from "@/lib/vector/engine";
import { PRESETS } from "@/lib/vector/presets";
import type { Analysis, BaseImage, PresetId, VectorResult, VectorSettings } from "@/lib/vector/types";

export interface Rgba {
  width: number;
  height: number;
  /** straight (non-premultiplied) RGBA */
  data: Uint8ClampedArray;
}

export const OUT_DIR = join(process.cwd(), "tests", "output");

export function ensureOut(): string {
  mkdirSync(OUT_DIR, { recursive: true });
  return OUT_DIR;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function renderSvg(svg: string, width: number, background?: string): Rgba {
  const r = new Resvg(svg, { fitTo: { mode: "width", value: width }, ...(background ? { background } : {}) }).render();
  const px = r.pixels; // premultiplied RGBA
  const data = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a === 0) continue;
    const k = 255 / a;
    data[i] = Math.min(255, Math.round(px[i] * k));
    data[i + 1] = Math.min(255, Math.round(px[i + 1] * k));
    data[i + 2] = Math.min(255, Math.round(px[i + 2] * k));
    data[i + 3] = a;
  }
  return { width: r.width, height: r.height, data };
}

export function pngOf(svg: string, width: number, background?: string): Buffer {
  return new Resvg(svg, { fitTo: { mode: "width", value: width }, ...(background ? { background } : {}) }).render().asPng();
}

export function wrapSvg(inner: string, w: number, h: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${inner}</svg>`;
}

export function toBase(img: Rgba): BaseImage {
  return { width: img.width, height: img.height, data: img.data, nativeWidth: img.width, nativeHeight: img.height };
}

/** Raster → SVG-in-a-PNG-data-URL wrapper is not needed: save raw RGBA through resvg's own PNG writer. */
export function savePng(name: string, img: Rgba) {
  const dir = ensureOut();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}"><image width="${img.width}" height="${img.height}" href="data:image/png;base64,${encodePngBase64(img)}"/></svg>`;
  writeFileSync(join(dir, name), pngOf(svg, img.width));
}

// Minimal PNG encoder (RGBA8, no filtering, stored deflate blocks) — only used to write test images.
import { deflateSync } from "node:zlib";
function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
export function encodePng(img: Rgba): Buffer {
  const { width: w, height: h, data } = img;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const chunk = (type: string, body: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
function encodePngBase64(img: Rgba): string {
  return encodePng(img).toString("base64");
}
export function writePng(name: string, img: Rgba) {
  writeFileSync(join(ensureOut(), name), encodePng(img));
}

// ---------------------------------------------------------------------------
// Degradations
// ---------------------------------------------------------------------------

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rand = rng;

function gauss(r: () => number) {
  const u = Math.max(1e-9, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

export function addNoise(img: Rgba, sigma: number, seed = 5): Rgba {
  const r = rng(seed);
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const n = gauss(r) * sigma;
    out[i] += n + gauss(r) * sigma * 0.35;
    out[i + 1] += n + gauss(r) * sigma * 0.35;
    out[i + 2] += n + gauss(r) * sigma * 0.35;
  }
  return { width: img.width, height: img.height, data: out };
}

/** 8×8 block-DCT quantisation, i.e. what JPEG does to a picture. quality 1–100. */
export function jpegLike(img: Rgba, quality: number): Rgba {
  const { width: w, height: h, data } = img;
  const Q = [
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78,
    87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
  ];
  const sc = quality < 50 ? 5000 / quality : 200 - quality * 2;
  const q = Q.map((v) => Math.max(1, Math.floor((v * sc + 50) / 100)));
  const C = new Float64Array(64);
  for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) C[u * 8 + x] = (u === 0 ? Math.SQRT1_2 : 1) * 0.5 * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
  const out = new Uint8ClampedArray(data.length);
  const planes = [new Float64Array(w * h), new Float64Array(w * h), new Float64Array(w * h)];
  for (let i = 0; i < w * h; i++) {
    const r0 = data[i * 4];
    const g0 = data[i * 4 + 1];
    const b0 = data[i * 4 + 2];
    planes[0][i] = 0.299 * r0 + 0.587 * g0 + 0.114 * b0 - 128;
    planes[1][i] = -0.168736 * r0 - 0.331264 * g0 + 0.5 * b0;
    planes[2][i] = 0.5 * r0 - 0.418688 * g0 - 0.081312 * b0;
  }
  const blk = new Float64Array(64);
  const tmp = new Float64Array(64);
  for (const pl of planes) {
    for (let by = 0; by < h; by += 8) {
      for (let bx = 0; bx < w; bx += 8) {
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) blk[y * 8 + x] = pl[Math.min(h - 1, by + y) * w + Math.min(w - 1, bx + x)];
        // forward
        for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += C[u * 8 + x] * blk[y * 8 + x]; tmp[y * 8 + u] = s; }
        for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let s = 0; for (let y = 0; y < 8; y++) s += C[v * 8 + y] * tmp[y * 8 + u]; blk[v * 8 + u] = Math.round(s / q[v * 8 + u]) * q[v * 8 + u]; }
        // inverse
        for (let u = 0; u < 8; u++) for (let y = 0; y < 8; y++) { let s = 0; for (let v = 0; v < 8; v++) s += C[v * 8 + y] * blk[v * 8 + u]; tmp[y * 8 + u] = s; }
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) s += C[u * 8 + x] * tmp[y * 8 + u]; if (by + y < h && bx + x < w) pl[(by + y) * w + bx + x] = s; }
      }
    }
  }
  for (let i = 0; i < w * h; i++) {
    const Y = planes[0][i] + 128;
    const Cb = planes[1][i];
    const Cr = planes[2][i];
    out[i * 4] = Y + 1.402 * Cr;
    out[i * 4 + 1] = Y - 0.344136 * Cb - 0.714136 * Cr;
    out[i * 4 + 2] = Y + 1.772 * Cb;
    out[i * 4 + 3] = data[i * 4 + 3];
  }
  return { width: w, height: h, data: out };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

export interface Fixture {
  id: string;
  label: string;
  /** Ground-truth SVG, drawn on a 1000×1000 canvas. */
  svg: string;
  /** Size at which the picture is handed to the engine. */
  size: number;
  /** Degradation applied to the engine's input. */
  degrade?: (img: Rgba) => Rgba;
  /** Preset the engine's analysis should suggest (checked loosely). */
  expectPreset?: PresetId[];
  /** Colours that really are in the artwork (for palette checks); 0 = not meaningful. */
  trueColors: number;
}

const NS = `xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000"`;

const LOGO = `<svg ${NS}>
<rect width="1000" height="1000" fill="#ffffff"/>
<circle cx="500" cy="500" r="400" fill="#000000"/>
<circle cx="500" cy="500" r="330" fill="#ffffff"/>
<path d="M500 200 L760 650 L240 650 Z" fill="#000000"/>
<rect x="230" y="715" width="540" height="76" rx="38" fill="#000000"/>
<circle cx="500" cy="500" r="64" fill="#ffffff"/>
</svg>`;

const FLAT = `<svg ${NS}>
<rect width="1000" height="1000" fill="#8fd3f4"/>
<circle cx="770" cy="220" r="115" fill="#ffd166"/>
<g fill="#ffffff"><circle cx="190" cy="210" r="52"/><circle cx="255" cy="180" r="68"/><circle cx="335" cy="210" r="50"/><rect x="160" y="210" width="190" height="52"/></g>
<path d="M0 690 C 200 540, 420 560, 620 670 S 900 760, 1000 630 V1000 H0 Z" fill="#6bbf59"/>
<path d="M0 830 C 250 700, 500 790, 1000 740 V1000 H0 Z" fill="#3f9142"/>
<rect x="300" y="520" width="270" height="215" fill="#e76f51"/>
<path d="M265 535 L435 395 L605 535 Z" fill="#7b2d26"/>
<rect x="400" y="625" width="62" height="110" fill="#4a2c2a"/>
<rect x="495" y="570" width="52" height="52" fill="#f4f1de"/>
<circle cx="800" cy="650" r="60" fill="#2d6a4f"/><rect x="792" y="700" width="16" height="70" fill="#5a3825"/>
</svg>`;

const STICKER = `<svg ${NS}>
<path d="M500 70 C 760 70, 930 250, 930 500 S 750 930, 500 930 S 70 750, 70 500 S 240 70, 500 70 Z" fill="#ffffff"/>
<circle cx="500" cy="500" r="385" fill="#ffb703"/>
<ellipse cx="375" cy="440" rx="52" ry="74" fill="#1d1d1f"/>
<ellipse cx="625" cy="440" rx="52" ry="74" fill="#1d1d1f"/>
<circle cx="392" cy="415" r="16" fill="#ffffff"/><circle cx="642" cy="415" r="16" fill="#ffffff"/>
<path d="M325 600 Q500 790 675 600" stroke="#1d1d1f" stroke-width="42" stroke-linecap="round" fill="none"/>
<circle cx="285" cy="570" r="44" fill="#ff7b54"/><circle cx="715" cy="570" r="44" fill="#ff7b54"/>
</svg>`;

function stars(n: number, seed: number): string {
  const r = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) s += `<circle cx="${(r() * 1000).toFixed(1)}" cy="${(r() * 560).toFixed(1)}" r="${(1.2 + r() * 3.2).toFixed(1)}" fill="#ffffff" fill-opacity="${(0.45 + r() * 0.55).toFixed(2)}"/>`;
  return s;
}

const COMPLEX = `<svg ${NS}>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1026"/><stop offset="0.55" stop-color="#3a1c71"/><stop offset="1" stop-color="#d76d77"/></linearGradient>
<radialGradient id="planet" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#ffd27d"/><stop offset="0.55" stop-color="#f26b38"/><stop offset="1" stop-color="#7a1f3d"/></radialGradient>
<linearGradient id="mount" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b2a63"/><stop offset="1" stop-color="#1a1033"/></linearGradient>
<linearGradient id="ring" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9ad1ff"/><stop offset="1" stop-color="#f7a8ff"/></linearGradient>
</defs>
<rect width="1000" height="1000" fill="url(#sky)"/>
${stars(70, 11)}
<circle cx="500" cy="420" r="210" fill="url(#planet)"/>
<ellipse cx="500" cy="440" rx="330" ry="62" fill="none" stroke="url(#ring)" stroke-width="22" transform="rotate(-14 500 440)"/>
<circle cx="760" cy="200" r="62" fill="#e9e4f5"/><circle cx="742" cy="190" r="14" fill="#c9c1dd"/><circle cx="785" cy="218" r="9" fill="#c9c1dd"/><circle cx="768" cy="176" r="7" fill="#c9c1dd"/>
<path d="M0 760 L120 640 L220 720 L360 560 L470 700 L600 590 L720 730 L850 620 L1000 740 V1000 H0 Z" fill="url(#mount)"/>
<path d="M0 880 L150 800 L300 870 L450 790 L620 880 L800 800 L1000 870 V1000 H0 Z" fill="#120a24"/>
</svg>`;

function wobbly(cx: number, cy: number, rx: number, ry: number, seed: number, wob = 9, start = 0, sweep = Math.PI * 2): string {
  const r = rng(seed);
  const pts: [number, number][] = [];
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const a = start + (sweep * i) / n;
    pts.push([cx + Math.cos(a) * (rx + (r() - 0.5) * wob), cy + Math.sin(a) * (ry + (r() - 0.5) * wob)]);
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
function wobblyLine(x1: number, y1: number, x2: number, y2: number, seed: number, wob = 6): string {
  const r = rng(seed);
  const n = 9;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([x1 + (x2 - x1) * t + (r() - 0.5) * wob, y1 + (y2 - y1) * t + (r() - 0.5) * wob]);
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += ` L${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;
  return d;
}

function sketchSvg(): string {
  let hatch = "";
  for (let i = 0; i < 14; i++) hatch += `<path d="${wobblyLine(330 + i * 26, 640 + (i % 3) * 6, 300 + i * 26, 760 + (i % 4) * 8, 100 + i, 5)}" stroke-width="3.4"/>`;
  return `<svg ${NS}>
<defs><linearGradient id="paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7f3e6"/><stop offset="1" stop-color="#dcd6c3"/></linearGradient></defs>
<rect width="1000" height="1000" fill="url(#paper)"/>
<g fill="none" stroke="#2a2a2e" stroke-linecap="round" stroke-linejoin="round">
<path d="${wobbly(500, 440, 270, 320, 1, 10)}" stroke-width="8"/>
<path d="${wobbly(500, 440, 272, 322, 2, 10)}" stroke-width="4"/>
<path d="${wobbly(390, 380, 52, 34, 3, 6)}" stroke-width="7"/><path d="${wobbly(610, 380, 52, 34, 4, 6)}" stroke-width="7"/>
<circle cx="392" cy="384" r="12" fill="#2a2a2e"/><circle cx="608" cy="384" r="12" fill="#2a2a2e"/>
<path d="M500 410 C 470 470, 470 500, 505 505" stroke-width="6"/>
<path d="${wobbly(500, 560, 120, 70, 6, 6, 0.15 * Math.PI, 0.7 * Math.PI)}" stroke-width="8"/>
${hatch}
<path d="${wobblyLine(250, 250, 420, 190, 21, 8)}" stroke-width="5"/><path d="${wobblyLine(420, 190, 600, 175, 22, 8)}" stroke-width="5"/><path d="${wobblyLine(600, 175, 760, 250, 23, 8)}" stroke-width="5"/>
</g></svg>`;
}

const GRADIENT = `<svg ${NS}>
<defs>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a8b"/><stop offset="0.5" stop-color="#ff6a88"/><stop offset="1" stop-color="#7f5af0"/></linearGradient>
<radialGradient id="r1"><stop offset="0" stop-color="#fff3b0" stop-opacity="0.95"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>
<radialGradient id="r2"><stop offset="0" stop-color="#2cb1bc"/><stop offset="1" stop-color="#2cb1bc" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1000" height="1000" fill="url(#g)"/>
<circle cx="680" cy="330" r="300" fill="url(#r1)"/>
<circle cx="260" cy="700" r="320" fill="url(#r2)"/>
</svg>`;

const PHOTO = `<svg ${NS}>
<defs>
<filter id="t" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="5" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0.9 0 0 0 0.05  0 0.8 0 0 0.05  0 0 0.7 0 0.05  0 0 0 0 1"/></filter>
<filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
<filter id="b2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="8"/></filter>
<radialGradient id="sph" cx="0.35" cy="0.3" r="0.75"><stop offset="0" stop-color="#ffe9c9"/><stop offset="0.5" stop-color="#d9894f"/><stop offset="1" stop-color="#4a2314"/></radialGradient>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9fc4d6"/><stop offset="1" stop-color="#2f4858"/></linearGradient>
</defs>
<rect width="1000" height="1000" fill="url(#bg)"/>
<rect width="1000" height="1000" filter="url(#t)" opacity="0.55"/>
<g filter="url(#b)"><ellipse cx="260" cy="760" rx="260" ry="150" fill="#1b2a2f" opacity="0.7"/><ellipse cx="780" cy="240" rx="200" ry="120" fill="#e8d6a0" opacity="0.6"/></g>
<g filter="url(#b2)"><ellipse cx="520" cy="820" rx="260" ry="48" fill="#0b1114" opacity="0.65"/></g>
<circle cx="520" cy="500" r="270" fill="url(#sph)"/>
<g filter="url(#b2)" opacity="0.5"><ellipse cx="430" cy="380" rx="90" ry="55" fill="#fff6e8"/></g>
</svg>`;

export const FIXTURES: Fixture[] = [
  { id: "logo", label: "Simple B/W logo", svg: LOGO, size: 800, expectPreset: ["logo"], trueColors: 2 },
  { id: "flat", label: "Multi-colour flat illustration", svg: FLAT, size: 800, expectPreset: ["flat", "logo", "detailed"], trueColors: 11 },
  { id: "sticker", label: "Transparent PNG sticker", svg: STICKER, size: 800, expectPreset: ["sticker"], trueColors: 5 },
  { id: "complex", label: "Complex illustrated artwork", svg: COMPLEX, size: 900, expectPreset: ["detailed", "photo", "flat"], trueColors: 0 },
  { id: "lowres", label: "Low-resolution image (160 px)", svg: FLAT, size: 160, expectPreset: ["flat", "icon", "logo", "detailed"], trueColors: 11 },
  { id: "photo", label: "Photograph-like image (+ JPEG q55)", svg: PHOTO, size: 900, degrade: (i) => jpegLike(i, 55), expectPreset: ["photo", "detailed"], trueColors: 0 },
  { id: "sketch", label: "Hand-drawn sketch (+ paper grain)", svg: sketchSvg(), size: 900, degrade: (i) => addNoise(i, 6), expectPreset: ["sketch"], trueColors: 2 },
  { id: "gradient", label: "Gradients and soft transitions", svg: GRADIENT, size: 800, expectPreset: ["photo", "detailed"], trueColors: 0 },
  { id: "flat-jpeg", label: "Flat illustration saved as JPEG q40", svg: FLAT, size: 800, degrade: (i) => jpegLike(i, 40), expectPreset: ["flat", "detailed", "logo"], trueColors: 11 },
  { id: "logo-noisy", label: "B/W logo with noise", svg: LOGO, size: 800, degrade: (i) => addNoise(i, 14, 9), expectPreset: ["logo", "sketch"], trueColors: 2 },
];

export function fixtureInput(f: Fixture): Rgba {
  let img = renderSvg(f.svg, f.size);
  if (f.degrade) img = f.degrade(img);
  return img;
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

export interface Compare {
  /** mean OKLab ΔE ×100 over pixels opaque in the truth */
  meanDE: number;
  p95DE: number;
  /** share of pixels with ΔE > 8 (clearly visible) */
  mismatch: number;
  /** share of pixels where the alpha differs by more than 50% */
  alphaMismatch: number;
}

export function compare(truth: Rgba, test: Rgba): Compare {
  if (truth.width !== test.width || truth.height !== test.height) throw new Error("size mismatch");
  const n = truth.width * truth.height;
  const a = new Float32Array(3);
  const b = new Float32Array(3);
  const des: number[] = [];
  let sum = 0;
  let opaque = 0;
  let bad = 0;
  let alphaBad = 0;
  const stride = n > 600_000 ? 2 : 1;
  for (let i = 0; i < n; i += stride) {
    const ta = truth.data[i * 4 + 3];
    const sa = test.data[i * 4 + 3];
    if (Math.abs(ta - sa) > 127) alphaBad++;
    if (ta < 250 || sa < 250) continue;
    rgbToOklab(truth.data[i * 4], truth.data[i * 4 + 1], truth.data[i * 4 + 2], a);
    rgbToOklab(test.data[i * 4], test.data[i * 4 + 1], test.data[i * 4 + 2], b);
    const de = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    des.push(de);
    sum += de;
    opaque++;
    if (de > 8) bad++;
  }
  des.sort((x, y) => x - y);
  return {
    meanDE: opaque ? sum / opaque : 0,
    p95DE: opaque ? des[Math.floor(des.length * 0.95)] : 0,
    mismatch: opaque ? bad / opaque : 0,
    alphaMismatch: alphaBad / Math.ceil(n / stride),
  };
}

/**
 * Hairline-gap test. In an opaque picture every pixel must be opaque in the render. Returns the share of
 * pixels that are noticeably see-through where the ground truth is fully opaque.
 */
export function seamLeak(truth: Rgba, rendered: Rgba, threshold = 240): number {
  const n = truth.width * truth.height;
  let leaks = 0;
  let opaque = 0;
  for (let i = 0; i < n; i++) {
    if (truth.data[i * 4 + 3] < 255) continue;
    opaque++;
    if (rendered.data[i * 4 + 3] < threshold) leaks++;
  }
  return opaque ? leaks / opaque : 0;
}

/** Overlap (intersection over union) of the dark "ink" pixels of two renders — the right yardstick for line drawings. */
export function inkIoU(truth: Rgba, test: Rgba, threshold = 110): number {
  let inter = 0;
  let uni = 0;
  for (let i = 0; i < truth.width * truth.height; i++) {
    const lt = truth.data[i * 4] * 0.3 + truth.data[i * 4 + 1] * 0.59 + truth.data[i * 4 + 2] * 0.11 < threshold;
    const ls = test.data[i * 4] * 0.3 + test.data[i * 4 + 1] * 0.59 + test.data[i * 4 + 2] * 0.11 < threshold;
    if (lt && ls) inter++;
    if (lt || ls) uni++;
  }
  return uni ? inter / uni : 1;
}

/** Debug picture: the render, dimmed, with see-through pixels (where the truth is opaque) marked in red. */
export function leakMap(truth: Rgba, rendered: Rgba, threshold = 240): Rgba {
  const out = new Uint8ClampedArray(rendered.data.length);
  for (let i = 0; i < truth.width * truth.height; i++) {
    const leak = truth.data[i * 4 + 3] === 255 && rendered.data[i * 4 + 3] < threshold;
    out[i * 4] = leak ? 255 : rendered.data[i * 4] * 0.35 + 150 * (1 - rendered.data[i * 4 + 3] / 255);
    out[i * 4 + 1] = leak ? 0 : rendered.data[i * 4 + 1] * 0.35 + 150 * (1 - rendered.data[i * 4 + 3] / 255);
    out[i * 4 + 2] = leak ? 0 : rendered.data[i * 4 + 2] * 0.35 + 150 * (1 - rendered.data[i * 4 + 3] / 255);
    out[i * 4 + 3] = 255;
  }
  return { width: truth.width, height: truth.height, data: out };
}

// ---------------------------------------------------------------------------
// Running the engine
// ---------------------------------------------------------------------------

export interface Run {
  fixture: Fixture;
  input: Rgba;
  analysis: Analysis;
  result: VectorResult;
  svg: string;
  render: Rgba;
  truth: Rgba;
  cmp: Compare;
  leak: number;
  ink: number;
}

export function settingsForPreset(id: PresetId, over: Partial<VectorSettings> = {}): VectorSettings {
  return { ...PRESETS[id].settings, ...over };
}

export async function runFixture(f: Fixture, settings?: Partial<VectorSettings> | ((a: Analysis) => VectorSettings), cache?: EngineCache): Promise<Run> {
  const input = fixtureInput(f);
  const base = toBase(input);
  const analysis = analyzeImage(base);
  const s = typeof settings === "function" ? settings(analysis) : { ...PRESETS[analysis.suggestedPreset].settings, ...(settings ?? {}) };
  const result = s.engine === "classic" ? await runClassicEngine(base, s) : await runStudioEngine(base, s, { analysis, cache: cache ?? createEngineCache() });
  const svg = wrapSvg(result.inner, result.width, result.height);
  const out = Math.min(1000, Math.max(f.size, 400));
  const render = renderSvg(svg, out);
  const truth = renderSvg(f.svg, out);
  return { fixture: f, input, analysis, result, svg, render, truth, cmp: compare(truth, render), leak: seamLeak(truth, render), ink: inkIoU(truth, render) };
}
